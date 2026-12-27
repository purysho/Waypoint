# Security & privacy

Waypoint is local-first: no accounts, no server, no analytics. Threats are local — malformed imports, XSS via question text, CSV formula injection, accidental data wipe, answer-key exposure on a shared projector screen.

Mitigations in place: plain-text rendering only (no HTML injection); unsafe-key (`__proto__` etc.) rejection on import; 5 MiB import cap; CSV leading-formula neutralisation; pupil projection built from an allowlisted view model (no key/counts/interpretations unless you explicitly reveal); corrupt-storage recovery payload instead of silent reset; deletion scoped to Waypoint's own local key.

Out of scope: protection against a malicious person controlling the OS/browser profile; enterprise authentication; high-stakes exam security.

Report vulnerabilities privately to the repository owner — please don't open a public issue with exploit details. Never include pupil data in a report (there should be none).
