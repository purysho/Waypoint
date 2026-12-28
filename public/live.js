// Live surface — prompt, private tally, deterministic advice, teacher decision, optional probe.
// Pupil-facing projection is a sanitised read-only BroadcastChannel view; print uses a separate public document.
import { validateRound, toCsv, downloadText, validatePlan } from "./domain.js";
import { uid, nowISO } from "./store.js";
const METHODS = [["cards", "Cards (A–F)"], ["whiteboards", "Mini-whiteboards"], ["fingers", "Fingers"], ["paper", "Paper"], ["other", "Other"]];
export function renderLive(ctx) {
  const { state, persist, el, field, textInput, toast, liveSessionId, setLive, go, render, publicView, advise, deriveMetrics, pct, letter, compareRounds, clone } = ctx;
  const wrap = el("div");
  let session = state.sessions.find(s => s.id === liveSessionId) || null;
  // Draft tally state (blank ≠ 0)
  let draftCounts = session?._tallyDraft?.counts || {}, draftEligible = session?._tallyDraft?.eligible ?? "", draftAbstain = session?._tallyDraft?.abstain ?? "", draftMethod = session?._tallyDraft?.method || "cards";
  const saveDraft = () => { if (session) session._tallyDraft = { counts: { ...draftCounts }, eligible: draftEligible, abstain: draftAbstain, method: draftMethod }; };
  let fullScreen = false;
  let lastUndo = null;
  // Projector state must survive re-renders (renderLive re-runs on every
  // keystroke/persist) AND be single-sourced: render-local copies go stale
  // (old heartbeat closures re-send old seq/revealed and overwrite the
  // projector). So keep ONE object on window and always read/write it;
  // window.__wpBroadcast is re-pointed at the newest render's closures.
  const PS = window.__wpProjState || (window.__wpProjState = { channel: null, token: null, seq: 0, win: null, heartbeat: null, revealed: false });
  let revealed = PS.revealed;
  function setRevealed(v) { revealed = v; PS.revealed = v; }
  function displayItem() {
    if (!session) return null;
    if (session._pendingProbe && session.plan.probe) return session.plan.probe.item;
    const last = session.rounds[session.rounds.length - 1];
    if (last && last.kind === "probe" && session.plan.probe) return session.plan.probe.item;
    return session.plan.primary;
  }
  function currentItem() { return displayItem(); }
  function activeRound() { return session ? session.rounds[session.rounds.length - 1] : null; }
  function broadcast() {
    if (!PS.channel || !session) return;
    const item = displayItem(); if (!item) return;
    const planCopy = { ...session.plan, primary: item };
    const r = activeRound();
    PS.seq++;
    // Fresh rounds have no Round yet (counts not entered) — still send the
    // pupil-safe prompt so pairing succeeds before the tally exists.
    PS.channel.postMessage({ type: "view", seq: PS.seq, view: publicView(planCopy, { ...(r || {}), kind: r?.kind || (session._pendingProbe ? "probe" : "primary"), probeItem: item }, PS.revealed) });
  }
  window.__wpBroadcast = broadcast;
  // Heartbeat: the projector's 10s stale timer (§4.2) must only fire when the
  // teacher tab is genuinely gone — not during thinking time. Re-send the
  // current view every 3s via the LATEST broadcast. Single interval only.
  function startHeartbeat() {
    if (PS.heartbeat) return;
    PS.heartbeat = setInterval(() => {
      if (PS.channel && PS.win && !PS.win.closed && window.__wpBroadcast) window.__wpBroadcast();
      else stopHeartbeat();
    }, 3000);
  }
  function stopHeartbeat() { if (PS.heartbeat) { clearInterval(PS.heartbeat); PS.heartbeat = null; } }
  function clearProjector() { stopHeartbeat(); if (PS.channel) { PS.seq++; PS.channel.postMessage({ type: "cleared", seq: PS.seq }); } }
  function attachProjHandler() {
    if (!PS.channel) return;
    PS.channel.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.type === "pair") { PS.channel.postMessage({ type: "pair-result", ok: true }); broadcast(); startHeartbeat(); }
      if (m.type === "request-view") broadcast();
      if (m.type === "projector-closed") { const w = PS.win; clearProjector(); PS.win = w; }
    };
  }
  // ---------- Setup: pick / resume ----------
  if (!session) {
    wrap.appendChild(el("h1", {}, "Live checkpoint"));
    wrap.appendChild(el("p", { class: "sub" }, "Project the question, collect responses simultaneously (cards, fingers, whiteboards or paper), then enter aggregate counts. No pupil names or devices needed."));
    const paused = state.sessions.filter(s => s.status === "live" || s.status === "paused");
    if (paused.length) {
      wrap.appendChild(el("h2", {}, "Resume an interrupted checkpoint"));
      for (const s of paused) wrap.appendChild(el("div", { class: "card row" }, [
        el("span", {}, [el("strong", {}, s.label || s.plan.title), " — " + s.status + ", " + s.rounds.length + " round(s), started " + new Date(s.createdAt).toLocaleString("en-GB")]),
        el("button", { class: "btn sm primary", type: "button", onclick: () => { setLive(s.id); render(); } }, "Resume"),
        el("button", { class: "btn sm danger", type: "button", onclick: () => { if (confirm("Abandon this checkpoint? Its snapshot stays in History as abandoned.")) { s.status = "abandoned"; s.updatedAt = nowISO(); persist(); render(); } } }, "Abandon"),
      ]));
    }
    const pending = window.__wpPending ? window.__wpPending() : null;
    const plans = [...state.plans].filter(p => !p.archivedAt);
    const byPlan = new Map();
    for (const p of plans) { const c = byPlan.get(p.planId); if (!c || p.revision > c.revision) byPlan.set(p.planId, p); }
    const latest = [...byPlan.values()];
    const sel = el("select", { id: "live-plan", "aria-label": "Choose a plan" });
    if (pending?.revisionId && plans.some(p => p.id === pending.revisionId)) { const p = plans.find(x => x.id === pending.revisionId); sel.appendChild(el("option", { value: p.id, selected: true }, `${p.title} (rev ${p.revision})`)); }
    for (const p of latest) if (p.id !== pending?.revisionId) sel.appendChild(el("option", { value: p.id }, `${p.title} — ${p.subject} · rev ${p.revision}`));
    if (!latest.length) { wrap.appendChild(el("div", { class: "card" }, "No plans yet — create one in Author, or the starter pack loads automatically from Library.")); return wrap; }
    const labelIn = textInput("live-label", "", { placeholder: "Optional anonymous label, e.g. Year 7 science (no pupil names)", maxlength: 80 });
    const ackWrap = el("div");
    function chosenPlan() { return plans.find(p => p.id === sel.value) || latest[0]; }
    function refreshAck() {
      ackWrap.innerHTML = "";
      const p = chosenPlan();
      if (p.review === "draft_review_pending" && !state.ackedDrafts?.[p.id]) {
        ackWrap.appendChild(el("div", { class: "card warn" }, [
          el("strong", {}, "Draft — review pending. "), el("span", {}, "This plan is a draft. Check the key, wording and suitability yourself before live use. Acknowledging records only that you saw this warning for this revision."),
          el("div", { class: "row", style: "margin-top:.6rem" }, el("button", { class: "btn sm primary", type: "button", onclick: () => { state.ackedDrafts = state.ackedDrafts || {}; state.ackedDrafts[p.id] = nowISO(); persist(); refreshAck(); startBtn.disabled = false; toast("Draft acknowledged for this revision."); } }, "I have reviewed this draft for live use")),
        ])); startBtn.disabled = true;
      } else startBtn.disabled = false;
      const errs = validatePlan(p);
      if (errs.length) ackWrap.appendChild(el("p", { class: "err" }, "This revision cannot run: " + errs.join(" ")));
    }
    const startBtn = el("button", { class: "btn primary", type: "button", onclick: () => {
      const p = chosenPlan();
      const errs = validatePlan(p); if (errs.length) { toast("Plan is invalid: " + errs.join(" "), true); render(); refreshAck(); return; }
      session = { id: uid(), label: labelIn.value.trim().slice(0, 80), plan: clone(p), status: "live", rounds: [], decisions: [], teacherNotes: [], createdAt: nowISO(), updatedAt: nowISO() };
      // deep-freeze snapshot in memory copy persisted as JSON (clone above); freeze object for safety in this tab
      state.sessions.push(session); setLive(session.id);
      if (window.__wpPending) window.__wpPending().clear();
      if (!persist()) { state.sessions = state.sessions.filter(s => s.id !== session.id); session = null; setLive(null); return; }
      toast("Checkpoint started. The plan revision is frozen for this session."); render();
    } }, "▶ Freeze plan and start");
    sel.addEventListener("change", refreshAck);
    wrap.appendChild(el("div", { class: "card" }, [
      field("Plan (latest revision; older revisions stay in History snapshots)", sel, "Starting Live freezes this exact revision — later edits cannot change past evidence.", "live-plan"),
      field("Session label (optional, anonymous — do not include pupil names)", labelIn, null, "live-label"),
      ackWrap, startBtn,
    ]));
    refreshAck();
    wrap.appendChild(el("button", { class: "btn ghost", type: "button", onclick: () => go("library") }, "← Library"));
    return wrap;
  }
  // ---------- Active session ----------
  // Re-attach projector handler after re-renders (channel persists via PS).
  if (PS.channel && PS.win && !PS.win.closed) {
    attachProjHandler();
    startHeartbeat();
    queueMicrotask(() => broadcast());
  }
  const item = currentItem();
  const round = activeRound();
  const lastDecided = round && [...session.decisions].reverse().find(d => d.roundId === round.id);
  const isNewRound = !round || (!!round.committedAt && (!!lastDecided?.chosen || session._freshTally));
  // When a committed round exists, advice/decision UI. Otherwise prompt + tally.
  wrap.appendChild(el("div", { class: "row" }, [
    el("h1", { style: "margin:0" }, session.label || session.plan.title),
    el("span", { class: "badge teal" }, session.status),
    el("span", { class: "badge" }, "Frozen rev " + session.plan.revision),
    el("span", { class: "sp" }),
    el("button", { class: "btn sm ghost", type: "button", onclick: () => { if (confirm("Pause this checkpoint? It can be resumed from Live or History. Closing the browser does not complete it.")) { session.status = "paused"; session.updatedAt = nowISO(); persist(); setLive(null); go("history"); } } }, "⏸ Pause"),
    el("button", { class: "btn sm danger", type: "button", onclick: () => { if (confirm("Abandon this checkpoint? It stays in History as abandoned with its snapshot.")) { session.status = "abandoned"; session.updatedAt = nowISO(); persist(); setLive(null); go("history"); } } }, "Abandon"),
  ]));
  if (isNewRound) {
    const kind = session.rounds.length === 0 ? "primary" : "repeat";
    const nextItem = kind === "repeat" && session._pendingProbe ? session.plan.probe.item : session.plan.primary;
    const useItem = session._pendingProbe ? session.plan.probe.item : session.plan.primary;
    const useKind = session._pendingProbe ? "probe" : kind;
    wrap.appendChild(el("div", { class: "card" }, [
      el("p", { class: "help" }, useKind === "probe" ? "Follow-up round — its own tally, its own key. Comparing different questions shows counts side by side, with no improvement delta." : (kind === "repeat" ? "Fresh repeat round (new ID; previous round stays archived)." : "Primary round.")),
      el("p", { class: "prompt-big" }, useItem.prompt),
      el("div", { class: "opts-big" }, useItem.options.map((o, i) => el("div", { class: "o" }, [el("span", { class: "letter" }, letter(i)), el("span", {}, o.text)]))),
      el("p", {}, "Choose one answer. Respond in the way your teacher asks."),
    ]));
    // Projector + full-screen + print
    const projRow = el("div", { class: "row" });
    projRow.appendChild(el("button", { class: "btn", type: "button", onclick: (e) => openProjector(useItem, useKind) }, "Open projector window (pupil view only)"));
    projRow.appendChild(el("button", { class: "btn", type: "button", onclick: () => { fullScreen = true; render(); } }, "Full-screen pupil view (this screen)"));
    projRow.appendChild(el("button", { class: "btn ghost", type: "button", onclick: () => printPupil(useItem) }, "Print pupil question + A–F cards"));
    projRow.appendChild(el("button", { class: "btn ghost", type: "button", onclick: () => printCards() }, "Print response cards only"));
    wrap.appendChild(el("div", { class: "card" }, [el("h3", {}, "Show pupils"), el("p", { class: "help" }, "The projector window receives only the prompt and lettered choices — never the key, interpretations, counts or advice. Pairing is logistical separation, not security against someone with devtools. If pop-ups are blocked, use full-screen and a neutral cover on this screen."), projRow]));
    if (fullScreen) {
      const fs = el("div", { class: "card ok", id: "fs-view" }, [
        el("p", { class: "prompt-big" }, useItem.prompt),
        el("div", { class: "opts-big" }, useItem.options.map((o, i) => el("div", { class: "o" }, [el("span", { class: "letter" }, letter(i)), el("span", {}, o.text)]))),
        el("p", {}, "Choose one answer."),
        el("div", { class: "row" }, [
          el("button", { class: "btn", type: "button", onclick: () => { setRevealed(!revealed); render(); if (PS.channel) broadcast(); } }, revealed ? "Hide answer" : "Reveal correct answer (teacher action)"),
          el("button", { class: "btn", type: "button", onclick: () => { fullScreen = false; setRevealed(false); render(); } }, "Back to teacher controls (cover)"),
        ]),
        revealed ? el("p", { class: "help card ok" }, "Correct answer: " + letter(useItem.options.findIndex(o => o.id === useItem.correctId)) + " — " + useItem.correctRationale) : el("p", { class: "help" }, "The answer is never revealed automatically. Revealing before tally confirmation needs this explicit action deliberately."),
      ]);
      wrap.appendChild(fs);
    }
    // Tally
    const tallyCard = el("div", { class: "card" });
    tallyCard.appendChild(el("h2", { style: "margin-top:.2rem" }, "Enter the class tally"));
    tallyCard.appendChild(el("p", { class: "help" }, "Blank means not yet observed — different from 0 (observed zero). Confirming requires every count and abstentions filled. You can undo a mistaken entry before confirming; after confirming, corrections are new linked rounds, never edits."));
    const eligIn = textInput("t-elig", draftEligible, { type: "number", inputmode: "numeric", placeholder: "e.g. 40" });
    eligIn.setAttribute("aria-label", "Eligible pupils (leave blank if not known)");
    const methodSel = el("select", { id: "t-method", "aria-label": "Collection method" }, METHODS.map(([v, l]) => el("option", { value: v }, l)));
    methodSel.value = draftMethod; methodSel.addEventListener("change", () => draftMethod = methodSel.value);
    tallyCard.appendChild(el("div", { class: "frow" }, [
      field("Eligible pupils this round", eligIn, "Leave blank for “not known” — progress advice then cannot be given (by design).", "t-elig"),
      field("Collection method", methodSel, null, "t-method"),
    ]));
    eligIn.addEventListener("input", () => { draftEligible = eligIn.value; saveDraft(); });
    const tallyGrid = el("div", { class: "tally" });
    const inputs = {};
    useItem.options.forEach((o, i) => {
      const inp = textInput("t-" + o.id, draftCounts[o.id] ?? "", { type: "number", inputmode: "numeric", placeholder: "—" });
      inp.setAttribute("aria-label", `Count for option ${letter(i)}`);
      inp.addEventListener("input", () => { lastUndo = { type: "count", id: o.id, prev: draftCounts[o.id] ?? "" }; draftCounts[o.id] = inp.value === "" ? "" : Number(inp.value); saveDraft(); livePreview(); });
      inputs[o.id] = inp;
      tallyGrid.appendChild(el("div", { class: "cell" }, [el("label", { for: "t-" + o.id }, [el("span", { class: "letter", style: "width:28px;height:28px;font-size:.9rem;margin-right:.4rem" }, letter(i)), o.text.length > 40 ? o.text.slice(0, 40) + "…" : o.text]), inp]));
    });
    const abIn = textInput("t-abstain", draftAbstain, { type: "number", inputmode: "numeric", placeholder: "0" });
    abIn.setAttribute("aria-label", "Abstentions (explicitly did not answer)");
    abIn.addEventListener("input", () => { draftAbstain = abIn.value === "" ? "" : Number(abIn.value); saveDraft(); livePreview(); });
    tallyGrid.appendChild(el("div", { class: "cell" }, [el("label", { for: "t-abstain" }, "Abstained"), abIn, el("p", { class: "help", style: "margin:.2rem 0 0" }, "Abstain ≠ wrong.")]));
    tallyCard.appendChild(tallyGrid);
    const preview = el("div", { id: "tally-preview" });
    function livePreview() {
      preview.innerHTML = "";
      const counts = {}; useItem.options.forEach(o => counts[o.id] = draftCounts[o.id] === "" || draftCounts[o.id] === undefined ? null : draftCounts[o.id]);
      const r = { eligible: draftEligible === "" ? null : Number(draftEligible), counts, abstain: draftAbstain === "" ? null : draftAbstain, collectionConfirmed: true };
      const m = deriveMetrics(r, useItem);
      const errs = validateRound({ ...r, counts: Object.fromEntries(Object.entries(counts).filter(([, v]) => v !== null)) }, useItem);
      preview.appendChild(el("p", { class: "help" }, m.A + " answered · " + (draftAbstain === "" ? "abstain ?" : draftAbstain + " abstained") + " · " + (m.N ? (m.M + " unobserved/missing") : "eligible not known") + (eligIn.value !== "" && Number.isNaN(Number(draftEligible)) ? " · eligible is not a number" : "")));
      if (errs.length) preview.appendChild(el("p", { class: "err" }, errs.slice(0, 3).join(" ")));
    }
    tallyCard.appendChild(preview);
    const btnRow = el("div", { class: "row", style: "margin-top:.7rem" }, [
      el("button", { class: "btn ghost sm", type: "button", onclick: () => { if (!lastUndo) { toast("Nothing to undo yet."); return; } if (lastUndo.type === "count") { draftCounts[lastUndo.id] = lastUndo.prev === "" ? "" : Number(lastUndo.prev); } toast("Last entry undone."); lastUndo = null; render(); } }, "↩ Undo last entry"),
      el("button", { class: "btn primary", type: "button", onclick: () => confirmTally(useItem, useKind) }, "Confirm tally → see evidence & recommendation"),
    ]);
    tallyCard.appendChild(btnRow);
    wrap.appendChild(tallyCard);
    function confirmTally(it, kind) {
      saveDraft();
      const counts = {}; let blank = false;
      for (const o of it.options) { const inp = inputs[o.id]; const raw = inp ? inp.value : draftCounts[o.id]; const v = raw === "" || raw === undefined || raw === null ? "" : Number(raw); if (v === "") blank = true; else counts[o.id] = v; }
      const abRaw = abIn ? abIn.value : draftAbstain; const abstain = abRaw === "" || abRaw === undefined ? null : Number(abRaw);
      const elRaw = eligIn ? eligIn.value : draftEligible; const eligible = elRaw === "" ? null : Number(elRaw);
      const probeRound = { id: uid(), kind, itemId: it.id, eligible, counts, abstain, collectionConfirmed: true, method: draftMethod, committedAt: nowISO() };
      const errs = validateRound(probeRound, it);
      if (blank || abstain === null) errs.unshift("Every option and abstentions must be filled (use 0 for observed zero).");
      if (errs.length) { toast("Cannot confirm: " + errs.join(" "), true); render(); return; }
      const adv = advise(probeRound, it, session.plan.policy);
      if (!adv.ok) { toast("Validation failed — no recommendation: " + adv.errors.join(" "), true); return; }
      session.rounds.push(probeRound);
      session.decisions.push({ id: uid(), roundId: probeRound.id, advice: { policyVersion: adv.policyVersion, code: adv.code, reasons: adv.reasons, salientOptionIds: adv.salientOptionIds, coverage: adv.coverage, correctShare: adv.correctShare, eligibleShare: adv.eligibleShare }, chosen: null, createdAt: nowISO() });
      session._pendingProbe = false; session._freshTally = false; session.updatedAt = nowISO(); setRevealed(false);
      draftCounts = {}; draftEligible = ""; draftAbstain = ""; delete session._tallyDraft;
      if (!persist()) { session.rounds.pop(); session.decisions.pop(); return; }
      toast("Tally confirmed. Recommendation saved with the frozen evidence."); broadcast(); render();
    }
    livePreview();
  } else {
    // Advice + decision for committed round
    const dec = [...session.decisions].reverse().find(d => d.roundId === round.id);
    const roundItem = round.kind === "probe" ? session.plan.probe.item : session.plan.primary;
    const m = deriveMetrics(round, roundItem);
    const adv = dec?.advice;
    wrap.appendChild(el("div", { class: "card" }, [
      el("h2", { style: "margin-top:.2rem" }, (round.kind === "probe" ? "Follow-up" : "Checkpoint") + " evidence — counts first"),
      el("p", { class: "prompt-big", style: "font-size:1.35rem" }, roundItem.prompt),
      el("div", { class: "metrics" }, [
        metric(m.A, "Answered (substantive)", m.N ? pct(m.coverage) + " of eligible" : "eligible not known"),
        metric(m.B, "Abstained", "not counted as wrong"),
        metric(m.N ? m.M : "not known", "Unobserved / missing", m.N ? "of " + m.N + " eligible" : "eligible not known"),
        metric(m.correctShare ? `${m.C} of ${m.A}` : "unavailable", "Chose the key", m.correctShare ? pct(m.correctShare) + " of answered" : "no substantive answers"),
        metric(m.N ? `${m.C} of ${m.N}` : "not known", "Eligible who selected key", "not an estimate of class mastery"),
      ]),
      ...roundItem.options.map((o, i) => {
        const c = round.counts[o.id] || 0; const share = m.A ? (c * 100) / m.A : 0;
        const flagged = adv?.salientOptionIds?.includes(o.id);
        return el("div", {}, [
          el("div", { class: "row" }, [el("span", { class: "letter" + (o.id === roundItem.correctId ? " key" : "") }, letter(i)), el("span", {}, o.text), el("span", { class: "sp" }), el("strong", {}, `${c} selected` + (flagged ? " · flagged" : ""))]),
          el("div", { class: "bar", role: "img", "aria-label": `${c} of ${m.A} answered selected option ${letter(i)}` }, el("i", { class: flagged ? "warn" : "", style: `width:${Math.min(100, share)}%` })),
        ]);
      }),
    ]));
    if (adv) {
      const codeLabel = { COLLECT_EVIDENCE: "Collect evidence", INVESTIGATE: "Investigate", REINFORCE: "Reinforce", PROGRESS_CANDIDATE: "Progress candidate" }[adv.code];
      const tone = adv.code === "PROGRESS_CANDIDATE" ? "ok" : adv.code === "INVESTIGATE" ? "warn" : adv.code === "COLLECT_EVIDENCE" ? "bad" : "";
      const rec = el("div", { class: "card " + tone });
      rec.appendChild(el("h2", { style: "margin-top:.2rem" }, "Recommendation: " + codeLabel + " "));
      rec.appendChild(el("p", { class: "help" }, "Policy wp-policy-1 · thresholds: min answered " + session.plan.policy.minAnswered + ", coverage " + session.plan.policy.minCoveragePct + "%, progress " + session.plan.policy.progressPct + "%, salient " + session.plan.policy.salientPct + "% (min " + session.plan.policy.salientMin + "). A heuristic you can override — it does not diagnose pupils."));
      rec.appendChild(el("ul", {}, adv.reasons.map(r => el("li", {}, r))));
      // Competing interpretations
      rec.appendChild(el("h3", {}, "Possible explanations (not findings)"));
      for (const o of roundItem.options) {
        if (o.id === roundItem.correctId) continue;
        const c = round.counts[o.id];
        const hyps = (o.hypotheses || []).filter(Boolean);
        rec.appendChild(el("p", { class: "hyp" }, [el("strong", {}, `${letter(roundItem.options.indexOf(o))}: ${c} selected. `), hyps.length ? "Possible explanations include: " + hyps.join(" ") : "No author-written interpretation for this option — unknown. Ask pupils to explain rather than inferring.", o.critical ? " This option is marked critical by the author: " + (o.criticalReason || "") : ""]));
      }
      rec.appendChild(el("p", { class: "help" }, "Alternative causes for any pattern can include guessing, copying, wording, attention, or opportunity to respond. Avoid selecting a cause from counts alone."));
      // Probe availability
      if (session.plan.probe && round.kind !== "probe") {
        const targetsHit = (adv.salientOptionIds || []).filter(id => (session.plan.probe.targets || []).includes(id));
        const probe = session.plan.probe;
        rec.appendChild(el("div", { class: "card" }, [
          el("h3", {}, "Pre-authored follow-up available"),
          el("p", { class: "help" }, probe.purpose + (targetsHit.length ? " It targets flagged option(s): " + targetsHit.map(id => letter(session.plan.primary.options.findIndex(o => o.id === id))).join(", ") + "." : " It does not target a currently flagged option — you may still run it as a separate round.")),
          el("p", { class: "help" }, "Running it starts a separate probe round with its own tally. It helps distinguish explanations; it does not confirm one."),
        ]));
      }
      wrap.appendChild(rec);
    }
    // Comparison (same-item repeat)
    const committed = session.rounds.filter(r => r.collectionConfirmed);
    if (committed.length > 1) {
      const prev = committed[committed.length - 2], cur = committed[committed.length - 1];
      const cmp = compareRounds(prev, cur, (r) => r.kind === "probe" ? session.plan.probe.item : session.plan.primary);
      if (cmp) wrap.appendChild(el("div", { class: "card" }, [el("h3", {}, "Comparing rounds (descriptive, aggregate only)"), el("p", {}, cmp.kind === "same-item" ? `Correct share among answered changed by ${cmp.deltaPp > 0 ? "+" : ""}${cmp.deltaPp} percentage points between the last two same-item rounds. ${cmp.note}` : cmp.note)]));
    }
    // Teacher decision
    if (dec && !dec.chosen) {
      const decCard = el("div", { class: "card" });
      decCard.appendChild(el("h2", { style: "margin-top:.2rem" }, "Your decision (yours to make)"));
      decCard.appendChild(el("p", { class: "help" }, "Choose what you will actually do. Any choice is allowed — including progressing despite weak evidence — and is recorded with its reasons. End is not a failure."));
      const reasonIn = textInput("dec-reason", "", { placeholder: "Optional short reason, e.g. timing — moving on despite thin evidence", maxlength: 500 });
      reasonIn.setAttribute("aria-label", "Optional override reason");
      const noteIn2 = textInput("dec-note", "", { placeholder: "Optional anonymous note on what you observed / what remains unresolved (no pupil names)", maxlength: 500 });
      let chosenAction = null;
      const opts = [["collect", "Collect more evidence", "Ask again / complete the tally"], ["investigate", "Investigate", "Probe or ask for reasoning"], ["reinforce", "Reinforce", "Revisit, then re-check"], ["reteach", "Reteach", "Revisit the concept first"], ["progress", "Progress", "Move on"], ["end", "End checkpoint", "Finish without a next action"]];
      const btns = el("div", { class: "row" });
      for (const [code, label, hint] of opts) {
        const b = el("button", { class: "btn", type: "button", "aria-pressed": "false", onclick: () => { chosenAction = code; [...btns.children].forEach(x => { x.classList.remove("primary"); x.setAttribute("aria-pressed", "false"); }); b.classList.add("primary"); b.setAttribute("aria-pressed", "true"); } }, label);
        btns.appendChild(b);
      }
      const mismatch = () => {
        const map = { COLLECT_EVIDENCE: "collect", INVESTIGATE: "investigate", REINFORCE: "reinforce", PROGRESS_CANDIDATE: "progress" };
        return chosenAction && map[adv.code] !== chosenAction;
      };
      decCard.appendChild(btns);
      decCard.appendChild(field("Reason (optional — required prompt if overriding)", reasonIn, "If your choice differs from the recommendation this is recorded as an override.", "dec-reason"));
      decCard.appendChild(field("Anonymous teacher note (optional)", noteIn2, "What evidence you observed and what remains unresolved.", "dec-note"));
      decCard.appendChild(el("button", { class: "btn primary", type: "button", style: "margin-top:.6rem", onclick: () => {
        if (!chosenAction) { toast("Choose an action first — or End checkpoint.", true); return; }
        dec.chosen = chosenAction;
        if (mismatch()) dec.overrideReason = (reasonIn.value.trim() || "Override (no reason given) — recommendation was " + adv.code).slice(0, 500);
        else if (reasonIn.value.trim()) dec.overrideReason = reasonIn.value.trim().slice(0, 500);
        if (noteIn2.value.trim()) { dec.teacherNote = noteIn2.value.trim().slice(0, 500); session.teacherNotes = [...(session.teacherNotes || []), { at: nowISO(), text: dec.teacherNote }]; }
        if (chosenAction === "investigate" && session.plan.probe && round.kind !== "probe") session._pendingProbe = true;
        session.updatedAt = nowISO();
        // completion rules: non-collect/investigate → completed; collect → new tally round; investigate+probe handled above; investigate without probe → completed awaiting teacher? spec: TEACHER_ACTION(other)->COMPLETED
        if (["reinforce", "reteach", "progress", "end"].includes(chosenAction)) session.status = "completed";
        if (chosenAction === "investigate" && !session._pendingProbe) session.status = "completed";
        if (chosenAction === "collect") { session.status = "live"; session._freshTally = true; }
        delete session._pendingProbe; if (chosenAction === "investigate" && session.plan.probe && round.kind !== "probe") session._pendingProbe = true;
        session.updatedAt = nowISO();
        if (!persist()) { dec.chosen = null; return; }
        toast(chosenAction === "investigate" && session._pendingProbe ? "Decision saved. Follow-up prompt ready below." : "Decision saved to History.");
        if (PS.channel) clearProjector();
        render();
      } }, "Save decision"));
      wrap.appendChild(decCard);
    } else if (dec?.chosen) {
      wrap.appendChild(el("div", { class: "card ok" }, [el("strong", {}, "Decision saved: " + dec.chosen + ". "), dec.overrideReason ? "Override recorded: " + dec.overrideReason : "Matches recommendation.", el("p", { class: "help" }, "This round is immutable. Correcting it creates a linked replacement round; teaching again and re-checking creates an independent fresh round.")]));
      const follow = el("div", { class: "row" });
      if (session.plan.probe && round.kind !== "probe" && session.status !== "completed")
        follow.appendChild(el("button", { class: "btn primary", type: "button", onclick: () => { session._pendingProbe = true; session._freshTally = true; session.status = "live"; persist(); render(); } }, "Run follow-up probe (separate round)"));
      if (dec.chosen === "collect" || session.status === "live")
        follow.appendChild(el("button", { class: "btn", type: "button", onclick: () => { session._freshTally = true; session.status = "live"; persist(); render(); } }, "New tally round (same question)"));
      follow.appendChild(el("button", { class: "btn ghost", type: "button", onclick: () => { session.status = "completed"; session.updatedAt = nowISO(); if (persist()) { toast("Checkpoint completed and saved to History."); setLive(null); go("history"); } } }, "End & save to History"));
      wrap.appendChild(el("div", { class: "card" }, [el("h3", {}, "Next step"), follow]));
    }
    wrap.appendChild(el("div", { class: "card row" }, [
      el("button", { class: "btn sm", type: "button", onclick: () => { setRevealed(!revealed); if (PS.channel) broadcast(); render(); } }, revealed ? "Hide correct answer" : "Reveal correct answer"),
      revealed ? el("span", { class: "help" }, "Correct: " + letter(roundItem.options.findIndex(o => o.id === roundItem.correctId)) + " — " + roundItem.correctRationale) : null,
      el("span", { class: "sp" }),
      el("button", { class: "btn sm danger", type: "button", onclick: () => {
        if (!confirm("Create a correction round linked to this one? The confirmed round and its recommendation stay archived (marked superseded); the correction gets a fresh tally.")) return;
        const corr = { id: uid(), kind: "correction", itemId: round.itemId, eligible: round.eligible, counts: {}, abstain: null, collectionConfirmed: false, method: round.method, supersedes: round.id };
        session.rounds.push(corr); session.status = "live"; delete session._pendingProbe;
        // mark prior decision archived via flag on round
        round.superseded = true; session.updatedAt = nowISO();
        // new round needs its own tally: represent by removing committed flag flow — simplest: keep correction as draft round rendered as tally
        // Our renderer treats last round committedAt as new-round trigger; correction has no committedAt so advice view would show. Force tally by clearing:
        session._correctionFor = clone(round);
        persist(); render();
        toast("Correction round created — enter the corrected tally below (previous round archived, not edited).");
      } }, "Correct this round (linked replacement)"),
    ]));
    // Correction tally form when last round is an uncommitted correction
    if (round.kind === "correction" && !round.committedAt) {
      wrap.appendChild(el("div", { class: "card warn" }, [el("strong", {}, "Correction tally. "), "Enter corrected counts; confirming creates a new recommendation for the correction round. The superseded round remains in History."]));
      const cCounts = {}; const cInputs = {};
      const cg = el("div", { class: "tally" });
      for (const o of roundItem.options) {
        const inp = textInput("c-" + o.id, "", { type: "number", inputmode: "numeric" }); inp.setAttribute("aria-label", "Corrected count " + letter(roundItem.options.indexOf(o)));
        inp.addEventListener("input", () => cCounts[o.id] = inp.value === "" ? "" : Number(inp.value));
        cInputs[o.id] = inp;
        cg.appendChild(el("div", { class: "cell" }, [el("label", { for: "c-" + o.id }, letter(roundItem.options.indexOf(o))), inp]));
      }
      const cab = textInput("c-abstain", "", { type: "number", inputmode: "numeric" }); cab.setAttribute("aria-label", "Corrected abstentions");
      cg.appendChild(el("div", { class: "cell" }, [el("label", { for: "c-abstain" }, "Abstained"), cab]));
      const celig = textInput("c-elig", round.eligible ?? "", { type: "number", inputmode: "numeric" }); celig.setAttribute("aria-label", "Corrected eligible (blank = not known)");
      wrap.appendChild(el("div", { class: "card" }, [el("div", { class: "frow" }, [field("Eligible (blank = not known)", celig, null, "c-elig")]), cg,
        el("button", { class: "btn primary", type: "button", style: "margin-top:.7rem", onclick: () => {
          const counts = {}; for (const o of roundItem.options) { if (cCounts[o.id] === "" || cCounts[o.id] === undefined) { toast("Fill every corrected count (0 allowed).", true); return; } counts[o.id] = cCounts[o.id]; }
          if (cab.value === "" ) { toast("Enter abstentions (0 allowed).", true); return; }
          round.counts = counts; round.abstain = Number(cab.value); round.eligible = celig.value === "" ? null : Number(celig.value);
          round.collectionConfirmed = true; round.committedAt = nowISO();
          const a2 = advise(round, roundItem, session.plan.policy);
          if (!a2.ok) { round.collectionConfirmed = false; delete round.committedAt; toast("Validation: " + a2.errors.join(" "), true); render(); return; }
          session.decisions.push({ id: uid(), roundId: round.id, advice: { policyVersion: a2.policyVersion, code: a2.code, reasons: a2.reasons, salientOptionIds: a2.salientOptionIds, coverage: a2.coverage, correctShare: a2.correctShare, eligibleShare: a2.eligibleShare }, chosen: null, createdAt: nowISO() });
          session.updatedAt = nowISO(); persist(); render();
        } }, "Confirm corrected tally")]));
    }
  }
  function metric(big, label, small) { return el("div", { class: "metric" }, [el("b", {}, String(big)), el("span", {}, label), el("div", { class: "help" }, small)]); }
  function openProjector(it, kind) {
    if (PS.win && !PS.win.closed) { PS.win.focus(); broadcast(); return; }
    PS.token = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/-/g, "");
    if (!("BroadcastChannel" in window)) { toast("BroadcastChannel unavailable — use the full-screen pupil view instead.", true); return; }
    if (PS.channel) { try { PS.channel.close(); } catch {} }
    PS.channel = new BroadcastChannel("waypoint-" + PS.token);
    attachProjHandler();
    const url = location.pathname + "?proj=" + PS.token;
    PS.win = window.open(url, "waypoint-projector", "popup,width=1100,height=750");
    if (!PS.win) { toast("Pop-up blocked. Use the full-screen pupil view on this screen, and pause/mute the shared display before opening private controls.", true); PS.channel.close(); PS.channel = null; return; }
    toast("Projector window opening — it receives only the pupil-safe view and clears when closed or if this tab closes.");
    setTimeout(() => { broadcast(); startHeartbeat(); }, 800);
  }
  function printPupil(it) {
    const area = document.getElementById("print-area") || (() => { const d = el("div", { id: "print-area" }); document.body.appendChild(d); return d; })();
    area.innerHTML = "";
    area.appendChild(el("p", { class: "pup" }, it.prompt));
    area.appendChild(el("div", { class: "opts-big" }, it.options.map((o, i) => el("div", { class: "o" }, [el("span", { class: "letter" }, letter(i)), el("span", {}, o.text)]))));
    area.appendChild(el("p", { class: "pup" }, "Choose one answer. Name: ______________________ (optional, for classroom use only)"));
    area.appendChild(cardsBlock());
    window.print();
  }
  function cardsBlock() {
    const c = el("div", { class: "cards" });
    for (let i = 0; i < 6; i++) c.appendChild(el("div", { class: "rcard" }, [letter(i), el("small", {}, ["Circle", "Triangle", "Square", "Diamond", "Cross", "Star"][i] + " — hold up your card")]));
    return c;
  }
  function printCards() {
    const area = document.getElementById("print-area") || (() => { const d = el("div", { id: "print-area" }); document.body.appendChild(d); return d; })();
    area.innerHTML = ""; area.appendChild(el("h1", {}, "Reusable response cards — print, cut, reuse (monochrome-safe)")); area.appendChild(cardsBlock());
    window.print();
  }
  // Teacher CSV for this session
  wrap.appendChild(el("div", { class: "row" }, [
    el("button", { class: "btn sm ghost", type: "button", onclick: () => {
      const rows = session.rounds.filter(r => r.collectionConfirmed).map(r => {
        const it = r.kind === "probe" ? session.plan.probe.item : session.plan.primary;
        const d = session.decisions.find(x => x.roundId === r.id);
        return [session.label || session.plan.title, session.plan.subject, session.plan.topic, r.kind, r.eligible ?? "not known", ...it.options.map(o => r.counts[o.id]), r.abstain, d?.advice.code || "", d?.chosen || "", session.createdAt];
      });
      downloadText("waypoint-live.csv", toCsv(["session_label", "subject", "topic", "kind", "eligible", ...it0().map((_, i) => "option_" + letter(i)), "abstain", "recommendation", "teacher_decision", "created_at_utc"], rows), "text/csv");
      function it0() { return Array.from({ length: 6 }, () => ({})); }
    } }, "Export session CSV (teacher-only)"),
  ]));
  return wrap;
}
