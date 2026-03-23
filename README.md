# Wellness Journal

Local-first desktop journal focused on healthy routines: daily notes, **nutrition logging** (foods, meals, macro totals vs targets), **workout logging** with exercises, **workout templates** (save programs, apply to any day), draggable habit checklists, a **reorderable main column** (persisted), **global search** (journal, foods, workouts, exercises, templates), **JSON export/import** and **raw SQLite backup/restore**, plus a calendar and TDEE calculator. Built with **Tauri 2**, **React**, **TypeScript**, and **SQLite** (bundled via `rusqlite`).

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

## UX notes

- Fonts ship with the app (**no Google Fonts at runtime** — works fully offline after install).
- First-launch **welcome** dialog (dismiss is remembered in `localStorage`).
- **⌘/Ctrl+K** focuses global search; toasts for success/error on backup and many operations.
- **Skip link** and focus-visible styles for keyboard users.

## Roadmap

Optional cloud sync, richer analytics, and more calculator widgets if there is demand.
