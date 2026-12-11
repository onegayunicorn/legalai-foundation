"""Deterministic citation checking. This is plain code on purpose: NOT an LLM 'agent'.

What a CONFIRMED result means: the cited provision exists in OUR stored copy of a version that the
source reported as current, and we re-confirmed that status recently. It does NOT mean the answer's
legal reasoning is correct, or that the provision applies to the user's facts.
"""
import re
from dataclasses import dataclass
from datetime import datetime, timezone, timedelta
from enum import Enum
from typing import Optional

JURS = {"Qld": "AU-QLD", "Cth": "AU-CTH", "NSW": "AU-NSW", "Vic": "AU-VIC",
        "SA": "AU-SA", "WA": "AU-WA", "Tas": "AU-TAS", "NT": "AU-NT", "ACT": "AU-ACT"}
_JUR_RE = "|".join(JURS)
_WORD = r"(?:[A-Z][\w'’&\-]*|of|and|the|for|in|on|to|with)"
_TITLE = rf"{_WORD}(?: {_WORD})*? (?:Act|Regulation) \d{{4}}"
_SEC = r"(?:s|ss|section) ?(?P<sec>\d+[A-Z]{0,2})(?P<sub>(?:\([A-Za-z0-9]+\))*)"

_REVERSE = re.compile(rf"{_SEC} of the (?P<title>{_TITLE}) \((?P<jur>{_JUR_RE})\)")
_FORWARD = re.compile(rf"(?P<title>{_TITLE}) \((?P<jur>{_JUR_RE})\)(?:,? {_SEC})?")
_CASE = re.compile(r"\[\d{4}\]\s+[A-Z][A-Za-z]{1,10}\s+\d+|\(\d{4}\)\s+\d+\s+[A-Z][A-Za-z]+\s+\d+")
_LEADING = {"under", "in", "see", "the", "of", "and", "for", "on", "to", "with", "also", "per", "by", "at", "a"}


class Status(str, Enum):
    CONFIRMED = "confirmed"
    STALE = "found_but_currency_not_recently_verified"
    SUBSECTION_UNCHECKED = "section_found_subsection_unchecked"
    HISTORICAL_ONLY = "historical_only"
    PROVISION_NOT_FOUND = "provision_not_found"
    INSTRUMENT_NOT_FOUND = "instrument_not_found"
    UNSUPPORTED_TYPE = "unsupported_citation_type"   # e.g. case law: not verifiable yet


@dataclass
class Citation:
    raw: str
    title: str
    jurisdiction: Optional[str]
    section: Optional[str] = None
    subsection: str = ""


@dataclass
class Result:
    citation: Citation
    status: Status
    detail: str = ""
    version_date: Optional[str] = None
    source_url: Optional[str] = None
    last_verified_at: Optional[str] = None


def extract(text: str) -> list:
    """Find statute citations and flag case citations (which we cannot verify yet)."""
    out, taken = [], []
    for m in _REVERSE.finditer(text):
        taken.append(m.span("title"))
        out.append(Citation(m.group(0), m.group("title"), JURS[m.group("jur")], m.group("sec"), m.group("sub") or ""))
    for m in _FORWARD.finditer(text):
        s, e = m.span("title")
        if any(s < te and ts < e for ts, te in taken):
            continue
        out.append(Citation(m.group(0), m.group("title"), JURS[m.group("jur")], m.group("sec"), m.group("sub") or ""))
    for m in _CASE.finditer(text):
        out.append(Citation(m.group(0), m.group(0), None))
    return out


def _find_instrument(conn, jurisdiction, title):
    words = title.split()
    for k in range(len(words)):
        cand = " ".join(words[k:])
        row = conn.execute(
            "SELECT * FROM instruments WHERE jurisdiction=? AND lower(title)=lower(?)", (jurisdiction, cand)
        ).fetchone()
        if row:
            return row
    return None


def _clean_title(title):
    words = title.split()
    while words and words[0].lower() in _LEADING:
        words.pop(0)
    return " ".join(words)


def _lookup(conn, version_id, section, subsection):
    """Return (row, exact: bool). Walk up from the cited subsection to its ancestors."""
    parts = re.findall(r"\([A-Za-z0-9]+\)", subsection)
    chain = ["".join(parts[:n]) for n in range(len(parts), -1, -1)]
    for sub in chain:
        row = conn.execute(
            "SELECT * FROM provisions WHERE version_id=? AND section=? AND subsection=?",
            (version_id, section, sub)).fetchone()
        if row:
            return row, sub == subsection
    return None, False


def verify(conn, c: Citation, now: datetime = None, max_age_days: int = 30) -> Result:
    now = now or datetime.now(timezone.utc)
    if c.jurisdiction is None:
        return Result(c, Status.UNSUPPORTED_TYPE, "case-law citations cannot be verified yet; treat as unverified")
    inst = _find_instrument(conn, c.jurisdiction, c.title)
    if not inst:
        return Result(c, Status.INSTRUMENT_NOT_FOUND, f"'{_clean_title(c.title)}' is not in the stored corpus")
    versions = conn.execute(
        "SELECT * FROM instrument_versions WHERE instrument_id=? ORDER BY version_date DESC", (inst["id"],)
    ).fetchall()
    current = next((v for v in versions if v["status"] == "current"), None)

    if c.section is None:
        if not current:
            return Result(c, Status.HISTORICAL_ONLY, "no version of this instrument is marked current")
        return _freshness(c, current, now, max_age_days, "instrument-level citation")

    if current:
        row, exact = _lookup(conn, current["id"], c.section, c.subsection)
        if row and exact:
            return _freshness(c, current, now, max_age_days, "")
        if row:
            return Result(c, Status.SUBSECTION_UNCHECKED,
                          f"section {c.section} found, but '{c.subsection}' could not be checked",
                          current["version_date"], current["source_url"], current["last_verified_at"])
    for v in versions:
        if v is current:
            continue
        row, exact = _lookup(conn, v["id"], c.section, c.subsection)
        if row and exact:
            return Result(c, Status.HISTORICAL_ONLY,
                          f"found only in a non-current version ({v['status']}, {v['version_date']})",
                          v["version_date"], v["source_url"], v["last_verified_at"])
    return Result(c, Status.PROVISION_NOT_FOUND, f"section {c.section}{c.subsection} not found in stored text")


def _freshness(c, version, now, max_age_days, note):
    lv = version["last_verified_at"]
    ok = False
    if lv:
        ok = now - datetime.fromisoformat(lv) <= timedelta(days=max_age_days)
    status = Status.CONFIRMED if ok else Status.STALE
    detail = note or ("" if ok else "currency not confirmed within the allowed window")
    return Result(c, status, detail, version["version_date"], version["source_url"], lv)


def verify_text(conn, text, now=None, max_age_days=30) -> list:
    return [verify(conn, c, now, max_age_days) for c in extract(text)]


def gate(results: list) -> bool:
    """Release rule for a substantive legal answer: at least one citation, and every one CONFIRMED."""
    return bool(results) and all(r.status is Status.CONFIRMED for r in results)
