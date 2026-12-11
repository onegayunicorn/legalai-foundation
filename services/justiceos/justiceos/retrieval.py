"""Exact (section-aware) and full-text retrieval. Current versions only unless told otherwise."""
import re


def get_provision(conn, jurisdiction, title, section, subsection="", include_historical=False):
    q = """
    SELECT p.*, v.version_date, v.status, v.source_url, v.last_verified_at, i.title, i.jurisdiction
    FROM provisions p
    JOIN instrument_versions v ON v.id = p.version_id
    JOIN instruments i ON i.id = v.instrument_id
    WHERE i.jurisdiction = ? AND lower(i.title) = lower(?) AND p.section = ? AND p.subsection = ?
    """
    if not include_historical:
        q += " AND v.status = 'current'"
    q += " ORDER BY v.version_date DESC LIMIT 1"
    return conn.execute(q, (jurisdiction, title, section, subsection)).fetchone()


def search(conn, query: str, jurisdiction: str = None, limit: int = 10):
    tokens = re.findall(r"\w+", query)
    if not tokens:
        return []
    match = " OR ".join(f'"{t}"' for t in tokens)
    sql = """
    SELECT p.id, p.section, p.subsection, p.heading, p.text,
           i.title, i.jurisdiction, v.version_date, v.status, v.source_url, v.last_verified_at,
           bm25(provisions_fts) AS score
    FROM provisions_fts
    JOIN provisions p ON p.id = provisions_fts.rowid
    JOIN instrument_versions v ON v.id = p.version_id
    JOIN instruments i ON i.id = v.instrument_id
    WHERE provisions_fts MATCH ? AND v.status = 'current'
    """
    params = [match]
    if jurisdiction:
        sql += " AND i.jurisdiction = ?"
        params.append(jurisdiction)
    sql += " ORDER BY score LIMIT ?"
    params.append(limit)
    return conn.execute(sql, params).fetchall()
