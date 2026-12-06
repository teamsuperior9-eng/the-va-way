// Automations & AI: the changes pages make (through the store's `act`). Pure functions with tests.

import { placeholderProblem } from "./placeholders";
import type { AppState } from "./types";
import type { AutomationSettings, ToSend, Workflow, WorkflowRun, WorkflowStep } from "./workflow-types";
import { activity, uid } from "./ops";
import { logMessage } from "./ops-run";
import { sampleEmail, sampleText } from "./ops-contact";
import { companyValues } from "./company-profile";
import { cantReach } from "./automation-rules";
import { BUILT_INS, TEMPLATES, automationSettings, builtInId, referralBuiltInKey, startForAgency, checkWorkflow, describeStep, draftFlags, findStep, fromTemplate, nextStepId } from "./workflows";
import { snippetFor } from "./template-library";

/** A new draft workflow, blank or from a template. */
export function addWorkflow(s: AppState, templateKey: string | null, now: string): { state: AppState; id: string } {
  const id = uid("wf");
  const w = fromTemplate(TEMPLATES.find((t) => t.key === templateKey) ?? null, id, s.org.id, now);
  return { state: { ...s, workflows: [w, ...s.workflows] }, id };
}

export function duplicateWorkflow(s: AppState, id: string, now: string): { state: AppState; id: string } {
  const w = s.workflows.find((x) => x.id === id);
  if (!w) return { state: s, id };
  const nid = uid("wf");
  const re = (steps: WorkflowStep[]): WorkflowStep[] => steps.map((x) => ({ ...x, id: `${nid}-${x.id.split("-").pop()}`, ...(x.yes ? { yes: re(x.yes) } : {}), ...(x.no ? { no: re(x.no) } : {}) }));
  const copy: Workflow = { id: nid, orgId: s.org.id, name: `${w.name} (copy)`, description: w.description, status: "draft", trigger: w.trigger, goals: w.goals, steps: re(w.steps), edited: true, createdAt: now, updatedAt: now };
  return { state: { ...s, workflows: [copy, ...s.workflows] }, id: nid };
}

export type WorkflowDraft = Pick<Workflow, "name" | "description" | "trigger" | "goals" | "steps">;

/** Saves the draft. What's live doesn't change until Publish. */
export function saveWorkflowDraft(s: AppState, id: string, d: WorkflowDraft, now: string): AppState {
  return { ...s, workflows: s.workflows.map((w) => (w.id === id ? { ...w, ...d, edited: true, updatedAt: now } : w)) };
}

/** Publishes the draft as a new version: runs already going carry on with it. Refuses a draft with problems. */
export function publishWorkflow(s: AppState, id: string, by: string | undefined, now: string): { state: AppState; problems: string[] } {
  const w = s.workflows.find((x) => x.id === id);
  if (!w) return { state: s, problems: ["That workflow isn't there any more."] };
  const { problems } = checkWorkflow(w, automationSettings(s), companyValues(s));
  if (problems.length) return { state: s, problems };
  const n = (w.published?.n ?? 0) + 1;
  const next: Workflow = {
    ...w, status: "live", edited: false, updatedAt: now, liveSince: w.liveSince ?? now,
    published: { n, at: now, trigger: w.trigger, goals: w.goals, steps: w.steps },
    history: [{ n, at: now, ...(by ? { by } : {}) }, ...(w.history ?? [])].slice(0, 10),
  };
  let state: AppState = { ...s, workflows: s.workflows.map((x) => (x.id === id ? next : x)) };
  state = activity(state, { at: now, kind: "system", text: `Workflow “${w.name}” published (version ${n}).` });
  return { state, problems: [] };
}

/**
 * Pause stops its runs where they are (queued messages wait); resume carries on. Archive ends its
 * runs and skips their messages that haven't gone.
 */
export function setWorkflowStatus(s: AppState, id: string, status: "live" | "paused" | "archived", now: string): AppState {
  let state: AppState = { ...s, workflows: s.workflows.map((w) => (w.id === id && (status !== "live" || w.published) ? { ...w, status, updatedAt: now } : w)) };
  if (status === "archived") {
    for (const r of state.workflowRuns.filter((x) => x.workflowId === id && !isOver(x))) state = exitRun(state, r.id, now, { reason: "the workflow was archived" });
  }
  return state;
}

/** Turns a paused workflow back on, after the same checks as Publish. */
export function resumeWorkflow(s: AppState, id: string, now: string): { state: AppState; problems: string[] } {
  const w = s.workflows.find((x) => x.id === id);
  if (!w?.published) return { state: s, problems: ["Publish it first."] };
  const { problems } = checkWorkflow({ ...w, ...w.published }, automationSettings(s), companyValues(s));
  if (problems.length) return { state: s, problems };
  return { state: setWorkflowStatus(s, id, "live", now), problems: [] };
}

/** Deletes a workflow that never went live, or an archived one, with its runs. Drafts already in To send stay. */
export function removeWorkflow(s: AppState, id: string): AppState {
  return { ...s, workflows: s.workflows.filter((w) => w.id !== id), workflowRuns: s.workflowRuns.filter((r) => r.workflowId !== id) };
}

/** A built-in's steps carry this company's words for each template, not CoBunk's original. */
function withCompanyWords(steps: WorkflowStep[], s: AppState): WorkflowStep[] {
  return steps.map((x) => {
    const sn = x.config.snippet ? snippetFor(s, x.config.snippet) : undefined;
    const config = sn ? { ...x.config, body: sn.body, ...(sn.subject ? { subject: sn.subject } : {}) } : x.config;
    return { ...x, config, ...(x.yes ? { yes: withCompanyWords(x.yes, s) } : {}), ...(x.no ? { no: withCompanyWords(x.no, s) } : {}) };
  });
}

/** Turns one of CoBunk's built-in workflows on: made and published the first time, live again after.
 * Only what happens from now on starts it, with the company's own wording for each template. */
/** The call screen's Start: turns the referral plan on if it isn't, then starts it for this agency. */
export function startReferralPlan(s: AppState, seqId: string, agencyId: string, by: string | undefined, now: string): { state: AppState; problems: string[]; already?: boolean } {
  const key = referralBuiltInKey(seqId);
  const id = builtInId(key);
  const w = s.workflows.find((x) => x.id === id);
  let state = s;
  if (!w || w.status !== "live" || !w.published) {
    const on = setBuiltIn(s, key, true, by, now);
    if (on.problems.length) return { state: s, problems: on.problems };
    state = on.state;
  }
  const r = startForAgency(state, id, agencyId, now);
  return r.started ? { state: r.state, problems: [] } : { state, problems: [], already: true };
}

export function setBuiltIn(s: AppState, key: string, on: boolean, by: string | undefined, now: string): { state: AppState; problems: string[] } {
  const t = BUILT_INS.find((b) => b.key === key);
  if (!t) return { state: s, problems: ["That built-in workflow isn't there."] };
  const id = builtInId(key);
  const w = s.workflows.find((x) => x.id === id);
  if (!on) return { state: w ? setWorkflowStatus(s, id, "paused", now) : s, problems: [] };
  if (!w || !w.published || w.edited) {
    const made = w ? undefined : fromTemplate(t, id, s.org.id, now);
    const base: AppState = w || !made ? s : { ...s, workflows: [{ ...made, steps: withCompanyWords(made.steps, s), builtIn: key }, ...s.workflows] };
    const out = publishWorkflow(base, id, by, now);
    if (out.problems.length) return { state: s, problems: out.problems };
    return { state: { ...out.state, workflows: out.state.workflows.map((x) => (x.id === id ? { ...x, liveSince: now } : x)) }, problems: [] };
  }
  return { state: { ...s, workflows: s.workflows.map((x) => (x.id === id ? { ...x, status: "live", liveSince: now, updatedAt: now } : x)) }, problems: [] };
}

// ---------- one person's run: pause, resume, skip a step, start over, take out ----------

const isOver = (r: WorkflowRun) => r.status === "done" || r.status === "exited" || r.status === "failed";
const stamp = (r: WorkflowRun, at: string, text: string, by?: string, stepId?: string): WorkflowRun =>
  ({ ...r, log: [...r.log, { at, text, ...(stepId ? { stepId } : {}), ...(by ? { by } : {}) }].slice(-40) });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/** Messages this run queued or drafted that haven't gone: skipped, so nothing goes after it's stopped. */
function dropPending(s: AppState, runId: string, now: string, note: string, stepId?: string): AppState {
  return {
    ...s,
    toSend: s.toSend.map((t) => (t.runId === runId && (t.status === "waiting" || t.status === "queued" || t.status === "failed") && (!stepId || t.id.startsWith(`${runId}~${stepId}`))
      ? { ...t, status: "skipped", doneAt: now, note } : t)),
  };
}

function editRun(s: AppState, runId: string, fn: (r: WorkflowRun) => WorkflowRun | null): AppState {
  const r = s.workflowRuns.find((x) => x.id === runId);
  const next = r && fn(r);
  return next ? { ...s, workflowRuns: s.workflowRuns.map((x) => (x.id === runId ? next : x)) } : s;
}

/** Pauses one person's run where it is, until a date or until someone resumes it. Queued messages wait. */
export function pauseRun(s: AppState, runId: string, o: { until?: string; reason?: string; by?: string }, now: string): AppState {
  return editRun(s, runId, (r) => {
    if (isOver(r) || (r.status === "paused" && r.pausedBy === "person")) return null;
    const was = r.status === "paused" ? r.resume : { status: r.status, ...(r.nextAt ? { nextAt: r.nextAt } : {}) };
    const why = `Paused by ${o.by ?? "your team"}${o.until ? ` until ${day(o.until)}` : ""}${o.reason?.trim() ? `: ${o.reason.trim()}` : "."}`;
    return stamp({ ...r, status: "paused", pausedBy: "person", nextAt: o.until, why, resume: was }, now, why, o.by);
  });
}

/** Picks a paused or held run up again at the step it was on. */
export function resumeRun(s: AppState, runId: string, by: string | undefined, now: string): AppState {
  return editRun(s, runId, (r) => {
    if (r.status !== "paused" && r.status !== "held") return null;
    const back = r.status === "paused" ? r.resume ?? { status: "active" as const } : { status: "active" as const };
    // A pause a call or message started counts as handled, so the same call doesn't pause it again.
    const pausedFor = r.pausedBy === "rule" ? now : r.pausedFor;
    return stamp({ ...r, status: back.status, nextAt: back.nextAt, resume: undefined, pausedBy: undefined, pausedFor, why: undefined }, now, "Picked up again.", by);
  });
}

/** Skips the step it's on (a wait, or a message that hasn't gone) and moves to the next one. */
export function skipRunStep(s: AppState, runId: string, by: string | undefined, now: string): AppState {
  const r = s.workflowRuns.find((x) => x.id === runId);
  const wf = r && s.workflows.find((w) => w.id === r.workflowId);
  const steps = wf?.published?.steps ?? [];
  if (!r || isOver(r) || !r.stepId) return s;
  const x = findStep(steps, r.stepId);
  const nextId = nextStepId(steps, r.stepId);
  const title = x ? describeStep(x, s).title : "That step";
  let state = dropPending(s, runId, now, `Skipped with the step by ${by ?? "your team"}.`, r.stepId);
  const moved: WorkflowRun = nextId
    ? { ...r, status: "active", stepId: nextId, nextAt: undefined, since: undefined, until: undefined, resume: undefined, pausedBy: undefined, why: undefined }
    : { ...r, status: "done", stepId: undefined, nextAt: undefined, resume: undefined, pausedBy: undefined, why: undefined, endedAt: now };
  state = { ...state, workflowRuns: state.workflowRuns.map((y) => (y.id === runId ? stamp(moved, now, `${title}: skipped by ${by ?? "your team"}.`, by, r.stepId) : y)) };
  return state;
}

/**
 * Starts the run over from the first step. Messages it already sent aren't sent again: each step's
 * message keeps its id, and the same template or subject is skipped for 14 days.
 */
export function restartRun(s: AppState, runId: string, by: string | undefined, now: string): AppState {
  const r = s.workflowRuns.find((x) => x.id === runId);
  const wf = r && s.workflows.find((w) => w.id === r.workflowId);
  const first = wf?.published?.steps[0]?.id;
  if (!r || !wf || !first || wf.status !== "live") return s;
  // Drafts and failed sends go, so their steps write them fresh. A message already queued stays and
  // goes once: its step sees it there and doesn't make another.
  const state: AppState = { ...s, toSend: s.toSend.filter((t) => !(t.runId === runId && (t.status === "waiting" || t.status === "failed"))) };
  const fresh: WorkflowRun = {
    ...r, status: "active", stepId: first, version: wf.published!.n, nextAt: undefined, since: undefined, until: undefined, endedAt: undefined,
    why: undefined, resume: undefined, pausedBy: undefined, pausedFor: now, startedAt: now,
  };
  return { ...state, workflowRuns: state.workflowRuns.map((y) => (y.id === runId ? stamp(fresh, now, "Started over from the first step. Messages already sent won't go again.", by) : y)) };
}

/** Takes someone out of a workflow. Its messages that haven't gone are skipped. */
export function exitRun(s: AppState, runId: string, now: string, o: { reason?: string; by?: string } = {}): AppState {
  const why = `Taken out by ${o.by ?? "your team"}${o.reason?.trim() ? `: ${o.reason.trim()}` : "."}`;
  const r = s.workflowRuns.find((x) => x.id === runId);
  if (!r || isOver(r)) return s;
  const state = dropPending(s, runId, now, why);
  return { ...state, workflowRuns: state.workflowRuns.map((y) => (y.id === runId ? stamp({ ...y, status: "exited", why, stepId: undefined, nextAt: undefined, resume: undefined, endedAt: now }, now, why, o.by) : y)) };
}

/** Pause everything: every run stops where it is; drafts stay in To send. */
export function setAutomationsPaused(s: AppState, paused: boolean, now: string): AppState {
  const cur = automationSettings(s);
  const automations: AutomationSettings = { ...cur, paused, ...(paused ? { pausedAt: now } : { pausedAt: undefined }) };
  const state = { ...s, settings: { ...s.settings, automations } };
  return activity(state, { at: now, kind: "system", text: paused ? "Automations paused: every workflow stopped where it was." : "Automations turned back on." });
}

export function updateAutomationSettings(s: AppState, patch: Partial<Omit<AutomationSettings, "paused" | "pausedAt">>): AppState {
  return { ...s, settings: { ...s.settings, automations: { ...automationSettings(s), ...patch } } };
}

// ---------- To send ----------

/** You edited a draft: saves it and checks it again. */
export function editToSend(s: AppState, id: string, d: { body: string; subject?: string }): AppState {
  const set = automationSettings(s);
  return { ...s, toSend: s.toSend.map((t) => (t.id === id ? { ...t, body: d.body, ...(d.subject !== undefined ? { subject: d.subject } : {}), flags: draftFlags(`${d.subject ?? t.subject ?? ""}\n${d.body}`, set) } : t)) };
}

export function skipToSend(s: AppState, id: string, now: string): AppState {
  return { ...s, toSend: s.toSend.map((t) => (t.id === id && (t.status === "waiting" || t.status === "failed") ? { ...t, status: "skipped", doneAt: now } : t)) };
}

/** Stops a message that was going out by itself (or didn't send): it becomes a draft for a person. */
export function holdToSend(s: AppState, id: string): AppState {
  return { ...s, toSend: s.toSend.map((t) => (t.id === id && (t.status === "queued" || t.status === "failed") ? { ...t, status: "waiting", auto: false, note: "Stopped by your team, so a person sends it." } : t)) };
}

/** Sample mode: a person sends a document from To send. It goes the way a send step's would (marked sent; nothing leaves CoBunk). */
export function queueToSendSample(s: AppState, id: string, d: { body: string; subject?: string }): AppState {
  return { ...s, toSend: s.toSend.map((t) => (t.id === id && t.status === "waiting" ? { ...t, body: d.body, ...(d.subject !== undefined ? { subject: d.subject } : {}), status: "queued", auto: true } : t)) };
}

/** Why this draft can't be sent yet, or null. */
export function sendProblem(s: AppState, t: ToSend): string | null {
  const p = s.people.find((x) => x.id === t.personId);
  if (!p) return "That person isn't in CoBunk any more.";
  // The same opt-out and channel rules as automations (automation-rules.ts).
  const blocked = cantReach(p, t.channel);
  if (blocked) return blocked === "They texted STOP." ? "They texted STOP. CoBunk won't text them." : blocked;
  if (t.flags?.length) return "Fix what the fair housing check found first.";
  if (!t.body.trim()) return "The message is empty.";
  // A document's {signing_link} is filled in as it goes.
  return placeholderProblem(`${t.subject ?? ""}\n${t.body}`, t.docId ? ["signing_link"] : []);
}

/** Marks it sent after the server sent it (cloud), or you copied and sent it yourself. */
export function markToSendSent(s: AppState, id: string, how: "sent" | "copied", now: string): AppState {
  const t = s.toSend.find((x) => x.id === id);
  if (!t || t.status !== "waiting") return s;
  let state: AppState = { ...s, toSend: s.toSend.map((x) => (x.id === id ? { ...x, status: "sent", doneAt: now } : x)) };
  if (how === "copied") state = logMessage(state, { personId: t.personId, houseId: t.houseId, channel: t.channel, dir: "out", at: now, ...(t.subject ? { subject: t.subject } : {}), body: t.body, via: "copied", toSendId: t.id });
  return state;
}

/** Sample mode: records the message as if CoBunk sent it (nothing leaves the browser). */
export function sendToSendSample(s: AppState, id: string, now: string): AppState {
  const t = s.toSend.find((x) => x.id === id);
  if (!t || t.status !== "waiting" || sendProblem(s, t)) return s;
  const state = t.channel === "text"
    ? sampleText(s, { personId: t.personId, houseId: t.houseId, body: t.body }, now)
    : sampleEmail(s, { personId: t.personId, houseId: t.houseId, subject: t.subject ?? "", text: t.body, mailingAddress: s.settings.outreach.mailingAddress }, now);
  return markToSendSent(state, id, "sent", now);
}
