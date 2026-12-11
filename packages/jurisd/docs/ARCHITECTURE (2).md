# Architecture (MVP)

Modular monolith, one process. Core is stdlib-only so it runs in Termux.

```
user -> safety.triage -> retrieval (exact + FTS) -> [Explainer: LLM, untrusted]
                                                        |
                              citations.verify_text -> gate -> release or withhold
ingest (local JSON | QLD API | Federal Register) -> ingest.store -> SQLite
```

| Concern | MVP choice | Upgrade trigger |
|---|---|---|
| Store/search | SQLite + FTS5 | multi-user, concurrency, semantic search -> Postgres (+pgvector) |
| API | FastAPI | - |
| LLM | pluggable `Explainer`, off by default | - |
| Jobs | cron / manual `run()` | many sources -> Celery/RQ |
| Frontend | not built yet; PWA later | - |
| Hosting | local / one AU-region VM | real users |

Invariants (enforced in code, covered by tests):
- Status comes from the source, never from download success.
- `last_verified_at` is set only by `mark_verified`.
- A version with zero provisions is rejected.
- Same version date with different content is rejected.
- Failed syncs are logged.
- No substantive answer is released unless it has at least one citation and all are `CONFIRMED`.

## Data model
`legal_sources` -> `instruments` -> `instrument_versions` -> `provisions` (+ `provisions_fts`), plus `source_sync_runs`.
Not built yet: users, matters, documents, audit_logs, ai_sessions (add with auth; keep audit logs free of document content).

## API (`/api/v1`)
`GET health`, `GET sources/status`, `GET legislation/search`, `POST citations/verify`, `POST legal/query` (triage + retrieval, no generation), `GET referrals`.
Auth, documents, matters: not built.

## Roadmap (rough, solo, part-time; estimates not commitments)
1. Federal Register + QLD connectors, real ingestion of 3-5 Acts (tenancy, ACL, Fair Work). 
2. Section parser for real XML/HTML; amendment/version diff.
3. Plug in an Explainer behind `guarded_explain`; build a 100-question accuracy set.
4. Auth, matters, document upload with scanning.
5. Qld practitioner review and privacy assessment before any public use.
