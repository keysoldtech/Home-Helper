import { useState } from "react";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import {
  backupSqlite,
  exportJson,
  importJson,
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

  const onExportJson = async () => {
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

  const onImportJson = async () => {
    const path = await open({
      title: "Import backup (JSON)",
      filters: [{ name: "JSON", extensions: ["json"] }],
      multiple: false,
    });
    if (path == null || Array.isArray(path)) return;
    const ok = await ask(
      "This replaces all local data with the backup. Continue?",
      "Import JSON backup",
    );
    if (!ok) return;
    setBusy(true);
    try {
      const json = await readTextFile(path);
      await importJson(json);
      onDataRestored();
    } catch (e) {
      onNotify(String(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const onBackupDb = async () => {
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

  return (
    <div className="widget settings-widget">
      <div className="widget__title">Data & backup</div>
      <p className="widget__hint">
        JSON export is portable and human-readable. Raw <code>.db</code> is a full SQLite copy for power users.
      </p>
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
