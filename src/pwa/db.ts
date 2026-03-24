import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { MIGRATE_SQL } from "./migrateSql";

const IDB_NAME = "wellness-journal-pwa";
const IDB_STORE = "sqlite";
const IDB_KEY = "wellness.db";

let sqlPromise: Promise<SqlJsStatic> | undefined;
let dbPromise: Promise<Database> | null = null;

function getSql(): Promise<SqlJsStatic> {
  sqlPromise ??= initSqlJs({ locateFile: () => wasmUrl });
  return sqlPromise;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onerror = () => reject(req.error);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
  });
}

async function idbGet(key: string): Promise<Uint8Array | undefined> {
  const idb = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, "readonly");
    const store = tx.objectStore(IDB_STORE);
    const g = store.get(key);
    g.onerror = () => reject(g.error);
    g.onsuccess = () => resolve(g.result as Uint8Array | undefined);
  });
}

async function idbSet(key: string, data: Uint8Array): Promise<void> {
  const idb = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore(IDB_STORE).put(data, key);
  });
}

async function loadOrCreateDb(SQL: SqlJsStatic): Promise<Database> {
  const existing = await idbGet(IDB_KEY);
  if (existing && existing.byteLength > 0) {
    return new SQL.Database(existing);
  }
  const db = new SQL.Database();
  db.run(MIGRATE_SQL);
  return db;
}

let queue: Promise<unknown> = Promise.resolve();

export function runExclusive<T>(fn: () => T): Promise<T> {
  const p = queue.then(() => fn()) as Promise<T>;
  queue = p.then(
    () => {},
    () => {},
  );
  return p;
}

async function persist(db: Database): Promise<void> {
  const data = db.export();
  await idbSet(IDB_KEY, data);
}

const KEY_MACRO_TARGETS = "macro_targets";
const KEY_MAIN_WIDGET_ORDER = "main_widget_order";
const KEY_UI_THEME = "ui_theme";

function seedDefaults(db: Database) {
  const now = new Date().toISOString();
  db.run(
    `INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)`,
    [KEY_MACRO_TARGETS, `{"calories":2000,"protein_g":150,"carbs_g":200,"fat_g":65}`],
  );
  db.run(
    `INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)`,
    [KEY_MAIN_WIDGET_ORDER, `["journal","nutrition","training"]`],
  );
  db.run(
    `INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)`,
    [KEY_UI_THEME, `{"appearance":"system","accentId":"forest"}`],
  );
  const cnt = db.exec("SELECT COUNT(*) AS c FROM foods")[0]?.values[0]?.[0];
  if (cnt === 0) {
    const seeds: [string, number, number, number, number][] = [
      ["Oats (dry, 40g)", 150, 5.5, 27, 2.6],
      ["Greek yogurt (plain, 200g)", 130, 17, 6, 3.5],
      ["Chicken breast (100g)", 165, 31, 0, 3.6],
      ["Banana (medium)", 105, 1.3, 27, 0.4],
      ["Eggs (2 large)", 140, 12, 1, 10],
    ];
    for (const [name, cal, p, c, f] of seeds) {
      db.run(
        `INSERT INTO foods (name, calories, protein_g, carbs_g, fat_g, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        [name, cal, p, c, f, now],
      );
    }
  }
}

export async function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const SQL = await getSql();
      const db = await loadOrCreateDb(SQL);
      seedDefaults(db);
      await persist(db);
      return db;
    })();
  }
  return dbPromise;
}

/** Re-run after import (replaces in-memory DB). */
export async function replaceDbFromBuffer(buf: Uint8Array): Promise<void> {
  const SQL = await getSql();
  const db = new SQL.Database(buf);
  db.run("PRAGMA foreign_keys = ON");
  seedDefaults(db);
  dbPromise = Promise.resolve(db);
  await persist(db);
}

export { persist };
