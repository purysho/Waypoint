// Author surface — compact single scrollable form. Field errors shown next to fields.
import { validatePlan, letter, clone } from "./domain.js";
import { newPlanSkeleton, nextRevision, uid } from "./store.js";
export function renderAuthor(ctx) {
  const { state, persist, el, field, textInput, toast, editingPlanId, setEditing, getDraft, go, render } = ctx;
  let draft = getDraft();
  if (!draft) {
    if (editingPlanId) { const latest = [...state.plans].filter(p => p.planId === editingPlanId).sort((a, b) => b.revision - a.revision)[0]; draft = latest ? clone(latest) : newPlanSkeleton(); }
    else draft = newPlanSkeleton();
    setEditing(draft.planId, draft);
  }
  const wrap = el("div");
  wrap.appendChild(el("h1", {}, draft.id && state.plans.some(p => p.id === draft.id) ? "Edit plan" : "New plan"));
  wrap.appendChild(el("p", { class: "sub" }, "One checkpoint: a question, what responses might mean, and what you will do next. Interpretations are provisional possibilities — blank (unknown) is allowed and never invented for you."));
  let errors = [];
  const errBox = el("div");
  const syncErr = () => { errBox.innerHTML = ""; if (errors.length) errBox.appendChild(el("div", { class: "card bad", role: "alert" }, [el("strong", {}, "Cannot run live yet — fix these: "), el("ul", {}, errors.map(e => el("li", {}, e)))])); };
  function save(label, asNewRevision) {
    // collect from DOM already bound via inputs (draft mutated on input)
    errors = validatePlan(draft);
    syncErr();
    if (errors.length) { toast("Plan has validation errors — see list. Draft is kept in this form; nothing was saved as runnable.", true); return false; }
    if (asNewRevision) {
      const frozen = nextRevision(state.plans, draft);
      const idx = state.plans.findIndex(p => p.id === draft.id);
      if (idx >= 0 && state.plans[idx].revision === draft.revision && JSON.stringify(state.plans[idx]) !== JSON.stringify(draft)) {
        // editing an existing revision → append new revision, keep old intact
        state.plans.push(frozen); setEditing(frozen.planId, clone(frozen));
      } else if (idx < 0) { state.plans.push({ ...clone(draft), revision: draft.revision }); setEditing(draft.planId, clone(draft)); }
      else { setEditing(draft.planId, clone(draft)); }
    } else {
      const exists = state.plans.some(p => p.id === draft.id);
      if (!exists) state.plans.push(clone(draft));
      else { const idx = state.plans.findIndex(p => p.id === draft.id); state.plans[idx] = clone(draft); }
    }
    if (persist()) { toast(label); return true; }
    return false;
  }
  function block(title) { const s = el("section", { class: "card" }); s.appendChild(el("h2", { style: "margin-top:.2rem" }, title)); return s; }
  function ti(id, get, set, opts = {}, area = false) {
    const inp = area ? el("textarea", { id, rows: opts.rows || 3, placeholder: opts.placeholder || "" }) : textInput(id, get(), opts);
    if (area) inp.value = get() ?? "";
    inp.addEventListener("input", () => { set(inp.value); });
    inp.addEventListener("change", () => set(inp.value));
    return inp;
  }
  function itemEditor(item, prefix, isProbe) {
    const sec = el("div");
    sec.appendChild(field("Prompt", ti(prefix + "-prompt", () => item.prompt, v => item.prompt = v, { placeholder: isProbe ? "Follow-up prompt…" : "e.g. Which is equal to 1/3 + 1/6?" }, true), "Plain text, up to 2000 characters. Pupils see only this and the options.", prefix + "-prompt"));
    const optsWrap = el("div");
    item.options.forEach((o, i) => {
      const row = el("div", { class: "optrow" });
      const isKey = () => item.correctId === o.id;
      row.appendChild(el("span", { class: "letter" + (isKey() ? " key" : "") }, letter(i)));
      const mid = el("div");
      mid.appendChild(ti(prefix + "-opt-" + i, () => o.text, v => o.text = v, { placeholder: `Option ${letter(i)} text` }));
      if (!isKey()) {
        const hyps = (o.hypotheses || []).filter(Boolean);
        for (let h = 0; h < Math.max(1, hyps.length); h++) {
          mid.appendChild(el("label", { class: "f", style: "font-size:.88rem" }, `Possible interpretation ${h + 1} (provisional — blank = unknown)`,
            ti(prefix + "-hyp-" + i + "-" + h, () => (o.hypotheses || [])[h] || "", v => { o.hypotheses = o.hypotheses || []; o.hypotheses[h] = v; }, { placeholder: "e.g. May add numerators and denominators…" })));
        }
        const critWrap = el("label", { class: "switch" }, [
          (() => { const c = el("input", { type: "checkbox", "aria-label": `Mark option ${letter(i)} critical` }); c.checked = !!o.critical; c.addEventListener("change", () => { o.critical = c.checked; render(); }); return c; })(),
          `Mark ${letter(i)} critical — author requests attention (not a diagnosis)`,
        ]);
        mid.appendChild(critWrap);
        if (o.critical) mid.appendChild(field("Why does this need attention?", ti(prefix + "-crit-" + i, () => o.criticalReason || "", v => o.criticalReason = v, {}, true), "Required when critical.", prefix + "-crit-" + i));
      } else {
        mid.appendChild(el("p", { class: "help" }, "★ Correct key — no distractor interpretations."));
      }
      row.appendChild(mid);
      const side = el("div", { class: "row" });
      side.appendChild(el("button", { class: "btn sm " + (isKey() ? "primary" : ""), type: "button", onclick: () => { item.correctId = o.id; o.hypotheses = []; o.critical = false; render(); } }, isKey() ? "★ Key" : "Set key"));
      if (item.options.length > 2) side.appendChild(el("button", { class: "btn sm ghost", type: "button", "aria-label": `Remove option ${letter(i)}`, onclick: () => { if (item.correctId === o.id) { toast("Move the key to another option before removing this one.", true); return; } item.options.splice(i, 1); render(); } }, "Remove"));
      row.appendChild(side);
      optsWrap.appendChild(row);
    });
    sec.appendChild(optsWrap);
    if (item.options.length < 6) sec.appendChild(el("button", { class: "btn sm", type: "button", onclick: () => { item.options.push({ id: "o-" + uid().slice(0, 8), text: "", hypotheses: [], critical: false }); render(); } }, "+ Add option (max 6)"));
    sec.appendChild(field("Why this answer is correct", ti(prefix + "-why", () => item.correctRationale, v => item.correctRationale = v, {}, true), "Required. Shown to pupils only if you explicitly reveal the answer.", prefix + "-why"));
    return sec;
  }
  // --- Question block ---
  const q = block("Question");
  q.appendChild(el("div", { class: "frow" }, [
    field("Title", ti("a-title", () => draft.title, v => draft.title = v, { placeholder: "e.g. Adding fractions with different denominators", maxlength: 120 }), null, "a-title"),
    field("Subject", ti("a-subject", () => draft.subject, v => draft.subject = v, { placeholder: "Maths, Science, English, History…", maxlength: 100 }), null, "a-subject"),
  ]));
  q.appendChild(el("div", { class: "frow" }, [
    field("Topic", ti("a-topic", () => draft.topic, v => draft.topic = v, { maxlength: 100 }), null, "a-topic"),
    field("Audience", ti("a-audience", () => draft.audience, v => draft.audience = v, { maxlength: 100 }), "e.g. Ages 9–14", "a-audience"),
  ]));
  q.appendChild(field("Concept / objective (teacher-only — not shown to pupils)", ti("a-objective", () => draft.objective, v => draft.objective = v, { placeholder: "What pupils need for the next step…", rows: 2 }, true), null, "a-objective"));
  q.appendChild(field("Curricular tag (optional — only if verified; leave blank rather than guessing)", ti("a-curriculum", () => draft.curriculumTag || "", v => draft.curriculumTag = v, { maxlength: 100 }), null, "a-curriculum"));
  q.appendChild(itemEditor(draft.primary, "main", false));
  wrap.appendChild(q);
  // --- Review / provenance ---
  const rev = block("Review status and provenance");
  const reviewSel = el("select", { id: "a-review" }, [el("option", { value: "draft_review_pending" }, "Draft — review pending"), el("option", { value: "teacher_reviewed" }, "Teacher-reviewed (my local judgement)")]);
  reviewSel.value = draft.review || "draft_review_pending";
  reviewSel.addEventListener("change", () => draft.review = reviewSel.value);
  rev.appendChild(el("div", { class: "frow" }, [
    field("Review status", reviewSel, "Starter items start as draft_review_pending. Marking reviewed is your local judgement, not accreditation.", "a-review"),
    field("Provenance", ti("a-prov", () => draft.provenance, v => draft.provenance = v, { placeholder: "Where this came from / who wrote it", rows: 2 }, true), null, "a-prov"),
  ]));
  rev.appendChild(field("Review note (optional)", ti("a-revnote", () => draft.reviewNote || "", v => draft.reviewNote = v, { rows: 2 }, true), null, "a-revnote"));
  wrap.appendChild(rev);
  // --- Policy ---
  const polB = block("Decision thresholds (policy wp-policy-1)");
  polB.appendChild(el("p", { class: "help" }, "Teacher-adjustable heuristics, not validated standards. Saved on the plan; changes need a new revision and affect future rounds only."));
  const polFields = [["minAnswered", "Minimum answered"], ["minCoveragePct", "Minimum coverage %"], ["progressPct", "Progress threshold %"], ["salientPct", "Salient distractor %"], ["salientMin", "Salient minimum"], ["criticalMin", "Critical minimum"]];
  const polGrid = el("div", { class: "frow" });
  draft.policy = draft.policy || { version: "wp-policy-1", minAnswered: 5, minCoveragePct: 80, progressPct: 80, salientPct: 25, salientMin: 2, criticalMin: 2 };
  for (const [k, label] of polFields) polGrid.appendChild(field(label, ti("pol-" + k, () => draft.policy[k], v => draft.policy[k] = v === "" ? "" : Number(v), { type: "number", inputmode: "numeric" }), null, "pol-" + k));
  polB.appendChild(polGrid); wrap.appendChild(polB);
  // --- Actions ---
  const act = block("What will I do next?");
  for (const [k, label, ph] of [["progress", "If ready to progress", "e.g. Move to an analogous task with a short reasoning check…"], ["reinforce", "If not yet — reinforce", "e.g. Show a contrasting example, then re-check…"], ["reteach", "If reteaching is needed (your judgement)", "e.g. Reteach the underlying concept, then a fresh check…"], ["investigate", "If a distractor pattern needs investigating", "e.g. Run the follow-up, then ask pupils to explain…"]])
    act.appendChild(field(label, ti("act-" + k, () => draft.actions[k], v => draft.actions[k] = v, { placeholder: ph, rows: 2 }, true), null, "act-" + k));
  wrap.appendChild(act);
  // --- Probe (optional) ---
  const probeB = block("Optional follow-up (discriminating probe)");
  if (!draft.probe) {
    probeB.appendChild(el("p", { class: "help" }, "A follow-up varies the task to distinguish competing explanations — it never proves a cause. You can run a checkpoint without one."));
    probeB.appendChild(el("button", { class: "btn", type: "button", onclick: () => {
      const opts = [{ id: "p-a", text: "", hypotheses: [], critical: false }, { id: "p-b", text: "", hypotheses: [], critical: false }, { id: "p-c", text: "", hypotheses: [], critical: false }, { id: "p-d", text: "", hypotheses: [], critical: false }];
      draft.probe = { item: { id: uid(), prompt: "", options: opts, correctId: opts[1].id, correctRationale: "" }, purpose: "", targets: [draft.primary.options.find(o => o.id !== draft.primary.correctId)?.id].filter(Boolean) };
      render();
    } }, "+ Add follow-up question"));
  } else {
    probeB.appendChild(field("What contrast does this follow-up check?", ti("probe-purpose", () => draft.probe.purpose, v => draft.probe.purpose = v, { rows: 2 }, true), "e.g. Distinguishes 'cannot find equivalent fractions' from 'adds incorrectly'.", "probe-purpose"));
    probeB.appendChild(itemEditor(draft.probe.item, "probe", true));
    const wrongs = draft.primary.options.filter(o => o.id !== draft.primary.correctId);
    const targetsWrap = el("div");
    targetsWrap.appendChild(el("span", { style: "font-weight:700" }, "Primary wrong options this probe addresses: "));
    wrongs.forEach((o, idx0) => {
      const i = draft.primary.options.indexOf(o);
      const cb = el("input", { type: "checkbox", id: "pt-" + i }); cb.checked = (draft.probe.targets || []).includes(o.id);
      cb.addEventListener("change", () => { draft.probe.targets = draft.probe.targets || []; if (cb.checked && !draft.probe.targets.includes(o.id)) draft.probe.targets.push(o.id); if (!cb.checked) draft.probe.targets = draft.probe.targets.filter(t => t !== o.id); });
      targetsWrap.appendChild(el("label", { class: "switch", style: "display:inline-flex;margin-right:1rem" }, [cb, "Option " + letter(i)]));
    });
    probeB.appendChild(targetsWrap);
    probeB.appendChild(el("button", { class: "btn sm danger", type: "button", onclick: () => { draft.probe = null; render(); } }, "Remove follow-up"));
  }
  wrap.appendChild(probeB);
  wrap.appendChild(errBox);
  const actionsRow = el("div", { class: "card row" }, [
    el("button", { class: "btn", type: "button", onclick: () => { errors = validatePlan(draft); syncErr(); if (errors.length) { toast("Still invalid — see errors above.", true); return; } toast("Plan validates. Save it, then Run from Library or Live."); } }, "Validate"),
    el("button", { class: "btn primary", type: "button", onclick: () => { if (save("Plan saved.")) go("library"); } }, "Save plan"),
    el("button", { class: "btn", type: "button", onclick: () => { if (save("Saved as a new frozen revision.", true)) { editingRefresh(); render(); } } }, "Save as new revision"),
    el("button", { class: "btn ghost", type: "button", onclick: () => go("library") }, "Back to Library"),
  ]);
  function editingRefresh() { const latest = [...state.plans].filter(p => p.planId === draft.planId).sort((a, b) => b.revision - a.revision)[0]; if (latest) setEditing(latest.planId, clone(latest)); }
  wrap.appendChild(actionsRow);
  wrap.appendChild(el("p", { class: "help" }, "Preview: the pupil view shows only the prompt and lettered options. Interpretations, objective and key stay teacher-only. Use Live → Project / Print to check."));
  return wrap;
}
