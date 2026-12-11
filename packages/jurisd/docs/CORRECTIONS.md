# Audit of the pasted blueprint (and the review of it)

Status key: **ERROR** = factually or logically wrong. **GAP** = missing and matters. **UNVERIFIED** = may be true, nothing here proves it.

## Errors and logic problems
1. **ERROR - "Queensland first" cannot cover the proposed topics with Queensland law alone.** Employment (Fair Work Act 2009 Cth), consumer (Australian Consumer Law, Cth, plus Qld Fair Trading), and family law (Family Law Act 1975 Cth) are mainly Commonwealth. Only tenancy and Qld domestic violence are mostly state. The Federal Register of Legislation connector is MVP scope, not a later phase.
2. **ERROR - Budget and schedule contradict each other.** 22 weeks of "properly staffed" work costs far more than AUD 31k-64k. That range only fits a solo or lean prototype. Pick one and size the other to it.
3. **ERROR - "Citation verifier" is described as an AI agent.** Verification must be deterministic code (see `citations.py`). An LLM checking an LLM's citations is not verification.
4. **ERROR - `source_verified: true/false` is too coarse.** "Provision exists in our copy" is not "answer is correct" and not "law is current". The scaffold uses graded statuses, and `CONFIRMED` is defined narrowly.
5. **ERROR - Privacy framing.** The Qld Information Privacy Act 2009 binds Queensland public sector agencies, not a private app. A private operator is governed by the Privacy Act 1988 (Cth) / APPs (subject to the small-business exemption analysis) plus the Notifiable Data Breaches scheme. Get this assessed rather than listing both.
6. **ERROR - Over-built stack for an MVP.** Next.js + FastAPI + Postgres + pgvector + Redis + Celery + OpenTelemetry/Prometheus/Grafana + Terraform before one provision is ingested. Start: FastAPI + SQLite FTS5, add Postgres/pgvector when retrieval quality, not fashion, demands it. Tailwind and "Bootstrap-compatible" is redundant.
7. **ERROR - PyMuPDF** is AGPL (or commercial licence). Check that before building a closed or hosted product on it. Alternatives: pypdf, pdfminer.six, pdfplumber.
8. **ERROR (my earlier prompts) - Legal Aid Queensland Act is 1997, not 2011; the tenancy Act is the Residential Tenancies and Rooming Accommodation Act 2008, not 2021.** Both should be re-checked on legislation.qld.gov.au before use.

## Gaps
- **GAP - Case law is not verifiable** by the citation module yet. Any `[year] COURT n` citation is flagged `unsupported_citation_type` and blocks release. Needs a licensed or permitted source.
- **GAP - AustLII:** its terms restrict automated bulk access. Link out; do not scrape.
- **GAP - Unauthorised legal practice.** "Level 2: personalised issue assessment" can amount to legal advice. The Legal Profession Act 2007 (Qld) restricts who may engage in legal practice. A disclaimer does not fix this. Get a Queensland practitioner's opinion before Level 2.
- **GAP - Audit logs vs deletion.** Immutable audit logs must never contain document content or the right to delete user documents is defeated.
- **GAP - Sovereign Legal Agent vs JusticeOS** are two different products (local-first JS tool vs hosted multi-user service). Share one core (`ingest`, `citations`, `retrieval`) and decide the front end per product.
- **GAP - Triage is only keywords.** Emergency routing needs expert-reviewed patterns and testing.

## Unverified (do not ship until checked)
- Everything about the Queensland Legislation API (endpoints, auth, token refresh, XML/QuILLS, version comparison, licence). `ingest/qld_api.py` is a skeleton for this reason.
- All phone numbers and hours in `data/referrals.json` (`verified_at` is null on purpose).
- Contents of the "uploaded PDFs": not visible to the reviewer, so nothing derived from them is confirmed.
- The "zero corpus" status: means nothing was ingested, not that nothing exists.

## Review document: agreed and added
Agreed with its 7 points. Added by this audit: items 1-8 above (notably the Commonwealth-law gap, deterministic verification, the budget/schedule contradiction, the privacy-law mix-up and the AGPL issue), none of which it raised.

## Cosmetic
Remove the ChatGPT-hosted image URLs and `utm_source=chatgpt.com` tracking from any shared copy.
