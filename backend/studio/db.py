import json
import sqlite3
import threading
import time
import uuid

from .config import DB_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, name TEXT NOT NULL, unity_path TEXT, destinations TEXT NOT NULL, created REAL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, kind TEXT, model_id TEXT, project_id TEXT, params TEXT, status TEXT,
  progress REAL DEFAULT 0, message TEXT DEFAULT '', error TEXT, result TEXT DEFAULT '{}', created REAL, started REAL, finished REAL);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, name TEXT, kind TEXT, category TEXT, tags TEXT DEFAULT '[]', folder TEXT DEFAULT '',
  project_id TEXT, duration REAL, format TEXT, sample_rate INTEGER, channels INTEGER, prompt TEXT, model_id TEXT, params TEXT DEFAULT '{}',
  seed INTEGER, license TEXT, path TEXT, favorite INTEGER DEFAULT 0, saved INTEGER DEFAULT 0, job_id TEXT, created REAL);
CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, asset_id TEXT REFERENCES assets(id) ON DELETE CASCADE, label TEXT, path TEXT,
  edits TEXT, duration REAL, sample_rate INTEGER, channels INTEGER, created REAL);
CREATE TABLE IF NOT EXISTS voices(id TEXT PRIMARY KEY, name TEXT, project_id TEXT, profile TEXT, reference_path TEXT, reference_text TEXT,
  source TEXT, model_id TEXT, params TEXT DEFAULT '{}', created REAL);
CREATE TABLE IF NOT EXISTS lines(id TEXT PRIMARY KEY, project_id TEXT, scene TEXT DEFAULT '', position INTEGER, dialogue_id TEXT, character TEXT,
  voice_id TEXT, language TEXT, emotion TEXT DEFAULT '', text TEXT, params TEXT DEFAULT '{}', asset_id TEXT, job_id TEXT, created REAL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS assets_project ON assets(project_id, saved);
"""
JSON_FIELDS = {"destinations", "params", "result", "tags", "edits", "profile", "avatar"}
_lock = threading.RLock()
_conn = sqlite3.connect(DB_PATH, check_same_thread=False)
_conn.row_factory = sqlite3.Row
_conn.execute("PRAGMA journal_mode=WAL")
_conn.execute("PRAGMA foreign_keys=ON")
_conn.executescript(SCHEMA)
# Databases made before avatars existed get the column added, everything else stays as it is.
if "avatar" not in {r["name"] for r in _conn.execute("PRAGMA table_info(voices)")}:
    _conn.execute("ALTER TABLE voices ADD COLUMN avatar TEXT")
    _conn.commit()


def new_id() -> str:
    return uuid.uuid4().hex[:12]


def _row(r):
    d = dict(r)
    for k in JSON_FIELDS & d.keys():
        d[k] = json.loads(d[k]) if d[k] else None
    return d


def query(sql: str, *args) -> list[dict]:
    with _lock:
        return [_row(r) for r in _conn.execute(sql, args).fetchall()]


def one(sql: str, *args) -> dict | None:
    rows = query(sql, *args)
    return rows[0] if rows else None


def execute(sql: str, *args) -> int:
    with _lock, _conn:
        return _conn.execute(sql, args).rowcount


def _enc(k, v):
    return json.dumps(v, ensure_ascii=False) if k in JSON_FIELDS else v


# Table and column names below always come from code, never from a request.
def insert(table: str, **values) -> dict:
    values.setdefault("id", new_id())
    values.setdefault("created", time.time())
    execute(f"INSERT INTO {table}({','.join(values)}) VALUES({','.join('?' * len(values))})",
            *[_enc(k, v) for k, v in values.items()])
    return one(f"SELECT * FROM {table} WHERE id=?", values["id"])


def update(table: str, id: str, **values) -> dict | None:
    if values:
        execute(f"UPDATE {table} SET {','.join(k + '=?' for k in values)} WHERE id=?",
                *[_enc(k, v) for k, v in values.items()], id)
    return one(f"SELECT * FROM {table} WHERE id=?", id)


DEFAULT_SETTINGS = {"idle_unload_seconds": 300, "cpu_threads": 8, "default_format": "wav", "default_sample_rate": 0}


def settings() -> dict:
    return DEFAULT_SETTINGS | {r["key"]: json.loads(r["value"]) for r in query("SELECT * FROM settings")}


def set_settings(values: dict):
    for k, v in values.items():
        execute("INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", k, json.dumps(v))
