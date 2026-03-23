use chrono::NaiveDate;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

struct DbState(Mutex<Connection>);

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("wellness.db"))
}

fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        r#"
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS journal_entries (
            date TEXT PRIMARY KEY NOT NULL,
            body TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS habits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS habit_completions (
            habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
            date TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (habit_id, date)
        );

        CREATE TABLE IF NOT EXISTS foods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            calories REAL NOT NULL DEFAULT 0,
            protein_g REAL NOT NULL DEFAULT 0,
            carbs_g REAL NOT NULL DEFAULT 0,
            fat_g REAL NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS meal_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            meal_label TEXT NOT NULL DEFAULT '',
            food_id INTEGER NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
            servings REAL NOT NULL DEFAULT 1,
            note TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS workouts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            title TEXT NOT NULL,
            duration_min INTEGER,
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );
        "#,
    )?;
    Ok(())
}

fn open_db(app: &AppHandle) -> Result<Connection, String> {
    let path = db_path(app)?;
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    migrate(&conn).map_err(|e| e.to_string())?;
    Ok(conn)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct JournalEntryDto {
    date: String,
    body: String,
    updated_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HabitDto {
    id: i64,
    title: String,
    sort_order: i64,
    completed: bool,
}

fn today_iso() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

fn validate_date(s: &str) -> Result<(), String> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| "Invalid date (use YYYY-MM-DD)".to_string())?;
    Ok(())
}

#[tauri::command]
fn journal_get(state: State<'_, DbState>, date: String) -> Result<Option<JournalEntryDto>, String> {
    validate_date(&date)?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let row = conn
        .query_row(
            "SELECT date, body, updated_at FROM journal_entries WHERE date = ?1",
            params![date],
            |r| {
                Ok(JournalEntryDto {
                    date: r.get(0)?,
                    body: r.get(1)?,
                    updated_at: r.get(2)?,
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;
    Ok(row)
}

#[tauri::command]
fn journal_save(state: State<'_, DbState>, date: String, body: String) -> Result<JournalEntryDto, String> {
    validate_date(&date)?;
    let updated = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string();
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        r#"
        INSERT INTO journal_entries (date, body, updated_at)
        VALUES (?1, ?2, ?3)
        ON CONFLICT(date) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at
        "#,
        params![date, body, updated],
    )
    .map_err(|e| e.to_string())?;
    Ok(JournalEntryDto {
        date,
        body,
        updated_at: updated,
    })
}

#[tauri::command]
fn habits_list(state: State<'_, DbState>, date: String) -> Result<Vec<HabitDto>, String> {
    validate_date(&date)?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            r#"
        SELECT h.id, h.title, h.sort_order,
               COALESCE(c.completed, 0) AS completed
        FROM habits h
        LEFT JOIN habit_completions c ON c.habit_id = h.id AND c.date = ?1
        ORDER BY h.sort_order ASC, h.id ASC
        "#,
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![date], |r| {
            Ok(HabitDto {
                id: r.get(0)?,
                title: r.get(1)?,
                sort_order: r.get(2)?,
                completed: r.get::<_, i64>(3)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
fn habit_create(state: State<'_, DbState>, title: String) -> Result<i64, String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("Title cannot be empty".to_string());
    }
    let created = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string();
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let max_order: i64 = conn
        .query_row("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM habits", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO habits (title, sort_order, created_at) VALUES (?1, ?2, ?3)",
        params![title, max_order, created],
    )
    .map_err(|e| e.to_string())?;
    Ok(conn.last_insert_rowid())
}

#[tauri::command]
fn habit_reorder(state: State<'_, DbState>, ordered_ids: Vec<i64>) -> Result<(), String> {
    let mut conn = state.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for (i, id) in ordered_ids.iter().enumerate() {
        tx.execute(
            "UPDATE habits SET sort_order = ?1 WHERE id = ?2",
            params![i as i64, id],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn habit_toggle(state: State<'_, DbState>, habit_id: i64, date: String, completed: bool) -> Result<(), String> {
    validate_date(&date)?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        r#"
        INSERT INTO habit_completions (habit_id, date, completed)
        VALUES (?1, ?2, ?3)
        ON CONFLICT(habit_id, date) DO UPDATE SET completed = excluded.completed
        "#,
        params![habit_id, date, if completed { 1 } else { 0 }],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn habit_delete(state: State<'_, DbState>, habit_id: i64) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM habits WHERE id = ?1", params![habit_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn meta_today() -> String {
    today_iso()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let conn = open_db(app.handle())?;
            app.manage(DbState(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            journal_get,
            journal_save,
            habits_list,
            habit_create,
            habit_reorder,
            habit_toggle,
            habit_delete,
            meta_today,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
