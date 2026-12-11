# Content and integration audit — 2026-12-12

## Scope and evidence quality

The supplied text files are conversation transcripts and release notes. They are not source code, test logs, signed build evidence, or a checkout of the referenced Caseboard or Reality Engine projects. The local environment contains the LegalAI Foundation repository, but not `/home/ubuntu/reality-engine-app`, the Android APK, the reusable skill archive, or the Caseboard frontend source. Claims such as “0 errors”, “Gradle release build passed”, “APK Signature Scheme v2 verified”, and “GitHub Pages audited” are therefore treated as reported claims, not independently verified facts.

## Content groups

1. **Caseboard workspace**: a static/dashboard legal-aid UI with local profile controls, GitHub publishing, PWA install behavior, and a floating AI prompt.
2. **Reality Engine**: an offline deterministic Android statement compiler with `SELF → action → object`, F-layers, local history/settings, release evidence, and a dashboard adapter.
3. **Legal-aid bridge**: a proposal to expose structured statement events to a legal-aid dashboard.

## Findings

### High priority: legal-answer safety

The transcript itself identifies the main defect: a general AI copilot can answer legal questions without jurisdiction-aware retrieval or citations. The existing foundation already provides a better boundary: deterministic retrieval and citation verification in JusticeOS, and source-backed research tools in `jurisd`. Any future Caseboard AI path should either summarise user-provided documents or route through those verified services. A prompt-only disclaimer is not sufficient control.

### High priority: local account and confidentiality claims

A browser-local sign-up/sign-in flow does not provide account security, multi-device identity, recovery, or access control. A salted password hash in local storage does not encrypt the case data it is supposed to protect. Until a real threat model and encrypted storage are implemented, it must be labelled a local profile/preferences feature and must not imply confidentiality.

Browser voice recognition may send audio or transcripts to a browser/vendor service. Uploaded documents may also leave the device if sent to a model provider. The dashboard needs per-item consent, provider disclosure, redaction controls, retention/deletion behavior, and an offline mode before handling sensitive legal material.

### High priority: GitHub token handling

Pasting a token into third-party or generated frontend code is unsafe. If in-app publishing remains, use a short-lived fine-grained token scoped to one repository and minimum permissions, never persist it in case data, and show the user exactly what it can do. Prefer pushing from a trusted local development environment. The LegalAI Foundation does not add a GitHub token flow.

### Medium priority: Android release posture

The reported Android artifacts were debug-signed and suitable only for local sideload/testing. A production release requires a separately controlled upload key, secret management, package-ID confirmation, reproducible evidence, and explicit publication approval. “PQC” or secure-storage claims must not be presented as implemented without concrete primitives and tests.

### Medium priority: UI/deployment drift

The transcript reports a mismatch between the miniapps.ai version and GitHub Pages version, then later says the Pages audit could not be independently verified. Treat the canonical deployed URL and repository as separate release targets until a build provenance check connects commit, deployment, and assets. Console cleanliness is not a substitute for functional, accessibility, security, and source-content tests.

### Scope control

The 3D board, voice features, and generic AI copilot are not required for the source-backed legal-information foundation. Keep them outside the critical legal retrieval path. The dashboard should start with search, provision display, citation status, referrals, and human-review routing.

## Implemented integration boundary

This repository now includes:

- `services/justiceos/justiceos/reality_events.py` — validates the documented structured event fields, accepts either an event envelope or payload, ignores unknown/storage fields including `raw`, and emits a disclaimer-bearing intake signal.
- `services/justiceos/data/reality-statement-event.schema.json` — machine-readable payload schema.
- `services/justiceos/tests/test_reality_events.py` — deterministic contract and safety tests.

The bridge deliberately does **not** implement the Android parser, classify legal eligibility, calculate deadlines, infer jurisdiction, or call cloud AI. `subject`, `predicate`, and `object` remain statements of user language/intention. F2/F3 signals are marked for human review; this is routing metadata, not a legal conclusion.

## Recommended next gates

1. Import the actual Reality Engine package or adapter only after it is available, then run its own tests and this contract test suite together.
2. Define consent, redaction, retention, deletion, and provider-disclosure behavior before connecting Caseboard uploads or voice input.
3. Replace any general legal copilot response path with source-backed retrieval plus citation verification, or restrict it to document organisation/summarisation.
4. Add deployment provenance: repository commit → build artifact checksum → Pages deployment.
5. Keep production Android signing and any external publication behind explicit release gates; never commit keystores, service-account files, tokens, or user data.
