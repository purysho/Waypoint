// Waypoint app shell — Library / Author / Live / History + Settings. Local-first, no network calls.
import { loadState, saveState, emptyState, seed, latestPlans, exportBackup, exportPlan, mergeImport, validateImportedSize, KEY } from "./store.js";
import { validatePlan, advise, deriveMetrics, pct, letter, clone, wrapImport, downloadText, toCsv, publicView, compareRounds } from "./domain.js";
import { renderAuthor } from "./author.js";
import { renderLive } from "./live.js";

const root = document.getElementById("app");
const params = new URLSearchParams(location.search);
let toastTimer = null;
export function toast(msg, bad = false) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div"); t.className = "toast" + (bad ? " bad" : ""); t.setAttribute("role", "status"); t.textContent = msg;
  document.body.appendChild(t); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), bad ? 7000 : 3500);
}
export function el(tag, attrs = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "dataset") Object.assign(n.dataset, v);
    else n.setAttribute(k, v);
  }
  const kids = Array.isArray(children) ? children : [children];
  for (const c of kids) { if (c === null || c === undefined || c === false) continue; n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }
  return n;
}
export function field(labelText, input, hint, id) {
  const wrap = el("div");
  wrap.appendChild(el("label", { class: "f", for: id || input.id || "" }, [labelText, hint ? el("span", { class: "hint" }, hint) : null]));
  wrap.appendChild(input); return wrap;
}
export function textInput(id, value, opts = {}) {
  const i = el("input", { type: opts.type || "text", id, value: value ?? "", placeholder: opts.placeholder || "", maxlength: opts.maxlength || undefined, inputmode: opts.inputmode || undefined, autocomplete: "off" });
  return i;
}
// ---------- Projector window (sanitised, read-only) ----------
if (params.has("proj")) {
  renderProjector(params.get("proj"));
} else {
  boot();
}
function renderProjector(token) {
  root.innerHTML = "";
  const wrap = el("main", {}, el("p", { class: "help" }, "Connecting to the teacher screen…"));
  if (!token || token.length < 8) wrap.appendChild(el("p", {}, "This projector link is incomplete. Ask the teacher to open the projector view again."));
  root.appendChild(wrap);
  if (!("BroadcastChannel" in window)) { wrap.appendChild(el("div", { class: "card warn" }, "BroadcastChannel is not available in this browser, so the projector window cannot pair. Use the built-in full-screen question view on the teacher screen instead.")); return; }
  const ch = new BroadcastChannel("waypoint-" + token);
  let lastSeq = -1, staleTimer = null, paired = false;
  function showNeutral(msg) {
    root.innerHTML = "";
    root.appendChild(el("main", {}, el("div", { class: "card" }, [el("h1", {}, "Waypoint"), el("p", { class: "prompt-big" }, msg || "Waiting for the teacher…"), el("p", { class: "sub" }, "Nothing is shown here until the teacher displays a question.")])));
  }
  // Spec §4.2: neutral screen if the heartbeat goes stale (10s). The teacher tab
  // heartbeats every 3s while paired, so this only fires if that tab closes/crashes.
  function armStale() { clearTimeout(staleTimer); staleTimer = setTimeout(() => showNeutral("Paused — the teacher screen seems to have disconnected. Ask your teacher to check it."), 10000); }
  ch.onmessage = (ev) => {
    const m = ev.data || {};
    if (m.type === "pair-result" && m.ok) { paired = true; ch.postMessage({ type: "request-view" }); armStale(); return; }
    if (m.type === "view" && typeof m.seq === "number" && m.seq > lastSeq) {
      lastSeq = m.seq; armStale();
      if (!m.view) { showNeutral("Waiting for the teacher…"); return; }
      const v = m.view; root.innerHTML = "";
      const main = el("main");
      main.appendChild(el("p", { style: "font-size:1.3rem;font-weight:700" }, v.title));
      main.appendChild(el("p", { class: "prompt-big" }, v.prompt));
      const opts = el("div", { class: "opts-big" });
      for (const o of v.options) {
        const right = v.revealed && o.letter === v.correctLetter;
        opts.appendChild(el("div", { class: "o" + (right ? " right" : "") }, [el("span", { class: "letter" + (right ? " key" : "") }, o.letter), el("span", {}, o.text), right ? el("span", { class: "badge teal" }, "Correct answer") : null]));
      }
      main.appendChild(opts);
      main.appendChild(el("p", { style: "font-size:1.2rem;margin-top:1.2rem" }, v.revealed ? "✓ That is the correct answer." : "Choose one answer."));
      main.appendChild(el("p", { class: "help" }, "Respond in the way your teacher asks — cards, fingers, whiteboards or paper."));
      root.appendChild(main);
    }
    if (m.type === "cleared") { lastSeq = m.seq ?? lastSeq; clearTimeout(staleTimer); showNeutral("Waiting for the teacher…"); }
  };
  ch.postMessage({ type: "pair", role: "projector" });
  // Retry pairing a few times (teacher window may open after this one loads)
  let tries = 0; const iv = setInterval(() => { ch.postMessage({ type: "pair", role: "projector" }); if (++tries >= 6) clearInterval(iv); }, 1200);
  addEventListener("beforeunload", () => ch.postMessage({ type: "projector-closed" }));
  showNeutral("Waiting for the teacher…");
}
// ---------- Main app ----------
function boot() {
  let loaded = loadState();
  let state = loaded.state;
  let storageError = loaded.storageError;
  let saveWarn = "";
  let screen = "library";
  let editingPlanId = null; // planId being edited in Author
  let editingDraft = null;  // working copy
  let liveSessionId = null;
  let libQuery = "", libSubject = "All", libTopic = "All";
  let histQuery = "";
  let settingsOpen = false;
  let corruptRaw = loaded.raw && loaded.corrupt ? loaded.raw : null;
  // second-tab detection
  addEventListener("storage", (e) => { if (e.key === KEY) { storageError = "Another tab changed Waypoint data. This tab is now read-only until you reload, to avoid overwriting newer work."; render(); } });
  function persist() {
    try { saveState(state); storageError = storageError && storageError.startsWith("Another tab") ? storageError : storageError; saveWarn = ""; return true; }
    catch (e) { saveWarn = e.message; toast(e.message, true); render(); return false; }
  }
  function render() {
    root.innerHTML = "";
    const header = el("header", { class: "top" });
    header.appendChild(el("div", { class: "brand" }, [
      el("svg", { class: "mark", viewBox: "0 0 32 32", "aria-hidden": "true", innerHTML: '<circle cx="16" cy="16" r="13" fill="none" stroke="#F7F5EF" stroke-width="3"/><circle cx="16" cy="16" r="5" fill="#2BB3A3"/><path d="M16 3v6M16 23v6M3 16h6M23 16h6" stroke="#F7F5EF" stroke-width="3"/>' }),
      el("span", {}, ["Waypoint", el("small", {}, "Purysho · know where to go next")]),
    ]));
    const nav = el("nav", { class: "tabs", "aria-label": "Main" });
    for (const [id, label] of [["library", "Library"], ["author", "Author"], ["live", "Live"], ["history", "History"]]) {
      const b = el("button", { type: "button", ...(screen === id ? { "aria-current": "page" } : {}), onclick: () => { screen = id; render(); } }, label);
      nav.appendChild(b);
    }
    const setBtn = el("button", { type: "button", onclick: () => { settingsOpen = true; renderSettingsDialog(); } }, "Settings");
    nav.appendChild(setBtn);
    header.appendChild(nav); root.appendChild(header);
    const main = el("main");
    if (storageError) main.appendChild(el("div", { class: "card bad", role: "alert" }, [el("strong", {}, "Saved data needs attention. "), el("span", {}, storageError),
      corruptRaw ? el("div", { class: "row", style: "margin-top:.6rem" }, [
        el("button", { class: "btn sm", type: "button", onclick: () => downloadText("waypoint-recovery.json", corruptRaw, "application/json") }, "Download recovery payload"),
        el("button", { class: "btn sm danger", type: "button", onclick: () => { if (confirm("Replace the unreadable saved data with a fresh start? Download the recovery payload first — this cannot be undone.")) { corruptRaw = null; storageError = null; state = seed(emptyState()); persist(); render(); } } }, "Start fresh (explicit reset)"),
      ]) : null]));
    if (saveWarn) main.appendChild(el("div", { class: "card warn", role: "alert" }, saveWarn));
    if (screen === "library") main.appendChild(renderLibrary());
    else if (screen === "author") main.appendChild(renderAuthor({ state, persist, el, field, textInput, toast, editingPlanId, setEditing: (id, draft) => { editingPlanId = id; editingDraft = draft; }, getDraft: () => editingDraft, go: (s) => { screen = s; render(); }, render }));
    else if (screen === "live") main.appendChild(renderLive({ state, persist, el, field, textInput, toast, liveSessionId, setLive: (id) => { liveSessionId = id; }, go: (s) => { screen = s; render(); }, render, publicView, advise, deriveMetrics, pct, letter, compareRounds, clone }));
    else if (screen === "history") main.appendChild(renderHistory());
    root.appendChild(main);
    root.appendChild(el("footer", { style: "max-width:1180px;margin:0 auto;padding:0 1rem 2rem;color:var(--muted);font-size:.88rem" },
      "Waypoint v0.1.0 technical preview · Policy wp-policy-1 · Data stays on this device · Counts show choices, not causes · "));
  }
  function renderLibrary() {
    const wrap = el("div");
    wrap.appendChild(el("h1", {}, "Library"));
    wrap.appendChild(el("p", { class: "sub" }, "Choose a prepared plan and run it, or write your own. No account, no class list — plans are topic checkpoints you freeze before collecting responses."));
    const plans = latestPlans(state.plans);
    const subjects = ["All", ...new Set(plans.map(p => p.subject).filter(Boolean))];
    const topics = ["All", ...new Set(plans.map(p => p.topic).filter(Boolean))];
    const toolbar = el("div", { class: "card" });
    const q = textInput("lib-q", libQuery, { placeholder: "Search title, subject or topic…" }); q.type = "search"; q.setAttribute("aria-label", "Search plans");
    q.addEventListener("input", () => { libQuery = q.value; render(); const nq = document.getElementById("lib-q"); nq?.focus(); nq?.setSelectionRange(nq.value.length, nq.value.length); });
    const sSel = el("select", { id: "lib-subj", "aria-label": "Subject filter" }, subjects.map(s => el("option", { value: s, ...(s === libSubject ? { selected: true } : {}) }, s)));
    sSel.addEventListener("change", () => { libSubject = sSel.value; render(); });
    const tSel = el("select", { id: "lib-topic", "aria-label": "Topic filter" }, topics.map(s => el("option", { value: s, ...(s === libTopic ? { selected: true } : {}) }, s)));
    tSel.addEventListener("change", () => { libTopic = tSel.value; render(); });
    toolbar.appendChild(el("div", { class: "row" }, [
      el("div", { style: "flex:2;min-width:200px" }, [el("label", { class: "f", for: "lib-q" }, "Search"), q]),
      el("div", { style: "flex:1;min-width:130px" }, [el("label", { class: "f", for: "lib-subj" }, "Subject"), sSel]),
      el("div", { style: "flex:1;min-width:130px" }, [el("label", { class: "f", for: "lib-topic" }, "Topic"), tSel]),
    ]));
    toolbar.appendChild(el("div", { class: "row", style: "margin-top:.7rem" }, [
      el("button", { class: "btn primary", type: "button", onclick: () => { editingPlanId = null; editingDraft = null; screen = "author"; render(); } }, "+ New plan"),
      el("span", { class: "help" }, `${plans.length} plan${plans.length === 1 ? "" : "s"} · starter items are drafts — review before live use`),
    ]));
    wrap.appendChild(toolbar);
    const filtered = plans.filter(p => (libSubject === "All" || p.subject === libSubject) && (libTopic === "All" || p.topic === libTopic) && (!libQuery.trim() || norm2(p.title + " " + p.subject + " " + p.topic).includes(norm2(libQuery))));
    if (!filtered.length) wrap.appendChild(el("div", { class: "card" }, [el("h2", {}, "No plans match"), el("p", {}, "Create a plan, or try one of the draft starter examples with different filters."), el("button", { class: "btn primary", type: "button", onclick: () => { screen = "author"; render(); } }, "+ New plan")]));
    const grid = el("div", { class: "grid" });
    for (const p of filtered) {
      const card = el("article", { class: "card plan-card" });
      card.appendChild(el("div", { class: "row" }, [
        el("span", { class: "badge teal" }, p.subject || "No subject"),
        p.review === "draft_review_pending" ? el("span", { class: "badge amber" }, "Draft — review pending") : el("span", { class: "badge" }, "Teacher-reviewed (local)"),
        el("span", { class: "badge" }, "Rev " + p.revision),
        p.probe ? el("span", { class: "badge" }, "Has follow-up") : null,
        state.ackedDrafts?.[p.id] ? null : (p.review === "draft_review_pending" ? el("span", { class: "badge amber" }, "Ack. needed before Live") : null),
      ]));
      card.appendChild(el("h3", {}, p.title || "(untitled)"));
      card.appendChild(el("p", {}, p.topic || ""));
      card.appendChild(el("p", { class: "help" }, p.objective));
      const errs = validatePlan(p);
      const row = el("div", { class: "row" }, [
        el("button", { class: "btn primary sm", type: "button", onclick: () => { liveSessionId = null; pendingPlanId = p.planId; pendingRevisionId = p.id; screen = "live"; render(); } }, "▶ Run"),
        el("button", { class: "btn sm", type: "button", onclick: () => { editingPlanId = p.planId; editingDraft = clone(p); screen = "author"; render(); } }, "Edit"),
        el("button", { class: "btn sm ghost", type: "button", onclick: () => duplicatePlan(p) }, "Duplicate"),
        el("button", { class: "btn sm ghost", type: "button", onclick: () => downloadText("waypoint-plan.json", JSON.stringify(exportPlan(p), null, 2), "application/json") }, "Export"),
        el("button", { class: "btn sm danger", type: "button", onclick: () => archivePlan(p) }, "Archive"),
      ]);
      card.appendChild(row);
      if (errs.length) card.appendChild(el("p", { class: "err" }, `This revision cannot run yet: ${errs.slice(0, 2).join(" ")}${errs.length > 2 ? "…" : ""}`));
      grid.appendChild(card);
    }
    wrap.appendChild(grid);
    return wrap;
  }
  let pendingPlanId = null, pendingRevisionId = null;
  function duplicatePlan(p) {
    const copy = clone(p); copy.id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random();
    copy.planId = copy.id; copy.revision = 1; copy.title = (p.title || "Plan") + " (copy)"; copy.createdAt = new Date().toISOString();
    // remap item/option ids to avoid same-ID-different-content conflicts
    const remap = new Map();
    for (const o of copy.primary.options) { const n = "o-" + uidShort(); remap.set(o.id, n); o.id = n; }
    copy.primary.correctId = remap.get(copy.primary.correctId); copy.primary.id = "item-" + uidShort();
    if (copy.probe) { for (const o of copy.probe.item.options) o.id = "o-" + uidShort(); copy.probe.item.id = "item-" + uidShort(); copy.probe.targets = copy.probe.targets.map(t => remap.get(t)).filter(Boolean); }
    state.plans.push(copy); if (persist()) { toast("Duplicated as a new plan."); render(); }
  }
  function archivePlan(p) {
    if (!confirm(`Archive “${p.title}”? It leaves the Library list. Completed sessions keep their frozen snapshot and remain in History.`)) return;
    for (const r of state.plans.filter(x => x.planId === p.planId)) r.archivedAt = new Date().toISOString();
    persist(); toast("Archived."); render();
  }
  function renderHistory() {
    const wrap = el("div");
    wrap.appendChild(el("h1", {}, "History"));
    wrap.appendChild(el("p", { class: "sub" }, "Completed and paused checkpoints with the evidence, recommendation and the decision you actually made. Frozen snapshots never change when a plan is later edited or deleted."));
    const q = textInput("hist-q", histQuery, { placeholder: "Filter by topic, subject or label…" }); q.type = "search"; q.setAttribute("aria-label", "Filter history");
    q.addEventListener("input", () => { histQuery = q.value; render(); const nq = document.getElementById("hist-q"); nq?.focus(); nq?.setSelectionRange(nq.value.length, nq.value.length); });
    wrap.appendChild(el("div", { class: "card" }, [el("label", { class: "f", for: "hist-q" }, "Filter"), q]));
    const sessions = [...state.sessions].sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1))
      .filter(s => !histQuery.trim() || norm2(s.label + " " + s.plan.title + " " + s.plan.subject + " " + s.plan.topic).includes(norm2(histQuery)));
    if (!sessions.length) wrap.appendChild(el("div", { class: "card" }, "No sessions yet. Run a checkpoint from Live and it will appear here with its frozen evidence."));
    for (const s of sessions) wrap.appendChild(sessionCard(s));
    return wrap;
  }
  function sessionCard(s) {
    const card = el("article", { class: "card" });
    const when = new Date(s.createdAt).toLocaleString("en-GB");
    card.appendChild(el("div", { class: "row" }, [
      el("h3", { style: "margin:0" }, s.label || s.plan.title),
      el("span", { class: "badge " + (s.status === "completed" ? "teal" : s.status === "abandoned" ? "red" : "amber") }, s.status),
      el("span", { class: "help" }, when),
    ]));
    card.appendChild(el("p", { class: "help" }, `${s.plan.subject} · ${s.plan.topic} · Plan revision ${s.plan.revision} (frozen) · ${s.rounds.length} round${s.rounds.length === 1 ? "" : "s"}`));
    const tbl = el("table");
    const head = el("tr", {}, ["Round", "Eligible", "Answered", "Abstained", "Missing", "Correct", "Recommendation", "Your decision"].map(h => el("th", {}, h)));
    tbl.appendChild(el("thead", {}, head));
    const tbody = el("tbody");
    for (const r of s.rounds) {
      const item = r.kind === "probe" ? s.plan.probe?.item : s.plan.primary;
      const m = item && r.collectionConfirmed ? deriveMetrics(r, item) : null;
      const dec = s.decisions.find(d => d.roundId === r.id);
      tbody.appendChild(el("tr", {}, [
        el("td", {}, r.kind + (r.supersedes ? " (supersedes earlier)" : "")),
        el("td", {}, m ? (m.N ?? "not known") : "—"),
        el("td", {}, m ? m.A : "not confirmed"),
        el("td", {}, m ? m.B : "—"),
        el("td", {}, m ? (m.M ?? "not known") : "—"),
        el("td", {}, m && m.correctShare ? `${m.C} of ${m.A} (${pct(m.correctShare)})` : (m ? "unavailable" : "—")),
        el("td", {}, dec ? dec.advice.code.replace(/_/g, " ") : "—"),
        el("td", {}, dec ? dec.chosen + (dec.overrideReason ? ` — ${dec.overrideReason}` : "") : "—"),
      ]));
    }
    tbl.appendChild(tbody); card.appendChild(tbl);
    const notes = s.teacherNotes || [];
    if (notes.length) card.appendChild(el("p", { class: "help" }, "Notes: " + notes.map(n => n.text).join(" · ")));
    const noteIn = textInput("note-" + s.id, "", { placeholder: "Anonymous teaching note (no pupil names)…", maxlength: 500 });
    noteIn.setAttribute("aria-label", "Add an anonymous note to this session");
    card.appendChild(el("div", { class: "row", style: "margin-top:.6rem" }, [
      el("div", { style: "flex:2;min-width:220px" }, noteIn),
      el("button", { class: "btn sm", type: "button", onclick: () => { const v = noteIn.value.trim(); if (!v) return; s.teacherNotes = [...(s.teacherNotes || []), { at: new Date().toISOString(), text: v.slice(0, 500) }]; s.updatedAt = new Date().toISOString(); persist(); render(); } }, "Add note"),
      s.status !== "completed" ? el("button", { class: "btn sm primary", type: "button", onclick: () => { liveSessionId = s.id; screen = "live"; render(); } }, "Resume") : null,
      el("button", { class: "btn sm ghost", type: "button", onclick: () => exportSessionCsv(s) }, "Export CSV"),
      el("button", { class: "btn sm danger", type: "button", onclick: () => { if (confirm("Delete this session record? The plan itself is not deleted. This cannot be undone — export first if you need it.")) { state.sessions = state.sessions.filter(x => x.id !== s.id); persist(); render(); } } }, "Delete session"),
    ]));
    return card;
  }
  function exportSessionCsv(s) {
    const rows = [];
    for (const r of s.rounds) {
      const item = r.kind === "probe" ? s.plan.probe?.item : s.plan.primary; if (!item) continue;
      const dec = s.decisions.find(d => d.roundId === r.id);
      rows.push([s.label || s.plan.title, s.plan.subject, s.plan.topic, r.kind, r.eligible ?? "not known", ...(item.options.map((o, i) => r.counts[o.id] ?? "")), r.abstain, dec ? dec.advice.code : "", dec ? dec.chosen : "", new Date(s.createdAt).toISOString()]);
    }
    const headers = ["session_label", "subject", "topic", "round_kind", "eligible", ...Array.from({ length: 6 }, (_, i) => "option_" + letter(i)), "abstain", "recommendation", "teacher_decision", "session_created_at_utc"];
    downloadText("waypoint-session.csv", toCsv(headers, rows), "text/csv"); toast("Teacher-only CSV exported (aggregate counts; no pupil data).");
  }
  function renderSettingsDialog() {
    const old = document.querySelector("dialog.wp-dlg"); if (old) old.remove();
    const dlg = el("dialog", { class: "wp-dlg" });
    const body = el("div");
    body.appendChild(el("h2", {}, "Settings, data and help"));
    body.appendChild(el("p", { class: "sub" }, "Waypoint v0.1.0 technical preview. Defaults below are teacher-adjustable heuristics from policy wp-policy-1 — they are not validated standards. Changes apply to new plan revisions you save in Author."));
    const pol = state.settings || {};
    const fields = [["minAnswered", "Minimum answered", "1–1000 · default 5"], ["minCoveragePct", "Minimum coverage %", "0–100 · default 80"], ["progressPct", "Progress threshold %", "1–100 · default 80"], ["salientPct", "Salient distractor %", "1–100 · default 25"], ["salientMin", "Salient minimum count", "1–1000 · default 2"], ["criticalMin", "Critical minimum count", "1–1000 · default 2"]];
    const inputs = {};
    for (const [k, label, hint] of fields) {
      const inp = textInput("set-" + k, pol[k], { type: "number", inputmode: "numeric" }); inputs[k] = inp;
      body.appendChild(field(label, inp, hint, "set-" + k));
    }
    body.appendChild(el("div", { class: "row", style: "margin-top:.8rem" }, [
      el("button", { class: "btn primary", type: "button", onclick: () => {
        const next = { version: "wp-policy-1" };
        for (const k of Object.keys(inputs)) { const v = Number(inputs[k].value); if (!Number.isInteger(v)) { toast(`${k} must be a whole number.`, true); return; } next[k] = v; }
        state.settings = next; persist(); toast("Default thresholds updated for future plan revisions."); dlg.close(); render();
      } }, "Save defaults"),
      el("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Close"),
    ]));
    body.appendChild(el("h3", {}, "Offline status"));
    body.appendChild(el("p", { class: "help" }, navigator.onLine ? "You appear online now. Waypoint works offline after a successful first load and cache (service worker registers on secure origins). A first-ever offline visit before caching cannot load the app — use the exported static build or preload online. Browser storage/cache can be cleared by the device or school policy; export backups regularly." : "You are offline. Local workflows (Library, Author, Live, History, export) remain available if the app shell was cached."));
    body.appendChild(el("h3", {}, "Export, import and deletion"));
    body.appendChild(el("div", { class: "row" }, [
      el("button", { class: "btn", type: "button", onclick: () => { downloadText("waypoint-backup.json", JSON.stringify(exportBackup(state), null, 2), "application/json"); toast("Whole-library backup exported."); } }, "Export whole backup (JSON)"),
    ]));
    const fileWrap = el("div", { style: "margin-top:.7rem" });
    const finput = el("input", { type: "file", accept: ".json,application/json", id: "import-file", "aria-label": "Import Waypoint JSON file" });
    fileWrap.appendChild(el("label", { class: "f", for: "import-file" }, "Import a plan or backup JSON"));
    fileWrap.appendChild(finput);
    const mergeBtn = el("button", { class: "btn", type: "button", disabled: true }, "Merge import");
    const replaceBtn = el("button", { class: "btn danger", type: "button", disabled: true }, "Replace all local data");
    let parsedImport = null;
    finput.addEventListener("change", async () => {
      mergeBtn.disabled = replaceBtn.disabled = true; parsedImport = null;
      const f = finput.files?.[0]; if (!f) return;
      try {
        const text = await f.text(); validateImportedSize(text);
        const obj = JSON.parse(text);
        parsedImport = obj.format === "purysho-waypoint-plan" ? wrapImport(obj, "plan") : wrapImport(obj, "backup");
        const np = parsedImport.plans?.length || 0, ns = parsedImport.sessions?.length || 0;
        body.insertBefore(el("p", { class: "help", id: "import-preview" }, `Preview: ${np} plan revision(s), ${ns} session(s). Merge keeps non-conflicting records and deduplicates exact duplicates; conflicting IDs abort the merge. Replace wipes current local data — export a backup first.`), fileWrap);
        mergeBtn.disabled = replaceBtn.disabled = false; mergeBtn.focus();
        toast("File validated. Choose Merge or Replace.");
      } catch (e) { toast("Import rejected — local data unchanged. " + e.message, true); }
    });
    mergeBtn.addEventListener("click", () => {
      if (!parsedImport) return;
      try { state = mergeImport(state, parsedImport, "merge"); persist(); toast("Import merged."); dlg.close(); render(); }
      catch (e) { toast(e.message, true); }
    });
    replaceBtn.addEventListener("click", () => {
      if (!parsedImport) return;
      if (!confirm("Replace ALL local Waypoint data with this file? Export a backup of current data first. This cannot be undone.")) return;
      try { state = mergeImport(state, parsedImport, "replace"); corruptRaw = null; storageError = null; persist(); toast("Local data replaced from backup."); dlg.close(); render(); }
      catch (e) { toast(e.message, true); }
    });
    fileWrap.appendChild(el("div", { class: "row", style: "margin-top:.6rem" }, [mergeBtn, replaceBtn]));
    body.appendChild(fileWrap);
    body.appendChild(el("h3", {}, "Delete local data"));
    body.appendChild(el("p", { class: "help" }, "Deletes only Waypoint's own local key on this device/browser profile. It does not delete files you exported, browser cache, or anything else. Export a backup first."));
    body.appendChild(el("button", { class: "btn danger", type: "button", onclick: () => { if (confirm("Delete ALL local Waypoint data on this device? Export a backup first. This cannot be undone.")) { try { localStorage.removeItem(KEY); } catch {} state = seed(emptyState()); storageError = null; corruptRaw = null; persist(); dlg.close(); toast("Local Waypoint data deleted and starter pack reseeded."); render(); } } }, "Delete all local Waypoint data"));
    body.appendChild(el("h3", {}, "Help in brief"));
    body.appendChild(el("ul", {}, [
      el("li", {}, "Counts show what pupils selected — not why, and never a diagnosis of an individual."),
      el("li", {}, "Eligible = pupils who could respond this round. Abstain ≠ wrong; missing is shown separately."),
      el("li", {}, "Good hinge question: one concept, one defensible key, plausible distractors tied to likely thinking, quick simultaneous response."),
      el("li", {}, "If the projector window is blocked, use the built-in full-screen view and a neutral cover; never share private controls on a shared screen without pausing/muting it."),
      el("li", {}, "Pupil-safe projection and print never include the key, interpretations or counts."),
    ].map(t => el("li", {}, t.textContent))));
    const helpList = body.querySelectorAll("li"); // already fine
    body.appendChild(el("p", { class: "help" }, "Software: MIT (proposed, see README). Starter content: original drafts, CC0-1.0 recommended subject to contributor-rights confirmation — all require educator review and are labelled draft_review_pending. No pupil names: don't type them in labels or notes."));
    dlg.appendChild(body); document.body.appendChild(dlg); dlg.showModal();
    dlg.addEventListener("close", () => dlg.remove());
  }
  // expose pending plan selection to Live
  window.__wpPending = () => ({ planId: pendingPlanId, revisionId: pendingRevisionId, clear: () => { pendingPlanId = null; pendingRevisionId = null; } });
  render();
}
function norm2(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }
function uidShort() { return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/-/g, "").slice(0, 8); }
