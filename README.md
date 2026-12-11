# LegalAI Foundation

A source-backed Australian legal information foundation assembled from the supplied `jurisd` and JusticeOS work. The repository intentionally separates deterministic legal research infrastructure from any future user-facing dashboard or model adapter.

## Product boundary

This is an analytical, educational, and reference tool. It is not a solicitor, does not provide legal advice, and does not replace a qualified legal professional. The system is designed to keep source, currency, citation, provenance, and safety state visible rather than presenting generated text as authoritative.

## Monorepo layout

- `packages/jurisd/` — TypeScript MCP server, CLI, AustLII/source adapters, citation/bibliography tools, local data-module support, and document fetching.
- `services/justiceos/` — Python/SQLite Queensland-first service foundation for ingestion, deterministic citation verification, retrieval, safety triage, referrals, and a guarded API surface.
- `docs/` — integration decisions and the archive review.
- `reference/` — the supplied blueprint PDF and its extracted text, retained for traceability.

The captured website files, analytics scripts, CDN payloads, duplicate pages, and generated browser assets from the upload are not part of the product source. They remain in the original archive, not in this repository.

## Quick start

```bash
npm ci --legacy-peer-deps
npm run build
npm run test:ts
npm run test:python
npm run lint
npm run format:check
```

Run the Python API after installing its optional dependencies:

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r services/justiceos/requirements.txt
JUSTICEOS_DB=justiceos.db uvicorn justiceos.api:app --app-dir services/justiceos --reload
```

Run the TypeScript MCP server with `npm start --workspace jurisd` after building. The default transport is stdio; set `MCP_TRANSPORT=http` and `PORT=3000` for the HTTP adapter.

## Dashboard handoff

A future dashboard should consume stable read-oriented endpoints and MCP tools, not reach into SQLite or package internals. The first integration seam is the JusticeOS `/api/v1` API and the `jurisd` MCP compatibility surface. Authentication, tenancy, document upload policy, and a production database are intentionally not claimed as complete foundations yet.

## Source and legal-content posture

The included Python fixture is explicitly synthetic and is not real law. Live legal content must be ingested only from an authoritative source with a recorded licence/attribution posture, version date, source URL, and verification timestamp. A successful network request is never treated as proof that a document is current.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/INGESTION-REPORT.md`](docs/INGESTION-REPORT.md), and the package documentation under `packages/jurisd/docs/` before extending the system.
