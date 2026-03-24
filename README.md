# Wellness Journal

Local-first desktop journal focused on healthy routines: daily notes, **nutrition logging** (foods, meals, macro totals vs targets), **barcode lookup** (typed code or **webcam scan**) via [Open Food Facts](https://world.openfoodfacts.org/) (community data, not AI — needs internet), **quick macro entries** for ad-hoc totals, **workout logging** with exercises, **workout templates**, draggable habit checklists, a **reorderable main column** (persisted), **appearance** (light / dark / system + accent presets in SQLite), **global search**, **JSON export/import** (v2 includes quick macro logs) and **raw SQLite backup/restore**, plus a calendar and TDEE calculator. Built with **Tauri 2**, **React**, **TypeScript**, and **SQLite** (bundled via `rusqlite`).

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

## Web / PWA (mobile-friendly)

The same React UI can run in the browser as a **Progressive Web App** with **sql.js** (SQLite in WebAssembly) and persistence in **IndexedDB** (`wellness-journal-pwa` / `wellness.db` key). Barcode lookup still uses **fetch** to Open Food Facts when online; the service worker caches those responses when possible.

```bash
npm run dev:pwa      # Vite dev with VITE_PWA=1
npm run build:pwa    # dist/ + manifest + service worker
npm run preview:pwa  # serve the PWA build locally
```

Host the `dist/` folder over **HTTPS** (required for service workers on real devices). Install from the browser “Add to Home Screen” on supported phones. **Desktop Tauri** builds are unchanged (`npm run build` / `tauri build`); they do not bundle the WASM database.

## UX notes

- Fonts ship with the app (**no Google Fonts at runtime** — works fully offline after install).
- First-launch **welcome** dialog (dismiss is remembered in `localStorage`).
- **⌘/Ctrl+K** focuses global search; toasts for success/error on backup and many operations.
- **Skip link** and focus-visible styles for keyboard users.
- **Theme**: Appearance and accent are stored in the database; CSS variables update at runtime.
- **Barcode**: Optional **USB keyboard wedge** mode (rapid digits + Enter) in the Nutrition panel; preference is stored in `localStorage`. Disabled while the webcam scanner is open to avoid duplicate lookups.
- **CSP**: Tauri `app.security.csp` is enabled (camera `mediastream:`, dev HMR WebSocket, Open Food Facts HTTPS for any future frontend fetches).

GitHub issue templates under `.github/ISSUE_TEMPLATE/` track follow-ups (high-contrast theme, custom accent picker, hardware barcode input).

## Roadmap

Optional cloud sync, richer analytics, and more calculator widgets if there is demand.
