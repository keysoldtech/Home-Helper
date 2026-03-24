import type {
  BarcodeLookup,
  DayNutrition,
  ExerciseInput,
  Food,
  Habit,
  JournalEntry,
  MacroTargets,
  MainWidgetId,
  MealItem,
  QuickMacroLog,
  SearchHit,
  UiTheme,
  Workout,
  WorkoutExercise,
  WorkoutTemplate,
} from "./api-types";
import { getDb, persist, replaceDbFromBuffer, runExclusive } from "./pwa/db";
import type { Database } from "sql.js";

const KEY_MACRO_TARGETS = "macro_targets";
const KEY_MAIN_WIDGET_ORDER = "main_widget_order";
const KEY_UI_THEME = "ui_theme";

function validateDate(s: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error("Invalid date (use YYYY-MM-DD)");
  const d = new Date(s + "T12:00:00");
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date (use YYYY-MM-DD)");
}

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function rowFood(r: Record<string, unknown>): Food {
  return {
    id: Number(r.id),
    name: String(r.name),
    calories: Number(r.calories),
    proteinG: Number(r.protein_g ?? r.proteinG),
    carbsG: Number(r.carbs_g ?? r.carbsG),
    fatG: Number(r.fat_g ?? r.fatG),
  };
}

function parseMacroTargetsJson(s: string): MacroTargets {
  const v = JSON.parse(s) as Record<string, number>;
  return {
    calories: v.calories,
    proteinG: v.protein_g ?? v.proteinG,
    carbsG: v.carbs_g ?? v.carbsG,
    fatG: v.fat_g ?? v.fatG,
  };
}

function macroTargetsFromDb(db: Database): MacroTargets {
  const stmt = db.prepare("SELECT value FROM app_settings WHERE key = ?");
  stmt.bind([KEY_MACRO_TARGETS]);
  if (!stmt.step()) {
    stmt.free();
    return parseMacroTargetsJson(`{"calories":2000,"protein_g":150,"carbs_g":200,"fat_g":65}`);
  }
  const raw = String(stmt.getAsObject().value);
  stmt.free();
  return parseMacroTargetsJson(raw);
}

function normalizeTheme(t: UiTheme): UiTheme {
  const appearance =
    t.appearance === "light" || t.appearance === "dark" || t.appearance === "system"
      ? t.appearance
      : "system";
  const accentId =
    t.accentId === "forest" ||
    t.accentId === "ocean" ||
    t.accentId === "plum" ||
    t.accentId === "amber" ||
    t.accentId === "slate"
      ? t.accentId
      : "forest";
  return { appearance, accentId };
}

const MAIN_WIDGET_IDS: MainWidgetId[] = ["journal", "nutrition", "training"];

function normalizeWidgetOrder(ids: string[]): MainWidgetId[] {
  const seen = new Set<string>();
  const out: MainWidgetId[] = [];
  for (const id of ids) {
    const t = id.trim() as MainWidgetId;
    if (MAIN_WIDGET_IDS.includes(t) && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  for (const w of MAIN_WIDGET_IDS) {
    if (!seen.has(w)) out.push(w);
  }
  return out;
}

function likePattern(q: string): string {
  const safe = q.replace(/[%_]/g, "");
  return `%${safe}%`;
}

function snippetText(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max)}…`;
}

function lastInsertRowid(db: Database): number {
  const r = db.exec("SELECT last_insert_rowid() AS id");
  return Number(r[0]?.values[0]?.[0]);
}

let _dbSync: Database | null = null;
async function ensureDb(): Promise<Database> {
  const d = await getDb();
  _dbSync = d;
  return d;
}
function getDbSync(): Database {
  if (!_dbSync) throw new Error("Database not ready");
  return _dbSync;
}

export async function getToday(): Promise<string> {
  return todayIso();
}

export async function journalGet(date: string): Promise<JournalEntry | null> {
  validateDate(date);
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const stmt = db.prepare(
      "SELECT date, body, updated_at FROM journal_entries WHERE date = ?",
    );
    stmt.bind([date]);
    if (!stmt.step()) {
      stmt.free();
      return null;
    }
    const o = stmt.getAsObject();
    stmt.free();
    return {
      date: String(o.date),
      body: String(o.body),
      updatedAt: String(o.updated_at),
    };
  });
}

export async function journalSave(date: string, body: string): Promise<JournalEntry> {
  validateDate(date);
  const updated = new Date().toISOString();
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run(
      `INSERT INTO journal_entries (date, body, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
      [date, body, updated],
    );
    await persist(db);
    return { date, body, updatedAt: updated };
  });
}

export async function habitsList(date: string): Promise<Habit[]> {
  validateDate(date);
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const stmt = db.prepare(
      `SELECT h.id, h.title, h.sort_order, COALESCE(c.completed, 0) AS completed
       FROM habits h
       LEFT JOIN habit_completions c ON c.habit_id = h.id AND c.date = ?
       ORDER BY h.sort_order ASC, h.id ASC`,
    );
    stmt.bind([date]);
    const out: Habit[] = [];
    while (stmt.step()) {
      const o = stmt.getAsObject();
      out.push({
        id: Number(o.id),
        title: String(o.title),
        sortOrder: Number(o.sort_order),
        completed: Number(o.completed) !== 0,
      });
    }
    stmt.free();
    return out;
  });
}

export async function habitCreate(title: string): Promise<number> {
  const t = title.trim();
  if (!t) throw new Error("Title cannot be empty");
  const created = new Date().toISOString();
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const maxOrder = db.exec("SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM habits");
    const ord = Number(maxOrder[0]?.values[0]?.[0] ?? 0);
    db.run("INSERT INTO habits (title, sort_order, created_at) VALUES (?, ?, ?)", [
      t,
      ord,
      created,
    ]);
    const id = lastInsertRowid(db);
    await persist(db);
    return id;
  });
}

export async function habitReorder(orderedIds: number[]): Promise<void> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("BEGIN");
    try {
      orderedIds.forEach((id, i) => {
        db.run("UPDATE habits SET sort_order = ? WHERE id = ?", [i, id]);
      });
      db.run("COMMIT");
    } catch {
      db.run("ROLLBACK");
      throw new Error("Reorder failed");
    }
    await persist(db);
  });
}

export async function habitToggle(
  habitId: number,
  date: string,
  completed: boolean,
): Promise<void> {
  validateDate(date);
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run(
      `INSERT INTO habit_completions (habit_id, date, completed) VALUES (?, ?, ?)
       ON CONFLICT(habit_id, date) DO UPDATE SET completed = excluded.completed`,
      [habitId, date, completed ? 1 : 0],
    );
    await persist(db);
  });
}

export async function habitDelete(habitId: number): Promise<void> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("DELETE FROM habits WHERE id = ?", [habitId]);
    await persist(db);
  });
}

export async function foodsList(search?: string): Promise<Food[]> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const q = search?.trim() ?? "";
    if (q) {
      const stmt = db.prepare(
        `SELECT id, name, calories, protein_g, carbs_g, fat_g FROM foods
         WHERE name LIKE '%' || ? || '%' ORDER BY name COLLATE NOCASE LIMIT 120`,
      );
      stmt.bind([q]);
      const out: Food[] = [];
      while (stmt.step()) out.push(rowFood(stmt.getAsObject()));
      stmt.free();
      return out;
    }
    const stmt = db.prepare(
      "SELECT id, name, calories, protein_g, carbs_g, fat_g FROM foods ORDER BY id DESC LIMIT 80",
    );
    const out: Food[] = [];
    while (stmt.step()) out.push(rowFood(stmt.getAsObject()));
    stmt.free();
    return out;
  });
}

export async function foodCreate(
  name: string,
  calories: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
): Promise<Food> {
  const n = name.trim();
  if (!n) throw new Error("Food name cannot be empty");
  if (calories < 0 || proteinG < 0 || carbsG < 0 || fatG < 0) {
    throw new Error("Macros cannot be negative");
  }
  const created = new Date().toISOString();
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run(
      "INSERT INTO foods (name, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [n, calories, proteinG, carbsG, fatG, created],
    );
    const id = lastInsertRowid(db);
    await persist(db);
    return { id, name: n, calories, proteinG, carbsG, fatG };
  });
}

export async function mealAddItem(
  date: string,
  mealLabel: string,
  foodId: number,
  servings: number,
  note: string,
): Promise<MealItem> {
  validateDate(date);
  if (!(servings > 0) || !Number.isFinite(servings)) {
    throw new Error("Servings must be a positive number");
  }
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const stmt = db.prepare(
      "SELECT id, name, calories, protein_g, carbs_g, fat_g FROM foods WHERE id = ?",
    );
    stmt.bind([foodId]);
    if (!stmt.step()) {
      stmt.free();
      throw new Error("Food not found");
    }
    const food = rowFood(stmt.getAsObject());
    stmt.free();
    const ml = mealLabel.trim();
    const nt = note.trim();
    db.run(
      "INSERT INTO meal_items (date, meal_label, food_id, servings, note) VALUES (?, ?, ?, ?, ?)",
      [date, ml, foodId, servings, nt],
    );
    const id = lastInsertRowid(db);
    await persist(db);
    return { id, date, mealLabel: ml, servings, note: nt, food };
  });
}

export async function mealDeleteItem(mealItemId: number): Promise<void> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("DELETE FROM meal_items WHERE id = ?", [mealItemId]);
    await persist(db);
  });
}

export async function nutritionDay(date: string): Promise<DayNutrition> {
  validateDate(date);
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const targets = macroTargetsFromDb(db);
    const mealStmt = db.prepare(
      `SELECT
        COALESCE(SUM(mi.servings * f.calories), 0) AS m_cal,
        COALESCE(SUM(mi.servings * f.protein_g), 0) AS m_p,
        COALESCE(SUM(mi.servings * f.carbs_g), 0) AS m_c,
        COALESCE(SUM(mi.servings * f.fat_g), 0) AS m_f
      FROM meal_items mi JOIN foods f ON f.id = mi.food_id WHERE mi.date = ?`,
    );
    mealStmt.bind([date]);
    mealStmt.step();
    const mt = mealStmt.getAsObject();
    mealStmt.free();
    const qStmt = db.prepare(
      `SELECT
        COALESCE(SUM(calories), 0) AS q_cal,
        COALESCE(SUM(protein_g), 0) AS q_p,
        COALESCE(SUM(carbs_g), 0) AS q_c,
        COALESCE(SUM(fat_g), 0) AS q_f
       FROM quick_macro_logs WHERE date = ?`,
    );
    qStmt.bind([date]);
    qStmt.step();
    const qt = qStmt.getAsObject();
    qStmt.free();
    const totals: MacroTargets = {
      calories: Number(mt.m_cal) + Number(qt.q_cal),
      proteinG: Number(mt.m_p) + Number(qt.q_p),
      carbsG: Number(mt.m_c) + Number(qt.q_c),
      fatG: Number(mt.m_f) + Number(qt.q_f),
    };
    const items: MealItem[] = [];
    const ist = db.prepare(
      `SELECT mi.id, mi.date, mi.meal_label, mi.servings, mi.note,
              f.id AS fid, f.name, f.calories, f.protein_g, f.carbs_g, f.fat_g
       FROM meal_items mi JOIN foods f ON f.id = mi.food_id WHERE mi.date = ? ORDER BY mi.id ASC`,
    );
    ist.bind([date]);
    while (ist.step()) {
      const o = ist.getAsObject();
      items.push({
        id: Number(o.id),
        date: String(o.date),
        mealLabel: String(o.meal_label),
        servings: Number(o.servings),
        note: String(o.note),
        food: {
          id: Number(o.fid),
          name: String(o.name),
          calories: Number(o.calories),
          proteinG: Number(o.protein_g),
          carbsG: Number(o.carbs_g),
          fatG: Number(o.fat_g),
        },
      });
    }
    ist.free();
    const quickLogs: QuickMacroLog[] = [];
    const qst = db.prepare(
      "SELECT id, label, calories, protein_g, carbs_g, fat_g FROM quick_macro_logs WHERE date = ? ORDER BY id ASC",
    );
    qst.bind([date]);
    while (qst.step()) {
      const o = qst.getAsObject();
      quickLogs.push({
        id: Number(o.id),
        label: String(o.label),
        calories: Number(o.calories),
        proteinG: Number(o.protein_g),
        carbsG: Number(o.carbs_g),
        fatG: Number(o.fat_g),
      });
    }
    qst.free();
    return { totals, targets, items, quickLogs };
  });
}

export async function macroTargetsGet(): Promise<MacroTargets> {
  return runExclusive(async () => {
    await ensureDb();
    return macroTargetsFromDb(getDbSync());
  });
}

export async function macroTargetsSet(targets: MacroTargets): Promise<MacroTargets> {
  if (
    targets.calories < 0 ||
    targets.proteinG < 0 ||
    targets.carbsG < 0 ||
    targets.fatG < 0
  ) {
    throw new Error("Targets cannot be negative");
  }
  const json = JSON.stringify({
    calories: targets.calories,
    protein_g: targets.proteinG,
    carbs_g: targets.carbsG,
    fat_g: targets.fatG,
  });
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run(
      "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [KEY_MACRO_TARGETS, json],
    );
    await persist(db);
    return targets;
  });
}

function loadWorkoutExercises(db: Database, workoutId: number): WorkoutExercise[] {
  const stmt = db.prepare(
    "SELECT id, sort_order, name, sets, reps, weight_kg, notes FROM workout_exercises WHERE workout_id = ? ORDER BY sort_order ASC, id ASC",
  );
  stmt.bind([workoutId]);
  const out: WorkoutExercise[] = [];
  while (stmt.step()) {
    const o = stmt.getAsObject();
    out.push({
      id: Number(o.id),
      sortOrder: Number(o.sort_order),
      name: String(o.name),
      sets: o.sets == null ? null : Number(o.sets),
      reps: o.reps == null ? null : Number(o.reps),
      weightKg: o.weight_kg == null ? null : Number(o.weight_kg),
      notes: String(o.notes),
    });
  }
  stmt.free();
  return out;
}

function workoutToDto(db: Database, id: number): Workout {
  const stmt = db.prepare(
    "SELECT date, title, duration_min, notes, created_at FROM workouts WHERE id = ?",
  );
  stmt.bind([id]);
  if (!stmt.step()) {
    stmt.free();
    throw new Error("Workout not found");
  }
  const o = stmt.getAsObject();
  stmt.free();
  return {
    id,
    date: String(o.date),
    title: String(o.title),
    durationMin: o.duration_min == null ? null : Number(o.duration_min),
    notes: String(o.notes),
    createdAt: String(o.created_at),
    exercises: loadWorkoutExercises(db, id),
  };
}

export async function workoutsListDay(date: string): Promise<Workout[]> {
  validateDate(date);
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const stmt = db.prepare("SELECT id FROM workouts WHERE date = ? ORDER BY id ASC");
    stmt.bind([date]);
    const ids: number[] = [];
    while (stmt.step()) ids.push(Number(stmt.getAsObject().id));
    stmt.free();
    return ids.map((id) => workoutToDto(db, id));
  });
}

export async function workoutCreate(
  date: string,
  title: string,
  durationMin: number | null,
  notes: string,
): Promise<Workout> {
  validateDate(date);
  const t = title.trim();
  if (!t) throw new Error("Workout title cannot be empty");
  const n = notes.trim();
  const created = new Date().toISOString();
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run(
      "INSERT INTO workouts (date, title, duration_min, notes, created_at) VALUES (?, ?, ?, ?, ?)",
      [date, t, durationMin, n, created],
    );
    const id = lastInsertRowid(db);
    await persist(db);
    return workoutToDto(db, id);
  });
}

export async function workoutDelete(workoutId: number): Promise<void> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("DELETE FROM workouts WHERE id = ?", [workoutId]);
    await persist(db);
  });
}

export async function workoutUpdate(
  workoutId: number,
  title: string,
  durationMin: number | null,
  notes: string,
  exercises: ExerciseInput[],
): Promise<Workout> {
  const t = title.trim();
  if (!t) throw new Error("Workout title cannot be empty");
  const n = notes.trim();
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("BEGIN");
    try {
      db.run("UPDATE workouts SET title = ?, duration_min = ?, notes = ? WHERE id = ?", [
        t,
        durationMin,
        n,
        workoutId,
      ]);
      db.run("DELETE FROM workout_exercises WHERE workout_id = ?", [workoutId]);
      exercises.forEach((ex, i) => {
        const name = ex.name.trim();
        if (!name) return;
        db.run(
          `INSERT INTO workout_exercises (workout_id, sort_order, name, sets, reps, weight_kg, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            workoutId,
            i,
            name,
            ex.sets ?? null,
            ex.reps ?? null,
            ex.weightKg ?? null,
            (ex.notes ?? "").trim(),
          ],
        );
      });
      db.run("COMMIT");
    } catch {
      db.run("ROLLBACK");
      throw new Error("Update failed");
    }
    await persist(db);
    return workoutToDto(db, workoutId);
  });
}

export async function mainWidgetOrderGet(): Promise<MainWidgetId[]> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const stmt = db.prepare("SELECT value FROM app_settings WHERE key = ?");
    stmt.bind([KEY_MAIN_WIDGET_ORDER]);
    let raw = `["journal","nutrition","training"]`;
    if (stmt.step()) raw = String(stmt.getAsObject().value);
    stmt.free();
    let parsed: string[] = [];
    try {
      parsed = JSON.parse(raw) as string[];
    } catch {
      parsed = ["journal", "nutrition", "training"];
    }
    return normalizeWidgetOrder(parsed);
  });
}

export async function mainWidgetOrderSet(order: MainWidgetId[]): Promise<MainWidgetId[]> {
  const normalized = normalizeWidgetOrder(order as unknown as string[]);
  if (normalized.length !== MAIN_WIDGET_IDS.length) throw new Error("Invalid widget order");
  const json = JSON.stringify(normalized);
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run(
      "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [KEY_MAIN_WIDGET_ORDER, json],
    );
    await persist(db);
    return normalized;
  });
}

export async function searchGlobal(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const pat = likePattern(q);
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const out: SearchHit[] = [];

    const j = db.prepare(
      "SELECT date, body FROM journal_entries WHERE body LIKE ? ORDER BY date DESC LIMIT 20",
    );
    j.bind([pat]);
    while (j.step()) {
      const o = j.getAsObject();
      const date = String(o.date);
      const body = String(o.body);
      out.push({
        kind: "journal",
        id: date,
        date,
        label: `Journal · ${date}`,
        detail: snippetText(body, 140),
      });
    }
    j.free();

    const f = db.prepare(
      "SELECT id, name, calories FROM foods WHERE name LIKE ? ORDER BY name COLLATE NOCASE LIMIT 20",
    );
    f.bind([pat]);
    while (f.step()) {
      const o = f.getAsObject();
      out.push({
        kind: "food",
        id: String(o.id),
        date: null,
        label: String(o.name),
        detail: `${Math.round(Number(o.calories))} kcal (per serving)`,
      });
    }
    f.free();

    const w = db.prepare(
      "SELECT id, date, title, notes FROM workouts WHERE title LIKE ? OR notes LIKE ? ORDER BY date DESC, id DESC LIMIT 20",
    );
    w.bind([pat, pat]);
    while (w.step()) {
      const o = w.getAsObject();
      const notes = String(o.notes);
      out.push({
        kind: "workout",
        id: String(o.id),
        date: String(o.date),
        label: String(o.title),
        detail: notes === "" ? `Day ${o.date}` : snippetText(notes, 120),
      });
    }
    w.free();

    const ex = db.prepare(
      `SELECT w.id, w.date, w.title, e.name FROM workout_exercises e
       JOIN workouts w ON w.id = e.workout_id WHERE e.name LIKE ?
       ORDER BY w.date DESC, w.id DESC, e.sort_order ASC LIMIT 20`,
    );
    ex.bind([pat]);
    while (ex.step()) {
      const o = ex.getAsObject();
      out.push({
        kind: "workoutExercise",
        id: String(o.id),
        date: String(o.date),
        label: `${o.title} — ${o.name}`,
        detail: "Exercise in workout log",
      });
    }
    ex.free();

    const tpl = db.prepare(
      `SELECT id, name FROM workout_templates WHERE name LIKE ? OR notes LIKE ? ORDER BY name COLLATE NOCASE LIMIT 15`,
    );
    tpl.bind([pat, pat]);
    while (tpl.step()) {
      const o = tpl.getAsObject();
      out.push({
        kind: "template",
        id: String(o.id),
        date: null,
        label: String(o.name),
        detail: "Workout template",
      });
    }
    tpl.free();

    return out;
  });
}

function loadTemplateExercises(db: Database, templateId: number): WorkoutExercise[] {
  const stmt = db.prepare(
    "SELECT id, sort_order, name, sets, reps, weight_kg, notes FROM workout_template_exercises WHERE template_id = ? ORDER BY sort_order ASC, id ASC",
  );
  stmt.bind([templateId]);
  const out: WorkoutExercise[] = [];
  while (stmt.step()) {
    const o = stmt.getAsObject();
    out.push({
      id: Number(o.id),
      sortOrder: Number(o.sort_order),
      name: String(o.name),
      sets: o.sets == null ? null : Number(o.sets),
      reps: o.reps == null ? null : Number(o.reps),
      weightKg: o.weight_kg == null ? null : Number(o.weight_kg),
      notes: String(o.notes),
    });
  }
  stmt.free();
  return out;
}

function templateToDto(db: Database, id: number): WorkoutTemplate {
  const stmt = db.prepare(
    "SELECT id, name, notes, sort_order, created_at FROM workout_templates WHERE id = ?",
  );
  stmt.bind([id]);
  if (!stmt.step()) {
    stmt.free();
    throw new Error("Template not found");
  }
  const o = stmt.getAsObject();
  stmt.free();
  return {
    id: Number(o.id),
    name: String(o.name),
    notes: String(o.notes),
    sortOrder: Number(o.sort_order),
    createdAt: String(o.created_at),
    exercises: loadTemplateExercises(db, id),
  };
}

export async function workoutTemplatesList(): Promise<WorkoutTemplate[]> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const stmt = db.prepare("SELECT id FROM workout_templates ORDER BY sort_order ASC, id ASC");
    const ids: number[] = [];
    while (stmt.step()) ids.push(Number(stmt.getAsObject().id));
    stmt.free();
    return ids.map((id) => templateToDto(db, id));
  });
}

export async function workoutTemplateCreate(name: string): Promise<WorkoutTemplate> {
  const n = name.trim();
  if (!n) throw new Error("Template name cannot be empty");
  const created = new Date().toISOString();
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const maxOrder = db.exec(
      "SELECT COALESCE(MAX(sort_order), -1) + 1 AS n FROM workout_templates",
    );
    const ord = Number(maxOrder[0]?.values[0]?.[0] ?? 0);
    db.run(
      "INSERT INTO workout_templates (name, notes, sort_order, created_at) VALUES (?, '', ?, ?)",
      [n, ord, created],
    );
    const id = lastInsertRowid(db);
    await persist(db);
    return templateToDto(db, id);
  });
}

export async function workoutTemplateDelete(templateId: number): Promise<void> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("DELETE FROM workout_templates WHERE id = ?", [templateId]);
    await persist(db);
  });
}

export async function workoutTemplateUpdate(
  templateId: number,
  name: string,
  notes: string,
  exercises: ExerciseInput[],
): Promise<WorkoutTemplate> {
  const n = name.trim();
  if (!n) throw new Error("Template name cannot be empty");
  const nt = notes.trim();
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("BEGIN");
    try {
      db.run("UPDATE workout_templates SET name = ?, notes = ? WHERE id = ?", [n, nt, templateId]);
      db.run("DELETE FROM workout_template_exercises WHERE template_id = ?", [templateId]);
      exercises.forEach((ex, i) => {
        const ename = ex.name.trim();
        if (!ename) return;
        db.run(
          `INSERT INTO workout_template_exercises (template_id, sort_order, name, sets, reps, weight_kg, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            templateId,
            i,
            ename,
            ex.sets ?? null,
            ex.reps ?? null,
            ex.weightKg ?? null,
            (ex.notes ?? "").trim(),
          ],
        );
      });
      db.run("COMMIT");
    } catch {
      db.run("ROLLBACK");
      throw new Error("Template update failed");
    }
    await persist(db);
    return templateToDto(db, templateId);
  });
}

export async function workoutApplyTemplate(date: string, templateId: number): Promise<Workout> {
  validateDate(date);
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const tpl = templateToDto(db, templateId);
    const created = new Date().toISOString();
    db.run(
      "INSERT INTO workouts (date, title, duration_min, notes, created_at) VALUES (?, ?, NULL, ?, ?)",
      [date, tpl.name, tpl.notes, created],
    );
    const workoutId = lastInsertRowid(db);
    tpl.exercises.forEach((e, i) => {
      const ename = e.name.trim();
      if (!ename) return;
      db.run(
        `INSERT INTO workout_exercises (workout_id, sort_order, name, sets, reps, weight_kg, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [workoutId, i, ename, e.sets, e.reps, e.weightKg, e.notes],
      );
    });
    await persist(db);
    return workoutToDto(db, workoutId);
  });
}

type ExportPayload = {
  version: number;
  exported_at: string;
  journal_entries: [string, string, string][];
  habits: [number, string, number, string][];
  habit_completions: [number, string, number][];
  foods: [number, string, number, number, number, number, string][];
  meal_items: [number, string, string, number, number, string][];
  workouts: [number, string, string, number | null, string, string][];
  workout_exercises: [number, number, number, string, number | null, number | null, number | null, string][];
  app_settings: [string, string][];
  workout_templates: [number, string, string, number, string][];
  workout_template_exercises: [
    number,
    number,
    number,
    string,
    number | null,
    number | null,
    number | null,
    string,
  ][];
  quick_macro_logs: [number, string, string, number, number, number, number, string][];
};

export async function exportJson(): Promise<string> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const je = db.exec("SELECT date, body, updated_at FROM journal_entries");
    const journalEntries: [string, string, string][] =
      je[0]?.values.map((row) => [String(row[0]), String(row[1]), String(row[2])]) ?? [];
    const ha = db.exec("SELECT id, title, sort_order, created_at FROM habits");
    const habits: [number, string, number, string][] =
      ha[0]?.values.map((row) => [
        Number(row[0]),
        String(row[1]),
        Number(row[2]),
        String(row[3]),
      ]) ?? [];
    const hc = db.exec("SELECT habit_id, date, completed FROM habit_completions");
    const habit_completions: [number, string, number][] =
      hc[0]?.values.map((row) => [Number(row[0]), String(row[1]), Number(row[2])]) ?? [];
    const fo = db.exec("SELECT id, name, calories, protein_g, carbs_g, fat_g, created_at FROM foods");
    const foods: [number, string, number, number, number, number, string][] =
      fo[0]?.values.map((row) => [
        Number(row[0]),
        String(row[1]),
        Number(row[2]),
        Number(row[3]),
        Number(row[4]),
        Number(row[5]),
        String(row[6]),
      ]) ?? [];
    const mi = db.exec("SELECT id, date, meal_label, food_id, servings, note FROM meal_items");
    const meal_items: [number, string, string, number, number, string][] =
      mi[0]?.values.map((row) => [
        Number(row[0]),
        String(row[1]),
        String(row[2]),
        Number(row[3]),
        Number(row[4]),
        String(row[5]),
      ]) ?? [];
    const wo = db.exec("SELECT id, date, title, duration_min, notes, created_at FROM workouts");
    const workouts: [number, string, string, number | null, string, string][] =
      wo[0]?.values.map((row) => [
        Number(row[0]),
        String(row[1]),
        String(row[2]),
        row[3] == null ? null : Number(row[3]),
        String(row[4]),
        String(row[5]),
      ]) ?? [];
    const we = db.exec(
      "SELECT id, workout_id, sort_order, name, sets, reps, weight_kg, notes FROM workout_exercises",
    );
    const workout_exercises: [
      number,
      number,
      number,
      string,
      number | null,
      number | null,
      number | null,
      string,
    ][] =
      we[0]?.values.map((row) => [
        Number(row[0]),
        Number(row[1]),
        Number(row[2]),
        String(row[3]),
        row[4] == null ? null : Number(row[4]),
        row[5] == null ? null : Number(row[5]),
        row[6] == null ? null : Number(row[6]),
        String(row[7]),
      ]) ?? [];
    const as = db.exec("SELECT key, value FROM app_settings");
    const app_settings: [string, string][] =
      as[0]?.values.map((row) => [String(row[0]), String(row[1])]) ?? [];
    const wt = db.exec("SELECT id, name, notes, sort_order, created_at FROM workout_templates");
    const workout_templates: [number, string, string, number, string][] =
      wt[0]?.values.map((row) => [
        Number(row[0]),
        String(row[1]),
        String(row[2]),
        Number(row[3]),
        String(row[4]),
      ]) ?? [];
    const wte = db.exec(
      "SELECT id, template_id, sort_order, name, sets, reps, weight_kg, notes FROM workout_template_exercises",
    );
    const workout_template_exercises: [
      number,
      number,
      number,
      string,
      number | null,
      number | null,
      number | null,
      string,
    ][] =
      wte[0]?.values.map((row) => [
        Number(row[0]),
        Number(row[1]),
        Number(row[2]),
        String(row[3]),
        row[4] == null ? null : Number(row[4]),
        row[5] == null ? null : Number(row[5]),
        row[6] == null ? null : Number(row[6]),
        String(row[7]),
      ]) ?? [];
    const qm = db.exec(
      "SELECT id, date, label, calories, protein_g, carbs_g, fat_g, created_at FROM quick_macro_logs",
    );
    const quick_macro_logs: [number, string, string, number, number, number, number, string][] =
      qm[0]?.values.map((row) => [
        Number(row[0]),
        String(row[1]),
        String(row[2]),
        Number(row[3]),
        Number(row[4]),
        Number(row[5]),
        Number(row[6]),
        String(row[7]),
      ]) ?? [];

    const payload: ExportPayload = {
      version: 2,
      exported_at: new Date().toISOString(),
      journal_entries: journalEntries,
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
    return JSON.stringify(payload, null, 2);
  });
}

function syncAutoincrement(db: Database) {
  const tables = [
    "habits",
    "foods",
    "meal_items",
    "workouts",
    "workout_exercises",
    "workout_templates",
    "workout_template_exercises",
    "quick_macro_logs",
  ];
  for (const table of tables) {
    const r = db.exec(`SELECT COALESCE(MAX(id), 0) FROM ${table}`);
    const max = Number(r[0]?.values[0]?.[0] ?? 0);
    db.run(
      "INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET seq = excluded.seq",
      [table, max],
    );
  }
}

export async function importJson(json: string): Promise<void> {
  const p = JSON.parse(json) as ExportPayload & { version: number; quick_macro_logs?: unknown };
  if (p.version !== 1 && p.version !== 2) {
    throw new Error(`Unsupported export version ${p.version}`);
  }
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("BEGIN");
    try {
      db.run(`DELETE FROM workout_template_exercises`);
      db.run(`DELETE FROM workout_templates`);
      db.run(`DELETE FROM workout_exercises`);
      db.run(`DELETE FROM workouts`);
      db.run(`DELETE FROM meal_items`);
      db.run(`DELETE FROM foods`);
      db.run(`DELETE FROM habit_completions`);
      db.run(`DELETE FROM habits`);
      db.run(`DELETE FROM journal_entries`);
      db.run(`DELETE FROM quick_macro_logs`);
      db.run(`DELETE FROM app_settings`);
      for (const [date, body, updated_at] of p.journal_entries) {
        db.run("INSERT INTO journal_entries (date, body, updated_at) VALUES (?, ?, ?)", [
          date,
          body,
          updated_at,
        ]);
      }
      for (const [id, title, sort_order, created_at] of p.habits) {
        db.run("INSERT INTO habits (id, title, sort_order, created_at) VALUES (?, ?, ?, ?)", [
          id,
          title,
          sort_order,
          created_at,
        ]);
      }
      for (const [habit_id, date, completed] of p.habit_completions) {
        db.run(
          "INSERT INTO habit_completions (habit_id, date, completed) VALUES (?, ?, ?)",
          [habit_id, date, completed],
        );
      }
      for (const [id, name, cal, prot, carb, fat, created_at] of p.foods) {
        db.run(
          "INSERT INTO foods (id, name, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [id, name, cal, prot, carb, fat, created_at],
        );
      }
      for (const [id, date, meal_label, food_id, servings, note] of p.meal_items) {
        db.run(
          "INSERT INTO meal_items (id, date, meal_label, food_id, servings, note) VALUES (?, ?, ?, ?, ?, ?)",
          [id, date, meal_label, food_id, servings, note],
        );
      }
      for (const [id, date, title, duration_min, notes, created_at] of p.workouts) {
        db.run(
          "INSERT INTO workouts (id, date, title, duration_min, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          [id, date, title, duration_min, notes, created_at],
        );
      }
      for (const [id, workout_id, sort_order, name, sets, reps, weight_kg, notes] of p.workout_exercises) {
        db.run(
          `INSERT INTO workout_exercises (id, workout_id, sort_order, name, sets, reps, weight_kg, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, workout_id, sort_order, name, sets, reps, weight_kg, notes],
        );
      }
      for (const [key, value] of p.app_settings) {
        db.run("INSERT INTO app_settings (key, value) VALUES (?, ?)", [key, value]);
      }
      for (const [id, name, notes, sort_order, created_at] of p.workout_templates) {
        db.run(
          "INSERT INTO workout_templates (id, name, notes, sort_order, created_at) VALUES (?, ?, ?, ?, ?)",
          [id, name, notes, sort_order, created_at],
        );
      }
      for (const [id, template_id, sort_order, name, sets, reps, weight_kg, notes] of p.workout_template_exercises) {
        db.run(
          `INSERT INTO workout_template_exercises (id, template_id, sort_order, name, sets, reps, weight_kg, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, template_id, sort_order, name, sets, reps, weight_kg, notes],
        );
      }
      const qlogs =
        p.version === 2 && Array.isArray(p.quick_macro_logs)
          ? (p.quick_macro_logs as [number, string, string, number, number, number, number, string][])
          : [];
      for (const [id, date, label, calories, protein_g, carbs_g, fat_g, created_at] of qlogs) {
        db.run(
          `INSERT INTO quick_macro_logs (id, date, label, calories, protein_g, carbs_g, fat_g, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, date, label, calories, protein_g, carbs_g, fat_g, created_at],
        );
      }
      syncAutoincrement(db);
      db.run("COMMIT");
    } catch (e) {
      db.run("ROLLBACK");
      throw e;
    }
    await persist(db);
  });
}

export async function backupSqlite(_destPath: string): Promise<void> {
  throw new Error("Database file copy is only available in the desktop app.");
}

export async function restoreSqlite(_srcPath: string): Promise<void> {
  throw new Error("Database file restore is only available in the desktop app.");
}

export async function writeTextFile(_path: string, _contents: string): Promise<void> {
  throw new Error("Not available in the web app.");
}

export async function readTextFile(_path: string): Promise<string> {
  throw new Error("Not available in the web app.");
}

export async function uiThemeGet(): Promise<UiTheme> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    const stmt = db.prepare("SELECT value FROM app_settings WHERE key = ?");
    stmt.bind([KEY_UI_THEME]);
    let raw = `{"appearance":"system","accentId":"forest"}`;
    if (stmt.step()) raw = String(stmt.getAsObject().value);
    stmt.free();
    let parsed: UiTheme;
    try {
      parsed = JSON.parse(raw) as UiTheme;
    } catch {
      parsed = { appearance: "system", accentId: "forest" };
    }
    return normalizeTheme(parsed);
  });
}

export async function uiThemeSet(theme: UiTheme): Promise<UiTheme> {
  const normalized = normalizeTheme(theme);
  const json = JSON.stringify({
    appearance: normalized.appearance,
    accentId: normalized.accentId,
  });
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run(
      "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [KEY_UI_THEME, json],
    );
    await persist(db);
    return normalized;
  });
}

export async function foodLookupBarcode(barcode: string): Promise<BarcodeLookup> {
  const code = barcode.replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) {
    throw new Error("Enter a valid barcode (8–14 digits)");
  }
  const url = `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_en,brands,nutriments`;
  const ac = new AbortController();
  const to = window.setTimeout(() => ac.abort(), 12_000);
  const resp = await fetch(url, {
    signal: ac.signal,
    headers: {
      "User-Agent": "WellnessJournal/1.0 (PWA; OpenFoodFacts lookup)",
    },
  }).finally(() => clearTimeout(to));
  if (!resp.ok) throw new Error(`Lookup failed (HTTP ${resp.status})`);
  const v = (await resp.json()) as Record<string, unknown>;
  const status = Number(v.status ?? 0);
  if (status !== 1) {
    return {
      found: false,
      code,
      name: "",
      caloriesPer100g: 0,
      proteinGPer100g: 0,
      carbsGPer100g: 0,
      fatGPer100g: 0,
      source: "Open Food Facts",
    };
  }
  const product = (v.product ?? {}) as Record<string, unknown>;
  const name = String(
    product.product_name ?? product.product_name_en ?? "Unknown product",
  ).trim();
  const nut = (product.nutriments ?? {}) as Record<string, unknown>;
  const kcal = Number(
    nut["energy-kcal_100g"] ?? nut.energy_kcal_100g ?? 0,
  );
  const p = Number(nut.proteins_100g ?? 0);
  const c = Number(nut.carbohydrates_100g ?? 0);
  const f = Number(nut.fat_100g ?? 0);
  return {
    found: true,
    code,
    name,
    caloriesPer100g: kcal,
    proteinGPer100g: p,
    carbsGPer100g: c,
    fatGPer100g: f,
    source: "Open Food Facts",
  };
}

export async function quickMacroAdd(
  date: string,
  label: string,
  calories: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
): Promise<QuickMacroLog> {
  validateDate(date);
  if (calories < 0 || proteinG < 0 || carbsG < 0 || fatG < 0) {
    throw new Error("Macros cannot be negative");
  }
  const created = new Date().toISOString();
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run(
      "INSERT INTO quick_macro_logs (date, label, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [date, label.trim(), calories, proteinG, carbsG, fatG, created],
    );
    const id = lastInsertRowid(db);
    await persist(db);
    return {
      id,
      label: label.trim(),
      calories,
      proteinG,
      carbsG,
      fatG,
    };
  });
}

export async function quickMacroDelete(id: number): Promise<void> {
  return runExclusive(async () => {
    await ensureDb();
    const db = getDbSync();
    db.run("DELETE FROM quick_macro_logs WHERE id = ?", [id]);
    await persist(db);
  });
}

/** Import a raw SQLite file (advanced). */
export async function pwaImportSqliteFile(file: File): Promise<void> {
  const buf = new Uint8Array(await file.arrayBuffer());
  await replaceDbFromBuffer(buf);
  _dbSync = await getDb();
}


/** Download current DB as wellness.db */
export async function pwaExportSqliteDownload(): Promise<void> {
  await ensureDb();
  const db = getDbSync();
  const data = db.export();
  const blob = new Blob([data], { type: "application/x-sqlite3" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "wellness.db";
  a.click();
  URL.revokeObjectURL(a.href);
}
