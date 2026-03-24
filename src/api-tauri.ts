import { invoke } from "@tauri-apps/api/core";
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
  WorkoutTemplate,
} from "./api-types";

export async function getToday(): Promise<string> {
  return invoke<string>("meta_today");
}

export async function journalGet(date: string): Promise<JournalEntry | null> {
  return invoke<JournalEntry | null>("journal_get", { date });
}

export async function journalSave(date: string, body: string): Promise<JournalEntry> {
  return invoke<JournalEntry>("journal_save", { date, body });
}

export async function habitsList(date: string): Promise<Habit[]> {
  return invoke<Habit[]>("habits_list", { date });
}

export async function habitCreate(title: string): Promise<number> {
  return invoke<number>("habit_create", { title });
}

export async function habitReorder(orderedIds: number[]): Promise<void> {
  return invoke<void>("habit_reorder", { orderedIds });
}

export async function habitToggle(
  habitId: number,
  date: string,
  completed: boolean,
): Promise<void> {
  return invoke<void>("habit_toggle", { habitId, date, completed });
}

export async function habitDelete(habitId: number): Promise<void> {
  return invoke<void>("habit_delete", { habitId });
}

export async function foodsList(search?: string): Promise<Food[]> {
  return invoke<Food[]>("foods_list", { search: search ?? null });
}

export async function foodCreate(
  name: string,
  calories: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
): Promise<Food> {
  return invoke<Food>("food_create", { name, calories, proteinG, carbsG, fatG });
}

export async function mealAddItem(
  date: string,
  mealLabel: string,
  foodId: number,
  servings: number,
  note: string,
): Promise<MealItem> {
  return invoke<MealItem>("meal_add_item", {
    date,
    mealLabel,
    foodId,
    servings,
    note,
  });
}

export async function mealDeleteItem(mealItemId: number): Promise<void> {
  return invoke<void>("meal_delete_item", { mealItemId });
}

export async function nutritionDay(date: string): Promise<DayNutrition> {
  return invoke<DayNutrition>("nutrition_day", { date });
}

export async function macroTargetsGet(): Promise<MacroTargets> {
  return invoke<MacroTargets>("macro_targets_get");
}

export async function macroTargetsSet(targets: MacroTargets): Promise<MacroTargets> {
  return invoke<MacroTargets>("macro_targets_set", { targets });
}

export async function workoutsListDay(date: string): Promise<Workout[]> {
  return invoke<Workout[]>("workouts_list_day", { date });
}

export async function workoutCreate(
  date: string,
  title: string,
  durationMin: number | null,
  notes: string,
): Promise<Workout> {
  return invoke<Workout>("workout_create", { date, title, durationMin, notes });
}

export async function workoutUpdate(
  workoutId: number,
  title: string,
  durationMin: number | null,
  notes: string,
  exercises: ExerciseInput[],
): Promise<Workout> {
  return invoke<Workout>("workout_update", {
    workoutId,
    title,
    durationMin,
    notes,
    exercises,
  });
}

export async function workoutDelete(workoutId: number): Promise<void> {
  return invoke<void>("workout_delete", { workoutId });
}

export async function mainWidgetOrderGet(): Promise<MainWidgetId[]> {
  return invoke<MainWidgetId[]>("main_widget_order_get");
}

export async function mainWidgetOrderSet(order: MainWidgetId[]): Promise<MainWidgetId[]> {
  return invoke<MainWidgetId[]>("main_widget_order_set", { order });
}

export async function searchGlobal(query: string): Promise<SearchHit[]> {
  return invoke<SearchHit[]>("search_global", { query });
}

export async function workoutTemplatesList(): Promise<WorkoutTemplate[]> {
  return invoke<WorkoutTemplate[]>("workout_templates_list");
}

export async function workoutTemplateCreate(name: string): Promise<WorkoutTemplate> {
  return invoke<WorkoutTemplate>("workout_template_create", { name });
}

export async function workoutTemplateDelete(templateId: number): Promise<void> {
  return invoke<void>("workout_template_delete", { templateId });
}

export async function workoutTemplateUpdate(
  templateId: number,
  name: string,
  notes: string,
  exercises: ExerciseInput[],
): Promise<WorkoutTemplate> {
  return invoke<WorkoutTemplate>("workout_template_update", {
    templateId,
    name,
    notes,
    exercises,
  });
}

export async function workoutApplyTemplate(date: string, templateId: number): Promise<Workout> {
  return invoke<Workout>("workout_apply_template", { date, templateId });
}

export async function exportJson(): Promise<string> {
  return invoke<string>("export_json");
}

export async function importJson(json: string): Promise<void> {
  return invoke<void>("import_json", { json });
}

export async function backupSqlite(destPath: string): Promise<void> {
  return invoke<void>("backup_sqlite", { destPath });
}

export async function restoreSqlite(srcPath: string): Promise<void> {
  return invoke<void>("restore_sqlite", { srcPath });
}

export async function writeTextFile(path: string, contents: string): Promise<void> {
  return invoke<void>("write_text_file", { path, contents });
}

export async function readTextFile(path: string): Promise<string> {
  return invoke<string>("read_text_file", { path });
}

export async function uiThemeGet(): Promise<UiTheme> {
  return invoke<UiTheme>("ui_theme_get");
}

export async function uiThemeSet(theme: UiTheme): Promise<UiTheme> {
  return invoke<UiTheme>("ui_theme_set", { theme });
}

export async function foodLookupBarcode(barcode: string): Promise<BarcodeLookup> {
  return invoke<BarcodeLookup>("food_lookup_barcode", { barcode });
}

export async function quickMacroAdd(
  date: string,
  label: string,
  calories: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
): Promise<QuickMacroLog> {
  return invoke<QuickMacroLog>("quick_macro_add", {
    date,
    label,
    calories,
    proteinG,
    carbsG,
    fatG,
  });
}

export async function quickMacroDelete(id: number): Promise<void> {
  return invoke<void>("quick_macro_delete", { id });
}

export async function pwaExportSqliteDownload(): Promise<void> {
  throw new Error("SQLite download is only available in the web (PWA) build.");
}

export async function pwaImportSqliteFile(_file: File): Promise<void> {
  throw new Error("SQLite import is only available in the web (PWA) build.");
}
