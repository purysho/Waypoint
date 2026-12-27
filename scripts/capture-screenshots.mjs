// Captures genuine screenshots from the production static build in public/.
// Run: node scripts/capture-screenshots.mjs   (uses a local headless Chromium if available)
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const ROOT = join(import.meta.dirname, "..", "public");
const OUT = join(import.meta.dirname, "..", "marketing", "screenshots");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const file = normalize(join(ROOT, p));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end("Forbidden"); }
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end("Not found"); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/`;
await mkdir(OUT, { recursive: true });

// Minimal CDP driver via chromium --remote-debugging-pipe is complex; instead use --screenshot flags per state via URL hash-free flow:
// We capture: 01 library (initial), then use JS-injected localStorage seed + reload tricks are not possible with --screenshot.
// So capture 01 (library), 02 (author tab click impossible headless screenshot) — fallback: use virtual-time + evaluate via DevTools HTTP if available.
// Simpler robust path: launch chromium with remote debugging port and drive via fetch to /json + WebSocket (no deps).
const chrome = process.env.CHROME || "chromium-headless-shell";
const dbgPort = 9333;
const proc = spawn(chrome, ["--headless=new", `--remote-debugging-port=${dbgPort}`, "--no-sandbox", "--disable-gpu", "--window-size=1365,900", "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getWs() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${dbgPort}/json/version`); const j = await r.json(); if (j.webSocketDebuggerUrl) return j.webSocketDebuggerUrl; } catch {}
    await sleep(250);
  }
  throw new Error("DevTools endpoint not found — set CHROME to a Chromium binary");
}
const wsUrl = await getWs();
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map();
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}, sessionId) => new Promise(res => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) })); });
const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank" });
const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = (m, p) => send(m, p, sessionId);
await S("Page.enable"); await S("Runtime.enable");
async function shot(name) {
  const r = await S("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  await writeFile(join(OUT, name), Buffer.from(r.result.data, "base64"));
  console.log("wrote", name);
}
async function evalJs(expr) { const r = await S("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) console.log("eval err", JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result?.result?.value; }
async function nav(url) { await S("Page.navigate", { url }); await sleep(1800); }

await nav(base);
await evalJs(`document.title`); await sleep(600);
await shot("01-library.png");
// Author
await evalJs(`document.querySelectorAll('nav.tabs button')[1].click()`); await sleep(900);
await shot("02-author.png");
// Live setup → acknowledge → freeze
await evalJs(`document.querySelectorAll('nav.tabs button')[0].click()`); await sleep(900);
await evalJs(`document.querySelector('.plan-card .btn.primary').click()`); await sleep(900);
await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('reviewed this draft'))?.click()`); await sleep(700);
await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Freeze plan'))?.click()`); await sleep(1200);
await shot("03-live-question.png");
// Tally → confirm
await evalJs(`(()=>{
  const set=(sel,v)=>{const e=document.querySelector(sel); if(!e) return; const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(e,v); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));};
  set('#t-elig','40'); set('#t-s01-a','12'); set('#t-s01-b','21'); set('#t-s01-c','5'); set('#t-s01-d','2'); set('#t-abstain','0');
  [...document.querySelectorAll('button')].find(b=>b.textContent.includes('Confirm tally'))?.click();
})()`); await sleep(1800);
await shot("04-live-result.png");
// History
await evalJs(`document.querySelectorAll('nav.tabs button')[3].click()`); await sleep(1000);
await shot("05-history.png");
await S("Browser.close").catch(() => {});
proc.kill("SIGKILL"); server.close();
console.log("done ->", OUT);
