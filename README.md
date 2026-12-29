<p align="center">
  <img src="marketing/hero.svg" alt="Waypoint — know where to go next" width="100%">
</p>

# Waypoint

**Know where to go next.** Waypoint turns a quick whole-class check of understanding into a defensible next teaching decision. Project one hinge question, collect responses simultaneously (cards, fingers, whiteboards or paper), enter the aggregate counts, and see the evidence, competing explanations, and a transparent recommendation — then you decide.

> **Counts show what pupils selected — not why.** Waypoint never diagnoses an individual pupil, estimates mastery, or claims learning gains. Recommendations are adjustable heuristics (policy `wp-policy-1`) that you can override; overrides are recorded with your reason.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0--technical%20preview-blue.svg)](#status)
[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-live-brightgreen.svg)](https://purysho.github.io/Waypoint/)

## Download

[![Download Waypoint for Windows x64](https://img.shields.io/badge/Download-Windows%20x64-0078D6?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/purysho/Waypoint/releases/latest/download/Waypoint-Windows-Setup.exe)
[![Download Waypoint for macOS](https://img.shields.io/badge/Download-macOS%20Universal-555555?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/purysho/Waypoint/releases/latest/download/Waypoint-macOS.dmg)
[![Download Waypoint for Linux](https://img.shields.io/badge/Download-Linux%20AppImage-FCC624?style=for-the-badge&logo=linux&logoColor=black)](https://github.com/purysho/Waypoint/releases/latest/download/Waypoint-Linux.AppImage)

The Windows installer is one-click. macOS and Linux builds are not code-signed yet, so the first launch shows a warning — see [Desktop installers](#desktop-installers-windows-macos-linux). Every version is on the [Releases page](https://github.com/purysho/Waypoint/releases).

▶️ **[Open Waypoint — live demo](https://purysho.github.io/Waypoint/)** — no install needed; same local-first app, data stays in your browser.

|  |  |
| --- | --- |
| ![Library](marketing/screenshots/01-library.png) | ![Author](marketing/screenshots/02-author.png) |
| **Library** — starter plans, filter, Run | **Author** — question, interpretations, probe |
| ![Live question](marketing/screenshots/03-live-question.png) | ![Live result](marketing/screenshots/04-live-result.png) |
| **Live** — project the question, enter counts | **Evidence first** — counts, then recommendation |
| ![History](marketing/screenshots/05-history.png) | |
| **History** — frozen evidence, your actual decision | |

## How it works (3 steps)

1. **Prepare** — pick a draft starter plan in Library (review the key first) or write your own in Author: one concept, 2–6 options, one key, plausible distractors, optional follow-up probe.
2. **Run** — Live → freeze the plan revision → project the pupil-safe view → pupils respond simultaneously. No devices, accounts, or class list needed.
3. **Decide** — enter eligible + counts (blank ≠ 0; abstentions recorded separately) → Confirm → read coverage, missing pupils, and the recommendation with its reasons → choose **Collect / Investigate / Reinforce / Reteach / Progress / End**.

### Why Waypoint — and what it is not

- **Evidence before conclusion.** Answered, abstained, and missing are always shown with exact denominators.
- **Hypotheses stay hypotheses.** Author-written interpretations are displayed as possibilities to check (often with a discriminating probe), never as findings. Unknown interpretations are labelled unknown.
- **Teacher authority.** Advice never advances a lesson or labels a learner. Any choice is allowed — including progressing on thin evidence — and overrides are logged.
- **Free by design.** No ads, telemetry, accounts, paid APIs, or remote assets. The desktop and web builds make **no network requests** at runtime.
- **Not a quiz platform.** No rosters, student logins, scanning, AI grading, or learning profiles — deliberately. If you only want a poll, use a poll tool; if counting is the bottleneck, see the honest limits in [Status](#status).

## Status

- **Version 0.1.0 — technical preview.** Not yet classroom-validated; do not describe as v1.0.
- Repository: `purysho/Waypoint`
- Public demo: **live** at <https://purysho.github.io/Waypoint/> (deployed by `.github/workflows/pages.yml`). If the page is stale after an update, hard-refresh once (Ctrl/Cmd+Shift+R).
- `npm run verify` passes: syntax checks + 26 unit tests (golden policy cases G01–G20, CSV injection-safety, starter-pack validation).
- Genuine screenshots 01–05 are in `marketing/screenshots/`, captured from the production static build.
- Outstanding before any “classroom-ready” claim: independent educator content review, the teacher usability experiment (spec §1.4), formal offline + dual-window projector verification, and name/branding clearance (a similar-name product exists in an adjacent assessment market — “Waypoint” is a working name).

## Install as an app

Waypoint is an installable Progressive Web App. After it is served (GitHub Pages, or locally with `npm run serve`), use your browser’s **Install app** / **Add to Home Screen** option. The service worker caches only the app shell; your data remains in your browser storage. **Offline:** works after a successful first online load and cache; a first-ever offline visit cannot load the app. Export backups regularly — browser storage can be cleared by the device or school policy.

### Desktop installers (Windows, macOS, Linux)

The downloads above point to the latest GitHub Release (`releases/latest/download/…`), built by `.github/workflows/release.yml` when a version tag such as `v0.1.0` is pushed (or run manually via *Actions → Build desktop installers*). The installers are the same local-first app in an Electron shell (`desktop/main.cjs`); it loads files from a private `waypoint-app://` protocol and makes no network requests.

- **Windows** — `Waypoint-Windows-Setup.exe` (one-click NSIS installer, per-user, creates desktop and Start menu shortcuts). Not code-signed yet, so SmartScreen may show “Windows protected your PC” → **More info → Run anyway**.
- **macOS** — `Waypoint-macOS.dmg` (universal Intel + Apple Silicon, ad-hoc signed when no Apple certificate is set). First launch: right-click the app → **Open**.
- **Linux** — `Waypoint-Linux.AppImage` (make executable once: `chmod +x Waypoint-Linux.AppImage`, then double-click or run it).

The download buttons only resolve once the first tagged Release has been published; until then they lead to a “Not Found” page on GitHub. To build locally: `npm run desktop` runs the shell, `npm run desktop:build` packages for the current OS (requires `npm install` first).

## Uploading this project to GitHub with GitHub Desktop

This repository is delivered as `Waypoint.zip`. **If `purysho/Waypoint` already exists** (as it does), just replace your local folder's contents with the new ZIP's, commit everything (including `package-lock.json`), and push — no new repository needed. For a first publish:

1. Create a new empty repository named **`Waypoint`** at [github.com/new](https://github.com/new) — do **not** add a README (one is included).
2. Unzip `Waypoint.zip`, then in **GitHub Desktop**: *File → Add local repository…* → choose the unzipped `Waypoint` folder → **Publish repository**.
3. In the repo on GitHub: *Settings → Pages → Build and deployment → Source: GitHub Actions*. Pushes to `main` then deploy the live site automatically (`.github/workflows/pages.yml`).
4. For installers: *Actions → Build desktop installers → Run workflow* (enter `v0.1.0`-style tag when ready) or push a `v*` tag. Release notes are generated automatically.
5. Download URLs in this README assume the repo is `purysho/Waypoint` — update them if you publish under a different owner/name.

## Develop

Static app, zero runtime dependencies (Node ≥ 20 for scripts/tests):

```sh
npm test            # 26 domain tests (node:test)
npm run verify      # tests + syntax checks
npm run serve       # local dev server on http://localhost:4173
npm run desktop     # Electron shell (after npm install)
node scripts/capture-screenshots.mjs   # regenerate marketing screenshots (needs Chromium)
```

| Path | What |
| --- | --- |
| `public/` | The app (Library / Author / Live / History) — served by GitHub Pages |
| `public/domain.js` | Pure policy/validation/metrics module (WP-POLICY-1) |
| `public/starter.js` | 8 original draft plans (WP-S01–S08) |
| `desktop/main.cjs` | Electron shell (private protocol, no network) |
| `tests/` | Golden-case + safety tests |
| `docs/` | Help, content review, ADRs |
| `marketing/` | Hero image + genuine screenshots |

## Privacy

No pupil names, accounts, tracking, cameras, or analytics — by design there is nowhere to enter them. Data lives only in your browser/device profile; export JSON backups and CSVs explicitly, and delete everything from Settings when needed. Schools make their own policy decisions; Waypoint makes no GDPR/FERPA/COPPA compliance claim.

## Licence

Software: [MIT](LICENSE). Starter content: original drafts, CC0-1.0 recommended subject to contributor-rights confirmation — all require educator review and are labelled **draft — review pending** in the app.

*Waypoint is part of the Purysho evidence-first educational tools family — independent from Axiom and Chronicle, sharing only the philosophy: evidence before conclusion, teacher decides.*
