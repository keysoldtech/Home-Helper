export type JournalEntry = {
  date: string;
  body: string;
  updatedAt: string;
};

export type Habit = {
  id: number;
  title: string;
  sortOrder: number;
  completed: boolean;
};

export type Food = {
  id: number;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export type MealItem = {
  id: number;
  date: string;
  mealLabel: string;
  servings: number;
  note: string;
  food: Food;
};

export type MacroTargets = {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export type QuickMacroLog = {
  id: number;
  label: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export type DayNutrition = {
  totals: MacroTargets;
  targets: MacroTargets;
  items: MealItem[];
  quickLogs: QuickMacroLog[];
};

export type UiTheme = {
  appearance: "system" | "light" | "dark";
  accentId: "forest" | "ocean" | "plum" | "amber" | "slate";
};

export type BarcodeLookup = {
  found: boolean;
  code: string;
  name: string;
  caloriesPer100g: number;
  proteinGPer100g: number;
  carbsGPer100g: number;
  fatGPer100g: number;
  source: string;
};

export type WorkoutExercise = {
  id: number;
  sortOrder: number;
  name: string;
  sets: number | null;
  reps: number | null;
  weightKg: number | null;
  notes: string;
};

export type Workout = {
  id: number;
  date: string;
  title: string;
  durationMin: number | null;
  notes: string;
  createdAt: string;
  exercises: WorkoutExercise[];
};

export type ExerciseInput = {
  name: string;
  sets?: number | null;
  reps?: number | null;
  weightKg?: number | null;
  notes?: string;
};

export type MainWidgetId = "journal" | "nutrition" | "training";

export type SearchHit = {
  kind: string;
  id: string;
  date: string | null;
  label: string;
  detail: string;
};

export type WorkoutTemplate = {
  id: number;
  name: string;
  notes: string;
  sortOrder: number;
  createdAt: string;
  exercises: WorkoutExercise[];
};
