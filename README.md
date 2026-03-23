# Wellness Journal

Local-first desktop journal focused on healthy routines: daily notes, **nutrition logging** (foods, meals, macro totals vs targets), **workout logging** with exercises, draggable habit checklists, a **reorderable main column** (persisted), **global search** across journal text, foods, and workouts, plus a calendar and TDEE calculator. Built with **Tauri 2**, **React**, **TypeScript**, and **SQLite** (bundled via `rusqlite`).

## Development

Prerequisites: [Rust](https://rustup.rs/), Node.js, and [Tauri Linux dependencies](https://tauri.app/start/prerequisites/) (GTK/WebKit).

```bash
npm install
npm run tauri dev
```

## Build

```bash
npm run tauri build
```

Data is stored in the app data directory as `wellness.db` (see Tauri `app_data_dir`).

## Roadmap

Workout templates, export/backup, global search, and a full drag-and-drop widget board are planned on top of this foundation.
