import { useRef, useState } from "react";
import {
  backupSqlite,
  exportJson,
  importJson,
  isPwaBuild,
  pwaExportSqliteDownload,
  pwaImportSqliteFile,
  readTextFile,
  restoreSqlite,
  writeTextFile,
} from "../api";
import type { ToastTone } from "../toast";

type Props = {
  onDataRestored: () => void;
  onNotify: (message: string, tone?: ToastTone) => void;
};

export function SettingsPanel({ onDataRestored, onNotify }: Props) {
  const [busy, setBusy] = useState(false);
  const jsonImportRef = useRef<HTMLInputElement>(null);
  const sqliteImportRef = useRef<HTMLInputElement>(null);

  const onExportJson = async () => {
    if (isPwaBuild) {
      setBusy(true);
      try {
        const json = await exportJson();
        const blob = new Blob([json], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "wellness-backup.json";
        a.click();
        URL.revokeObjectURL(a.href);
        onNotify("Backup downloaded", "success");
      } catch (e) {
        onNotify(String(e), "error");
      } finally {
        setBusy(false);
      }
      return;
    }
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({
      title: "Export wellness backup (JSON)",
      filters: [{ name: "JSON", extensions: ["json"] }],
      defaultPath: "wellness-backup.json",
    });
    if (!path) return;
    setBusy(true);
    try {
      const json = await exportJson();
      await writeTextFile(path, json);
      onNotify("Backup saved to file", "success");
    } catch (e) {
      onNotify(String(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const runImportJson = async (json: string) => {
    if (isPwaBuild) {
      const ok = window.confirm(
        "This replaces all local data with the backup. Continue?",
      );
      if (!ok) return;
    } else {
      const { ask } = await import("@tauri-apps/plugin-dialog");
      const ok = await ask(
        "This replaces all local data with the backup. Continue?",
        "Import JSON backup",
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      await importJson(json);
      onDataRestored();
    } catch (e) {
      onNotify(String(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const onImportJson = async () => {
    if (isPwaBuild) {
      jsonImportRef.current?.click();
      return;
    }
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({
      title: "Import backup (JSON)",
      filters: [{ name: "JSON", extensions: ["json"] }],
      multiple: false,
    });
    if (path == null || Array.isArray(path)) return;
    setBusy(true);
    try {
      const json = await readTextFile(path);
      await runImportJson(json);
    } catch (e) {
      onNotify(String(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const onPwaJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const json = await file.text();
      await runImportJson(json);
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const onBackupDb = async () => {
    if (isPwaBuild) {
      setBusy(true);
      try {
        await pwaExportSqliteDownload();
        onNotify("Database copy downloaded", "success");
      } catch (e) {
        onNotify(String(e), "error");
      } finally {
        setBusy(false);
      }
      return;
    }
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({
      title: "Save SQLite database copy",
      filters: [{ name: "SQLite", extensions: ["db", "sqlite"] }],
      defaultPath: "wellness.db",
    });
    if (!path) return;
    setBusy(true);
    try {
      await backupSqlite(path);
      onNotify("Database copy saved", "success");
    } catch (e) {
      onNotify(String(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const onRestoreDb = async () => {
    if (isPwaBuild) {
      sqliteImportRef.current?.click();
      return;
    }
    const { open, ask } = await import("@tauri-apps/plugin-dialog");
    const path = await open({
      title: "Restore from SQLite file",
      filters: [{ name: "SQLite", extensions: ["db", "sqlite"] }],
      multiple: false,
    });
    if (path == null || Array.isArray(path)) return;
    const ok = await ask(
      "This replaces the live database and restarts your session data from the file. Continue?",
      "Restore database",
    );
    if (!ok) return;
    setBusy(true);
    try {
      await restoreSqlite(path);
      onDataRestored();
    } catch (e) {
      onNotify(String(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const onPwaSqliteFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const ok = window.confirm(
      "Replace all data with this SQLite file? This cannot be undone.",
    );
    if (!ok) return;
    setBusy(true);
    try {
      await pwaImportSqliteFile(file);
      onDataRestored();
    } catch (err) {
      onNotify(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="widget settings-widget">
      <div className="widget__title">Data & backup</div>
      <p className="widget__hint">
        JSON export is portable and human-readable. Raw <code>.db</code> is a full SQLite copy for power users.
        {isPwaBuild && (
          <>
            {" "}
            In the web app, files are saved via your browser download picker; data lives in IndexedDB on this device.
          </>
        )}
      </p>
      {isPwaBuild && (
        <>
          <input
            ref={jsonImportRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            aria-hidden
            onChange={onPwaJsonFile}
          />
          <input
            ref={sqliteImportRef}
            type="file"
            accept=".db,.sqlite,application/x-sqlite3,application/octet-stream"
            className="visually-hidden"
            aria-hidden
            onChange={onPwaSqliteFile}
          />
        </>
      )}
      <div className="settings-actions">
        <button type="button" className="btn-primary btn-small" onClick={onExportJson} disabled={busy}>
          Export JSON…
        </button>
        <button type="button" className="btn-text btn-small" onClick={onImportJson} disabled={busy}>
          Import JSON…
        </button>
      </div>
      <div className="settings-actions">
        <button type="button" className="btn-text btn-small" onClick={onBackupDb} disabled={busy}>
          Copy database file…
        </button>
        <button type="button" className="btn-text btn-small danger" onClick={onRestoreDb} disabled={busy}>
          Restore database…
        </button>
      </div>
    </div>
  );
}
