import { invoke } from "@tauri-apps/api/core";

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
