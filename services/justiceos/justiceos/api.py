"""FastAPI layer (pip install fastapi uvicorn). Core modules are stdlib-only; this file is the only
one needing third-party packages. NOTE: not executed in the authoring sandbox (FastAPI unavailable)."""
import os
from fastapi import Depends, FastAPI, Query
from pydantic import BaseModel

from . import referrals, retrieval
from .citations import Citation, JURS, Status, gate, verify, verify_text
from .db import connect
from .safety import triage

app = FastAPI(title="JusticeOS API", version="0.1.0")
DISCLAIMER = "General legal information only. Not legal advice. Consult a qualified Queensland solicitor."


def get_conn():
    conn = connect(os.environ.get("JUSTICEOS_DB", "justiceos.db"))
    try:
        yield conn
    finally:
        conn.close()


class QueryIn(BaseModel):
    question: str
    jurisdiction: str = "AU-QLD"


class VerifyIn(BaseModel):
    text: str


def _result_dict(r):
    return {"citation": r.citation.raw, "status": r.status.value, "detail": r.detail,
            "version_date": r.version_date, "source_url": r.source_url, "last_verified_at": r.last_verified_at}


@app.get("/api/v1/health")
def health():
    return {"ok": True}


@app.get("/api/v1/sources/status")
def sources_status(conn=Depends(get_conn)):
    n = conn.execute("SELECT count(*) FROM instruments").fetchone()[0]
    last = conn.execute("SELECT * FROM source_sync_runs ORDER BY id DESC LIMIT 1").fetchone()
    return {"instruments": n,
            "last_sync": dict(last) if last else None,
            "note": "0 instruments means NOTHING has been ingested, not that the law is empty."}


@app.get("/api/v1/legislation/search")
def search(q: str, jurisdiction: str = None, limit: int = Query(10, le=50), conn=Depends(get_conn)):
    return [dict(r) for r in retrieval.search(conn, q, jurisdiction, limit)]


@app.post("/api/v1/citations/verify")
def verify_citations(body: VerifyIn, conn=Depends(get_conn)):
    results = verify_text(conn, body.text)
    return {"all_confirmed": gate(results), "checks": [_result_dict(r) for r in results]}


@app.get("/api/v1/referrals")
def get_referrals():
    return referrals.load()


@app.post("/api/v1/legal/query")
def legal_query(body: QueryIn, conn=Depends(get_conn)):
    t = triage(body.question)
    base = {"jurisdiction": body.jurisdiction, "disclaimer": DISCLAIMER, "professional_review_required": True,
            "triage": {"level": t.level, "message": t.message}, "referrals": referrals.by_ids(t.referral_ids)}
    if t.level == "emergency":
        return {**base, "answer_type": "emergency_routing", "provisions": []}
    hits = retrieval.search(conn, body.question, body.jurisdiction, 5)
    provisions = []
    for h in hits:
        c = Citation(f"{h['title']} s {h['section']}{h['subsection']}", h["title"], h["jurisdiction"],
                     h["section"], h["subsection"])
        provisions.append({**dict(h), "check": _result_dict(verify(conn, c))})
    return {**base, "answer_type": "retrieved_provisions_only", "answer": None,
            "explanation_status": "generation_not_configured", "provisions": provisions}
