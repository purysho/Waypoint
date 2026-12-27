// Waypoint domain — pure TypeScript-shaped logic in plain JS (crypto/time injected by app).
// WP-POLICY-1 deterministic engine. No DOM, storage, fetch, time or random access here.
export const POLICY_VERSION = "wp-policy-1";
export const DEFAULT_POLICY = Object.freeze({
  version: "wp-policy-1", minAnswered: 5, minCoveragePct: 80,
  progressPct: 80, salientPct: 25, salientMin: 2, criticalMin: 2,
});
export const LETTERS = ["A", "B", "C", "D", "E", "F"];
export function letter(i) { return LETTERS[i] || "?"; }
export function isSafeInt(n) { return typeof n === "number" && Number.isSafeInteger(n); }
export function norm(s) { return String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase(); }
export function clone(x) { return JSON.parse(JSON.stringify(x)); }
export function deepFreeze(o) {
  if (o && typeof o === "object") { Object.values(o).forEach(deepFreeze); Object.freeze(o); }
  return o;
}
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
export function hasUnsafeKeys(obj, seen = new Set()) {
  if (!obj || typeof obj !== "object" || seen.has(obj)) return false;
  seen.add(obj);
  for (const k of Object.keys(obj)) { if (BAD_KEYS.has(k)) return true; if (hasUnsafeKeys(obj[k], seen)) return true; }
  return false;
}
// ---- Metrics (exact fractions; display rounding only in UI) ----
export function deriveMetrics(round, item) {
  if (!round || !item) return null;
  const counts = round.counts || {};
  let A = 0, C = null;
  for (const o of item.options) { const c = counts[o.id]; if (isSafeInt(c)) A += c; if (o.id === item.correctId) C = isSafeInt(c) ? c : 0; }
  const B = isSafeInt(round.abstain) ? round.abstain : 0;
  const N = (round.eligible === null || round.eligible === undefined) ? null : round.eligible;
  const M = N === null ? null : N - A - B;
  return {
    N, A, B, C, M,
    correctShare: A > 0 ? { numerator: C, denominator: A } : null,
    coverage: N ? { numerator: A, denominator: N } : null,
    participation: N ? { numerator: A + B, denominator: N } : null,
    eligibleShare: N ? { numerator: C, denominator: N } : null,
  };
}
export function pct(frac) { // display only, ≤1 decimal; null → "not known"
  if (!frac || !frac.denominator) return "not known";
  const v = (frac.numerator * 1000) / frac.denominator;
  return (Math.round(v) / 10).toFixed(1) + "%";
}
// ---- Round validation (F11): returns errors[] ; empty = valid ----
export function validateRound(round, item) {
  const errs = [];
  if (!round || !item) return ["Missing round or item."];
  if (round.eligible !== null && round.eligible !== undefined) {
    if (!isSafeInt(round.eligible) || round.eligible < 1 || round.eligible > 1000) errs.push("Eligible count must be blank (not known) or a whole number 1–1000.");
  }
  const ids = new Set(item.options.map(o => o.id));
  for (const k of Object.keys(round.counts || {})) if (!ids.has(k)) errs.push(`Unknown option key “${k}” in tally.`);
  let total = 0;
  for (const o of item.options) {
    const v = (round.counts || {})[o.id];
    if (v === null || v === undefined || v === "") { errs.push(`Option ${letter(item.options.indexOf(o))} count is blank — enter 0 for an observed zero.`); continue; }
    if (!isSafeInt(v) || v < 0 || v > 1000) { errs.push(`Option ${letter(item.options.indexOf(o))} must be a whole number 0–1000.`); continue; }
    total += v;
  }
  const ab = round.abstain;
  if (ab === null || ab === undefined || ab === "") errs.push("Abstentions are blank — enter 0 if none.");
  else if (!isSafeInt(ab) || ab < 0 || ab > 1000) errs.push("Abstentions must be a whole number 0–1000.");
  else total += ab;
  if (errs.length === 0) {
    if (total > 1000) errs.push(`Total responses ${total} exceeds 1000.`);
    if (round.eligible != null && total > round.eligible) errs.push(`Tallied ${total} exceeds the ${round.eligible} eligible pupils. Check for double counting.`);
  }
  return errs;
}
// ---- Policy WP-POLICY-1 (§7.2) ----
export function advise(round, item, policy) {
  const pol = { ...DEFAULT_POLICY, ...(policy || {}) };
  const errs = validateRound(round, item);
  if (errs.length || !round.collectionConfirmed) return { ok: false, errors: errs.length ? errs : ["Tally is not confirmed yet."] };
  const m = deriveMetrics(round, item);
  const base = {
    ok: true, policyVersion: POLICY_VERSION, coverage: m.coverage, correctShare: m.correctShare, eligibleShare: m.eligibleShare,
    metrics: m, salientOptionIds: [],
  };
  const reasons = [];
  let collect = false;
  if (m.N === null) { reasons.push("Eligible number is not known, so coverage cannot be established. Progress needs a known denominator in this policy."); collect = true; }
  if (m.A === 0) { reasons.push("No substantive answers were recorded. Correctness is unavailable — abstentions are not counted as wrong."); collect = true; }
  if (m.A < pol.minAnswered) { reasons.push(`Only ${m.A} substantive answer${m.A === 1 ? "" : "s"} — below the minimum of ${pol.minAnswered}. Smaller groups can lower this minimum in the plan.`); collect = true; }
  if (m.N !== null && m.A > 0 && m.A * 100 < m.N * pol.minCoveragePct) { reasons.push(`Substantive coverage is ${m.A} of ${m.N} eligible (below ${pol.minCoveragePct}%). Missing and abstaining pupils are not evidence for progress.`); collect = true; }
  if (m.N !== null && m.A === 0) { /* already covered */ }
  if (collect) return { ...base, code: "COLLECT_EVIDENCE", reasons };
  const wrong = item.options.filter(o => o.id !== item.correctId);
  const salient = wrong.filter(o => { const c = round.counts[o.id] || 0; return c >= pol.salientMin && c * 100 >= m.A * pol.salientPct; });
  const critical = wrong.filter(o => o.critical && (round.counts[o.id] || 0) >= pol.criticalMin);
  const concerns = item.options.filter(o => salient.includes(o) || critical.includes(o)).map(o => o.id); // item order
  if (concerns.length) {
    const names = concerns.map(id => letter(item.options.findIndex(o => o.id === id))).join(", ");
    reasons.push(`Material response pattern on option${concerns.length > 1 ? "s" : ""} ${names}. A choice shows what was selected, not why — treat the written interpretations as possibilities to check, not diagnoses.`);
    const unknown = concerns.some(id => { const o = item.options.find(x => x.id === id); return !o.hypotheses || o.hypotheses.filter(Boolean).length === 0; });
    if (unknown) reasons.push("At least one flagged option has no author-written interpretation. Ask pupils to explain their reasoning rather than inferring a cause.");
    if (critical.length && !salient.length) reasons.push("A critical option (author-requested attention) reaches its threshold, so it overrides the progress threshold.");
    return { ...base, code: "INVESTIGATE", reasons, salientOptionIds: concerns };
  }
  if (m.C * 100 >= m.A * pol.progressPct) {
    reasons.push(`Correct share among answered is ${m.C} of ${m.A}, meeting the ${pol.progressPct}% progress threshold.`);
    if (m.M > 0) reasons.push(`Note: ${m.M} eligible pupil${m.M === 1 ? " is" : "s are"} unobserved/missing and ${m.B} abstained. Progress is a candidate to consider — a correct choice may also reflect guessing or copying.`);
    else if (m.B > 0) reasons.push(`Note: ${m.B} pupil${m.B === 1 ? " abstained" : "s abstained"}. Progress is a candidate to consider — a correct choice may also reflect guessing or copying.`);
    else reasons.push("No abstentions or missing responses were recorded. A correct choice may still reflect guessing or copying — consider a brief reasoning check.");
    return { ...base, code: "PROGRESS_CANDIDATE", reasons };
  }
  reasons.push(`Correct share among answered is ${m.C} of ${m.A}, below the ${pol.progressPct}% progress threshold, and no single distractor dominates.`);
  reasons.push("Consider revisiting the key concept, checking reasoning, then asking again. This is not a verdict that the whole class needs reteaching.");
  return { ...base, code: "REINFORCE", reasons };
}
// ---- Plan validation (F03–F07) ----
function validateItem(item, label, errors) {
  if (!item || typeof item !== "object") { errors.push(`${label}: missing.`); return; }
  if (!String(item.prompt || "").trim()) errors.push(`${label}: prompt is required.`);
  else if (String(item.prompt).length > 2000) errors.push(`${label}: prompt exceeds 2000 characters.`);
  const opts = item.options || [];
  if (opts.length < 2 || opts.length > 6) errors.push(`${label}: needs 2–6 options (has ${opts.length}).`);
  const seen = new Map();
  for (let i = 0; i < opts.length; i++) {
    const o = opts[i], L = letter(i);
    if (!String(o.text || "").trim()) errors.push(`${label} option ${L}: text is required.`);
    else if (String(o.text).length > 300) errors.push(`${label} option ${L}: exceeds 300 characters.`);
    const k = norm(o.text);
    if (k) { if (seen.has(k)) errors.push(`${label}: options ${letter(seen.get(k))} and ${L} duplicate each other.`); else seen.set(k, i); }
    if ((o.hypotheses || []).length > 4) errors.push(`${label} option ${L}: at most 4 interpretations.`);
    if (o.id === item.correctId) {
      if ((o.hypotheses || []).filter(Boolean).length) errors.push(`${label} option ${L} is the key — it must not carry distractor interpretations.`);
      if (o.critical) errors.push(`${label} option ${L} is the key — it cannot be critical.`);
    }
    if (o.critical && !String(o.criticalReason || "").trim()) errors.push(`${label} option ${L}: a critical option needs a reason it needs attention.`);
    if (o.criticalReason && String(o.criticalReason).length > 1000) errors.push(`${label} option ${L}: critical reason exceeds 1000 characters.`);
  }
  if (!opts.some(o => o.id === item.correctId)) errors.push(`${label}: exactly one correct option must be chosen.`);
  if (!String(item.correctRationale || "").trim()) errors.push(`${label}: correct-answer rationale is required.`);
}
export function validatePlan(p) {
  const e = [];
  if (!p || typeof p !== "object") return ["Plan is missing."];
  if (hasUnsafeKeys(p)) e.push("Plan contains unsafe keys (__proto__/constructor/prototype).");
  const req = (v, name, max) => { if (!String(v || "").trim()) e.push(`${name} is required.`); else if (String(v).length > max) e.push(`${name} exceeds ${max} characters.`); };
  req(p.title, "Title", 120); req(p.subject, "Subject", 100); req(p.topic, "Topic", 100);
  req(p.objective, "Objective/concept", 1000); req(p.audience, "Audience", 100); req(p.provenance, "Provenance", 1000);
  validateItem(p.primary, "Question", e);
  if (!p.actions || typeof p.actions !== "object") e.push("Next actions are required.");
  else for (const k of ["progress", "reinforce", "reteach", "investigate"]) req(p.actions[k], `Action “${k}”`, 1000);
  if (p.probe) {
    req(p.probe.purpose, "Probe purpose", 1000);
    validateItem(p.probe.item, "Follow-up", e);
    const wrongIds = new Set((p.primary?.options || []).filter(o => o.id !== p.primary.correctId).map(o => o.id));
    for (const t of (p.probe.targets || [])) if (!wrongIds.has(t)) e.push("Probe target must be a primary wrong option.");
    if (!(p.probe.targets || []).length) e.push("Probe must target at least one primary wrong option.");
  }
  const pol = p.policy || {};
  const chk = (v, name, lo, hi) => { if (!isSafeInt(v) || v < lo || v > hi) e.push(`${name} must be a whole number ${lo}–${hi}.`); };
  chk(pol.minAnswered, "Policy min. answered", 1, 1000); chk(pol.minCoveragePct, "Policy min. coverage %", 0, 100);
  chk(pol.progressPct, "Policy progress %", 1, 100); chk(pol.salientPct, "Policy salient %", 1, 100);
  chk(pol.salientMin, "Policy salient minimum", 1, 1000); chk(pol.criticalMin, "Policy critical minimum", 1, 1000);
  return e;
}
// ---- CSV (F21): formula-injection safe ----
export function csvCell(v) {
  if (typeof v === "number") return String(v);
  let s = String(v ?? "");
  if (/^\s*[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise leading formula operators incl. whitespace-prefixed
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
export function toCsv(headers, rows) { return [headers, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n"; }
export function downloadText(filename, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a"); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// ---- Comparison (F16): descriptive only ----
export function compareRounds(a, b, itemOf) {
  // Same frozen item + same known N + teacher-confirmed comparable → correct-share delta (pp), aggregate only.
  if (!a || !b) return null;
  if (a.itemId !== b.itemId) return { kind: "different-item", note: "Different questions check different evidence — counts are shown side by side with no improvement or ability delta." };
  const ia = itemOf(a), ib = itemOf(b);
  if (!ia || ia.id !== ib.id) return { kind: "different-item", note: "Different questions — no delta computed." };
  const ma = deriveMetrics(a, ia), mb = deriveMetrics(b, ib);
  if (a.eligible == null || b.eligible == null || a.eligible !== b.eligible)
    return { kind: "incomparable-N", note: "Eligible numbers differ or are unknown, so no quantitative progression claim is made. Pupils are not matched across rounds." };
  if (!ma.correctShare || !mb.correctShare) return { kind: "incomparable", note: "No answered responses in at least one round." };
  const delta = (mb.C * 100) / mb.A - (ma.C * 100) / ma.A;
  const warn = ma.coverage && mb.coverage && (ma.A * 100 * mb.N !== mb.A * 100 * ma.N) ? " Coverage differs between rounds — interpret descriptively." : "";
  return { kind: "same-item", deltaPp: Math.round(delta * 10) / 10, note: `Aggregate only; pupils are not matched across rounds.${warn}` };
}
export function publicView(plan, round, revealed) {
  // Allowlisted pupil-safe view (F09). Never includes objective, hypotheses, key (unless revealed), counts or advice.
  const item = round?.probeItem || plan?.primary; const src = item || plan?.primary;
  if (!src) return null;
  const view = {
    title: plan.title, prompt: src.prompt,
    options: src.options.map((o, i) => ({ letter: letter(i), text: o.text })),
    instruction: "Choose one answer.", revealed: false, correctLetter: null, roundKind: round?.kind || "primary",
  };
  if (revealed) {
    const idx = src.options.findIndex(o => o.id === src.correctId);
    view.revealed = true; view.correctLetter = letter(idx);
  }
  return view;
}
export function wrapImport(obj, kind) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("File does not contain a JSON object.");
  if (hasUnsafeKeys(obj)) throw new Error("File contains unsafe keys (__proto__/constructor/prototype) and was rejected.");
  if (kind === "plan") {
    if (obj.format !== "purysho-waypoint-plan" || obj.schemaVersion !== 1) throw new Error("Not a Waypoint plan export (format purysho-waypoint-plan, schemaVersion 1 expected).");
    const errs = validatePlan(obj.plan); if (errs.length) throw new Error("Plan failed validation: " + errs.join(" "));
    return { plans: [obj.plan] };
  }
  if (obj.format !== "purysho-waypoint-backup" || obj.schemaVersion !== 1) throw new Error("Not a Waypoint backup (format purysho-waypoint-backup, schemaVersion 1 expected). Unsupported or newer schemas are rejected without changing local data.");
  if (!Array.isArray(obj.plans) || !Array.isArray(obj.sessions)) throw new Error("Backup is missing plans/sessions arrays.");
  if (obj.plans.length > 500 || obj.sessions.length > 2000) throw new Error("Backup exceeds limits (500 revisions / 2000 sessions). Nothing was imported — export or clean up first; data is never truncated.");
  for (const p of obj.plans) { const errs = validatePlan(p); if (errs.length) throw new Error("A plan in the backup failed validation: " + errs.join(" ")); }
  return obj;
}
