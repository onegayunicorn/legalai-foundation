# Foundation architecture

## Decision

Keep two bounded contexts in one repository:

1. **`jurisd`** is the source-backed research adapter. It owns the MCP/CLI compatibility surface, AustLII and Exa fallback behavior, AGLC4 citation formatting, local data modules, document fetching, and operator-controlled module installation.
2. **JusticeOS** is the guarded information service. It owns the local source store, versioned provisions, deterministic citation checks, FTS retrieval, risk triage, referrals, and the read-oriented `/api/v1` API.

This is a monorepo, not a distributed microservice deployment. The split gives the future dashboard stable boundaries while keeping local/offline operation possible.

## Request flow

```text
Dashboard (future)
  ├── read/query/verify/referral requests ──> JusticeOS API
  └── research/MCP workflows ──────────────> jurisd MCP/CLI

JusticeOS: triage -> retrieve -> verify -> return source-backed provisions
jurisd: source adapter -> normalize -> cite/cache/module -> expose curated tools
```

No language model is in the critical path of citation verification. If a future model adapter is added, its draft must be treated as untrusted output and pass the existing citation gate before release.

## Reality Engine integration boundary

The supplied Reality Engine notes describe an offline deterministic statement compiler and a dashboard adapter, but the referenced project was not present in this checkout. JusticeOS therefore integrates the documented event contract without importing Android screens or trusting release-note claims. `reality_events.py` accepts the structured `reality.statement.compiled` payload, validates bounded fields and scores, drops raw/storage metadata, and marks F2/F3 signals for human review. These events represent user language and stated intention only; they do not establish eligibility, deadlines, legal strategy, or an attorney-client relationship.

## Data contracts

Every ingested instrument version needs an instrument identity, jurisdiction, title, source identity, source URL, version date, status supplied by the source, content hash, and verification timestamp. Provisions are addressed by section and subsection. A source sync run is recorded for both success and failure so an empty corpus cannot be mistaken for a successful empty result.

## Dashboard seam

The dashboard may initially use:

- `GET /api/v1/health`
- `GET /api/v1/sources/status`
- `GET /api/v1/legislation/search?q=...&jurisdiction=...`
- `POST /api/v1/citations/verify`
- `GET /api/v1/referrals`
- `POST /api/v1/legal/query`

These endpoints currently expose information and retrieval state, not legal advice. A production dashboard must add authentication/authorization, request limits, audit logging, CSRF/CORS policy, upload scanning, and an explicit privacy/data-retention policy before accepting user documents.

The Reality Engine bridge is a separate, local serialization seam. It must not be used to bypass source retrieval, citation verification, consent, or human review.

## Deliberate non-goals

The foundation does not claim to provide automatic amendment graphs, semantic embeddings, a production document archive, case-law verification, an LLM provider, user accounts, or a compliance conclusion. Those are separate increments requiring authoritative data and domain review.
