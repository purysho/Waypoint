#!/usr/bin/env python3
"""Build Waypoint.zip (GitHub Desktop-ready) + SHA256SUMS.txt. Excludes caches/secrets/build output."""
import hashlib, os, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "Waypoint.zip")
EXCLUDE_DIRS = {"node_modules", ".git", "dist-electron", ".wrangler", "__pycache__"}
EXCLUDE_FILES = {".DS_Store", ".dev.vars", "Waypoint.zip", "SHA256SUMS.txt", ".freecode-source-ready"}
EXCLUDE_SUFFIX = (".log", ".tmp")

files = []
for dp, dns, fns in os.walk(ROOT):
    dns[:] = [d for d in dns if d not in EXCLUDE_DIRS]
    for fn in sorted(fns):
        if fn in EXCLUDE_FILES or fn.endswith(EXCLUDE_SUFFIX):
            continue
        full = os.path.join(dp, fn)
        rel = os.path.relpath(full, ROOT)
        files.append((full, "Waypoint/" + rel.replace(os.sep, "/")))

with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for full, arc in sorted(files, key=lambda t: t[1]):
        z.write(full, arc)

digest = hashlib.sha256(open(OUT, "rb").read()).hexdigest()
open(os.path.join(ROOT, "SHA256SUMS.txt"), "w").write(f"{digest}  Waypoint.zip\n")
print(f"Wrote {OUT} ({len(files)} files, {os.path.getsize(OUT)/1024:.0f} KiB)")
print(f"SHA256 {digest}")
for _, arc in sorted(files, key=lambda t: t[1]):
    print(" ", arc)
