// Automations & AI: the changes pages make (through the store's `act`). Pure functions with tests.

import { bracketsIn } from "./launch-pack";
import type { AppState } from "./types";
import type { AutomationSettings, ToSend, Workflow, WorkflowStep } from "./workflow-types";
import { activity, uid } from "./ops";
import { logMessage } from "./ops-run";
import { sampleEmail, sampleText } from "./ops-contact";
import { BUILT_INS, TEMPLATES, automationSettings, builtInId, checkWorkflow, draftFlags, fromTemplate, unfilled } from "./workflows";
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
  const { problems } = checkWorkflow(w, automationSettings(s));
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

/** Pause stops its runs where they are; resume carries on. */
export function setWorkflowStatus(s: AppState, id: string, status: "live" | "paused" | "archived", now: string): AppState {
  return { ...s, workflows: s.workflows.map((w) => (w.id === id && (status !== "live" || w.published) ? { ...w, status, updatedAt: now } : w)) };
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

/** Takes someone out of a workflow. */
export function exitRun(s: AppState, runId: string, now: string): AppState {
  return {
    ...s,
    workflowRuns: s.workflowRuns.map((r) => (r.id === runId && r.status !== "done" && r.status !== "exited" && r.status !== "failed"
      ? { ...r, status: "exited", why: "Taken out by a person.", stepId: undefined, nextAt: undefined, endedAt: now, log: [...r.log, { at: now, text: "Taken out by a person." }] }
      : r)),
  };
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
  if (p.unsubscribed) return "They asked you to stop contacting them.";
  if (t.channel === "text" && p.textOptOut) return "They texted STOP. CoBunk won't text them.";
  if (t.flags?.length) return "Fix what the fair housing check found first.";
  if (!t.body.trim()) return "The message is empty.";
  // A document's {signing_link} is filled in as it goes.
  const blank = unfilled(`${t.subject ?? ""}
${t.body}`).filter((f) => !(f === "signing_link" && t.docId));
  if (blank.length) return `Fill in ${blank.map((f) => `{${f}}`).join(", ")} first.`;
  const brackets = bracketsIn(`${t.subject ?? ""}
${t.body}`);
  if (brackets.length) return `Fill in ${brackets.join(", ")} first.`;
  return null;
}

/** Marks it sent after the server sent it (cloud), or you copied and sent it yourself. */
export function markToSendSent(s: AppState, id: string, how: "sent" | "copied", now: string): AppState {
  const t = s.toSend.find((x) => x.id === id);
  if (!t || t.status !== "waiting") return s;
  let state: AppState = { ...s, toSend: s.toSend.map((x) => (x.id === id ? { ...x, status: "sent", doneAt: now } : x)) };
  if (how === "copied") state = logMessage(state, { personId: t.personId, houseId: t.houseId, channel: t.channel, dir: "out", at: now, ...(t.subject ? { subject: t.subject } : {}), body: t.body, via: "copied" });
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
