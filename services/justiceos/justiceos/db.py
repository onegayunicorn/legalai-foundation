"""SQLite schema (FTS5 for search). Stdlib only, so it runs anywhere, including Termux.

The same tables map 1:1 to PostgreSQL later (swap FTS5 for tsvector / pgvector).
"""
import sqlite3

SCHEMA = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS legal_sources (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    base_url      TEXT,
    licence_note  TEXT                      -- record licence / terms of use here
);

CREATE TABLE IF NOT EXISTS instruments (
    id            TEXT PRIMARY KEY,
    jurisdiction  TEXT NOT NULL,            -- e.g. AU-QLD, AU-CTH
    title         TEXT NOT NULL,            -- e.g. 'Example Act 2000'
    kind          TEXT NOT NULL DEFAULT 'act',
    source_id     TEXT REFERENCES legal_sources(id),
    UNIQUE (jurisdiction, title)
);

CREATE TABLE IF NOT EXISTS instrument_versions (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    instrument_id    TEXT NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
    version_date     TEXT NOT NULL,         -- ISO date of this point-in-time version
    status           TEXT NOT NULL CHECK (status IN ('current','historical','repealed','unknown')),
    source_url       TEXT,
    fetched_at       TEXT NOT NULL,         -- when we downloaded it
    last_verified_at TEXT,                  -- when we last CONFIRMED status with the source
    content_hash     TEXT NOT NULL,
    UNIQUE (instrument_id, version_date)
);

CREATE TABLE IF NOT EXISTS provisions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    version_id    INTEGER NOT NULL REFERENCES instrument_versions(id) ON DELETE CASCADE,
    section       TEXT NOT NULL,            -- '12', '12A'
    subsection    TEXT NOT NULL DEFAULT '', -- '', '(2)', '(2)(a)'
    heading       TEXT NOT NULL DEFAULT '',
    text          TEXT NOT NULL,
    content_hash  TEXT NOT NULL,
    UNIQUE (version_id, section, subsection)
);

CREATE VIRTUAL TABLE IF NOT EXISTS provisions_fts USING fts5(
    text, heading, content='provisions', content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS provisions_ai AFTER INSERT ON provisions BEGIN
    INSERT INTO provisions_fts(rowid, text, heading) VALUES (new.id, new.text, new.heading);
END;
CREATE TRIGGER IF NOT EXISTS provisions_ad AFTER DELETE ON provisions BEGIN
    INSERT INTO provisions_fts(provisions_fts, rowid, text, heading)
    VALUES ('delete', old.id, old.text, old.heading);
END;

CREATE TABLE IF NOT EXISTS source_sync_runs (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id    TEXT NOT NULL,
    started_at   TEXT NOT NULL,
    finished_at  TEXT,
    outcome      TEXT NOT NULL CHECK (outcome IN ('success','failed','partial')),
    detail       TEXT
);
"""


def connect(path: str = ":memory:") -> sqlite3.Connection:
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    return conn
