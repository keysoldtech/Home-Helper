use chrono::NaiveDate;
use rusqlite::backup::Backup;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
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

        CREATE TABLE IF NOT EXISTS workout_exercises (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
            sort_order INTEGER NOT NULL DEFAULT 0,
            name TEXT NOT NULL,
            sets INTEGER,
            reps INTEGER,
            weight_kg REAL,
            notes TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_meal_items_date ON meal_items(date);
        CREATE INDEX IF NOT EXISTS idx_workouts_date ON workouts(date);
        CREATE INDEX IF NOT EXISTS idx_workout_exercises_workout ON workout_exercises(workout_id);

        CREATE TABLE IF NOT EXISTS workout_templates (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS workout_template_exercises (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            template_id INTEGER NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
            sort_order INTEGER NOT NULL DEFAULT 0,
            name TEXT NOT NULL,
            sets INTEGER,
            reps INTEGER,
            weight_kg REAL,
            notes TEXT NOT NULL DEFAULT ''
        );

        CREATE INDEX IF NOT EXISTS idx_workout_template_exercises_tpl ON workout_template_exercises(template_id);

        CREATE TABLE IF NOT EXISTS quick_macro_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            label TEXT NOT NULL DEFAULT '',
            calories REAL NOT NULL,
            protein_g REAL NOT NULL,
            carbs_g REAL NOT NULL,
            fat_g REAL NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_quick_macro_logs_date ON quick_macro_logs(date);
        "#,
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO app_settings (key, value) VALUES (?1, ?2)",
        params![KEY_MACRO_TARGETS, default_macro_targets_json()],
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO app_settings (key, value) VALUES (?1, ?2)",
        params![KEY_MAIN_WIDGET_ORDER, default_main_widget_order_json()],
    )?;
    conn.execute(
        "INSERT OR IGNORE INTO app_settings (key, value) VALUES (?1, ?2)",
        params![KEY_UI_THEME, default_ui_theme_json()],
    )?;
    let food_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM foods", [], |r| r.get(0))
        .unwrap_or(0);
    if food_count == 0 {
        let now = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string();
        let seeds: &[(&str, f64, f64, f64, f64)] = &[
            ("Oats (dry, 40g)", 150.0, 5.5, 27.0, 2.6),
            ("Greek yogurt (plain, 200g)", 130.0, 17.0, 6.0, 3.5),
            ("Chicken breast (100g)", 165.0, 31.0, 0.0, 3.6),
            ("Banana (medium)", 105.0, 1.3, 27.0, 0.4),
            ("Eggs (2 large)", 140.0, 12.0, 1.0, 10.0),
        ];
        for (name, cal, p, c, f) in seeds {
            conn.execute(
                "INSERT INTO foods (name, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![name, cal, p, c, f, now],
            )?;
        }
    }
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FoodDto {
    id: i64,
    name: String,
    calories: f64,
    protein_g: f64,
    carbs_g: f64,
    fat_g: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MealItemDto {
    id: i64,
    date: String,
    meal_label: String,
    servings: f64,
    note: String,
    food: FoodDto,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct MacroTargetsDto {
    calories: f64,
    protein_g: f64,
    carbs_g: f64,
    fat_g: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct QuickMacroLogDto {
    id: i64,
    label: String,
    calories: f64,
    protein_g: f64,
    carbs_g: f64,
    fat_g: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DayNutritionDto {
    totals: MacroTargetsDto,
    targets: MacroTargetsDto,
    items: Vec<MealItemDto>,
    quick_logs: Vec<QuickMacroLogDto>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UiThemeDto {
    /// "system" | "light" | "dark"
    appearance: String,
    /// forest | ocean | plum | amber | slate
    accent_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BarcodeLookupDto {
    found: bool,
    code: String,
    name: String,
    calories_per_100g: f64,
    protein_g_per_100g: f64,
    carbs_g_per_100g: f64,
    fat_g_per_100g: f64,
    source: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkoutExerciseDto {
    id: i64,
    sort_order: i64,
    name: String,
    sets: Option<i64>,
    reps: Option<i64>,
    weight_kg: Option<f64>,
    notes: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkoutDto {
    id: i64,
    date: String,
    title: String,
    duration_min: Option<i64>,
    notes: String,
    created_at: String,
    exercises: Vec<WorkoutExerciseDto>,
}

const KEY_MACRO_TARGETS: &str = "macro_targets";
const KEY_MAIN_WIDGET_ORDER: &str = "main_widget_order";
const KEY_UI_THEME: &str = "ui_theme";

fn default_ui_theme_json() -> String {
    r#"{"appearance":"system","accentId":"forest"}"#.to_string()
}

fn default_macro_targets_json() -> String {
    r#"{"calories":2000,"protein_g":150,"carbs_g":200,"fat_g":65}"#.to_string()
}

fn default_main_widget_order_json() -> String {
    r#"["journal","nutrition","training"]"#.to_string()
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MacroTargetsJson {
    calories: f64,
    protein_g: f64,
    carbs_g: f64,
    fat_g: f64,
}

fn parse_macro_targets(s: &str) -> Result<MacroTargetsDto, String> {
    let v: MacroTargetsJson = serde_json::from_str(s).map_err(|e| e.to_string())?;
    Ok(MacroTargetsDto {
        calories: v.calories,
        protein_g: v.protein_g,
        carbs_g: v.carbs_g,
        fat_g: v.fat_g,
    })
}

fn macro_targets_from_conn(conn: &Connection) -> Result<MacroTargetsDto, String> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key = ?1",
            params![KEY_MACRO_TARGETS],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    match raw {
        Some(s) => parse_macro_targets(&s),
        None => parse_macro_targets(&default_macro_targets_json()),
    }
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

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExerciseIn {
    name: String,
    sets: Option<i64>,
    reps: Option<i64>,
    #[serde(rename = "weightKg")]
    weight_kg: Option<f64>,
    #[serde(default)]
    notes: String,
}

fn row_to_food(id: i64, name: String, calories: f64, p: f64, c: f64, f: f64) -> FoodDto {
    FoodDto {
        id,
        name,
        calories,
        protein_g: p,
        carbs_g: c,
        fat_g: f,
    }
}

#[tauri::command]
fn foods_list(state: State<'_, DbState>, search: Option<String>) -> Result<Vec<FoodDto>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    if let Some(ref q) = search {
        let q = q.trim();
        if !q.is_empty() {
            let mut stmt = conn
                .prepare(
                    "SELECT id, name, calories, protein_g, carbs_g, fat_g FROM foods
                     WHERE name LIKE '%' || ?1 || '%' ORDER BY name COLLATE NOCASE LIMIT 120",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![q], |r| {
                    Ok(row_to_food(r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
                })
                .map_err(|e| e.to_string())?;
            for row in rows {
                out.push(row.map_err(|e| e.to_string())?);
            }
            return Ok(out);
        }
    }
    let mut stmt = conn
        .prepare("SELECT id, name, calories, protein_g, carbs_g, fat_g FROM foods ORDER BY id DESC LIMIT 80")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok(row_to_food(r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
        })
        .map_err(|e| e.to_string())?;
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
fn food_create(
    state: State<'_, DbState>,
    name: String,
    calories: f64,
    protein_g: f64,
    carbs_g: f64,
    fat_g: f64,
) -> Result<FoodDto, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Food name cannot be empty".to_string());
    }
    if calories < 0.0 || protein_g < 0.0 || carbs_g < 0.0 || fat_g < 0.0 {
        return Err("Macros cannot be negative".to_string());
    }
    let created = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string();
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO foods (name, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![name, calories, protein_g, carbs_g, fat_g, created],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    Ok(row_to_food(id, name.to_string(), calories, protein_g, carbs_g, fat_g))
}

#[tauri::command]
fn meal_add_item(
    state: State<'_, DbState>,
    date: String,
    meal_label: String,
    food_id: i64,
    servings: f64,
    note: String,
) -> Result<MealItemDto, String> {
    validate_date(&date)?;
    if servings <= 0.0 || !servings.is_finite() {
        return Err("Servings must be a positive number".to_string());
    }
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let food = conn
        .query_row(
            "SELECT id, name, calories, protein_g, carbs_g, fat_g FROM foods WHERE id = ?1",
            params![food_id],
            |r| Ok(row_to_food(r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
        )
        .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO meal_items (date, meal_label, food_id, servings, note) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![date, meal_label.trim(), food_id, servings, note.trim()],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    let meal_label = meal_label.trim().to_string();
    let note = note.trim().to_string();
    Ok(MealItemDto {
        id,
        date,
        meal_label,
        servings,
        note,
        food,
    })
}

#[tauri::command]
fn meal_delete_item(state: State<'_, DbState>, meal_item_id: i64) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM meal_items WHERE id = ?1", params![meal_item_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn nutrition_day(state: State<'_, DbState>, date: String) -> Result<DayNutritionDto, String> {
    validate_date(&date)?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let targets = macro_targets_from_conn(&conn)?;
    let meal_totals = conn
        .query_row(
            r#"
            SELECT
              COALESCE(SUM(mi.servings * f.calories), 0),
              COALESCE(SUM(mi.servings * f.protein_g), 0),
              COALESCE(SUM(mi.servings * f.carbs_g), 0),
              COALESCE(SUM(mi.servings * f.fat_g), 0)
            FROM meal_items mi
            JOIN foods f ON f.id = mi.food_id
            WHERE mi.date = ?1
            "#,
            params![date],
            |r| {
                Ok((
                    r.get::<_, f64>(0)?,
                    r.get::<_, f64>(1)?,
                    r.get::<_, f64>(2)?,
                    r.get::<_, f64>(3)?,
                ))
            },
        )
        .map_err(|e| e.to_string())?;
    let quick_totals = conn
        .query_row(
            r#"
            SELECT
              COALESCE(SUM(calories), 0),
              COALESCE(SUM(protein_g), 0),
              COALESCE(SUM(carbs_g), 0),
              COALESCE(SUM(fat_g), 0)
            FROM quick_macro_logs
            WHERE date = ?1
            "#,
            params![date],
            |r| {
                Ok((
                    r.get::<_, f64>(0)?,
                    r.get::<_, f64>(1)?,
                    r.get::<_, f64>(2)?,
                    r.get::<_, f64>(3)?,
                ))
            },
        )
        .map_err(|e| e.to_string())?;
    let totals = MacroTargetsDto {
        calories: meal_totals.0 + quick_totals.0,
        protein_g: meal_totals.1 + quick_totals.1,
        carbs_g: meal_totals.2 + quick_totals.2,
        fat_g: meal_totals.3 + quick_totals.3,
    };
    let mut stmt = conn
        .prepare(
            r#"
        SELECT mi.id, mi.date, mi.meal_label, mi.servings, mi.note,
               f.id, f.name, f.calories, f.protein_g, f.carbs_g, f.fat_g
        FROM meal_items mi
        JOIN foods f ON f.id = mi.food_id
        WHERE mi.date = ?1
        ORDER BY mi.id ASC
        "#,
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![date], |r| {
            Ok(MealItemDto {
                id: r.get(0)?,
                date: r.get(1)?,
                meal_label: r.get(2)?,
                servings: r.get(3)?,
                note: r.get(4)?,
                food: row_to_food(r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?),
            })
        })
        .map_err(|e| e.to_string())?;
    let mut items = Vec::new();
    for row in rows {
        items.push(row.map_err(|e| e.to_string())?);
    }
    let mut qstmt = conn
        .prepare(
            "SELECT id, label, calories, protein_g, carbs_g, fat_g FROM quick_macro_logs WHERE date = ?1 ORDER BY id ASC",
        )
        .map_err(|e| e.to_string())?;
    let qrows = qstmt
        .query_map(params![date], |r| {
            Ok(QuickMacroLogDto {
                id: r.get(0)?,
                label: r.get(1)?,
                calories: r.get(2)?,
                protein_g: r.get(3)?,
                carbs_g: r.get(4)?,
                fat_g: r.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut quick_logs = Vec::new();
    for row in qrows {
        quick_logs.push(row.map_err(|e| e.to_string())?);
    }
    Ok(DayNutritionDto {
        totals,
        targets,
        items,
        quick_logs,
    })
}

#[tauri::command]
fn macro_targets_get(state: State<'_, DbState>) -> Result<MacroTargetsDto, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    macro_targets_from_conn(&conn)
}

#[tauri::command]
fn macro_targets_set(state: State<'_, DbState>, targets: MacroTargetsJson) -> Result<MacroTargetsDto, String> {
    if targets.calories < 0.0
        || targets.protein_g < 0.0
        || targets.carbs_g < 0.0
        || targets.fat_g < 0.0
    {
        return Err("Targets cannot be negative".to_string());
    }
    let dto = MacroTargetsDto {
        calories: targets.calories,
        protein_g: targets.protein_g,
        carbs_g: targets.carbs_g,
        fat_g: targets.fat_g,
    };
    let json = serde_json::to_string(&MacroTargetsJson {
        calories: dto.calories,
        protein_g: dto.protein_g,
        carbs_g: dto.carbs_g,
        fat_g: dto.fat_g,
    })
    .map_err(|e| e.to_string())?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![KEY_MACRO_TARGETS, json],
    )
    .map_err(|e| e.to_string())?;
    Ok(dto)
}

fn normalize_theme(t: &UiThemeDto) -> UiThemeDto {
    let appearance = match t.appearance.as_str() {
        "light" | "dark" | "system" => t.appearance.clone(),
        _ => "system".to_string(),
    };
    let accent_id = match t.accent_id.as_str() {
        "forest" | "ocean" | "plum" | "amber" | "slate" => t.accent_id.clone(),
        _ => "forest".to_string(),
    };
    UiThemeDto { appearance, accent_id }
}

#[tauri::command]
fn ui_theme_get(state: State<'_, DbState>) -> Result<UiThemeDto, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key = ?1",
            params![KEY_UI_THEME],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let parsed: UiThemeDto = match raw {
        Some(s) => serde_json::from_str(&s).unwrap_or_else(|_| {
            serde_json::from_str(&default_ui_theme_json()).expect("default theme")
        }),
        None => serde_json::from_str(&default_ui_theme_json()).expect("default theme"),
    };
    Ok(normalize_theme(&parsed))
}

#[tauri::command]
fn ui_theme_set(state: State<'_, DbState>, theme: UiThemeDto) -> Result<UiThemeDto, String> {
    let normalized = normalize_theme(&theme);
    let json = serde_json::to_string(&normalized).map_err(|e| e.to_string())?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![KEY_UI_THEME, json],
    )
    .map_err(|e| e.to_string())?;
    Ok(normalized)
}

#[tauri::command]
fn food_lookup_barcode(barcode: String) -> Result<BarcodeLookupDto, String> {
    let code: String = barcode.chars().filter(|c| c.is_ascii_digit()).collect();
    if code.len() < 8 || code.len() > 14 {
        return Err("Enter a valid barcode (8–14 digits)".to_string());
    }
    let url = format!(
        "https://world.openfoodfacts.org/api/v2/product/{}.json?fields=product_name,product_name_en,brands,nutriments",
        code
    );
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent("WellnessJournal/1.0 (desktop; OpenFoodFacts lookup)")
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client.get(&url).send().map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Lookup failed (HTTP {})", resp.status()));
    }
    let v: serde_json::Value = resp.json().map_err(|e| e.to_string())?;
    let status = v.get("status").and_then(|x| x.as_i64()).unwrap_or(0);
    if status != 1 {
        return Ok(BarcodeLookupDto {
            found: false,
            code,
            name: String::new(),
            calories_per_100g: 0.0,
            protein_g_per_100g: 0.0,
            carbs_g_per_100g: 0.0,
            fat_g_per_100g: 0.0,
            source: "Open Food Facts".to_string(),
        });
    }
    let product = v.get("product").cloned().unwrap_or(serde_json::Value::Null);
    let name = product
        .get("product_name")
        .and_then(|x| x.as_str())
        .or_else(|| product.get("product_name_en").and_then(|x| x.as_str()))
        .unwrap_or("Unknown product")
        .trim()
        .to_string();
    let nut = product.get("nutriments").cloned().unwrap_or(serde_json::Value::Null);
    let kcal = nut
        .get("energy-kcal_100g")
        .or_else(|| nut.get("energy_kcal_100g"))
        .and_then(|x| x.as_f64())
        .unwrap_or(0.0);
    let p = nut.get("proteins_100g").and_then(|x| x.as_f64()).unwrap_or(0.0);
    let c = nut.get("carbohydrates_100g").and_then(|x| x.as_f64()).unwrap_or(0.0);
    let f = nut.get("fat_100g").and_then(|x| x.as_f64()).unwrap_or(0.0);
    Ok(BarcodeLookupDto {
        found: true,
        code,
        name,
        calories_per_100g: kcal,
        protein_g_per_100g: p,
        carbs_g_per_100g: c,
        fat_g_per_100g: f,
        source: "Open Food Facts".to_string(),
    })
}

#[tauri::command]
fn quick_macro_add(
    state: State<'_, DbState>,
    date: String,
    label: String,
    calories: f64,
    protein_g: f64,
    carbs_g: f64,
    fat_g: f64,
) -> Result<QuickMacroLogDto, String> {
    validate_date(&date)?;
    if calories < 0.0 || protein_g < 0.0 || carbs_g < 0.0 || fat_g < 0.0 {
        return Err("Macros cannot be negative".to_string());
    }
    let created = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string();
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO quick_macro_logs (date, label, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![date, label.trim(), calories, protein_g, carbs_g, fat_g, created],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    Ok(QuickMacroLogDto {
        id,
        label: label.trim().to_string(),
        calories,
        protein_g,
        carbs_g,
        fat_g,
    })
}

#[tauri::command]
fn quick_macro_delete(state: State<'_, DbState>, id: i64) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM quick_macro_logs WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn workout_row(
    conn: &Connection,
    id: i64,
) -> Result<(String, String, Option<i64>, String, String), String> {
    conn.query_row(
        "SELECT date, title, duration_min, notes, created_at FROM workouts WHERE id = ?1",
        params![id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )
    .map_err(|e| e.to_string())
}

fn load_workout_exercises(conn: &Connection, workout_id: i64) -> Result<Vec<WorkoutExerciseDto>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, sort_order, name, sets, reps, weight_kg, notes FROM workout_exercises WHERE workout_id = ?1 ORDER BY sort_order ASC, id ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![workout_id], |r| {
            Ok(WorkoutExerciseDto {
                id: r.get(0)?,
                sort_order: r.get(1)?,
                name: r.get(2)?,
                sets: r.get(3)?,
                reps: r.get(4)?,
                weight_kg: r.get(5)?,
                notes: r.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

fn workout_to_dto(conn: &Connection, id: i64) -> Result<WorkoutDto, String> {
    let (date, title, duration_min, notes, created_at) = workout_row(conn, id)?;
    let exercises = load_workout_exercises(conn, id)?;
    Ok(WorkoutDto {
        id,
        date,
        title,
        duration_min,
        notes,
        created_at,
        exercises,
    })
}

#[tauri::command]
fn workouts_list_day(state: State<'_, DbState>, date: String) -> Result<Vec<WorkoutDto>, String> {
    validate_date(&date)?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id FROM workouts WHERE date = ?1 ORDER BY id ASC")
        .map_err(|e| e.to_string())?;
    let ids = stmt
        .query_map(params![date], |r| r.get::<_, i64>(0))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for id in ids {
        let id = id.map_err(|e| e.to_string())?;
        out.push(workout_to_dto(&conn, id)?);
    }
    Ok(out)
}

#[tauri::command]
fn workout_create(
    state: State<'_, DbState>,
    date: String,
    title: String,
    duration_min: Option<i64>,
    notes: String,
) -> Result<WorkoutDto, String> {
    validate_date(&date)?;
    let title = title.trim().to_string();
    if title.is_empty() {
        return Err("Workout title cannot be empty".to_string());
    }
    let notes = notes.trim().to_string();
    let created = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string();
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO workouts (date, title, duration_min, notes, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![date, title, duration_min, notes, created],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    workout_to_dto(&conn, id)
}

#[tauri::command]
fn workout_delete(state: State<'_, DbState>, workout_id: i64) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM workouts WHERE id = ?1", params![workout_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn workout_update(
    state: State<'_, DbState>,
    workout_id: i64,
    title: String,
    duration_min: Option<i64>,
    notes: String,
    exercises: Vec<ExerciseIn>,
) -> Result<WorkoutDto, String> {
    let title = title.trim().to_string();
    if title.is_empty() {
        return Err("Workout title cannot be empty".to_string());
    }
    let notes = notes.trim().to_string();
    {
        let mut conn = state.0.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "UPDATE workouts SET title = ?1, duration_min = ?2, notes = ?3 WHERE id = ?4",
            params![title, duration_min, notes, workout_id],
        )
        .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM workout_exercises WHERE workout_id = ?1", params![workout_id])
            .map_err(|e| e.to_string())?;
        for (i, ex) in exercises.iter().enumerate() {
            let name = ex.name.trim();
            if name.is_empty() {
                continue;
            }
            tx.execute(
                r#"INSERT INTO workout_exercises (workout_id, sort_order, name, sets, reps, weight_kg, notes)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"#,
                params![
                    workout_id,
                    i as i64,
                    name,
                    ex.sets,
                    ex.reps,
                    ex.weight_kg,
                    ex.notes.trim(),
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
    }
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    workout_to_dto(&conn, workout_id)
}

const MAIN_WIDGET_IDS: &[&str] = &["journal", "nutrition", "training"];

fn normalize_widget_order(ids: &[String]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out: Vec<String> = Vec::new();
    for id in ids {
        let t = id.trim();
        if MAIN_WIDGET_IDS.iter().any(|&x| x == t) && !seen.contains(t) {
            seen.insert(t.to_string());
            out.push(t.to_string());
        }
    }
    for w in MAIN_WIDGET_IDS {
        if !seen.contains(*w) {
            out.push((*w).to_string());
        }
    }
    out
}

#[tauri::command]
fn main_widget_order_get(state: State<'_, DbState>) -> Result<Vec<String>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key = ?1",
            params![KEY_MAIN_WIDGET_ORDER],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let parsed: Vec<String> = match raw {
        Some(s) => serde_json::from_str(&s).unwrap_or_else(|_| {
            serde_json::from_str(&default_main_widget_order_json()).unwrap_or_default()
        }),
        None => serde_json::from_str(&default_main_widget_order_json()).unwrap_or_default(),
    };
    Ok(normalize_widget_order(&parsed))
}

#[tauri::command]
fn main_widget_order_set(state: State<'_, DbState>, order: Vec<String>) -> Result<Vec<String>, String> {
    let normalized = normalize_widget_order(&order);
    if normalized.len() != MAIN_WIDGET_IDS.len() {
        return Err("Invalid widget order".to_string());
    }
    let json = serde_json::to_string(&normalized).map_err(|e| e.to_string())?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![KEY_MAIN_WIDGET_ORDER, json],
    )
    .map_err(|e| e.to_string())?;
    Ok(normalized)
}

fn like_pattern(q: &str) -> String {
    let safe: String = q.chars().filter(|c| *c != '%' && *c != '_').collect();
    format!("%{}%", safe)
}

fn snippet_text(s: &str, max: usize) -> String {
    let t = s.trim();
    if t.len() <= max {
        return t.to_string();
    }
    format!("{}…", t.chars().take(max).collect::<String>())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SearchHitDto {
    kind: String,
    id: String,
    date: Option<String>,
    label: String,
    detail: String,
}

#[tauri::command]
fn search_global(state: State<'_, DbState>, query: String) -> Result<Vec<SearchHitDto>, String> {
    let q = query.trim();
    if q.len() < 2 {
        return Ok(Vec::new());
    }
    let pat = like_pattern(q);
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut out: Vec<SearchHitDto> = Vec::new();

    let mut j = conn
        .prepare("SELECT date, body FROM journal_entries WHERE body LIKE ?1 ORDER BY date DESC LIMIT 20")
        .map_err(|e| e.to_string())?;
    let jrows = j
        .query_map(params![pat], |r| {
            let date: String = r.get(0)?;
            let body: String = r.get(1)?;
            Ok(SearchHitDto {
                kind: "journal".to_string(),
                id: date.clone(),
                date: Some(date.clone()),
                label: format!("Journal · {}", date),
                detail: snippet_text(&body, 140),
            })
        })
        .map_err(|e| e.to_string())?;
    for row in jrows {
        out.push(row.map_err(|e| e.to_string())?);
    }

    let mut f = conn
        .prepare("SELECT id, name, calories FROM foods WHERE name LIKE ?1 ORDER BY name COLLATE NOCASE LIMIT 20")
        .map_err(|e| e.to_string())?;
    let frows = f
        .query_map(params![pat], |r| {
            let id: i64 = r.get(0)?;
            let name: String = r.get(1)?;
            let cal: f64 = r.get(2)?;
            Ok(SearchHitDto {
                kind: "food".to_string(),
                id: id.to_string(),
                date: None,
                label: name,
                detail: format!("{:.0} kcal (per serving)", cal),
            })
        })
        .map_err(|e| e.to_string())?;
    for row in frows {
        out.push(row.map_err(|e| e.to_string())?);
    }

    let mut w = conn
        .prepare(
            "SELECT id, date, title, notes FROM workouts WHERE title LIKE ?1 OR notes LIKE ?1 ORDER BY date DESC, id DESC LIMIT 20",
        )
        .map_err(|e| e.to_string())?;
    let wrows = w
        .query_map(params![pat], |r| {
            let id: i64 = r.get(0)?;
            let date: String = r.get(1)?;
            let title: String = r.get(2)?;
            let notes: String = r.get(3)?;
            let detail = if notes.is_empty() {
                format!("Day {}", date)
            } else {
                snippet_text(&notes, 120)
            };
            Ok(SearchHitDto {
                kind: "workout".to_string(),
                id: id.to_string(),
                date: Some(date),
                label: title,
                detail,
            })
        })
        .map_err(|e| e.to_string())?;
    for row in wrows {
        out.push(row.map_err(|e| e.to_string())?);
    }

    let mut ex = conn
        .prepare(
            r#"
            SELECT w.id, w.date, w.title, e.name
            FROM workout_exercises e
            JOIN workouts w ON w.id = e.workout_id
            WHERE e.name LIKE ?1
            ORDER BY w.date DESC, w.id DESC, e.sort_order ASC
            LIMIT 20
            "#,
        )
        .map_err(|e| e.to_string())?;
    let exrows = ex
        .query_map(params![pat], |r| {
            let wid: i64 = r.get(0)?;
            let date: String = r.get(1)?;
            let title: String = r.get(2)?;
            let ename: String = r.get(3)?;
            Ok(SearchHitDto {
                kind: "workoutExercise".to_string(),
                id: wid.to_string(),
                date: Some(date),
                label: format!("{} — {}", title, ename),
                detail: "Exercise in workout log".to_string(),
            })
        })
        .map_err(|e| e.to_string())?;
    for row in exrows {
        out.push(row.map_err(|e| e.to_string())?);
    }

    let mut tpl = conn
        .prepare(
            r#"
            SELECT id, name FROM workout_templates
            WHERE name LIKE ?1 OR notes LIKE ?1
            ORDER BY name COLLATE NOCASE
            LIMIT 15
            "#,
        )
        .map_err(|e| e.to_string())?;
    let tplrows = tpl
        .query_map(params![pat], |r| {
            let id: i64 = r.get(0)?;
            let name: String = r.get(1)?;
            Ok(SearchHitDto {
                kind: "template".to_string(),
                id: id.to_string(),
                date: None,
                label: name,
                detail: "Workout template".to_string(),
            })
        })
        .map_err(|e| e.to_string())?;
    for row in tplrows {
        out.push(row.map_err(|e| e.to_string())?);
    }

    Ok(out)
}

// --- Workout templates ---

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkoutTemplateExerciseDto {
    id: i64,
    sort_order: i64,
    name: String,
    sets: Option<i64>,
    reps: Option<i64>,
    weight_kg: Option<f64>,
    notes: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WorkoutTemplateDto {
    id: i64,
    name: String,
    notes: String,
    sort_order: i64,
    created_at: String,
    exercises: Vec<WorkoutTemplateExerciseDto>,
}

fn load_template_exercises(conn: &Connection, template_id: i64) -> Result<Vec<WorkoutTemplateExerciseDto>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, sort_order, name, sets, reps, weight_kg, notes FROM workout_template_exercises WHERE template_id = ?1 ORDER BY sort_order ASC, id ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![template_id], |r| {
            Ok(WorkoutTemplateExerciseDto {
                id: r.get(0)?,
                sort_order: r.get(1)?,
                name: r.get(2)?,
                sets: r.get(3)?,
                reps: r.get(4)?,
                weight_kg: r.get(5)?,
                notes: r.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

fn template_to_dto(conn: &Connection, id: i64) -> Result<WorkoutTemplateDto, String> {
    let row = conn
        .query_row(
            "SELECT id, name, notes, sort_order, created_at FROM workout_templates WHERE id = ?1",
            params![id],
            |r| {
                Ok((
                    r.get::<_, i64>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, i64>(3)?,
                    r.get::<_, String>(4)?,
                ))
            },
        )
        .map_err(|e| e.to_string())?;
    let exercises = load_template_exercises(conn, row.0)?;
    Ok(WorkoutTemplateDto {
        id: row.0,
        name: row.1,
        notes: row.2,
        sort_order: row.3,
        created_at: row.4,
        exercises,
    })
}

#[tauri::command]
fn workout_templates_list(state: State<'_, DbState>) -> Result<Vec<WorkoutTemplateDto>, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id FROM workout_templates ORDER BY sort_order ASC, id ASC")
        .map_err(|e| e.to_string())?;
    let ids = stmt
        .query_map([], |r| r.get::<_, i64>(0))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for id in ids {
        let id = id.map_err(|e| e.to_string())?;
        out.push(template_to_dto(&conn, id)?);
    }
    Ok(out)
}

#[tauri::command]
fn workout_template_create(state: State<'_, DbState>, name: String) -> Result<WorkoutTemplateDto, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Template name cannot be empty".to_string());
    }
    let created = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string();
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let max_order: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM workout_templates",
            [],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO workout_templates (name, notes, sort_order, created_at) VALUES (?1, '', ?2, ?3)",
        params![name, max_order, created],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    template_to_dto(&conn, id)
}

#[tauri::command]
fn workout_template_delete(state: State<'_, DbState>, template_id: i64) -> Result<(), String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM workout_templates WHERE id = ?1", params![template_id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn workout_template_update(
    state: State<'_, DbState>,
    template_id: i64,
    name: String,
    notes: String,
    exercises: Vec<ExerciseIn>,
) -> Result<WorkoutTemplateDto, String> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return Err("Template name cannot be empty".to_string());
    }
    let notes = notes.trim().to_string();
    {
        let mut conn = state.0.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "UPDATE workout_templates SET name = ?1, notes = ?2 WHERE id = ?3",
            params![name, notes, template_id],
        )
        .map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM workout_template_exercises WHERE template_id = ?1",
            params![template_id],
        )
        .map_err(|e| e.to_string())?;
        for (i, ex) in exercises.iter().enumerate() {
            let ename = ex.name.trim();
            if ename.is_empty() {
                continue;
            }
            tx.execute(
                r#"INSERT INTO workout_template_exercises (template_id, sort_order, name, sets, reps, weight_kg, notes)
                   VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"#,
                params![
                    template_id,
                    i as i64,
                    ename,
                    ex.sets,
                    ex.reps,
                    ex.weight_kg,
                    ex.notes.trim(),
                ],
            )
            .map_err(|e| e.to_string())?;
        }
        tx.commit().map_err(|e| e.to_string())?;
    }
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    template_to_dto(&conn, template_id)
}

#[tauri::command]
fn workout_apply_template(
    state: State<'_, DbState>,
    date: String,
    template_id: i64,
) -> Result<WorkoutDto, String> {
    validate_date(&date)?;
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let tpl = template_to_dto(&conn, template_id)?;
    drop(conn);
    let title = tpl.name.clone();
    let notes = tpl.notes.clone();
    let exercises: Vec<ExerciseIn> = tpl
        .exercises
        .iter()
        .map(|e| ExerciseIn {
            name: e.name.clone(),
            sets: e.sets,
            reps: e.reps,
            weight_kg: e.weight_kg,
            notes: e.notes.clone(),
        })
        .collect();
    let created = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string();
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO workouts (date, title, duration_min, notes, created_at) VALUES (?1, ?2, NULL, ?3, ?4)",
        params![date, title, notes, created],
    )
    .map_err(|e| e.to_string())?;
    let workout_id = conn.last_insert_rowid();
    drop(conn);
    for (i, ex) in exercises.iter().enumerate() {
        let ename = ex.name.trim();
        if ename.is_empty() {
            continue;
        }
        let conn = state.0.lock().map_err(|e| e.to_string())?;
        conn.execute(
            r#"INSERT INTO workout_exercises (workout_id, sort_order, name, sets, reps, weight_kg, notes)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"#,
            params![
                workout_id,
                i as i64,
                ename,
                ex.sets,
                ex.reps,
                ex.weight_kg,
                ex.notes.trim(),
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    workout_to_dto(&conn, workout_id)
}

// --- Backup / export ---

#[derive(Serialize)]
struct ExportPayload {
    version: u32,
    exported_at: String,
    journal_entries: Vec<(String, String, String)>,
    habits: Vec<(i64, String, i64, String)>,
    habit_completions: Vec<(i64, String, i64)>,
    foods: Vec<(i64, String, f64, f64, f64, f64, String)>,
    meal_items: Vec<(i64, String, String, i64, f64, String)>,
    workouts: Vec<(i64, String, String, Option<i64>, String, String)>,
    workout_exercises: Vec<(i64, i64, i64, String, Option<i64>, Option<i64>, Option<f64>, String)>,
    app_settings: Vec<(String, String)>,
    workout_templates: Vec<(i64, String, String, i64, String)>,
    workout_template_exercises: Vec<(i64, i64, i64, String, Option<i64>, Option<i64>, Option<f64>, String)>,
    quick_macro_logs: Vec<(i64, String, String, f64, f64, f64, f64, String)>,
}

#[tauri::command]
fn export_json(state: State<'_, DbState>) -> Result<String, String> {
    let conn = state.0.lock().map_err(|e| e.to_string())?;
    let journal_entries: Vec<(String, String, String)> = conn
        .prepare("SELECT date, body, updated_at FROM journal_entries")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let habits: Vec<(i64, String, i64, String)> = conn
        .prepare("SELECT id, title, sort_order, created_at FROM habits")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let habit_completions: Vec<(i64, String, i64)> = conn
        .prepare("SELECT habit_id, date, completed FROM habit_completions")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let foods: Vec<(i64, String, f64, f64, f64, f64, String)> = conn
        .prepare("SELECT id, name, calories, protein_g, carbs_g, fat_g, created_at FROM foods")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let meal_items: Vec<(i64, String, String, i64, f64, String)> = conn
        .prepare("SELECT id, date, meal_label, food_id, servings, note FROM meal_items")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let workouts: Vec<(i64, String, String, Option<i64>, String, String)> = conn
        .prepare("SELECT id, date, title, duration_min, notes, created_at FROM workouts")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let workout_exercises: Vec<(i64, i64, i64, String, Option<i64>, Option<i64>, Option<f64>, String)> = conn
        .prepare(
            "SELECT id, workout_id, sort_order, name, sets, reps, weight_kg, notes FROM workout_exercises",
        )
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let app_settings: Vec<(String, String)> = conn
        .prepare("SELECT key, value FROM app_settings")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let workout_templates: Vec<(i64, String, String, i64, String)> = conn
        .prepare("SELECT id, name, notes, sort_order, created_at FROM workout_templates")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let workout_template_exercises: Vec<(i64, i64, i64, String, Option<i64>, Option<i64>, Option<f64>, String)> =
        conn.prepare(
            "SELECT id, template_id, sort_order, name, sets, reps, weight_kg, notes FROM workout_template_exercises",
        )
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let quick_macro_logs: Vec<(i64, String, String, f64, f64, f64, f64, String)> = conn
        .prepare("SELECT id, date, label, calories, protein_g, carbs_g, fat_g, created_at FROM quick_macro_logs")
        .map_err(|e| e.to_string())?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let payload = ExportPayload {
        version: 2,
        exported_at: chrono::Local::now().format("%Y-%m-%dT%H:%M:%S%.3f%:z").to_string(),
        journal_entries,
        habits,
        habit_completions,
        foods,
        meal_items,
        workouts,
        workout_exercises,
        app_settings,
        workout_templates,
        workout_template_exercises,
        quick_macro_logs,
    };
    serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())
}

#[derive(Deserialize)]
struct ImportPayload {
    version: u32,
    #[allow(dead_code)]
    exported_at: Option<String>,
    journal_entries: Vec<(String, String, String)>,
    habits: Vec<(i64, String, i64, String)>,
    habit_completions: Vec<(i64, String, i64)>,
    foods: Vec<(i64, String, f64, f64, f64, f64, String)>,
    meal_items: Vec<(i64, String, String, i64, f64, String)>,
    workouts: Vec<(i64, String, String, Option<i64>, String, String)>,
    workout_exercises: Vec<(i64, i64, i64, String, Option<i64>, Option<i64>, Option<f64>, String)>,
    app_settings: Vec<(String, String)>,
    workout_templates: Vec<(i64, String, String, i64, String)>,
    workout_template_exercises: Vec<(i64, i64, i64, String, Option<i64>, Option<i64>, Option<f64>, String)>,
    #[serde(default)]
    quick_macro_logs: Vec<(i64, String, String, f64, f64, f64, f64, String)>,
}

fn sync_autoincrement(conn: &Connection) -> Result<(), String> {
    const TABLES: &[&str] = &[
        "habits",
        "foods",
        "meal_items",
        "workouts",
        "workout_exercises",
        "workout_templates",
        "workout_template_exercises",
        "quick_macro_logs",
    ];
    for table in TABLES {
        let max: i64 = conn
            .query_row(
                &format!("SELECT COALESCE(MAX(id), 0) FROM {}", table),
                [],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO sqlite_sequence (name, seq) VALUES (?1, ?2)
             ON CONFLICT(name) DO UPDATE SET seq = excluded.seq",
            params![table, max],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn import_json(state: State<'_, DbState>, json: String) -> Result<(), String> {
    let p: ImportPayload = serde_json::from_str(&json).map_err(|e| format!("Invalid backup JSON: {}", e))?;
    if p.version != 1 && p.version != 2 {
        return Err(format!("Unsupported export version {}", p.version));
    }
    let mut conn = state.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute_batch(
        r#"
        DELETE FROM workout_template_exercises;
        DELETE FROM workout_templates;
        DELETE FROM workout_exercises;
        DELETE FROM workouts;
        DELETE FROM meal_items;
        DELETE FROM foods;
        DELETE FROM habit_completions;
        DELETE FROM habits;
        DELETE FROM journal_entries;
        DELETE FROM quick_macro_logs;
        DELETE FROM app_settings;
        "#,
    )
    .map_err(|e| e.to_string())?;
    for (date, body, updated_at) in p.journal_entries {
        tx.execute(
            "INSERT INTO journal_entries (date, body, updated_at) VALUES (?1, ?2, ?3)",
            params![date, body, updated_at],
        )
        .map_err(|e| e.to_string())?;
    }
    for (id, title, sort_order, created_at) in p.habits {
        tx.execute(
            "INSERT INTO habits (id, title, sort_order, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![id, title, sort_order, created_at],
        )
        .map_err(|e| e.to_string())?;
    }
    for (habit_id, date, completed) in p.habit_completions {
        tx.execute(
            "INSERT INTO habit_completions (habit_id, date, completed) VALUES (?1, ?2, ?3)",
            params![habit_id, date, completed],
        )
        .map_err(|e| e.to_string())?;
    }
    for (id, name, cal, prot, carb, fat, created_at) in p.foods {
        tx.execute(
            "INSERT INTO foods (id, name, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, name, cal, prot, carb, fat, created_at],
        )
        .map_err(|e| e.to_string())?;
    }
    for (id, date, meal_label, food_id, servings, note) in p.meal_items {
        tx.execute(
            "INSERT INTO meal_items (id, date, meal_label, food_id, servings, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, date, meal_label, food_id, servings, note],
        )
        .map_err(|e| e.to_string())?;
    }
    for (id, date, title, duration_min, notes, created_at) in p.workouts {
        tx.execute(
            "INSERT INTO workouts (id, date, title, duration_min, notes, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, date, title, duration_min, notes, created_at],
        )
        .map_err(|e| e.to_string())?;
    }
    for (id, workout_id, sort_order, name, sets, reps, weight_kg, notes) in p.workout_exercises {
        tx.execute(
            r#"INSERT INTO workout_exercises (id, workout_id, sort_order, name, sets, reps, weight_kg, notes)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)"#,
            params![id, workout_id, sort_order, name, sets, reps, weight_kg, notes],
        )
        .map_err(|e| e.to_string())?;
    }
    for (key, value) in p.app_settings {
        tx.execute(
            "INSERT INTO app_settings (key, value) VALUES (?1, ?2)",
            params![key, value],
        )
        .map_err(|e| e.to_string())?;
    }
    for (id, name, notes, sort_order, created_at) in p.workout_templates {
        tx.execute(
            "INSERT INTO workout_templates (id, name, notes, sort_order, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, name, notes, sort_order, created_at],
        )
        .map_err(|e| e.to_string())?;
    }
    for (id, template_id, sort_order, name, sets, reps, weight_kg, notes) in p.workout_template_exercises {
        tx.execute(
            r#"INSERT INTO workout_template_exercises (id, template_id, sort_order, name, sets, reps, weight_kg, notes)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)"#,
            params![id, template_id, sort_order, name, sets, reps, weight_kg, notes],
        )
        .map_err(|e| e.to_string())?;
    }
    for (id, date, label, cal, prot, carb, fat, created_at) in p.quick_macro_logs {
        tx.execute(
            "INSERT INTO quick_macro_logs (id, date, label, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, date, label, cal, prot, carb, fat, created_at],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.execute(
        "INSERT INTO sqlite_sequence (name, seq) SELECT 'quick_macro_logs', COALESCE(MAX(id),0) FROM quick_macro_logs",
        [],
    )
    .ok();
    tx.commit().map_err(|e| e.to_string())?;
    sync_autoincrement(&conn)?;
    Ok(())
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(p, contents).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_sqlite(app: AppHandle, dest_path: String) -> Result<(), String> {
    let src_path = db_path(&app)?;
    let dest = PathBuf::from(dest_path);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let src = Connection::open_with_flags(
        &src_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    )
    .map_err(|e| e.to_string())?;
    let mut dst = Connection::open(&dest).map_err(|e| e.to_string())?;
    {
        let backup = Backup::new(&src, &mut dst).map_err(|e| e.to_string())?;
        backup
            .run_to_completion(100, std::time::Duration::from_millis(250), None)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn restore_sqlite(app: AppHandle, state: State<'_, DbState>, src_path: String) -> Result<(), String> {
    let dest_path = db_path(&app)?;
    let src = Path::new(&src_path);
    if !src.is_file() {
        return Err("Backup file not found".to_string());
    }
    {
        let mut guard = state.0.lock().map_err(|e| e.to_string())?;
        let _old = std::mem::replace(
            &mut *guard,
            Connection::open_in_memory().map_err(|e| e.to_string())?,
        );
    }
    fs::copy(src, &dest_path).map_err(|e| e.to_string())?;
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    *guard = Connection::open(&dest_path).map_err(|e| e.to_string())?;
    migrate(&*guard).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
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
            foods_list,
            food_create,
            meal_add_item,
            meal_delete_item,
            nutrition_day,
            macro_targets_get,
            macro_targets_set,
            workouts_list_day,
            workout_create,
            workout_update,
            workout_delete,
            main_widget_order_get,
            main_widget_order_set,
            search_global,
            workout_templates_list,
            workout_template_create,
            workout_template_delete,
            workout_template_update,
            workout_apply_template,
            export_json,
            import_json,
            backup_sqlite,
            restore_sqlite,
            write_text_file,
            read_text_file,
            ui_theme_get,
            ui_theme_set,
            food_lookup_barcode,
            quick_macro_add,
            quick_macro_delete,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
