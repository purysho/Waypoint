# Contributing

- Run `npm run verify` before opening a PR (26 domain tests + syntax checks).
- Domain logic lives in `public/domain.js` — pure, no DOM/storage/time/random. Keep golden cases G01–G20 green; add a test for any policy change (and bump the policy version if semantics change).
- Never claim diagnosis, mastery, or learning gains in UI copy, docs, or release notes. Counts ≠ causes.
- Starter content must be original, start as `draft_review_pending`, and pass `validatePlan`. No invented curriculum codes.
- Screenshots in `marketing/screenshots/` must be genuine captures: `node scripts/capture-screenshots.mjs`.
- No new runtime dependencies without ADR discussion in `docs/ADR.md`.
