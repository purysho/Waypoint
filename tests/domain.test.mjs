import { test } from "node:test";
import assert from "node:assert/strict";
import { advise, validateRound, validatePlan, csvCell, deriveMetrics, publicView } from "../public/domain.js";
import { starterPlans } from "../public/starter.js";
const POL = { version: "wp-policy-1", minAnswered: 5, minCoveragePct: 80, progressPct: 80, salientPct: 25, salientMin: 2, criticalMin: 2 };
function item(correct = "A", crit = []) {
  return { id: "i1", prompt: "Q?", correctId: correct, correctRationale: "because",
    options: ["A", "B", "C", "D"].map((id, i) => ({ id, text: "opt " + id, hypotheses: id === correct ? [] : (id === "D" ? [] : ["may think X"]), critical: crit.includes(id), ...(crit.includes(id) ? { criticalReason: "needs attention" } : {}) })) };
}
function round(counts, { N = 40, abstain = 0, pol = POL, correct = "A", crit = [] } = {}) {
  const letters = ["A", "B", "C", "D"];
  const c = {}; letters.forEach((l, i) => c[l] = counts[i]);
  const r = { eligible: N, counts: c, abstain, collectionConfirmed: true, kind: "primary", itemId: "i1" };
  return { r, it: item(correct, crit), pol };
}
const code = (counts, o) => { const { r, it, pol } = round(counts, o); const a = advise(r, it, pol); return a.ok ? a.code : "INVALID"; };
// Golden cases G01–G20 (default policy unless stated)
test("G01 progress 32/40", () => assert.equal(code([32, 3, 3, 2]), "PROGRESS_CANDIDATE"));
test("G02 reinforce 31", () => assert.equal(code([31, 3, 3, 3]), "REINFORCE"));
test("G03 investigate B", () => assert.equal(code([22, 10, 4, 4]), "INVESTIGATE"));
test("G04 critical overrides", () => assert.equal(code([34, 2, 2, 2], { crit: ["B"] }), "INVESTIGATE"));
test("G05 collect missing", () => assert.equal(code([31, 0, 0, 0], {}), "COLLECT_EVIDENCE")); // 31/40=77.5% coverage... wait A=31 <32 => collect. Note counts sum 31.
test("G06 progress with missing warning", () => { const { r, it, pol } = round([26, 2, 2, 2], {}); const a = advise(r, it, pol); assert.equal(a.code, "PROGRESS_CANDIDATE"); assert.match(a.reasons.join(" "), /unobserved|missing/i); });
test("G07 collect unknown N", () => assert.equal(code([32, 0, 0, 0], { N: null }), "COLLECT_EVIDENCE"));
test("G08 collect all abstain", () => assert.equal(code([0, 0, 0, 0], { abstain: 40 }), "COLLECT_EVIDENCE"));
test("G09 exceeds eligible invalid", () => { const { r, it, pol } = round([40, 1, 0, 0], {}); assert.equal(advise(r, it, pol).ok, false); });
test("G10 minAnswered collect", () => assert.equal(code([4, 0, 0, 0], { N: 4 }), "COLLECT_EVIDENCE"));
test("G11 minAnswered=1 progress", () => assert.equal(code([4, 0, 0, 0], { N: 4, pol: { ...POL, minAnswered: 1 } }), "PROGRESS_CANDIDATE"));
test("G12 investigate B and C ordered", () => { const { r, it, pol } = round([15, 10, 10, 5], {}); const a = advise(r, it, pol); assert.equal(a.code, "INVESTIGATE"); assert.deepEqual(a.salientOptionIds, ["B", "C"]); });
test("G13 reinforce unknown D visible not salient", () => assert.equal(code([24, 5, 5, 6]), "REINFORCE"));
test("G14 investigate B no hypotheses", () => { const it = item(); it.options[1].hypotheses = []; const { r } = round([25, 10, 3, 2], {}); const a = advise(r, it, POL); assert.equal(a.code, "INVESTIGATE"); assert.match(a.reasons.join(" "), /explain/i); });
test("G15 blank invalid", () => { const { r, it, pol } = round([33, 3, 2, null], {}); assert.ok(validateRound(r, it).length > 0); assert.equal(advise(r, it, pol).ok, false); });
test("G16 abstain 4 progress, missing 2", () => { const { r, it, pol } = round([30, 2, 1, 1], { abstain: 4 }); const a = advise(r, it, pol); assert.equal(a.code, "PROGRESS_CANDIDATE"); const m = deriveMetrics(r, it); assert.equal(m.A, 34); assert.equal(m.M, 2); });
test("G17 below salient floor reinforce", () => assert.equal(code([2, 1, 0, 0], { N: 3, pol: { ...POL, minAnswered: 1 } }), "REINFORCE"));
test("G18 collect despite full participation", () => assert.equal(code([31, 0, 0, 0], { abstain: 9 }), "COLLECT_EVIDENCE"));
test("G19 key B progress", () => assert.equal(code([0, 40, 0, 0], { correct: "B" }), "PROGRESS_CANDIDATE"));
test("G20 critical C investigates", () => assert.equal(code([32, 0, 6, 2], { crit: ["C"] }), "INVESTIGATE"));
// Property checks
test("no progress when coverage fails; deterministic; correct never flagged", () => {
  const { r, it, pol } = round([31, 0, 0, 0], {}); // A=31,N=40 => 77.5% collect
  assert.equal(advise(r, it, pol).code, "COLLECT_EVIDENCE");
  const a1 = advise(r, it, pol), a2 = advise(r, it, pol); assert.deepEqual(a1, a2);
  const g = round([22, 10, 4, 4], {}); const ga = advise(g.r, g.it, g.pol);
  assert.ok(!ga.salientOptionIds.includes("A"));
});
test("exact threshold: 79.9% does not round into progress", () => {
  const { r, it, pol } = round([799, 201, 0, 0], { N: 1000, pol: { ...POL, minAnswered: 1 } });
  assert.notEqual(advise(r, it, pol).code, "PROGRESS_CANDIDATE");
});
test("publicView never leaks key/hypotheses/counts unless revealed", () => {
  const it = item(); const plan = { title: "T", primary: it };
  const v = publicView(plan, { kind: "primary" }, false);
  assert.equal(v.revealed, false); assert.equal(v.correctLetter, null);
  assert.ok(!JSON.stringify(v).includes("may think X"));
  const v2 = publicView(plan, { kind: "primary" }, true); assert.equal(v2.correctLetter, "A");
});
test("csvCell neutralises formula injection", () => {
  assert.equal(csvCell("=SUM(A1:A2)")[0], "'");
  assert.equal(csvCell("  +cmd")[0], "'");
  assert.equal(csvCell(42), "42");
  assert.match(csvCell('a"b'), /""/);
});
test("starter pack validates and keys are answerable", () => {
  const plans = starterPlans(new Date().toISOString());
  assert.equal(plans.length, 8);
  for (const p of plans) { const errs = validatePlan(p); assert.deepEqual(errs, [], p.title + ": " + errs.join("; ")); assert.equal(p.review, "draft_review_pending"); }
  const byId = Object.fromEntries(plans.map(p => [p.id, p]));
  assert.equal(byId["wp-s01"].primary.options.find(o => o.id === byId["wp-s01"].primary.correctId).text, "1/2");
  assert.equal(byId["wp-s02"].primary.options.find(o => o.id === byId["wp-s02"].primary.correctId).text, "£15");
  assert.equal(byId["wp-s06"].probe.item.options.find(o => o.id === byId["wp-s06"].probe.item.correctId).text, "their");
  assert.equal(byId["wp-s08"].probe.item.options.find(o => o.id === byId["wp-s08"].probe.item.correctId).text.includes("council minutes"), true);
});
test("validation rejects duplicate options and key-with-hypotheses", () => {
  const p = starterPlans(new Date().toISOString())[0];
  const dup = JSON.parse(JSON.stringify(p)); dup.primary.options[1].text = dup.primary.options[0].text;
  assert.ok(validatePlan(dup).some(e => /duplicate/i.test(e)));
  const bad = JSON.parse(JSON.stringify(p)); bad.primary.options.find(o => o.id === bad.primary.correctId).hypotheses = ["x"];
  assert.ok(validatePlan(bad).some(e => /key/i.test(e)));
});
