# Waypoint — Handoff (WP-SRS-001)

Project / version: Purysho/Waypoint v0.1.0 technical preview
Commit or source revision: working tree (no git commit made in this environment)
Last completed milestone: B05 core (B06 partial: SW + responsive preview; B07 docs)
Current disposition: **technical preview** (development candidate for offline/projection formal gates)
Environment: Freecode Cloud preview (Chromium), Node v24.24.0 (domain tests)
Changed files and why: public/{index.html,app.js,author.js,live.js,domain.js,store.js,starter.js,theme.css,sw.js,manifest.webmanifest}; tests/domain.test.mjs; README.md; docs/*; LICENSE kept from template (MIT)

Commands actually executed and outcomes:
- `node --test tests/domain.test.mjs` → 26 pass, 0 fail (G01–G20 + properties + CSV + starter validation)
- `node --check` on all modules → SYNTAX_OK
- Browser preview: Library loads 8 drafts; Run → draft acknowledgement → Freeze → tally 12/21/5/2 (N=40) → "Recommendation: Investigate", option A flagged, interpretations shown, decision buttons present. Bugs found & fixed during preview: tally draft reset on re-render; committed round bounced back to tally (now shows advice until decision, then fresh-tally/probe actions).

Requirement matrix (summary; PASS = verified in preview/tests):
F01 PASS (direct Library, resume paused in Live) · F02 PASS · F03 PASS · F04 PASS (blank=unknown) · F05 PASS · F06 PASS · F07 PASS (freeze clone; edits append revision) · F08 PASS · F09 PASS* (projector BroadcastChannel sanitised view; pop-up fallback; *formal two-window test NOT RUN) · F10 PASS · F11 PASS (tests) · F12 PASS · F13 PASS (G01–G20) · F14 PASS · F15 PASS · F16 PASS (descriptive, guarded) · F17 PASS · F18 PASS (persist/resume) · F19 PASS · F20 PASS (validated import, merge-abort-on-conflict, replace) · F21 PASS (CSV injection test; print pupil doc separate public payload) · F22 PASS · F23 PASS (scoped delete; export offered) · F24 PARTIAL (SW precache implemented; formal offline reload NOT RUN in preview) · F25 PASS (8 drafts + ack) · CANONICAL STACK DEVIATION: spec Vite+React+Vitest/Playwright replaced with zero-dependency ES modules + node:test in this preview environment (ADR-001 in docs/ADR.md) — same domain contract, no runtime deps.

Policy version and fixture results: wp-policy-1; G01–G20 all pass; exact-integer comparisons; no progress on coverage/minAnswered/unknown-N failures.
Seed content review status: 8/8 validate; all draft_review_pending; keys hand-checked in tests; independent educator review NOT RUN.
Offline / network test conditions and result: NOT RUN (formal reload-offline); preview showed 8 same-origin requests, 0 outside, 0 failed.
Security/privacy/accessibility: text-only rendering (createTextNode), unsafe-key rejection, CSV neutralisation (tested), no PII fields; labels/focus/44px targets implemented, contrast tokens per §4.3; formal WCAG audit NOT RUN; Safari/Firefox NOT RUN.
Archive paths, checksums: `Waypoint.zip` (49 files, GitHub Desktop-ready) built by `scripts/package-zip.py`; SHA256 recorded in `SHA256SUMS.txt` and verified against the ZIP (CRC OK).
GitHub packaging fixes applied after first publish: committed `package-lock.json` (+ removed from `.gitignore`; workflows use `npm ci`/`cache: npm` on Node 22); generated `desktop/icon.ico` + `icon.icns` via `scripts/make-icons.py`, added package `author`, pinned electron `33.4.11`; Release workflow splits per-OS artifact uploads into one `publish` job (`max-parallel: 1`); Pages workflow pairs `upload-pages-artifact@v4` with `deploy-pages@v4` (v3/v4 mismatch caused “Found 0 artifact(s)”); README download badges link to `releases/latest/download/…` for `.exe`/`.dmg`/`.AppImage`.
Projector fixes: teacher tab heartbeats pupil-safe view every 3s (10s stale timer fires only on genuine disconnect); fresh rounds (no Round yet) broadcast on pairing; projector channel/heartbeat now live in one shared `window.__wpProjState` object so re-renders cannot orphan the window or re-send stale seq/revealed state (`window.__wpBroadcast` always points at the latest render).
Outstanding blockers: Gates E (teacher experiment), F (name clearance), formal offline + dual-window projector verification, independent content review, full Vite/Playwright port if owner requires canonical stack.
Next action: owner rehearsal with 40-pupil synthetic tally on classroom projector; then run §1.4 experiment.
Rollback/recovery: Settings → Download recovery payload (on corruption) or Export backup; Delete-all is Waypoint-key scoped only.
External release status: NOT authorised / not published by agent.
