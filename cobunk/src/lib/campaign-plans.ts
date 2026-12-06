// Campaigns become plans (Automations & AI › Plans) whose start is "You add contacts". Pure functions
// with tests (campaign-plans.test.ts).
//
// A campaign is a list of steps on days counted from when someone was added. As a plan, each gap
// between days is a Wait step (weekdays only when the campaign safeguards said so), and each step is
// a message: "Send" when the campaign sent by itself, "Draft" when a person copied and sent it. The
// merge fields change to the plans' own ({first name} becomes {first_name}). Every contact part-way
// through keeps their place: their next step and the day it's due.
//
// Nothing is deleted. The campaign stays, paused, with `movedTo` naming its plan, so it never sends
// twice, and its history (enrollments, sent counts) is still there.

import type { AppState, Campaign, CampaignStep } from "./types";
import type { Goal, GoalKind, Trigger, Workflow, WorkflowRun, WorkflowStep } from "./workflow-types";
import { AUDIENCE_LABEL } from "./grow";
import { runId } from "./workflows";
import { activity } from "./ops";

/** Campaign merge fields, and the plan fields that replace them. */
const FIELDS: [string, string][] = [
  ["{first name}", "{first_name}"],
  ["{street}", "{address}"],
  ["{company}", "{company}"],
  ["{my name}", "{sender_name}"],
  ["{open beds}", "{open_beds}"],
];

export function campaignFields(text: string): string {
  return FIELDS.reduce((t, [a, b]) => t.split(a).join(b), text);
}

export const planIdFor = (c: Pick<Campaign, "id">) => `wf-camp-${c.id}`;

/** Where each campaign step sits in the plan: the wait before it (if its day is later) and the message. */
export type StepPlace = { wait?: string; msg: string };

export function campaignSteps(c: Campaign, weekdaysOnly: boolean): { steps: WorkflowStep[]; at: StepPlace[] } {
  const steps: WorkflowStep[] = [];
  const at: StepPlace[] = [];
  const base = planIdFor(c);
  let prev = 0;
  [...c.steps].sort((a, b) => a.day - b.day).forEach((x, i) => {
    const gap = Math.max(0, x.day - prev);
    prev = x.day;
    let wait: string | undefined;
    if (gap > 0) {
      wait = `${base}-${i + 1}w`;
      steps.push({ id: wait, type: "wait", config: { amount: gap, unit: "days", weekdaysOnly, spread: false } });
    }
    const msg = `${base}-${i + 1}m`;
    steps.push(messageStep(msg, x, !!c.autoSend));
    at.push({ ...(wait ? { wait } : {}), msg });
  });
  return { steps, at };
}

function messageStep(id: string, x: CampaignStep, auto: boolean): WorkflowStep {
  const body = campaignFields(x.body);
  if (x.kind === "task") {
    const title = body.split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 120) || "Call them";
    return { id, type: "task", config: { title, owner: "VA", dueDays: 0 } };
  }
  if (x.kind === "text") return { id, type: auto ? "send_text" : "draft_text", config: { body } };
  return { id, type: auto ? "send_email" : "draft_email", config: { body, subject: campaignFields(x.subject ?? "") } };
}

const GOALS: Goal[] = (["replied", "interested", "opted_out"] as GoalKind[]).map((kind) => ({ kind, on: kind !== "interested" }));
const TRIGGER: Trigger = { kind: "added_by_hand" };

/** Their house (one they own, or the one they live in), so {address} fills in like {street} did. */
function houseFor(s: AppState, personId: string) {
  return s.houses.find((h) => h.ownerId === personId) ?? s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === personId)));
}

/** One campaign as a plan, and a run for each contact still part-way through it. */
export function campaignToPlan(s: AppState, c: Campaign, now: string): { plan: Workflow; runs: WorkflowRun[] } {
  const { steps, at } = campaignSteps(c, s.settings.outreach.weekdaysOnly);
  const id = planIdFor(c);
  const status: Workflow["status"] = c.status === "running" ? "live" : c.status === "paused" ? "paused" : "draft";
  const plan: Workflow = {
    id, orgId: s.org.id, name: c.name,
    description: `Moved from Campaigns. Written for ${AUDIENCE_LABEL[c.audience].toLowerCase()}.`,
    status, trigger: TRIGGER, goals: GOALS, steps,
    ...(status !== "draft" && steps.length ? {
      published: { n: 1, at: now, trigger: TRIGGER, goals: GOALS, steps },
      liveSince: c.createdAt,
      history: [{ n: 1, at: now, by: "Moved from Campaigns" }],
    } : {}),
    createdAt: c.createdAt, updatedAt: now,
  };
  if (!plan.published) return { plan: { ...plan, status: "draft" }, runs: [] };

  const runs: WorkflowRun[] = [];
  for (const e of s.enrollments) {
    if (e.campaignId !== c.id || e.status !== "active" || e.step >= at.length) continue;
    const p = s.people.find((x) => x.id === e.personId);
    if (!p) continue;
    const where = at[e.step];
    const due = e.nextOn ? `${e.nextOn}T14:00:00.000Z` : now;
    const later = due > now;
    const key = `hand:${e.personId}`;
    const house = houseFor(s, e.personId);
    const base: WorkflowRun = {
      id: runId(id, key), orgId: s.org.id, workflowId: id, version: 1, key,
      subject: { personId: e.personId, ...(house ? { houseId: house.id } : {}) }, label: p.name,
      status: "active", stepId: where.msg, startedAt: e.createdAt, createdAt: now,
      log: [{ at: now, text: `Moved from the campaign “${c.name}”, on step ${e.step + 1} of ${at.length}${e.sent ? ` (${e.sent} sent before)` : ""}.` }],
    };
    runs.push(
      where.wait && later ? { ...base, status: "waiting", stepId: where.wait, nextAt: due }
        : later ? { ...base, status: "held", nextAt: due, why: "Waiting for its day, as the campaign had it." }
        : base,
    );
  }
  return { plan, runs };
}

/** Campaigns not moved yet. */
export function campaignsToMove(s: Pick<AppState, "campaigns">): Campaign[] {
  return s.campaigns.filter((c) => !c.movedTo);
}

/** Moves every campaign not moved yet into Plans. Run twice, it changes nothing the second time. */
export function moveCampaignsToPlans(s: AppState, now: string): { state: AppState; moved: number; contacts: number } {
  const todo = campaignsToMove(s).filter((c) => !s.workflows.some((w) => w.id === planIdFor(c)));
  if (!todo.length) return { state: s, moved: 0, contacts: 0 };
  const have = new Set(s.workflowRuns.map((r) => r.id));
  const plans: Workflow[] = [];
  const runs: WorkflowRun[] = [];
  for (const c of todo) {
    const out = campaignToPlan(s, c, now);
    plans.push(out.plan);
    runs.push(...out.runs.filter((r) => !have.has(r.id)));
  }
  const moved = new Map(todo.map((c) => [c.id, planIdFor(c)]));
  const state: AppState = activity({
    ...s,
    workflows: [...plans, ...s.workflows],
    workflowRuns: [...runs, ...s.workflowRuns],
    campaigns: s.campaigns.map((c) => (moved.has(c.id) ? { ...c, status: c.status === "draft" ? "draft" : "paused", movedTo: moved.get(c.id) } : c)),
  }, { at: now, kind: "system", text: `${todo.length} ${todo.length === 1 ? "campaign" : "campaigns"} moved to Plans in Automations & AI, with ${runs.length} ${runs.length === 1 ? "contact" : "contacts"} keeping their place.` });
  return { state, moved: todo.length, contacts: runs.length };
}
