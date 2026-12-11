"""Write path for legal content. Rules enforced here, not left to callers:

* status is supplied by the SOURCE ('current' etc.), never inferred from a successful download
* a new 'current' version demotes older 'current' versions to 'historical'
* last_verified_at is only set by mark_verified(), after status is re-confirmed with the source
* every run is logged in source_sync_runs, including failures
"""
import hashlib
import sqlite3
from datetime import datetime, timezone

VALID_STATUS = {"current", "historical", "repealed", "unknown"}


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def upsert_source(conn, source_id, name, base_url=None, licence_note=None):
    conn.execute(
        "INSERT INTO legal_sources(id,name,base_url,licence_note) VALUES (?,?,?,?) "
        "ON CONFLICT(id) DO UPDATE SET name=excluded.name, base_url=excluded.base_url, "
        "licence_note=excluded.licence_note",
        (source_id, name, base_url, licence_note),
    )


def ingest_version(conn: sqlite3.Connection, *, instrument_id: str, jurisdiction: str,
                   title: str, source_id: str, version_date: str, status: str,
                   source_url: str, provisions: list, kind: str = "act") -> int:
    """Insert one point-in-time version. Returns version id. Idempotent on (instrument, date)."""
    if status not in VALID_STATUS:
        raise ValueError(f"invalid status {status!r}")
    if not provisions:
        raise ValueError("refusing to store a version with zero provisions")

    conn.execute(
        "INSERT OR IGNORE INTO instruments(id,jurisdiction,title,kind,source_id) VALUES (?,?,?,?,?)",
        (instrument_id, jurisdiction, title, kind, source_id),
    )
    doc_hash = sha256("\n".join(f"{p['section']}|{p.get('subsection','')}|{p['text']}" for p in provisions))
    existing = conn.execute(
        "SELECT id, content_hash FROM instrument_versions WHERE instrument_id=? AND version_date=?",
        (instrument_id, version_date),
    ).fetchone()
    if existing:
        if existing["content_hash"] == doc_hash:
            return existing["id"]
        raise ValueError("same version_date but different content: source changed without a new version date")

    if status == "current":
        conn.execute(
            "UPDATE instrument_versions SET status='historical' WHERE instrument_id=? AND status='current'",
            (instrument_id,),
        )
    cur = conn.execute(
        "INSERT INTO instrument_versions(instrument_id,version_date,status,source_url,fetched_at,content_hash) "
        "VALUES (?,?,?,?,?,?)",
        (instrument_id, version_date, status, source_url, now_iso(), doc_hash),
    )
    vid = cur.lastrowid
    for p in provisions:
        conn.execute(
            "INSERT INTO provisions(version_id,section,subsection,heading,text,content_hash) VALUES (?,?,?,?,?,?)",
            (vid, str(p["section"]), p.get("subsection", ""), p.get("heading", ""), p["text"], sha256(p["text"])),
        )
    conn.commit()
    return vid


def mark_verified(conn, version_id: int, when: str = None):
    """Call ONLY after re-checking status with the authoritative source."""
    conn.execute("UPDATE instrument_versions SET last_verified_at=? WHERE id=?", (when or now_iso(), version_id))
    conn.commit()


def log_sync(conn, source_id: str, outcome: str, detail: str = "", started_at: str = None):
    conn.execute(
        "INSERT INTO source_sync_runs(source_id,started_at,finished_at,outcome,detail) VALUES (?,?,?,?,?)",
        (source_id, started_at or now_iso(), now_iso(), outcome, detail),
    )
    conn.commit()
