import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import initSqlJs from 'sql.js';

const require = createRequire(import.meta.url);

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
export const IMAGE_DIR = path.join(DATA_DIR, 'images');
fs.mkdirSync(IMAGE_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, 'hiddenart.sqlite');

const SQL = await initSqlJs({
  locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm'),
});

const fresh = !fs.existsSync(DB_FILE);
const db = fresh ? new SQL.Database() : new SQL.Database(fs.readFileSync(DB_FILE));

db.run(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    reset_token TEXT,
    reset_expires TEXT
  );

  CREATE TABLE IF NOT EXISTS images (
    id TEXT PRIMARY KEY,
    user_id INTEGER,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    settings TEXT NOT NULL,
    source_path TEXT,
    source_ext TEXT,
    image_path TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT 'png',
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    size_bytes INTEGER NOT NULL,
    scannable INTEGER NOT NULL DEFAULT 0,
    decoded_url TEXT,
    attempts INTEGER NOT NULL DEFAULT 1,
    downloads INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_images_user ON images(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

let saveTimer = null;

export function persistNow() {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(db.export()));
  fs.renameSync(tmp, DB_FILE);
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      persistNow();
    } catch (err) {
      console.error('[db] save failed', err);
    }
  }, 200);
  if (typeof saveTimer.unref === 'function') saveTimer.unref();
}

export function all(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

export function get(sql, params = []) {
  return all(sql, params)[0] ?? null;
}

export function run(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    stmt.step();
  } finally {
    stmt.free();
  }
  const changes = db.getRowsModified();
  const lastId = db.exec('SELECT last_insert_rowid() AS id')[0]?.values?.[0]?.[0] ?? null;
  scheduleSave();
  return { changes, lastId };
}

process.on('exit', () => {
  try {
    persistNow();
  } catch {
    /* ignore */
  }
});

if (fresh) persistNow();

export default db;
