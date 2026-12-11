# Supplied archive review

## Inputs

- `legalai.zip` — 589 files, approximately 34 MB after extraction.
- `⚖️ Sovereign Legal Agent☆ — Blueprint.pdf` — 1.8 MB, text-extractable.

## Findings

The archive contains an authored TypeScript project named `jurisd`, a Python/SQLite scaffold named JusticeOS, the blueprint, and a large static browser capture. The capture contains duplicated HTML pages, analytics and CDN/vendor JavaScript, Cloudflare challenge scripts, fonts, search caches, and downloaded site assets. It is useful as provenance for the starting materials but is not an application source tree.

The blueprint describes document ingest, clause indexing, cross-reference, comparison, plain-language summaries, citation/evidence ledgers, and educational-only compliance flags. It also mandates a disclaimer on every page and report. It includes a Queensland Legal Aid prompt blueprint and a generic software-architecture meta-prompt. These are requirements and design notes, not verified legal content.

## Retained

- Authored `jurisd` TypeScript source, tests, docs, package metadata, container/deployment scaffolding, and skills.
- Authored JusticeOS Python source, tests, referral data, and synthetic fixture.
- The original blueprint PDF and extracted text under `reference/`.
- A normalized monorepo README and architecture note.

## Excluded

- `_external/`, `cdn-cgi/`, `__data/`, analytics, fonts, challenge payloads, and duplicate captured pages.
- Runtime/build artifacts such as `dist/`, databases, caches, and dependency installs.
- No PDF was found besides the supplied blueprint; no real statutory corpus was inferred from the captured HTML.

## Risk notes

The uploaded materials contain legal-domain language and some future-facing claims. The repository therefore keeps synthetic fixtures visibly marked as synthetic, preserves source URLs and licence fields in the data model, and avoids claiming that a captured web page is current law. Before enabling live ingestion, confirm source terms, authentication, rate limits, update semantics, and jurisdictional coverage with the authoritative provider.
