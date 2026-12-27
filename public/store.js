// Waypoint persistence — one versioned localStorage envelope, validated mutations only.
import { DEFAULT_POLICY, validatePlan, wrapImport, clone, hasUnsafeKeys } from "./domain.js";
import { starterPlans } from "./starter.js";
export const KEY = "purysho-waypoint-1";
export const MAX_BYTES = 4 * 1024 * 1024;
export let uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10));
export const nowISO = () => new Date().toISOString();
export function emptyState() {
  return { schema: 1, rev: 0, plans: [], drafts: [], sessions: [], settings: { ...DEFAULT_POLICY }, seeded: false, ackedDrafts: {} };
}
export function seed(state) {
  if (state.seeded) return state;
  const now = nowISO();
  state.plans = starterPlans(now);
  state.seeded = true; state.rev++;
  return state;
}
export function loadState() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { return { state: emptyState(), storageError: String(e?.message || e), raw: null }; }
  if (!raw) { const s = seed(emptyState()); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} return { state: s, storageError: null, raw }; }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.schema !== 1 || hasUnsafeKeys(parsed)) throw new Error("Envelope is not schema 1 or contains unsafe keys.");
    const s = { ...emptyState(), ...parsed };
    if (!Array.isArray(s.plans) || !Array.isArray(s.sessions)) throw new Error("Envelope plans/sessions malformed.");
    return { state: seed(s), storageError: null, raw };
  } catch (e) {
    return { state: emptyState(), storageError: `Saved Waypoint data could not be read (${e.message}). Your previous saved data has been preserved untouched under the recovery option — nothing was auto-reset.`, raw, corrupt: true };
  }
}
export function saveState(state) {
  state.rev = (state.rev || 0) + 1;
  const text = JSON.stringify(state);
  if (text.length > MAX_BYTES) throw new Error("Local data would exceed the safe storage budget. Export a backup and delete old history before continuing — nothing was saved over.");
  try { localStorage.setItem(KEY, text); }
  catch (e) { state.rev--; throw new Error("Could not save locally (storage unavailable or full / private mode). Your last saved state is intact. Export a backup from the last good state if you can, or free space, then try again. The current tally is UNSAVED."); }
  return state;
}
export function latestPlans(plans) {
  const byId = new Map();
  for (const p of plans) { const cur = byId.get(p.planId); if (!cur || p.revision > cur.revision) byId.set(p.planId, p); }
  return [...byId.values()].filter(p => !p.archivedAt);
}
export function planRevisions(plans, planId) { return plans.filter(p => p.planId === planId).sort((a, b) => a.revision - b.revision); }
export function freezePlan(p) { return clone(p); }
export function nextRevision(plans, edited) {
  const revs = planRevisions(plans, edited.planId);
  const max = revs.reduce((m, r) => Math.max(m, r.revision), 0);
  // Same ID with different content is a conflict, not an update (for imports). New edits increment revision.
  return { ...clone(edited), revision: max + 1, createdAt: nowISO() };
}
export function newPlanSkeleton() {
  const id = uid();
  const mk = (s) => ({ id: s + "-opt-" + uid().slice(0, 6), text: "", hypotheses: [], critical: false });
  const opts = [mk("a"), mk("b"), mk("c"), mk("d")];
  return {
    id, planId: id, revision: 1, createdAt: nowISO(), title: "", subject: "", topic: "",
    objective: "", audience: "Ages 9–14", curriculumTag: "", provenance: "Teacher-authored",
    review: "draft_review_pending", reviewNote: "", primary: { id: uid(), prompt: "", options: opts, correctId: opts[1].id, correctRationale: "" },
    actions: { progress: "", reinforce: "", reteach: "", investigate: "" }, policy: { ...DEFAULT_POLICY },
  };
}
export function exportBackup(state) {
  return { format: "purysho-waypoint-backup", schemaVersion: 1, exportedAt: nowISO(), plans: state.plans, sessions: state.sessions, settings: state.settings };
}
export function exportPlan(plan) { return { format: "purysho-waypoint-plan", schemaVersion: 1, plan: clone(plan) }; }
export function mergeImport(state, imported, mode) {
  // mode: 'merge' | 'replace'  — validate first, preview handled by caller; abort on conflict in merge.
  if (mode === "replace") {
    const s = emptyState(); s.plans = imported.plans || []; s.sessions = imported.sessions || []; s.settings = imported.settings || { ...DEFAULT_POLICY }; s.seeded = true;
    return s;
  }
  const conflicts = [];
  const havePlan = new Map(state.plans.map(p => [p.id, JSON.stringify(p)]));
  const haveSess = new Map(state.sessions.map(p => [p.id, JSON.stringify(p)]));
  for (const p of imported.plans || []) if (havePlan.has(p.id) && havePlan.get(p.id) !== JSON.stringify(p)) conflicts.push(`Plan revision ${p.id} exists with different content.`);
  for (const p of imported.sessions || []) if (haveSess.has(p.id) && haveSess.get(p.id) !== JSON.stringify(p)) conflicts.push(`Session ${p.id} exists with different content.`);
  if (conflicts.length) throw new Error("Import aborted — conflicting IDs (same ID, different content is a conflict, not an update): " + conflicts.join(" "));
  const s = clone(state); s.seeded = true;
  for (const p of imported.plans || []) if (!havePlan.has(p.id)) s.plans.push(p);
  for (const p of imported.sessions || []) if (!haveSess.has(p.id)) s.sessions.push(p);
  if (imported.settings) s.settings = imported.settings;
  return s;
}
export function validateImportedSize(text) {
  if (text.length > 5 * 1024 * 1024) throw new Error("File exceeds the 5 MiB import limit. Nothing was imported.");
}
export { validatePlan, wrapImport };
