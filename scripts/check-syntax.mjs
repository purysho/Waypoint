import { spawnSync } from "node:child_process";
const files = ["public/app.js", "public/live.js", "public/author.js", "public/domain.js", "public/store.js", "public/starter.js", "desktop/main.cjs"];
let bad = false;
for (const f of files) { const r = spawnSync(process.execPath, ["--check", f], { stdio: "inherit" }); if (r.status !== 0) bad = true; }
if (bad) process.exit(1);
console.log("syntax OK:", files.join(", "));
