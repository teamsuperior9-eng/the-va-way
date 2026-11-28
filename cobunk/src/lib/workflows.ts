// Automations & AI: the workflow engine. Pure functions with tests (workflows.test.ts).
//
// A workflow starts a run when something happens in CoBunk (its trigger): a lead is added, an
// owner replies, rent is due in 3 days... Every trigger is read from the records themselves, and
// each thing that happened has a key, so a run's id is `${workflowId}~${key}`: the same thing
// never starts the same workflow twice, whichever team member's app sees it first.
//
// The team's app moves runs along (useWorkflowTick, about once a minute while it's open). Steps:
//   wait, wait_until        wait a while, or until a time on chosen weekdays
//   wait_for                wait for a reply (or a move to Interested), up to a number of days: two paths
//   if_else                 a check on the person or lead: two paths
//   draft_text, draft_email a message in the To send list. A PERSON SENDS IT. Nothing is sent here.
//   notify, task            a task on Today for the team
//   update_lead             move the lead, or put it on standby with a date to check back
//   end
// The rules every workflow follows, and that a workflow can't turn off:
//   - Pause everything stops every run where it is.
//   - Texts are drafted only to people who agreed to texts and never to anyone who texted STOP;
//     the others get an email draft instead. Saying stop ends the run (goal "opted_out", always on).
//   - A text draft waits for 8 AM to 9 PM in the person's time zone.
//   - At most OWNER_DAY_CAP owners get a draft a day; the rest wait for tomorrow.
//   - Every draft gets the fair housing check; Send waits until what it flags is fixed.
//   - No AI phone calls.

import { companyValues } from "./company-profile";
import type { Activity, AppState, House, Lead, LeadStatus, Person, Task, TaskOwner } from "./types";
import type {
  AutomationSettings, CheckKind, DateField, DetailKey, DraftAudience, Goal, GoalKind, LeadMove, OwnerAnswer, PublishedVersion, RunSubject, SourceKey, StepConfig, StepType,
  ToSend, ToSendFlag, Trigger, TriggerKind, WaitForEvent, Workflow, WorkflowRun, WorkflowStep,
} from "./workflow-types";
import { addDays, dayString, OUTCOME_LABEL } from "./ops";
import { checkAd } from "./listing";
import { lateRows, rentRows } from "./money";
import { quietFor } from "./ops-contact";
import { FAIR_HOUSING } from "../../functions/src/ai";
import { snippetOf } from "./message-library";
import { fillBrackets } from "./launch-pack";

export const OWNER_DAY_CAP = 20;
export const WINDOW = { from: "8 AM", to: "9 PM" };
const MAX_LOG = 40;
const MAX_STEPS_PER_TICK = 25;

// ---------- catalogs ----------

export type Audience = "owner" | "member" | "applicant" | "house" | "partner";

export const TRIGGERS: Record<TriggerKind, { label: string; group: string; audience: Audience; hint: string }> = {
  lead_added: { label: "A lead is added", group: "Leads", audience: "owner", hint: "From Facebook, Zillow, Craigslist, HotPads, your website form or a referral." },
  lead_messaged: { label: "A lead is marked Messaged", group: "Leads", audience: "owner", hint: "Your first text, email, call or Facebook message to the owner (20 on 20)." },
  owner_replied: { label: "An owner replies", group: "Leads", audience: "owner", hint: "A text, email or a reply you marked." },
  owner_answered: { label: "An owner answers", group: "Leads", audience: "owner", hint: "Interested, Not now or Not interested." },
  deal_started: { label: "A deal starts", group: "Deals", audience: "owner", hint: "A lead moves into Deals." },
  lease_signed: { label: "A lease is signed", group: "Deals", audience: "owner", hint: "The company lease and room-rental permission." },
  application_in: { label: "An application comes in", group: "Rooms", audience: "applicant", hint: "A new placement, from a caseworker, your website or a walk-in." },
  applicant_placed: { label: "An applicant is placed", group: "Rooms", audience: "applicant", hint: "They moved in." },
  move_in_soon: { label: "A move-in date is 3 days away", group: "Rooms", audience: "applicant", hint: "From the placement's move-in date." },
  rent_due_soon: { label: "Rent is due in 3 days", group: "Money", audience: "member", hint: "From each member's rent plan." },
  rent_late: { label: "Rent is 1 day late", group: "Money", audience: "member", hint: "After your grace days." },
  repair_in: { label: "A repair request comes in", group: "Upkeep", audience: "member", hint: "From the member app or the team." },
  repair_fixed: { label: "A repair is fixed", group: "Upkeep", audience: "member", hint: "Marked done in Upkeep." },
  lease_ending: { label: "A lease ends in 60 days", group: "Houses", audience: "owner", hint: "Your company lease with the landlord." },
  bed_empty: { label: "A bed has been empty 14 days", group: "Houses", audience: "house", hint: "An open bed at an open house." },
  move_in_set: { label: "A move-in date is set", group: "Rooms", audience: "applicant", hint: "On a placement, in Rooms." },
  tour_booked: { label: "A tour is booked", group: "Rooms", audience: "applicant", hint: "A tour on the calendar with the person it's for." },
  tour_done: { label: "A tour is done", group: "Rooms", audience: "applicant", hint: "The tour's time on the calendar has passed." },
  room_opens: { label: "A room opens", group: "Houses", audience: "house", hint: "A bed at an open house is open again." },
  house_opening_soon: { label: "A house opens in 14 days", group: "Houses", audience: "house", hint: "From the open date in the house launch." },
  partner_added: { label: "A caseworker or partner is added", group: "Partners", audience: "partner", hint: "A person with the caseworker role." },
  member_30_days: { label: "A member has been in 30 days", group: "Members", audience: "member", hint: "In good standing: rent isn't late." },
};

export const SOURCE_LABEL: Record<SourceKey, string> = {
  facebook: "Facebook", zillow: "Zillow", craigslist: "Craigslist", hotpads: "HotPads", other_site: "Other listing sites",
  website: "Website form", referral: "Referral", mailer: "Mailer replies", records: "County records", other: "Other",
};

export const ANSWER_LABEL: Record<OwnerAnswer, string> = { interested: "Interested", not_now: "Not now", not_interested: "Not interested" };
const ANSWER_STATUS: Record<OwnerAnswer, LeadStatus> = { interested: "interested", not_now: "call_back", not_interested: "not_interested" };

export const GOAL_LABEL: Record<GoalKind, string> = { replied: "The owner replies", interested: "The lead moves to Interested", opted_out: "They say stop" };

/** How each step looks on the canvas: its kind label, colour and icon. */
export type StepTone = "trig" | "wait" | "send" | "office" | "lead" | "task" | "check" | "end";
export const STEP_INFO: Record<StepType, { kind: string; label: string; tone: StepTone; paths?: [string, string]; hint: string }> = {
  wait: { kind: "Wait", label: "Wait", tone: "wait", hint: "Minutes, hours or days, up to 365." },
  wait_until: { kind: "Wait", label: "Wait until a time", tone: "wait", hint: "A time of day on the weekdays you choose." },
  wait_for: { kind: "Wait for", label: "Wait for a reply", tone: "wait", paths: ["It happened", "Time ran out"], hint: "Two paths: it happened, or time ran out." },
  if_else: { kind: "Check", label: "If / else", tone: "check", paths: ["Yes", "No"], hint: "Two paths, from a check on the person or lead." },
  draft_text: { kind: "Send", label: "Draft a text", tone: "send", hint: "Lands in To send. A person reads it and presses send." },
  draft_email: { kind: "Send", label: "Draft an email", tone: "send", hint: "Lands in To send. A person reads it and presses send." },
  notify: { kind: "Office", label: "Notify the team", tone: "office", hint: "A task on Today for the people you choose." },
  task: { kind: "Task", label: "Create a task", tone: "task", hint: "A task on the record, for a person." },
  update_lead: { kind: "Lead", label: "Update the lead", tone: "lead", hint: "Move it, or put it on standby with a date to check back." },
  end: { kind: "End", label: "End the workflow", tone: "end", hint: "Stops here." },
};
export const ADDABLE: StepType[] = ["wait", "wait_until", "wait_for", "if_else", "draft_text", "draft_email", "notify", "task", "update_lead", "end"];

export const CHECK_LABEL: Record<CheckKind, string> = { text_ok: "They agreed to texts", has_email: "They have an email address", source: "The lead came from", lead_status: "The lead is", beds_empty: "The house still has empty beds", rent_unpaid: "Their rent is still unpaid" };
export const DATE_LABEL: Record<DateField, string> = { move_in: "the move-in date", open_date: "the house's open date" };
export const AUDIENCE_LABEL: Record<DraftAudience, string> = { subject: "The person it's about", partners: "Every caseworker and partner with an email", waitlist: "People who asked about a room (one draft each)" };
export const MOVE_LABEL: Record<LeadMove, string> = { call_back: "Call back (Not now)", interested: "Interested", not_interested: "Not interested", standby: "Standby, check back later" };
export const WAIT_FOR_LABEL: Record<WaitForEvent, string> = { reply: "They reply", interested: "The lead moves to Interested" };
export const OWNERS: TaskOwner[] = ["Owner", "VA", "House manager", "Bookkeeper"];
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Fields a draft, task or note can use. */
export const TOKENS: { key: string; label: string }[] = [
  { key: "first_name", label: "Their first name" },
  { key: "owner_name", label: "Their full name" },
  { key: "address", label: "The house address" },
  { key: "company", label: "Your company" },
  { key: "sign_off", label: "Your sign-off" },
  { key: "move_in", label: "Move-in date" },
  { key: "rent_due", label: "Rent due date" },
  { key: "amount", label: "Rent amount" },
];

/** Details a company fills in once, for CoBunk's messages. */
export const DETAILS: { key: DetailKey; label: string; hint: string }[] = [
  { key: "phone", label: "Your phone number", hint: "(803) 555-0142" },
  { key: "application_link", label: "Link to apply", hint: "https://…" },
  { key: "pay_link", label: "Link to pay rent", hint: "The member app link" },
  { key: "tour_link", label: "Video tour link", hint: "https://…" },
];

export function automationSettings(s: AppState): AutomationSettings {
  return { aiDrafts: true, tone: "Warm and professional", signOff: `The ${s.org.name} team`, neverUse: "guaranteed, approved", ...s.settings.automations };
}

// ---------- the step tree ----------

const isBranch = (t: StepType) => t === "wait_for" || t === "if_else";

/** Every step, in order, with its depth. */
export function flatSteps(steps: WorkflowStep[]): WorkflowStep[] {
  return steps.flatMap((x) => [x, ...flatSteps(x.yes ?? []), ...flatSteps(x.no ?? [])]);
}

export function findStep(steps: WorkflowStep[], id: string | undefined): WorkflowStep | undefined {
  return id ? flatSteps(steps).find((x) => x.id === id) : undefined;
}

/** The step after this one in its own list, or undefined at the end of the workflow (paths end it). */
export function nextStepId(steps: WorkflowStep[], id: string): string | undefined {
  const walk = (list: WorkflowStep[]): string | undefined | null => {
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i + 1]?.id;
      for (const sub of [list[i].yes, list[i].no]) {
        if (!sub) continue;
        const r = walk(sub);
        if (r !== null) return r;
      }
    }
    return null;
  };
  return walk(steps) ?? undefined;
}

export type Place = { parentId?: string; path?: "yes" | "no"; index: number };

function mapLists(steps: WorkflowStep[], fn: (list: WorkflowStep[], parentId?: string, path?: "yes" | "no") => WorkflowStep[], parentId?: string, path?: "yes" | "no"): WorkflowStep[] {
  return fn(steps, parentId, path).map((x) => (x.yes || x.no ? { ...x, ...(x.yes ? { yes: mapLists(x.yes, fn, x.id, "yes") } : {}), ...(x.no ? { no: mapLists(x.no, fn, x.id, "no") } : {}) } : x));
}

/** Adds a step. A step with two paths takes the steps after it onto its first path. */
export function insertStep(steps: WorkflowStep[], at: Place, step: WorkflowStep): WorkflowStep[] {
  return mapLists(steps, (list, parentId, path) => {
    if (parentId !== at.parentId || path !== at.path) return list;
    const i = Math.max(0, Math.min(at.index, list.length));
    const after = list.slice(i);
    const s = isBranch(step.type) ? { ...step, yes: [...(step.yes ?? []), ...after], no: step.no ?? [] } : step;
    return isBranch(step.type) ? [...list.slice(0, i), s] : [...list.slice(0, i), s, ...after];
  });
}

/** Removes a step (and, for a step with two paths, both paths). */
export function removeStep(steps: WorkflowStep[], id: string): WorkflowStep[] {
  return mapLists(steps, (list) => list.filter((x) => x.id !== id));
}

export function updateStep(steps: WorkflowStep[], id: string, patch: { title?: string; config?: Partial<StepConfig> }): WorkflowStep[] {
  return mapLists(steps, (list) => list.map((x) => (x.id === id ? { ...x, ...(patch.title !== undefined ? { title: patch.title } : {}), config: { ...x.config, ...patch.config } } : x)));
}

export function newStep(type: StepType, id: string): WorkflowStep {
  const c: Record<StepType, StepConfig> = {
    wait: { amount: 2, unit: "days", weekdaysOnly: true, spread: true },
    wait_until: { time: "09:00", days: [1, 2, 3, 4, 5] },
    wait_for: { event: "reply", timeoutDays: 3 },
    if_else: { check: "text_ok" },
    draft_text: { body: "Hi {{first_name}}, just checking in about {{address}}. Is it still available? {{sign_off}}", ai: true },
    draft_email: { subject: "About {{address}}", body: "Hi {{first_name}},\n\nI wanted to follow up about {{address}}.\n\n{{sign_off}}", ai: true },
    notify: { message: "{{owner_name}} replied about {{address}}.", who: "VA" },
    task: { title: "Call {{first_name}} about {{address}}", owner: "VA", dueDays: 1 },
    update_lead: { to: "call_back" },
    end: {},
  };
  return { id, type, config: c[type], ...(isBranch(type) ? { yes: [], no: [] } : {}) };
}

// ---------- words ----------

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const offsetWords = (d: number) => (d === 0 ? "" : `${Math.abs(d)} day${Math.abs(d) === 1 ? "" : "s"} ${d < 0 ? "before" : "after"} `);
const unitWord = (n: number, u: string) => `${n} ${n === 1 ? u.replace(/s$/, "") : u}`;
function fmtTime(t = "09:00") {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export function describeTrigger(t: Trigger): string {
  const base = TRIGGERS[t.kind]?.label ?? "Something happens";
  if (t.kind === "lead_added" && t.source) return `${base} from ${SOURCE_LABEL[t.source]}`;
  if (t.kind === "owner_answered" && t.answer) return `An owner answers ${ANSWER_LABEL[t.answer]}`;
  return base;
}

/** The title and one-line summary a step shows on the canvas. */
export function describeStep(x: WorkflowStep): { title: string; summary: string } {
  const c = x.config;
  const t = (title: string, summary = "") => ({ title: x.title?.trim() || title, summary });
  switch (x.type) {
    case "wait": return t(`Wait ${unitWord(c.amount ?? 1, c.unit ?? "days")}`, [c.weekdaysOnly ? "Weekdays" : "", c.spread ? "spread a little" : "", "texts only 8 AM to 9 PM their time"].filter(Boolean).join(", "));
    case "wait_until":
      if (c.dayOfMonth) return t(`Wait until the ${ordinal(c.dayOfMonth)} of the month`, `${c.date ? `After ${DATE_LABEL[c.date]}, ` : ""}at ${fmtTime(c.time)}`);
      if (c.date) return t(`Wait until ${offsetWords(c.offsetDays ?? 0)}${DATE_LABEL[c.date]}`, `At ${fmtTime(c.time)}. Goes on right away if that's already passed.`);
      return t(`Wait until ${fmtTime(c.time)}`, (c.days?.length ? c.days : [0, 1, 2, 3, 4, 5, 6]).map((d) => WEEKDAYS[d]).join(", "));
    case "wait_for": return t(`${WAIT_FOR_LABEL[c.event ?? "reply"]}, up to ${unitWord(c.timeoutDays ?? 3, "days")}`);
    case "if_else": return t(`If ${CHECK_LABEL[c.check ?? "text_ok"].toLowerCase()}${c.check === "source" ? ` ${SOURCE_LABEL[c.source ?? "facebook"]}` : c.check === "lead_status" ? ` ${OUTCOME_LABEL[c.status ?? "interested"]}` : ""}`);
    case "draft_text": return t(c.ai ? "AI drafts a text" : "Draft a text", [c.audience && c.audience !== "subject" ? AUDIENCE_LABEL[c.audience] : "", "Lands in your To send list. A person reads it and presses send."].filter(Boolean).join(". "));
    case "draft_email": return t(c.ai ? "AI drafts an email" : "Draft an email", [c.audience && c.audience !== "subject" ? AUDIENCE_LABEL[c.audience] : "", c.subject ? `“${c.subject}” · into To send` : "Lands in your To send list."].filter(Boolean).join(". "));
    case "notify": return t("Notify the team", c.message ?? "");
    case "task": return t(c.title || "Create a task", `For the ${c.owner ?? "VA"}, due in ${unitWord(c.dueDays ?? 1, "days")}`);
    case "update_lead": return t(`Move the lead to ${MOVE_LABEL[c.to ?? "call_back"]}`, c.to === "standby" ? `Check back in ${unitWord(c.checkBackDays ?? 60, "days")}` : "");
    case "end": return t("End the workflow");
  }
}

// ---------- publish checks ----------

/** Words a draft must not use: the fair housing check, claims CoBunk never makes, and your own list. */
export function draftFlags(text: string, set?: Pick<AutomationSettings, "neverUse">): ToSendFlag[] {
  const out: ToSendFlag[] = checkAd(text);
  const fh = text.match(FAIR_HOUSING);
  if (fh && !out.some((o) => o.text.toLowerCase() === fh[0].toLowerCase())) out.push({ text: fh[0], why: "It says who would or wouldn't live there by a protected trait.", fix: "Describe the room, not the person." });
  const claims: [RegExp, string][] = [
    [/\bguarantee(d|s)?\b/i, "Don't promise results or rent."],
    [/\bVA[- ]approved\b/i, "Don't claim an approval you don't have."],
    [/\b(24\/7 (care|supervision)|personal care|medical care|care (home|facility)|supervision|supervised)\b/i,"CoBunk homes don't offer care or supervision."],
  ];
  for (const [re, why] of claims) {
    const m = text.match(re);
    if (m && !out.some((o) => o.text.toLowerCase() === m[0].toLowerCase())) out.push({ text: m[0], why, fix: "Take it out." });
  }
  for (const w of (set?.neverUse ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const m = new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").exec(text);
    if (m && !out.some((o) => o.text.toLowerCase() === m[0].toLowerCase())) out.push({ text: m[0], why: "It's on your Never use list.", fix: "Say it another way." });
  }
  return out;
}

/** What has to be fixed before Publish, and what's worth a look. */
export function checkWorkflow(w: Pick<Workflow, "name" | "trigger" | "steps" | "goals">, set?: Pick<AutomationSettings, "neverUse">): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  if (!w.name.trim()) problems.push("Give the workflow a name.");
  if (!TRIGGERS[w.trigger.kind]) problems.push("Choose what starts it.");
  const all = flatSteps(w.steps);
  if (!all.length) problems.push("Add at least one step.");
  for (const x of all) {
    const name = describeStep(x).title;
    const c = x.config;
    if (x.type === "wait" && (!c.amount || c.amount < 1 || (c.unit === "days" && c.amount > 365) || (c.unit === "hours" && c.amount > 365 * 24) || (c.unit === "minutes" && c.amount > 60 * 24 * 30))) problems.push(`${name}: wait at least 1, and no more than 365 days.`);
    if (x.type === "wait_until" && !/^\d{2}:\d{2}$/.test(c.time ?? "")) problems.push(`${name}: choose a time.`);
    if (x.type === "wait_until" && c.dayOfMonth != null && (c.dayOfMonth < 1 || c.dayOfMonth > 28)) problems.push(`${name}: choose a day from 1 to 28.`);
    if (x.type === "wait_until" && c.date && Math.abs(c.offsetDays ?? 0) > 90) problems.push(`${name}: keep it within 90 days of the date.`);
    if (x.type === "wait_until" && c.date && !dateOk(w.trigger.kind, c.date)) problems.push(`${name}: ${DATE_LABEL[c.date]} isn't known for what starts this workflow.`);
    if (x.type === "if_else" && c.check === "beds_empty" && !HOUSE_TRIGGERS.includes(w.trigger.kind)) problems.push(`${name}: this check needs a house to start the workflow.`);
    if (x.type === "if_else" && c.check === "rent_unpaid" && !["rent_due_soon", "rent_late"].includes(w.trigger.kind)) problems.push(`${name}: this check needs rent to start the workflow.`);
    if ((x.type === "draft_text" || x.type === "draft_email") && c.audience === "waitlist" && !HOUSE_TRIGGERS.includes(w.trigger.kind)) problems.push(`${name}: people who asked about a room need a house to start the workflow.`);
    if (x.type === "wait_for" && (!c.timeoutDays || c.timeoutDays < 1 || c.timeoutDays > 90)) problems.push(`${name}: wait 1 to 90 days.`);
    if ((x.type === "draft_text" || x.type === "draft_email") && !c.body?.trim()) problems.push(`${name}: write the message (the AI starts from it).`);
    if (x.type === "draft_email" && !c.subject?.trim()) problems.push(`${name}: add a subject.`);
    if (x.type === "draft_text" && (c.body ?? "").length > 480) problems.push(`${name}: keep a text under 480 characters.`);
    if (x.type === "notify" && !c.message?.trim()) problems.push(`${name}: write what the team should know.`);
    if (x.type === "notify" && (c.message ?? "").length > 500) problems.push(`${name}: keep it under 500 characters.`);
    if (x.type === "task" && !c.title?.trim()) problems.push(`${name}: name the task.`);
    for (const f of draftFlags([c.body, c.subject, c.message, c.title].filter(Boolean).join("\n"), set)) problems.push(`${name}: “${f.text}”. ${f.why}`);
    if (isBranch(x.type) && !(x.yes?.length || x.no?.length)) warnings.push(`${name}: both paths are empty, so it just waits and ends.`);
  }
  const owner = TRIGGERS[w.trigger.kind]?.audience === "owner";
  if (!owner && all.some((x) => x.type === "update_lead")) problems.push("Update the lead only works when a lead starts the workflow.");
  if (owner && !all.some((x) => x.type === "wait" || x.type === "wait_for" || x.type === "wait_until") && all.some((x) => x.type === "draft_text")) warnings.push("A text is drafted the moment it starts. Most owner follow-ups wait a day or two first.");
  if (owner && !w.goals.some((g) => g.kind === "replied" && g.on) && !all.some((x) => x.type === "wait_for")) warnings.push("It keeps going after the owner replies. Turn on the goal \"The owner replies\" or add a Wait for a reply.");
  return { problems: [...new Set(problems)], warnings };
}

const HOUSE_TRIGGERS: TriggerKind[] = ["room_opens", "bed_empty", "house_opening_soon"];
const dateOk = (k: TriggerKind, d: DateField) => (d === "move_in" ? ["move_in_set", "move_in_soon", "application_in", "applicant_placed"].includes(k) : HOUSE_TRIGGERS.includes(k));

// ---------- who a run is about ----------

export type Facts = { person?: Person; lead?: Lead; house?: House; first: string; name: string; address: string };

export function factsFor(s: AppState, sub: RunSubject): Facts {
  const lead = sub.leadId ? s.leads.find((l) => l.id === sub.leadId) : undefined;
  const person = s.people.find((p) => p.id === (sub.personId ?? lead?.personId));
  const house = s.houses.find((h) => h.id === (sub.houseId ?? lead?.houseId));
  const name = person && !/^Owner of |^Unknown number/.test(person.name) ? person.name : "there";
  return { person, lead, house, name, first: name === "there" ? name : name.split(" ")[0], address: house?.address ?? "the house" };
}

/** Fills `{{token}}` (workflow fields) and `{merge_field}` (CoBunk's messages). What it can't fill stays as it is, and Send waits until a person fills it in. */
export function fill(text: string, s: AppState, f: Facts, extra: Record<string, string> = {}): string {
  const set = automationSettings(s);
  // The company profile (Settings › Business setup), which also reads the older Content details.
  const details = companyValues(s);
  const v: Record<string, string> = {
    first_name: f.first, owner_name: f.name, address: f.address, company: s.org.name, sign_off: set.signOff, move_in: "", rent_due: "", amount: "",
    sender_name: s.org.ownerName || set.signOff, late_fee: `$${s.settings.money.lateFee.toLocaleString("en-US")}`,
    ...(f.house ? { house_address: f.house.address, house_area: f.house.city || s.org.city } : {}),
    ...details, ...extra,
  };
  const has = (k: string) => k in v && v[k] !== "";
  // Launch Pack messages use [First Name]-style placeholders; the ones CoBunk knows fill in too.
  return fillBrackets(text, v)
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k: string) => (k in v ? v[k] : m))
    .replace(/(?<!\{)\{([a-z_]+)\}(?!\})/g, (m, k: string) => (has(k) ? v[k] : m))
    .replace(/[ \t]+\n/g, "\n").trim();
}

/** Merge fields still in a draft, as {field}. */
export function unfilled(text: string): string[] {
  return [...new Set([...text.matchAll(/\{\{?\s*([a-z_]+)\s*\}?\}/g)].map((m) => m[1]))];
}

/** Where a lead came from, as the triggers name it. */
export function sourceOf(s: AppState, lead: Lead): SourceKey {
  const post = s.posts.find((p) => p.leadId === lead.id);
  if (post?.site) return post.site === "facebook" ? "facebook" : post.site === "zillow" || post.site === "craigslist" || post.site === "hotpads" ? post.site : "other_site";
  if (post) return "facebook";
  const h = s.houses.find((x) => x.id === lead.houseId);
  if (s.activities.some((a) => a.houseId === lead.houseId && /website form/i.test(a.text))) return "website";
  switch (h?.source) {
    case "facebook": return "facebook";
    case "referral": return "referral";
    case "mailer": return "mailer";
    case "records": return "records";
    case "listing": return "other_site";
    default: return "other";
  }
}

const isOwnerPerson = (p?: Person) => !!p && (p.roles.includes("owner_lead") || p.roles.includes("landlord"));
const morning = (day: string) => new Date(`${day}T09:00:00`).toISOString();

// ---------- triggers ----------

export type TriggerEvent = { key: string; at: string; subject: RunSubject; label: string };

function answeredAt(s: AppState, l: Lead): string {
  const label = OUTCOME_LABEL[l.status];
  const hits = s.activities.filter((a: Activity) => a.personId === l.personId && a.text.includes(`: ${label}.`)).map((a) => a.at);
  return hits.sort().pop() ?? l.lastCallAt ?? l.createdAt;
}

/** Everything that has happened for a trigger, each with its key, time and who it's about. */
export function eventsFor(s: AppState, t: Trigger, now: string): TriggerEvent[] {
  const today = dayString(new Date(now));
  const leadSub = (l: Lead) => ({ leadId: l.id, personId: l.personId, houseId: l.houseId });
  const addr = (houseId?: string) => s.houses.find((h) => h.id === houseId)?.address ?? "";
  const pname = (id?: string) => s.people.find((p) => p.id === id)?.name ?? "";
  const out: TriggerEvent[] = [];
  switch (t.kind) {
    case "lead_added":
      for (const l of s.leads) if (!t.source || sourceOf(s, l) === t.source) out.push({ key: `lead:${l.id}`, at: l.createdAt, subject: leadSub(l), label: addr(l.houseId) });
      break;
    case "lead_messaged":
      for (const x of s.tasks) {
        const u = x.followUp;
        const l = u?.leadId ? s.leads.find((y) => y.id === u.leadId) : undefined;
        if (u?.n === 1 && l) out.push({ key: `msg:${l.id}:${u.sentAt}`, at: u.sentAt, subject: leadSub(l), label: addr(l.houseId) });
      }
      break;
    case "owner_replied":
      for (const m of s.messages) {
        if (m.dir !== "in") continue;
        const l = s.leads.find((y) => y.personId === m.personId);
        if (l) out.push({ key: `reply:${m.id}`, at: m.at, subject: leadSub(l), label: addr(l.houseId) });
      }
      break;
    case "owner_answered":
      for (const l of s.leads) {
        const ans = (Object.keys(ANSWER_STATUS) as OwnerAnswer[]).find((a) => ANSWER_STATUS[a] === l.status);
        if (ans && (!t.answer || t.answer === ans)) out.push({ key: `ans:${l.id}:${l.status}`, at: answeredAt(s, l), subject: leadSub(l), label: addr(l.houseId) });
      }
      break;
    case "deal_started":
      for (const d of s.deals) {
        const l = s.leads.find((y) => y.houseId === d.houseId);
        out.push({ key: `deal:${d.id}`, at: d.createdAt, subject: { dealId: d.id, houseId: d.houseId, personId: d.ownerId || l?.personId, leadId: l?.id }, label: addr(d.houseId) });
      }
      break;
    case "lease_signed":
      for (const d of s.deals) if (d.status === "signed" && d.signedAt) out.push({ key: `signed:${d.id}`, at: d.signedAt, subject: { dealId: d.id, houseId: d.houseId, personId: d.ownerId }, label: addr(d.houseId) });
      break;
    case "application_in":
      for (const p of s.placements) out.push({ key: `app:${p.id}`, at: p.createdAt, subject: { placementId: p.id, personId: p.personId, houseId: p.houseId }, label: pname(p.personId) });
      break;
    case "applicant_placed":
      for (const p of s.placements) if (p.status === "moved_in" && p.movedInAt) out.push({ key: `placed:${p.id}`, at: p.movedInAt, subject: { placementId: p.id, personId: p.personId, houseId: p.houseId }, label: pname(p.personId) });
      break;
    case "move_in_soon":
      for (const p of s.placements) {
        const day = p.fields.moveIn;
        if (p.status === "active" && /^\d{4}-\d{2}-\d{2}$/.test(day ?? "") && day >= today) out.push({ key: `movein:${p.id}:${day}`, at: morning(addDays(day, -3)), subject: { placementId: p.id, personId: p.personId, houseId: p.houseId }, label: pname(p.personId) });
      }
      break;
    case "rent_due_soon":
      for (const r of rentRows(s, today, addDays(today, 3), today)) {
        if (!r.account?.personId || r.paid >= r.amount) continue;
        out.push({ key: `due:${r.key}`, at: morning(addDays(r.due, -3)), subject: { accountId: r.account.id, personId: r.account.personId, houseId: r.house.id, bedId: r.account.bedId }, label: `${r.person?.name ?? "Member"} · ${r.house.address}` });
      }
      break;
    case "rent_late":
      for (const r of lateRows(s, today)) {
        if (!r.account?.personId) continue;
        out.push({ key: `late:${r.key}`, at: morning(addDays(r.due, s.settings.money.graceDays + 1)), subject: { accountId: r.account.id, personId: r.account.personId, houseId: r.house.id, bedId: r.account.bedId }, label: `${r.person?.name ?? "Member"} · ${r.house.address}` });
      }
      break;
    case "repair_in":
      for (const r of s.repairs) out.push({ key: `repair:${r.id}`, at: r.createdAt, subject: { repairId: r.id, houseId: r.houseId, personId: r.memberId }, label: `${r.title} · ${addr(r.houseId)}` });
      break;
    case "repair_fixed":
      for (const r of s.repairs) if (r.status === "done" && r.doneOn) out.push({ key: `fixed:${r.id}`, at: morning(r.doneOn), subject: { repairId: r.id, houseId: r.houseId, personId: r.memberId }, label: `${r.title} · ${addr(r.houseId)}` });
      break;
    case "lease_ending":
      for (const h of s.houses) if (h.lease?.end) out.push({ key: `leaseend:${h.id}:${h.lease.end}`, at: morning(addDays(h.lease.end, -60)), subject: { houseId: h.id, personId: h.ownerId }, label: h.address });
      break;
    case "bed_empty":
      for (const h of s.houses) {
        if (h.status !== "open" && h.status !== "full") continue;
        for (const r of h.rooms) for (const b of r.beds) {
          if (b.status !== "open" || b.matchedId) continue;
          const turned = s.turnovers.filter((x) => x.bedId === b.id && x.doneOn).map((x) => x.doneOn as string).sort().pop();
          const opened = s.launches.find((x) => x.houseId === h.id)?.openedAt;
          const since = turned ? morning(turned) : opened ?? h.createdAt;
          out.push({ key: `empty:${b.id}:${since.slice(0, 10)}`, at: new Date(new Date(since).getTime() + 14 * 86_400_000).toISOString(), subject: { houseId: h.id, bedId: b.id, personId: h.managerId }, label: `${h.address}, bed ${b.label}` });
        }
      }
      break;
    case "room_opens":
      for (const { h, b, since } of openBeds(s)) out.push({ key: `open:${b.id}:${since.slice(0, 10)}`, at: since, subject: { houseId: h.id, bedId: b.id, personId: h.managerId }, label: `${h.address}, bed ${b.label}` });
      break;
    case "move_in_set":
      for (const p of s.placements) {
        const day = p.fields.moveIn;
        if (p.status === "active" && isDay(day) && day >= today) out.push({ key: `moveinset:${p.id}:${day}`, at: p.savedAt, subject: { placementId: p.id, personId: p.personId, houseId: p.houseId, bedId: p.bedId }, label: pname(p.personId) });
      }
      break;
    case "tour_booked":
      // Calendar events don't keep when they were added: a tour still ahead counts as booked now.
      for (const e of s.events) if (isTour(e) && e.date >= today) out.push({ key: `tour:${e.id}`, at: now, subject: { personId: e.personId, houseId: e.houseId }, label: `${pname(e.personId)}${e.houseId ? ` · ${addr(e.houseId)}` : ""}` });
      break;
    case "tour_done":
      for (const e of s.events) {
        if (!isTour(e) || !isDay(e.date)) continue;
        const at = new Date(`${e.date}T${/^\d{2}:\d{2}$/.test(e.time ?? "") ? e.time : "17:00"}:00`).toISOString();
        out.push({ key: `toured:${e.id}`, at, subject: { personId: e.personId, houseId: e.houseId }, label: `${pname(e.personId)}${e.houseId ? ` · ${addr(e.houseId)}` : ""}` });
      }
      break;
    case "partner_added":
      for (const p of s.people) if (p.roles.includes("caseworker")) out.push({ key: `partner:${p.id}`, at: p.createdAt, subject: { personId: p.id }, label: `${p.name}${p.company ? ` · ${p.company}` : ""}` });
      break;
    case "member_30_days": {
      const late = new Set(lateRows(s, today).map((r) => r.account?.id));
      for (const a of s.accounts) {
        if (!a.personId || a.endOn || !isDay(a.startOn) || late.has(a.id)) continue;
        const day = addDays(a.startOn, 30);
        if (day <= today) out.push({ key: `m30:${a.id}`, at: morning(day), subject: { accountId: a.id, personId: a.personId, houseId: a.houseId, bedId: a.bedId }, label: `${pname(a.personId)} · ${addr(a.houseId)}` });
      }
      break;
    }
    case "house_opening_soon":
      for (const l of s.launches) {
        const day = l.fields.openDate;
        if (l.status === "active" && isDay(day) && day >= today) out.push({ key: `opening:${l.id}:${day}`, at: morning(addDays(day, -14)), subject: { houseId: l.houseId, personId: s.houses.find((h) => h.id === l.houseId)?.managerId }, label: addr(l.houseId) });
      }
      break;
  }
  return out;
}

/** A tour on the calendar with the person it's for. (Calls share the calendar's "tour" kind, so the title says it.) */
const isTour = (e: AppState["events"][number]) => e.kind === "tour" && !!e.personId && /\btours?\b/i.test(e.title);
const isDay = (d?: string): d is string => /^\d{4}-\d{2}-\d{2}$/.test(d ?? "");

/** Open beds at open houses, and since when. */
function openBeds(s: AppState) {
  const out: { h: House; b: House["rooms"][number]["beds"][number]; since: string }[] = [];
  for (const h of s.houses) {
    if (h.status !== "open" && h.status !== "full") continue;
    for (const r of h.rooms) for (const b of r.beds) {
      if (b.status !== "open" || b.matchedId) continue;
      const turned = s.turnovers.filter((x) => x.bedId === b.id && x.doneOn).map((x) => x.doneOn as string).sort().pop();
      const opened = s.launches.find((x) => x.houseId === h.id)?.openedAt;
      out.push({ h, b, since: turned ? morning(turned) : opened ?? h.createdAt });
    }
  }
  return out;
}

/** People who asked about a room and haven't moved in: an open placement for this house, or for no house yet. */
export function waitlistFor(s: AppState, houseId?: string): Person[] {
  const ids = new Set(s.placements.filter((p) => p.status === "active" && (!p.houseId || p.houseId === houseId)).map((p) => p.personId));
  return s.people.filter((p) => ids.has(p.id) && !p.unsubscribed);
}

/** Caseworkers and partners to email. */
export function partnersFor(s: AppState): Person[] {
  return s.people.filter((p) => p.roles.includes("caseworker") && !!p.email && !p.unsubscribed);
}

// ---------- runs ----------

export const runId = (workflowId: string, key: string) => `${workflowId}~${key}`;
const ended = (r: WorkflowRun) => r.status === "done" || r.status === "exited" || r.status === "failed";

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

/** When a wait ends: weekdays only skips Saturday and Sunday; spread makes it 85–115%. */
export function waitEnd(from: string, c: StepConfig, seed: string): string {
  const unit = c.unit ?? "days";
  let amount = Math.max(1, c.amount ?? 1);
  if (c.spread) amount = amount * (0.85 + hash(seed) * 0.3);
  const ms = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 }[unit];
  if (unit !== "days" || !c.weekdaysOnly) return new Date(new Date(from).getTime() + amount * ms).toISOString();
  const d = new Date(from);
  let left = Math.round(amount);
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) left--;
  }
  return d.toISOString();
}

/** The next time of day on one of the chosen weekdays, after `from`. With a date from the record
 * (`day`): that date plus offsetDays, or the next dayOfMonth after it. A date already passed means now. */
export function untilEnd(from: string, c: StepConfig, day?: string): string {
  const [h, m] = (c.time ?? "09:00").split(":").map(Number);
  if (c.dayOfMonth) {
    const base = new Date(Math.max(new Date(from).getTime(), day ? new Date(`${day}T00:00:00`).getTime() : 0));
    for (let i = 0; i < 3; i++) {
      const x = new Date(base.getFullYear(), base.getMonth() + i, c.dayOfMonth, h, m);
      if (x.getTime() > base.getTime()) return x.toISOString();
    }
  }
  if (c.date) {
    if (!day) return from;
    const [y, mo, d] = addDays(day, c.offsetDays ?? 0).split("-").map(Number);
    const x = new Date(y, mo - 1, d, h, m);
    return x.getTime() > new Date(from).getTime() ? x.toISOString() : from;
  }
  const days = c.days?.length ? c.days : [0, 1, 2, 3, 4, 5, 6];
  const d = new Date(from);
  for (let i = 0; i < 8; i++) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, h, m);
    if (x.getTime() > d.getTime() && days.includes(x.getDay())) return x.toISOString();
  }
  return new Date(d.getTime() + 86_400_000).toISOString();
}

function replied(s: AppState, personId: string | undefined, since: string): boolean {
  if (!personId) return false;
  return s.messages.some((m) => m.dir === "in" && m.personId === personId && m.at > since)
    || s.activities.some((a) => a.personId === personId && a.kind === "note" && / replied\b/.test(a.text) && a.at > since);
}

function happened(s: AppState, ev: WaitForEvent, f: Facts, since: string): boolean {
  if (ev === "reply") return replied(s, f.person?.id, since);
  return f.lead?.status === "interested" || f.lead?.status === "deal";
}

function goalHit(s: AppState, run: WorkflowRun, goals: Goal[], f: Facts, at?: WorkflowStep): string | null {
  const on = (k: GoalKind) => k === "opted_out" || goals.some((g) => g.kind === k && g.on);
  const waitingFor = run.status === "waiting" && at?.type === "wait_for" ? at.config.event : undefined;
  if (f.person?.unsubscribed) return "They asked you to stop contacting them.";
  if (on("opted_out") && f.person?.textOptOut) return "They texted STOP.";
  if (on("replied") && waitingFor !== "reply" && replied(s, f.person?.id, run.startedAt)) return "They replied. Goal reached.";
  if (on("interested") && waitingFor !== "interested" && (f.lead?.status === "interested" || f.lead?.status === "deal") && f.lead && run.subject.leadId) return "The lead moved to Interested. Goal reached.";
  return null;
}

function check(s: AppState, c: StepConfig, f: Facts, sub: RunSubject, now: string): boolean {
  switch (c.check ?? "text_ok") {
    case "beds_empty": return !!f.house && f.house.rooms.some((r) => r.beds.some((b) => b.status !== "filled" && !b.matchedId));
    case "rent_unpaid": return !!sub.accountId && lateRows(s, dayString(new Date(now))).some((r) => r.account?.id === sub.accountId);
    case "text_ok": return !!f.person?.textOk && !!f.person.phone && !f.person.textOptOut;
    case "has_email": return !!f.person?.email && !f.person.unsubscribed;
    case "source": return !!f.lead && sourceOf(s, f.lead) === (c.source ?? "facebook");
    case "lead_status": return f.lead?.status === (c.status ?? "interested");
  }
}

/** A wait_for counts what happened since the run started, or since the last wait_for that saw it happen. */
function sinceFor(r: WorkflowRun): string {
  return r.log.filter((e) => e.text.endsWith(": it happened.")).map((e) => e.at).pop() ?? r.startedAt;
}

const log = (r: WorkflowRun, at: string, text: string, stepId?: string): WorkflowRun => ({ ...r, log: [...r.log, { at, text, ...(stepId ? { stepId } : {}) }].slice(-MAX_LOG) });

function ownerDraftsToday(s: AppState, now: string) {
  const day = dayString(new Date(now));
  const ids = new Set(s.toSend.filter((t) => dayString(new Date(t.createdAt)) === day && isOwnerPerson(s.people.find((p) => p.id === t.personId))).map((t) => t.personId));
  return ids;
}

/** A date on the record a run is about: the move-in date or the house's open date. */
export function dateFor(s: AppState, sub: RunSubject, d: DateField): string | undefined {
  if (d === "move_in") {
    const pl = sub.placementId ? s.placements.find((p) => p.id === sub.placementId) : s.placements.find((p) => p.personId === sub.personId && p.status !== "withdrawn" && p.status !== "declined");
    return isDay(pl?.fields.moveIn) ? pl!.fields.moveIn : undefined;
  }
  const l = s.launches.find((x) => x.houseId === sub.houseId);
  return isDay(l?.fields.openDate) ? l!.fields.openDate : undefined;
}

const longDay = (d: string, weekday = true) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { ...(weekday ? { weekday: "long" } : {}), month: "long", day: "numeric" });

function extraFields(s: AppState, sub: RunSubject, now: string): Record<string, string> {
  const out: Record<string, string> = {};
  const house = s.houses.find((h) => h.id === sub.houseId);
  const beds = house?.rooms.flatMap((r) => r.beds) ?? [];
  const bed = beds.find((b) => b.id === sub.bedId) ?? beds.filter((b) => b.status === "open").sort((a, b) => a.price - b.price)[0];
  if (bed?.price) out.room_price = `$${bed.price.toLocaleString("en-US")}`;
  const mi = dateFor(s, sub, "move_in");
  if (mi) out.move_in_date = longDay(mi);
  const od = dateFor(s, sub, "open_date");
  if (od) out.open_date = longDay(od, false);
  const tour = s.events.filter((e) => isTour(e) && e.personId === sub.personId && (!sub.houseId || !e.houseId || e.houseId === sub.houseId)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (tour) out.tour_time = `${longDay(tour.date)}${tour.time ? ` at ${fmtTime(tour.time)}` : ""}`;
  const pl = sub.placementId ? s.placements.find((p) => p.id === sub.placementId) : undefined;
  if (pl?.fields.moveIn) out.move_in = new Date(`${pl.fields.moveIn}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric" });
  const acc = sub.accountId ? s.accounts.find((a) => a.id === sub.accountId) : undefined;
  if (acc) {
    out.amount = `$${acc.amount.toLocaleString("en-US")}`;
    const today = dayString(new Date(now));
    const row = rentRows(s, addDays(today, -30), addDays(today, 10), today).find((r) => r.account?.id === acc.id && r.paid < r.amount);
    if (row) out.rent_due = new Date(`${row.due}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    const late = lateRows(s, today).find((r) => r.account?.id === acc.id);
    const r = row ?? late;
    out.rent_amount = `$${(r ? r.amount - r.paid : acc.amount).toLocaleString("en-US")}`;
    if (r) out.due_date = longDay(r.due);
  }
  if (sub.houseId) {
    const names = waitlistFor(s, sub.houseId).map((p) => p.name);
    out.waitlist = names.length ? names.join(", ") : "no one yet";
  }
  return out;
}

type Step = { s: AppState; run: WorkflowRun; stop: boolean };

/** Runs one step. Returns the new state and run, and whether to stop for now. */
function runStep(s: AppState, run: WorkflowRun, wf: Workflow, ver: PublishedVersion, x: WorkflowStep, now: string, quiet: (p: Person, h: House | undefined) => string | null): Step {
  const f = factsFor(s, run.subject);
  const c = x.config;
  const next = (r: WorkflowRun, id: string | undefined): WorkflowRun => (id ? { ...r, status: "active", stepId: id, nextAt: undefined, since: undefined, until: undefined } : { ...r, status: "done", stepId: undefined, nextAt: undefined, since: undefined, until: undefined, endedAt: now });
  const after = (r: WorkflowRun) => next(r, nextStepId(ver.steps, x.id));
  const path = (r: WorkflowRun, which: "yes" | "no") => next(r, (which === "yes" ? x.yes : x.no)?.[0]?.id);
  const fields = extraFields(s, run.subject, now);
  const name = describeStep(x).title;

  switch (x.type) {
    case "wait":
    case "wait_until": {
      if (run.status !== "waiting") {
        const day = x.type === "wait_until" && c.date ? dateFor(s, run.subject, c.date) : undefined;
        const until = x.type === "wait" ? waitEnd(now, c, `${run.id}:${x.id}`) : untilEnd(now, c, day);
        if (until <= now) return { s, run: after(log(run, now, `${name}: ${c.date && !day ? `no ${DATE_LABEL[c.date]} on the record, so it went on` : "that time has passed, so it went on"}.`, x.id)), stop: false };
        return { s, run: log({ ...run, status: "waiting", nextAt: until }, now, `${name}: until ${new Date(until).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`, x.id), stop: true };
      }
      if (run.nextAt && run.nextAt > now) return { s, run, stop: true };
      return { s, run: after(log(run, now, "Wait over.", x.id)), stop: false };
    }
    case "wait_for": {
      const ev = c.event ?? "reply";
      if (run.status !== "waiting") {
        const until = new Date(new Date(now).getTime() + (c.timeoutDays ?? 3) * 86_400_000).toISOString();
        return { s, run: log({ ...run, status: "waiting", since: sinceFor(run), until, nextAt: until }, now, `Waiting for: ${WAIT_FOR_LABEL[ev].toLowerCase()}, up to ${unitWord(c.timeoutDays ?? 3, "days")}.`, x.id), stop: true };
      }
      if (happened(s, ev, f, run.since ?? run.startedAt)) return { s, run: path(log(run, now, `${WAIT_FOR_LABEL[ev]}: it happened.`, x.id), "yes"), stop: false };
      if (run.until && run.until <= now) return { s, run: path(log(run, now, "Time ran out.", x.id), "no"), stop: false };
      return { s, run, stop: true };
    }
    case "if_else": {
      const yes = check(s, c, f, run.subject, now);
      return { s, run: path(log(run, now, `${name}: ${yes ? "yes" : "no"}.`, x.id), yes ? "yes" : "no"), stop: false };
    }
    case "draft_text":
    case "draft_email": {
      const audience = c.audience ?? "subject";
      const many = audience !== "subject";
      const people = audience === "partners" ? partnersFor(s) : audience === "waitlist" ? waitlistFor(s, run.subject.houseId) : f.person ? [f.person] : [];
      if (!people.length) return { s, run: after(log(run, now, `${name}: no one to write to. Skipped.`, x.id)), stop: false };
      const set = automationSettings(s);
      const plan: { p: Person; channel: "text" | "email"; id: string }[] = [];
      const skipped: string[] = [];
      for (const p of people) {
        const canText = !!p.textOk && !!p.phone && !p.textOptOut && !p.unsubscribed;
        const canEmail = !!p.email && !p.unsubscribed;
        const channel: "text" | "email" | null = x.type === "draft_text" ? (canText ? "text" : canEmail ? "email" : null) : canEmail ? "email" : null;
        if (!channel) { skipped.push(p.textOptOut && x.type === "draft_text" ? `${p.name} texted STOP and has no email` : `${p.name} has no number that agreed to texts and no email`); continue; }
        plan.push({ p, channel, id: many ? `${run.id}~${x.id}~${p.id}` : `${run.id}~${x.id}` });
      }
      if (!plan.length) return { s, run: after(log(run, now, `${name}: skipped. ${skipped.join("; ")}.`, x.id)), stop: false };
      const todo = plan.filter((d) => !s.toSend.some((t) => t.id === d.id));
      const owners = todo.filter((d) => isOwnerPerson(d.p));
      if (owners.length) {
        const today = ownerDraftsToday(s, now);
        const fresh = owners.filter((d) => !today.has(d.p.id)).length;
        if (fresh && today.size + fresh > OWNER_DAY_CAP) {
          const tomorrow = morning(addDays(dayString(new Date(now)), 1));
          return { s, run: log({ ...run, status: "held", nextAt: tomorrow, why: `${OWNER_DAY_CAP} owners already have a draft today. Goes tomorrow.` }, now, `Held: ${OWNER_DAY_CAP} owners a day.`, x.id), stop: true };
        }
      }
      for (const d of todo) {
        if (d.channel !== "text") continue;
        const q = quiet(d.p, f.house);
        if (q) return { s, run: log({ ...run, status: "held", nextAt: q, why: `Outside 8 AM to 9 PM in their time zone. Can go at ${new Date(q).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.` }, now, "Held: outside their sending window.", x.id), stop: true };
      }
      if (!todo.length) return { s, run: after(run), stop: false };
      const items: ToSend[] = todo.map(({ p, channel, id }) => {
        const pf: Facts = many ? { ...f, person: p, name: p.name, first: p.name.split(" ")[0] } : f;
        const body = fill(c.body ?? "", s, pf, fields);
        const subject = channel === "email" ? fill(c.subject || `About ${f.address}`, s, pf, fields) : undefined;
        return {
          id, orgId: s.org.id, runId: run.id, workflowId: wf.id, personId: p.id, ...(!many && f.lead ? { leadId: f.lead.id } : {}), houseId: f.house?.id,
          channel, ...(subject ? { subject } : {}), body, ...(c.ai && set.aiDrafts ? { ai: true } : {}),
          ...(x.type === "draft_text" && channel === "email" ? { instead: true } : {}),
          flags: draftFlags(`${subject ?? ""}\n${body}`, set), status: "waiting", createdAt: now,
        };
      });
      const state = { ...s, toSend: [...items, ...s.toSend] };
      const what = items.length === 1 ? `${items[0].channel === "text" ? "Text" : "Email"} drafted for ${todo[0].p.name}` : `${items.length} drafts written (${todo.map((d) => d.p.name).join(", ")})`;
      return { s: state, run: after(log({ ...run, why: undefined }, now, `${what}. Waiting in To send for a person to send ${items.length === 1 ? "it" : "each one"}.${skipped.length ? ` Skipped: ${skipped.join("; ")}.` : ""}`, x.id)), stop: false };
    }
    case "notify":
    case "task": {
      const id = `wft-${run.id}~${x.id}`;
      if (!s.tasks.some((t) => t.id === id)) {
        const title = fill(x.type === "notify" ? c.message ?? "" : c.title ?? "", s, f, fields).slice(0, 500);
        const t: Task = {
          id, orgId: s.org.id, title, owner: (x.type === "notify" ? c.who : c.owner) ?? "VA", done: false,
          due: addDays(dayString(new Date(now)), x.type === "notify" ? 0 : Math.max(0, c.dueDays ?? 1)),
          ...(f.house ? { houseId: f.house.id } : {}), ...(f.person ? { personId: f.person.id } : {}),
          ...(run.subject.dealId ? { dealId: run.subject.dealId } : {}), ...(run.subject.placementId ? { placementId: run.subject.placementId } : {}),
          fromWorkflow: `Automation · ${wf.name}`, createdAt: now,
        };
        s = { ...s, tasks: [...s.tasks, t] };
      }
      return { s, run: after(log(run, now, x.type === "notify" ? "Team notified (a task on Today)." : "Task created.", x.id)), stop: false };
    }
    case "update_lead": {
      const l = f.lead;
      if (!l || l.status === "deal") return { s, run: after(log(run, now, "No lead to move (or it's already a deal).", x.id)), stop: false };
      const to = c.to ?? "call_back";
      let lead: Lead;
      if (to === "standby") lead = { ...l, standby: { fromLeadId: l.id, freeOn: addDays(dayString(new Date(now)), c.checkBackDays ?? 60), notes: `Check back (${wf.name})` } };
      else lead = { ...l, status: to as LeadStatus };
      if (lead.status === l.status && !lead.standby === !l.standby) return { s, run: after(run), stop: false };
      const state = { ...s, leads: s.leads.map((y) => (y.id === l.id ? lead : y)) };
      return { s: state, run: after(log(run, now, `Lead moved to ${MOVE_LABEL[to]}.`, x.id)), stop: false };
    }
    case "end":
      return { s, run: { ...log(run, now, "End of workflow.", x.id), status: "done", stepId: undefined, nextAt: undefined, endedAt: now }, stop: true };
  }
}

const realQuiet = (now: string) => (p: Person, h: House | undefined) => {
  const q = quietFor(p, h, new Date(now));
  return q.ok ? null : q.opensAt ?? morning(addDays(dayString(new Date(now)), 1));
};

/** Moves one run along as far as it can go now. */
export function advanceRun(s: AppState, run: WorkflowRun, wf: Workflow, now: string, quiet = realQuiet(now)): { s: AppState; run: WorkflowRun } {
  const ver = wf.published;
  if (!ver || ended(run)) return { s, run };
  let state = s;
  let r = run;
  for (let i = 0; i < MAX_STEPS_PER_TICK; i++) {
    if (ended(r)) break;
    const x = findStep(ver.steps, r.stepId);
    if (!x) {
      r = r.stepId
        ? { ...log(r, now, "The step it was on was removed when the workflow was published again."), status: "failed", why: "Its step was removed.", endedAt: now }
        : { ...r, status: "done", endedAt: now };
      break;
    }
    const goal = goalHit(state, r, ver.goals, factsFor(state, r.subject), x);
    if (goal) { r = { ...log(r, now, goal), status: "exited", why: goal, stepId: undefined, nextAt: undefined, endedAt: now }; break; }
    if (r.status === "held") {
      if (r.nextAt && r.nextAt > now) break;
      r = { ...r, status: "active", nextAt: undefined };
    }
    const out = runStep(state, r, wf, ver, x, now, quiet);
    state = out.s;
    r = out.run;
    if (out.stop) break;
  }
  return { s: state, run: r };
}

function startRun(s: AppState, wf: Workflow, ev: TriggerEvent, now: string): WorkflowRun {
  const first = wf.published?.steps[0]?.id;
  const base: WorkflowRun = {
    id: runId(wf.id, ev.key), orgId: s.org.id, workflowId: wf.id, version: wf.published?.n ?? 1, key: ev.key, subject: ev.subject, label: ev.label || "Someone",
    status: first ? "active" : "done", stepId: first, startedAt: now, createdAt: now, log: [{ at: now, text: `Started: ${describeTrigger(wf.published?.trigger ?? wf.trigger)}.` }],
  };
  return first ? base : { ...base, endedAt: now };
}

const isPaused = (s: AppState) => !!s.settings.automations?.paused;
const liveFlows = (s: AppState) => (isPaused(s) ? [] : s.workflows.filter((w) => w.status === "live" && w.published));

/** New things that start a run, for each live workflow. */
export function newEvents(s: AppState, now: string): { wf: Workflow; ev: TriggerEvent }[] {
  const have = new Set(s.workflowRuns.map((r) => r.id));
  const out: { wf: Workflow; ev: TriggerEvent }[] = [];
  for (const wf of liveFlows(s)) {
    const since = wf.liveSince ?? wf.published!.at;
    for (const ev of eventsFor(s, wf.published!.trigger, now)) {
      if (ev.at < since || ev.at > now || have.has(runId(wf.id, ev.key))) continue;
      out.push({ wf, ev });
    }
  }
  return out;
}

function runReady(s: AppState, r: WorkflowRun, wf: Workflow, now: string): boolean {
  if (ended(r)) return false;
  if (r.status === "active") return true;
  if (r.nextAt && r.nextAt <= now) return true;
  const f = factsFor(s, r.subject);
  if (f.person?.unsubscribed || f.person?.textOptOut) return true;
  const x = findStep(wf.published?.steps ?? [], r.stepId);
  if (r.status === "waiting" && x?.type === "wait_for" && happened(s, x.config.event ?? "reply", f, r.since ?? r.startedAt)) return true;
  const goals = wf.published?.goals ?? [];
  if (goals.some((g) => g.on && g.kind === "replied") && !(x?.type === "wait_for" && x.config.event === "reply") && replied(s, f.person?.id, r.startedAt)) return true;
  if (goals.some((g) => g.on && g.kind === "interested") && r.subject.leadId && (f.lead?.status === "interested" || f.lead?.status === "deal") && !(x?.type === "wait_for" && x.config.event === "interested")) return true;
  return false;
}

/** Is there anything for the tick to do? Cheap enough to ask every minute. */
export function workflowsDue(s: AppState, now: string): boolean {
  const flows = new Map(liveFlows(s).map((w) => [w.id, w]));
  if (!flows.size) return false;
  if (s.workflowRuns.some((r) => flows.has(r.workflowId) && runReady(s, r, flows.get(r.workflowId)!, now))) return true;
  return newEvents(s, now).length > 0;
}

/** Starts runs for what just happened and moves every run along. Returns `s` itself when nothing changed. */
export function tickWorkflows(s: AppState, now: string, quiet = realQuiet(now)): AppState {
  if (isPaused(s)) return s;
  const flows = new Map(liveFlows(s).map((w) => [w.id, w]));
  if (!flows.size) return s;
  const fresh = newEvents(s, now).map(({ wf, ev }) => startRun(s, wf, ev, now));
  let state: AppState = fresh.length ? { ...s, workflowRuns: [...fresh, ...s.workflowRuns] } : s;
  let changed = fresh.length > 0;
  const runs = state.workflowRuns.map((r) => {
    const wf = flows.get(r.workflowId);
    if (!wf || !runReady(state, r, wf, now)) return r;
    const out = advanceRun(state, r, wf, now, quiet);
    if (out.run !== r || out.s !== state) changed = true;
    state = out.s;
    return out.run;
  });
  if (!changed) return s;
  return { ...state, workflowRuns: runs };
}

// ---------- test run: a pretend contact on a simulated clock ----------

export type TestOptions = { replies: boolean; textOk: boolean; email: boolean; interested: boolean };
export type TestLine = { at: string; text: string; stepId?: string; tone?: "send" | "wait" | "end" | "warn" };

/** What would happen to a Sample owner, step by step, on a simulated clock. Changes nothing. */
export function testRun(base: AppState, w: Pick<Workflow, "id" | "name" | "trigger" | "steps" | "goals">, opts: TestOptions, start = "2026-12-01T14:00:00.000Z"): TestLine[] {
  const pid = "test-owner";
  const person: Person = { id: pid, orgId: base.org.id, name: "Pat Sample", roles: [TRIGGERS[w.trigger.kind]?.audience === "member" ? "member" : TRIGGERS[w.trigger.kind]?.audience === "applicant" ? "applicant" : "owner_lead"], textOk: opts.textOk, phone: "(555) 010-0000", ...(opts.email ? { email: "pat@sample.test" } : {}), createdAt: start };
  const house: House = { id: "test-house", orgId: base.org.id, address: "12 Sample St", city: "Riverside", ownerId: pid, bedrooms: 4, status: "lead", source: "facebook", rooms: [], createdAt: start };
  const lead: Lead = { id: "test-lead", orgId: base.org.id, houseId: house.id, personId: pid, status: "new", attempts: 1, createdAt: start };
  const wf: Workflow = { ...w, orgId: base.org.id, status: "live", published: { n: 0, at: start, trigger: w.trigger, goals: w.goals, steps: w.steps }, createdAt: start, updatedAt: start };
  let s: AppState = { ...base, people: [person], houses: [house], leads: [lead], messages: [], activities: [], tasks: [], toSend: [], workflowRuns: [], workflows: [wf] };
  let run: WorkflowRun = startRun(s, wf, { key: "test", at: start, subject: { leadId: lead.id, personId: pid, houseId: house.id }, label: house.address }, start);
  const lines: TestLine[] = [{ at: start, text: `Starts: ${describeTrigger(w.trigger)} (Pat Sample, 12 Sample St).` }];
  let now = start;
  let seen = run.log.length;
  let replyPlanted = false;
  const hasWaitFor = flatSteps(w.steps).some((y) => y.type === "wait_for");
  for (let i = 0; i < 60 && !ended(run); i++) {
    const out = advanceRun(s, run, wf, now, () => null);
    s = out.s;
    run = out.run;
    for (const e of run.log.slice(seen)) lines.push({ at: e.at, text: e.text, stepId: e.stepId, tone: /drafted/.test(e.text) ? "send" : /Wait|Waiting/.test(e.text) ? "wait" : /Held|skipped|removed/i.test(e.text) ? "warn" : undefined });
    seen = run.log.length;
    if (ended(run)) break;
    const x = findStep(wf.published!.steps, run.stepId);
    // A reply comes in a day after the first wait starts, if the test says they reply.
    if (!replyPlanted && opts.replies && run.status === "waiting" && (x?.type === "wait_for" || !hasWaitFor)) {
      const at = new Date(new Date(now).getTime() + 86_400_000).toISOString();
      if (!run.nextAt || at < run.nextAt) {
        s = { ...s, messages: [{ id: "test-msg", orgId: s.org.id, personId: pid, channel: "text", dir: "in", at, body: "Yes, still available.", read: false, via: "received" }] };
        if (opts.interested) s = { ...s, leads: s.leads.map((l) => ({ ...l, status: "interested" })) };
        replyPlanted = true;
        lines.push({ at, text: opts.interested ? "Pat replies and says they're interested." : "Pat replies." });
        now = at;
        continue;
      }
    }
    if (run.nextAt) now = run.nextAt > now ? run.nextAt : now;
    else if (x?.type === "wait_for") now = run.until ?? now;
    else break;
  }
  if (run.status === "exited") lines.push({ at: now, text: `Ends early: ${run.why}`, tone: "end" });
  else if (run.status === "done") lines.push({ at: run.endedAt ?? now, text: "End of workflow.", tone: "end" });
  const drafts = s.toSend.length;
  lines.push({ at: now, text: drafts ? `${drafts} draft${drafts === 1 ? "" : "s"} would wait in To send. Nothing is sent without a person pressing send.` : "Nothing would be drafted.", tone: "end" });
  return lines;
}

// ---------- counts ----------

export type FlowStats = { started: number; active: number; done: number; exited: number; failed: number; held: number; here: Record<string, number>; passed: Record<string, number>; waitingDrafts: number };

export function flowStats(s: AppState, workflowId: string): FlowStats {
  const runs = s.workflowRuns.filter((r) => r.workflowId === workflowId);
  const here: Record<string, number> = {};
  const passed: Record<string, number> = {};
  for (const r of runs) {
    if (!ended(r) && r.stepId) here[r.stepId] = (here[r.stepId] ?? 0) + 1;
    for (const id of new Set(r.log.map((e) => e.stepId).filter(Boolean) as string[])) if (id !== r.stepId || ended(r)) passed[id] = (passed[id] ?? 0) + 1;
  }
  return {
    started: runs.length,
    active: runs.filter((r) => !ended(r)).length,
    done: runs.filter((r) => r.status === "done").length,
    exited: runs.filter((r) => r.status === "exited").length,
    failed: runs.filter((r) => r.status === "failed").length,
    held: runs.filter((r) => r.status === "held").length,
    here,
    passed,
    waitingDrafts: s.toSend.filter((t) => t.workflowId === workflowId && t.status === "waiting").length,
  };
}

export const RUN_LABEL: Record<WorkflowRun["status"], { text: string; tone: string }> = {
  active: { text: "In progress", tone: "b" }, waiting: { text: "Waiting", tone: "b" }, held: { text: "Held", tone: "y" },
  done: { text: "Finished", tone: "g" }, exited: { text: "Ended early", tone: "" }, failed: { text: "Failed", tone: "r" },
};

/** Runs that need a look: held by the rules, or failed. */
export function problems(s: AppState): WorkflowRun[] {
  return s.workflowRuns.filter((r) => r.status === "held" || r.status === "failed");
}

// ---------- audiences ----------

export type AudienceDef = { key: string; label: string; who: (s: AppState, today: string) => Person[] };
const byIds = (s: AppState, ids: Iterable<string | undefined>) => {
  const set = new Set([...ids].filter(Boolean) as string[]);
  return s.people.filter((p) => set.has(p.id));
};

export const AUDIENCES: AudienceDef[] = [
  { key: "messaged", label: "Owners messaged, no reply", who: (s) => byIds(s, s.tasks.filter((t) => t.followUp && !t.done && !t.followUp.closed).map((t) => s.leads.find((l) => l.id === t.followUp?.leadId)?.personId)) },
  { key: "standby", label: "Owners on standby", who: (s) => byIds(s, s.leads.filter((l) => l.standby || l.status === "call_back").map((l) => l.personId)) },
  { key: "interested", label: "Interested owners", who: (s) => byIds(s, s.leads.filter((l) => l.status === "interested").map((l) => l.personId)) },
  { key: "members", label: "Members, all houses", who: (s) => s.people.filter((p) => p.roles.includes("member")) },
  { key: "rent", label: "Members with rent due this week", who: (s, today) => byIds(s, rentRows(s, today, addDays(today, 7), today).filter((r) => r.paid < r.amount).map((r) => r.account?.personId)) },
  { key: "applicants", label: "Applicants in progress", who: (s) => byIds(s, s.placements.filter((p) => p.status === "active").map((p) => p.personId)) },
  { key: "partners", label: "Caseworkers and partners", who: (s) => s.people.filter((p) => p.roles.includes("caseworker")) },
  { key: "leases", label: "Leases ending in 90 days", who: (s, today) => byIds(s, s.houses.filter((h) => h.lease?.end && h.lease.end >= today && h.lease.end <= addDays(today, 90)).map((h) => h.ownerId)) },
];

// ---------- templates ----------

export type Template = { key: string; name: string; description: string; trigger: Trigger; goals: Goal[]; steps: (id: (n: string) => string) => WorkflowStep[] };

const goals = (...on: GoalKind[]): Goal[] => (["replied", "interested", "opted_out"] as GoalKind[]).map((kind) => ({ kind, on: kind === "opted_out" || on.includes(kind) }));
const st = (id: string, type: StepType, config: StepConfig, more: Partial<WorkflowStep> = {}): WorkflowStep => ({ id, type, config, ...more });

export const TEMPLATES: Template[] = [
  {
    key: "owner-follow-up", name: "Owner follow-up after the first message", description: "Two days after your first message, wait for a reply. If they reply, tell the team; if not, the AI drafts a follow-up for you to send.",
    trigger: { kind: "lead_messaged" }, goals: goals("interested"),
    steps: (id) => [
      st(id("s1"), "wait", { amount: 2, unit: "days", weekdaysOnly: true, spread: true }),
      st(id("s2"), "wait_for", { event: "reply", timeoutDays: 3 }, {
        yes: [st(id("s3"), "notify", { message: "{{owner_name}} replied about {{address}}. Read it in Inbox and answer today.", who: "VA" }), st(id("s4"), "update_lead", { to: "call_back" })],
        no: [st(id("s5"), "draft_text", { body: "Hi {{first_name}}, following up on my message about {{address}}. We lease the whole house for 2 to 3 years, pay on time, and take care of repairs under $200. Open to a quick call this week? {{sign_off}}", ai: true }), st(id("s6"), "task", { title: "Call {{first_name}} about {{address}}", owner: "VA", dueDays: 1 })],
      }),
    ],
  },
  {
    key: "not-now", name: "Not now: check back in 60 days", description: "When an owner says not now, put the lead on standby and draft a friendly check-in 60 days later.",
    trigger: { kind: "owner_answered", answer: "not_now" }, goals: goals("replied"),
    steps: (id) => [
      st(id("s1"), "update_lead", { to: "standby", checkBackDays: 60 }),
      st(id("s2"), "wait", { amount: 60, unit: "days", weekdaysOnly: false }),
      st(id("s3"), "draft_email", { subject: "Checking back about {{address}}", body: "Hi {{first_name}},\n\nYou mentioned the timing wasn't right for {{address}} a couple of months ago. Is it a better time now? Happy to talk whenever suits you.\n\n{{sign_off}}", ai: true }),
    ],
  },
  {
    key: "applicant", name: "New applicant: welcome and documents", description: "Welcome each new applicant and ask for the documents everyone gives, then a task to check in.",
    trigger: { kind: "application_in" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "draft_email", { subject: "Your application with {{company}}", body: "Hi {{first_name}},\n\nThanks for applying. The next step is the same for everyone: a photo ID and proof of income. Reply to this email with them, or bring them to your tour.\n\n{{sign_off}}" }),
      st(id("s2"), "wait", { amount: 2, unit: "days", weekdaysOnly: true }),
      st(id("s3"), "task", { title: "Check {{owner_name}}'s documents", owner: "VA", dueDays: 0 }),
    ],
  },
  {
    key: "renewal", name: "Lease renewal, 60 days out", description: "Sixty days before your company lease ends, a task to call the landlord and a draft to start the talk.",
    trigger: { kind: "lease_ending" }, goals: goals("replied"),
    steps: (id) => [
      st(id("s1"), "task", { title: "Call {{first_name}} about renewing {{address}}", owner: "Owner", dueDays: 2 }),
      st(id("s2"), "draft_email", { subject: "Renewing the lease at {{address}}", body: "Hi {{first_name}},\n\nOur lease at {{address}} is coming up for renewal. We'd like to keep it going. When is a good time to talk about the next term?\n\n{{sign_off}}" }),
    ],
  },
  {
    key: "repair", name: "Repair request received", description: "Tell the house manager right away, and remind them if it isn't fixed in 3 days.",
    trigger: { kind: "repair_in" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "notify", { message: "New repair at {{address}}: schedule it today.", who: "House manager" }),
      st(id("s2"), "wait", { amount: 3, unit: "days" }),
      st(id("s3"), "task", { title: "Check the repair at {{address}} is fixed", owner: "House manager", dueDays: 0 }),
    ],
  },
];

/** A draft step's message, copied from one of CoBunk's starter messages (starter-library.ts). */
export function fromSnippet(key: string, more: StepConfig = {}): StepConfig {
  const x = snippetOf(key);
  return { snippet: key, body: x?.body ?? "", ...(x?.subject ? { subject: x.subject } : {}), ...more };
}

/** CoBunk's built-in workflows. Each starts off; the company turns it on (it's published as `bi-${key}`).
 * Every message is a draft in To send that a person sends, and texts go only to people who agreed to texts. */
export const BUILT_INS: Template[] = [
  {
    key: "member-move-in", name: "Member move-in", description: "When a move-in date is set: the move-in confirmation, a welcome kit and room check 2 days before, and a check-in on the 15th.",
    trigger: { kind: "move_in_set" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "draft_email", fromSnippet("move-in-confirm")),
      st(id("s2"), "wait_until", { date: "move_in", offsetDays: -2, time: "09:00" }),
      st(id("s3"), "task", { title: "Welcome kit and room check for {first_name}", owner: "House manager", dueDays: 0 }),
      st(id("s4"), "wait_until", { date: "move_in", dayOfMonth: 15, time: "10:00" }),
      st(id("s5"), "draft_email", fromSnippet("mid-month-check-in")),
    ],
  },
  {
    key: "rent-reminder", name: "Rent reminder", description: "Three days before rent is due, a reminder email for each member.",
    trigger: { kind: "rent_due_soon" }, goals: goals(),
    steps: (id) => [st(id("s1"), "draft_email", fromSnippet("rent-reminder"))],
  },
  {
    key: "late-rent", name: "Late rent", description: "The day after rent is late, a past-due email. If it's still unpaid 3 days later, a task to call.",
    trigger: { kind: "rent_late" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "draft_email", fromSnippet("late-rent")),
      st(id("s2"), "wait", { amount: 3, unit: "days" }),
      st(id("s3"), "if_else", { check: "rent_unpaid" }, { yes: [st(id("s4"), "task", { title: "Call {first_name}: rent of {rent_amount} is still unpaid", owner: "Bookkeeper", dueDays: 0 })], no: [] }),
    ],
  },
  {
    key: "tour-booked", name: "Tour booked", description: "When a tour is booked, the tour confirmation email.",
    trigger: { kind: "tour_booked" }, goals: goals(),
    steps: (id) => [st(id("s1"), "draft_email", fromSnippet("tour-confirm"))],
  },
  {
    key: "after-tour", name: "After a tour", description: "The day of the tour, a thank-you text. No reply in 2 days: a check-back text, or a task to call if they haven't agreed to texts.",
    trigger: { kind: "tour_done" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "draft_text", fromSnippet("tour-follow-up")),
      st(id("s2"), "wait_for", { event: "reply", timeoutDays: 2 }, {
        yes: [],
        no: [st(id("s3"), "if_else", { check: "text_ok" }, {
          yes: [st(id("s4"), "draft_text", fromSnippet("tour-no-reply"))],
          no: [st(id("s5"), "task", { title: "Call or email {first_name} about their tour", owner: "VA", dueDays: 0 })],
        })],
      }),
    ],
  },
  {
    key: "room-opens", name: "A room opens", description: "When a bed opens: a task listing the people who asked about a room, a tour-today draft for each of them, and a task to post the listing.",
    trigger: { kind: "room_opens" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "task", { title: "A room is open at {house_address}. People who asked about a room: {waitlist}", owner: "VA", dueDays: 0 }),
      st(id("s2"), "draft_text", fromSnippet("tour-today", { audience: "waitlist" })),
      st(id("s3"), "task", { title: "Post the listing for {house_address}", owner: "VA", dueDays: 1 }),
    ],
  },
  {
    key: "house-opening", name: "House opening", description: "Two weeks before a house opens, an email to your partners. Another on opening day, and a week later if beds are still empty.",
    trigger: { kind: "house_opening_soon" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "draft_email", fromSnippet("house-opening", { audience: "partners" })),
      st(id("s2"), "wait_until", { date: "open_date", offsetDays: 0, time: "09:00" }),
      st(id("s3"), "draft_email", fromSnippet("house-open-now", { audience: "partners" })),
      st(id("s4"), "wait_until", { date: "open_date", offsetDays: 7, time: "09:00" }),
      st(id("s5"), "if_else", { check: "beds_empty" }, { yes: [st(id("s6"), "draft_email", fromSnippet("still-open", { audience: "partners" }))], no: [] }),
    ],
  },
  {
    key: "partner-nurture", name: "Partner nurture", description: "When a caseworker or partner is added, an introduction. No reply in 4 days: a follow-up.",
    trigger: { kind: "partner_added" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "draft_email", fromSnippet("partner-intro")),
      st(id("s2"), "wait_for", { event: "reply", timeoutDays: 4 }, { yes: [], no: [st(id("s3"), "draft_email", fromSnippet("partner-follow-up"))] }),
    ],
  },
  {
    key: "referral-ask", name: "Referral ask", description: "When a member has been in 30 days and rent isn't late, an email asking if they know someone looking for a room.",
    trigger: { kind: "member_30_days" }, goals: goals(),
    steps: (id) => [st(id("s1"), "draft_email", fromSnippet("referral-ask"))],
  },
];

export const builtInId = (key: string) => `bi-${key}`;

/** Built-in automations that are part of CoBunk itself, shown in the list so you know they run. */
export const CORE_AUTOMATIONS: { name: string; what: string; href: string }[] = [
  { name: "Owner nudges, 2 and 5 days", what: "Two nudge tasks after a first message to an owner, each with a draft", href: "/today" },
  { name: "Move-in and rent messages", what: "Rent due and late lists, and reminders you send from Money", href: "/money" },
  { name: "Repair requests", what: "From the member app straight to Upkeep", href: "/upkeep" },
  { name: "Signed documents", what: "Signed agreements update Documents by themselves", href: "/documents" },
];

export function fromTemplate(t: Template | null, id: string, orgId: string, now: string): Workflow {
  const sid = (n: string) => `${id}-${n}`;
  return {
    id, orgId, name: t?.name ?? "New workflow", description: t?.description, status: "draft",
    trigger: t?.trigger ?? { kind: "lead_messaged" }, goals: t?.goals ?? goals("replied"), steps: t ? t.steps(sid) : [],
    edited: true, createdAt: now, updatedAt: now,
  };
}
