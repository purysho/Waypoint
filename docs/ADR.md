# Architecture decisions & deviations
ADR-001 (spec): deterministic policy wp-policy-1, no AI — implemented as pure `advise()` with exact integer cross-multiplication; G01–G20 golden tests.
ADR-002: aggregate counts only, no rosters/IDs — implemented.
ADR-003: manual tally, no scanner/server — implemented.
ADR-004: frozen snapshots; corrections as linked new rounds; edits append revisions — implemented.
ADR-005: static local-first PWA (service worker app-shell precache, no data caching) — implemented; formal offline verification pending.
ADR-006: single localStorage envelope `purysho-waypoint-1`, validated mutations, recovery payload on corruption, storage-event second-tab warning — implemented (Web Locks not used; single-writer warning shown instead).

**Stack deviation (recorded):** spec §5.1 prescribes Vite+React+TypeScript+Vitest/Playwright. This preview deliverable uses dependency-free ES modules with the identical domain/UI contract and `node:test` (zero runtime dependencies, no build step), because the preview environment serves static files directly. Rationale: preserves the P0 functional/security contract and offline story; a Vite/TS port can reuse `domain.js` logic verbatim. Owner decision needed if canonical stack is a release gate.
