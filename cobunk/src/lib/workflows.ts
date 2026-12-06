// Automations & AI: the workflow engine. Pure functions with tests (workflows.test.ts).
//
// A workflow starts a run when something happens in CoBunk (its trigger): a lead is added, an
// owner replies, rent is due in 3 days... Every trigger is read from the records themselves, and
// each thing that happened has a key, so a run's id is `${workflowId}~${key}`: the same thing
// never starts the same workflow twice, whichever team member's app sees it first.
//
// The server moves runs along every few minutes (functions/src/automations.ts), and the team's app
// does too while it's open (useWorkflowTick). Steps:
//   wait, wait_until        wait a while, or until a time on chosen weekdays
//   wait_for                wait for a reply, a move to Interested, or a signature, up to a number of days: two paths
//   if_else                 a check on the person, lead or document: two paths
//   draft_text, draft_email a message in the To send list. A person sends it.
//   send_text, send_email   a message that goes out by itself, to people already working with the company
//   send_document           a document to sign, emailed by itself with its private signing link
//   notify, task            a task on Today for the team
//   update_lead             move the lead, or put it on standby with a date to check back
//   end
// What goes out by itself (status "queued", sent by the server) and what waits for a person:
//   - Only people already working with the company (inProcess): applicants, members, caseworkers
//     who referred someone, landlords with a deal or a lease. New owners and cold leads get a draft.
//   - Only when the fair housing check finds nothing and every merge field is filled in.
//   - Texts only to people who agreed to texts, never to anyone who texted STOP.
// The rules every workflow follows, and that a workflow can't turn off:
//   - Pause everything stops every run where it is, and nothing queued goes out.
//   - Texts go only to people who agreed to texts and never to anyone who texted STOP; the others
//     get an email instead. Saying stop ends the run (goal "opted_out", always on).
//   - Texts wait for 8 AM to 9 PM in the person's time zone (emails can go any time).
//   - At most OWNER_DAY_CAP owners get a draft a day; the rest wait for tomorrow.
//   - Every message gets the fair housing check; Send waits until what it flags is fixed.
//   - No AI phone calls.

import { companyValues } from "./company-profile";
import type { Activity, Agency, AppState, AutoMode, Doc, House, Lead, LeadStatus, Person, Task, TaskOwner } from "./types";
import type {
  AgencyOutcome, AutomationSettings, CheckKind, DateField, DetailKey, DraftAudience, Goal, GoalKind, LeadMove, OwnerAnswer, PublishedVersion, RunSubject, SourceKey, StepConfig, StepType,
  TemplateMode, ToSend, ToSendFlag, Trigger, TriggerKind, WaitForEvent, Workflow, WorkflowRun, WorkflowStep,
} from "./workflow-types";
import { addDays, bedsOf, dayString, OUTCOME_LABEL } from "./ops";
import { checkAd } from "./listing";
import { METHOD_LABEL, billsFor, landlordDays, lateRows, remindDays, rentRows } from "./money";
import { quietFor } from "./ops-contact";
import { FAIR_HOUSING } from "../../functions/src/ai";
import { snippetOf } from "./message-library";
import { snippetFor } from "./template-library";
import { LP_BRACKETS, fillBrackets } from "./launch-pack";
import { LINK_FIELD, docChoice, isSignedDoc } from "./auto-docs";
import { choreWeekEvents, cleaningFields, monthlyCleanEvents } from "./cleaning";
import { APP_HOST } from "./hosts";
import { firstName } from "./names";
import { placeholderProblem, placeholdersIn } from "./placeholders";
import { inCampaign, pauseEnds, pauseFor, pauseWhy, statusStop } from "./automation-rules";
import { caseworkerFor as agencyContact, referralContext } from "./referral-context";
import { REFERRAL_SEQUENCES, fillReferral, scriptById, type ReferralSequence } from "./referral-scripts";

export const OWNER_DAY_CAP = 20;
export const WINDOW = { from: "8 AM", to: "9 PM" };
const MAX_LOG = 40;
const MAX_STEPS_PER_TICK = 25;

// ---------- catalogs ----------

export type Audience = "owner" | "member" | "applicant" | "house" | "partner";

export const TRIGGERS: Record<TriggerKind, { label: string; group: string; audience: Audience; hint: string }> = {
  lead_added: { label: "A lead is added", group: "Leads", audience: "owner", hint: "From Facebook, Zillow, Craigslist, HotPads, your website form or a referral." },
  lead_messaged: { label: "A lead is marked Messaged", group: "Leads", audience: "owner", hint: "Your first text, email, call or Facebook message to the owner (it counts in today's owners)." },
  owner_replied: { label: "An owner replies", group: "Leads", audience: "owner", hint: "A text, email or a reply you marked." },
  owner_answered: { label: "An owner answers", group: "Leads", audience: "owner", hint: "Interested, Not now or Not interested." },
  deal_started: { label: "A deal starts", group: "Deals", audience: "owner", hint: "A lead moves into Deals." },
  lease_signed: { label: "A lease is signed", group: "Deals", audience: "owner", hint: "The company lease and room-rental permission." },
  application_in: { label: "An application comes in", group: "Rooms", audience: "applicant", hint: "A new placement, from a caseworker, your website or a walk-in." },
  referral_in: { label: "A caseworker refers someone", group: "Rooms", audience: "partner", hint: "From your website's referral form or the partner portal. Write to them with Their caseworker." },
  applicant_placed: { label: "An applicant is placed", group: "Rooms", audience: "applicant", hint: "They moved in." },
  move_in_soon: { label: "A move-in date is 3 days away", group: "Rooms", audience: "applicant", hint: "From the placement's move-in date." },
  rent_due_soon: { label: "Rent is due soon", group: "Money", audience: "member", hint: "From each member's rent plan. How many days before: Money › Plans (5 unless you change it)." },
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
  agency_called: { label: "You log a call with an agency", group: "Partners", audience: "partner", hint: "On the call screen in Referral partners. Any outcome but Not now, or the one you pick. Once per agency." },
  member_30_days: { label: "A member has been in 30 days", group: "Members", audience: "member", hint: "In good standing: rent isn't late." },
  applicant_approved: { label: "An applicant is approved", group: "Rooms", audience: "applicant", hint: "The placement's decision is Approved." },
  applicant_declined: { label: "An applicant is declined", group: "Rooms", audience: "applicant", hint: "The decision is Declined, by a written rule. A person writes to them." },
  doc_signed: { label: "A document is signed", group: "Documents", audience: "applicant", hint: "Everyone on it has signed. Any document, or the one you choose." },
  doc_declined: { label: "A document is declined", group: "Documents", audience: "applicant", hint: "Someone declined to sign it." },
  doc_unsigned: { label: "A document is unsigned after 3 days", group: "Documents", audience: "applicant", hint: "Sent for signing 3 days ago and not signed yet." },
  house_opened: { label: "A house opens", group: "Houses", audience: "house", hint: "The house launch is marked open." },
  move_out: { label: "A member moves out", group: "Members", audience: "member", hint: "The end date on their rent plan." },
  rent_paid: { label: "Rent is paid", group: "Money", audience: "member", hint: "A payment is recorded, by hand or online." },
  landlord_rent_due: { label: "Rent to a landlord is due soon", group: "Money", audience: "owner", hint: "Each Rent to landlord bill in Money, not paid yet. How many days before: Money › Plans (5 unless you change it)." },
  chores_week: { label: "A new chore week starts", group: "Members", audience: "member", hint: "Each Monday, for every member with a chore on their house's chore chart (the house page, Cleaning)." },
  monthly_clean_soon: { label: "The monthly cleaning is 3 days away", group: "Members", audience: "member", hint: "For every member, 3 days before the house's monthly cleaning list is due, unless it's already done." },
  added_by_hand: { label: "You add contacts", group: "By hand", audience: "partner", hint: "From a list (landlords, caseworkers, members…) or one by one, with Add contacts. What a campaign used to be. Every email ends with your mailing address and how to stop." },
};

/** Triggers that are about a document, so a step can wait for its signature or link to it. */
export const DOC_TRIGGERS: TriggerKind[] = ["doc_signed", "doc_declined", "doc_unsigned"];

export const SOURCE_LABEL: Record<SourceKey, string> = {
  facebook: "Facebook", zillow: "Zillow", craigslist: "Craigslist", hotpads: "HotPads", other_site: "Other listing sites",
  website: "Website form", referral: "Referral", mailer: "Mailer replies", records: "County records", other: "Other",
};

export const ANSWER_LABEL: Record<OwnerAnswer, string> = { interested: "Interested", not_now: "Not now", not_interested: "Not interested" };
const ANSWER_STATUS: Record<OwnerAnswer, LeadStatus> = { interested: "interested", not_now: "call_back", not_interested: "not_interested" };

export const GOAL_LABEL: Record<GoalKind, string> = { replied: "The owner replies", interested: "The lead moves to Interested", opted_out: "They say stop" };
/** A goal as it reads for this plan: for an agency plan, "interested" is the agency saying they'll refer people. */
export const goalLabel = (k: GoalKind, t: Pick<Trigger, "kind">) => (k === "interested" && t.kind === "agency_called" ? "They say they'll refer people" : GOAL_LABEL[k]);

/** How each step looks on the canvas: its kind label, colour and icon. */
export type StepTone = "trig" | "wait" | "send" | "office" | "lead" | "task" | "check" | "end";
export const STEP_INFO: Record<StepType, { kind: string; label: string; tone: StepTone; paths?: [string, string]; hint: string }> = {
  wait: { kind: "Wait", label: "Wait", tone: "wait", hint: "Minutes, hours or days, up to 365." },
  wait_until: { kind: "Wait", label: "Wait until a time", tone: "wait", hint: "A time of day on the weekdays you choose." },
  wait_for: { kind: "Wait for", label: "Wait for a reply", tone: "wait", paths: ["It happened", "Time ran out"], hint: "Two paths: it happened, or time ran out." },
  if_else: { kind: "Check", label: "If / else", tone: "check", paths: ["Yes", "No"], hint: "Two paths, from a check on the person or lead." },
  draft_text: { kind: "Send", label: "Draft a text", tone: "send", hint: "Lands in To send. A person reads it and presses send." },
  draft_email: { kind: "Send", label: "Draft an email", tone: "send", hint: "Lands in To send. A person reads it and presses send." },
  send_text: { kind: "Send", label: "Send a text", tone: "send", hint: "Goes out by itself to people already working with you who agreed to texts, 8 AM to 9 PM. Anyone else gets a draft." },
  send_email: { kind: "Send", label: "Send an email", tone: "send", hint: "Goes out by itself from your own email to people already working with you. Anyone else gets a draft." },
  send_document: { kind: "Send", label: "Send a document to sign", tone: "send", hint: "Emails the private signing link by itself. Add Wait for it to be signed after it." },
  notify: { kind: "Office", label: "Notify the team", tone: "office", hint: "A task on Today for the people you choose." },
  task: { kind: "Task", label: "Create a task", tone: "task", hint: "A task on the record, for a person." },
  update_lead: { kind: "Lead", label: "Update the lead", tone: "lead", hint: "Move it, or put it on standby with a date to check back." },
  end: { kind: "End", label: "End the workflow", tone: "end", hint: "Stops here." },
};
export const ADDABLE: StepType[] = ["wait", "wait_until", "wait_for", "if_else", "send_text", "send_email", "send_document", "draft_text", "draft_email", "notify", "task", "update_lead", "end"];
/** Steps that write to someone. */
export const MESSAGE_STEPS: StepType[] = ["draft_text", "draft_email", "send_text", "send_email"];
export const isMessage = (t: StepType) => MESSAGE_STEPS.includes(t);
export const isTextStep = (t: StepType) => t === "draft_text" || t === "send_text";
const isEmailStep = (t: StepType) => t === "draft_email" || t === "send_email";
const sendsItself = (t: StepType) => t === "send_text" || t === "send_email" || t === "send_document";

export const CHECK_LABEL: Record<CheckKind, string> = { text_ok: "They agreed to texts", has_email: "They have an email address", source: "The lead came from", lead_status: "The lead is", beds_empty: "The house still has empty beds", rent_unpaid: "Their rent is still unpaid", doc_signed: "The document is signed", has_caseworker: "They have a caseworker", portal_joined: "Their caseworker is in the partner portal", update_ok: "They said yes to updates for their caseworker" };
export const DATE_LABEL: Record<DateField, string> = { move_in: "the move-in date", open_date: "the house's open date" };
export const AUDIENCE_LABEL: Record<DraftAudience, string> = { subject: "The person it's about", caseworker: "Their caseworker", partners: "Every caseworker and partner with an email", waitlist: "People who asked about a room (one each)" };
export const MOVE_LABEL: Record<LeadMove, string> = { call_back: "Call back (Not now)", interested: "Interested", not_interested: "Not interested", standby: "Standby, check back later" };
export const WAIT_FOR_LABEL: Record<WaitForEvent, string> = { reply: "They reply", interested: "The lead moves to Interested", signed: "The document is signed" };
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
  { key: "move_in_date", label: "Move-in date with the weekday" },
  { key: "bed", label: "Their room and bed" },
  { key: "room_price", label: "The room's price" },
  { key: "rent_due", label: "Rent due date" },
  { key: "amount", label: "Rent amount" },
  { key: "fee", label: "Their fee and how often" },
  { key: "start_date", label: "Their start date" },
  { key: "tour_time", label: "Their tour time" },
  { key: "caseworker_name", label: "Their caseworker" },
  { key: "member_name", label: "The person referred" },
  { key: "portal_link", label: "Partner portal sign-in link" },
  { key: "doc_title", label: "The document's name" },
  { key: "signing_link", label: "The signing link" },
  { key: "phone", label: "Your phone number" },
  { key: "pay_link", label: "Link to pay rent" },
  { key: "pay_via", label: "How they pay" },
  { key: "application_link", label: "Link to apply" },
  { key: "open_beds", label: "Open beds today" },
  { key: "agency_name", label: "Their agency" },
  { key: "sender_name", label: "Your name" },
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

/** The email that carries a document's signing link. */
export const DOC_EMAIL = "Hi {first_name},\n\n{company} sent you the {doc_title} to read and sign online.\n\nOpen it here: {signing_link}\n\nIt takes a few minutes and works on your phone. Reply here or call us with any questions.\n\n{sign_off}";
/** The reminder for a document that isn't signed yet. */
export const DOC_REMINDER = "Hi {first_name}, a reminder from {company}: the {doc_title} is still waiting for your signature.\n\nOpen it here: {signing_link}\n\nAny questions, just reply.\n\n{sign_off}";

export function newStep(type: StepType, id: string): WorkflowStep {
  const c: Record<StepType, StepConfig> = {
    wait: { amount: 2, unit: "days", weekdaysOnly: true, spread: true },
    wait_until: { time: "09:00", days: [1, 2, 3, 4, 5] },
    wait_for: { event: "reply", timeoutDays: 3 },
    if_else: { check: "text_ok" },
    draft_text: { body: "Hi {{first_name}}, just checking in about {{address}}. Is it still available? {{sign_off}}", ai: true },
    draft_email: { subject: "About {{address}}", body: "Hi {{first_name}},\n\nI wanted to follow up about {{address}}.\n\n{{sign_off}}", ai: true },
    send_text: { body: "Hi {{first_name}}, it's {{company}}. Just checking in. Anything you need from us? {{sign_off}}", ai: true },
    send_email: { subject: "A note from {{company}}", body: "Hi {{first_name}},\n\nJust checking in. Reply here with anything you need.\n\n{{sign_off}}", ai: true },
    send_document: { doc: "lp-11", subject: "{doc_title} to sign", body: DOC_EMAIL },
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

export function describeTrigger(t: Trigger, s?: AppState): string {
  const base = TRIGGERS[t.kind]?.label ?? "Something happens";
  if (DOC_TRIGGERS.includes(t.kind) && t.template) {
    const title = s ? docChoice(s, t.template)?.title : undefined;
    return `${base.replace("A document", `The ${title ?? "chosen document"}`)}`;
  }
  if (t.kind === "lead_added" && t.source) return `${base} from ${SOURCE_LABEL[t.source]}`;
  if (t.kind === "owner_answered" && t.answer) return `An owner answers ${ANSWER_LABEL[t.answer]}`;
  if (t.kind === "agency_called" && t.outcome) return `You log an agency call: ${AGENCY_OUTCOME_LABEL[t.outcome]}`;
  return base;
}

const toWhom = (c: StepConfig) => (c.audience && c.audience !== "subject" ? AUDIENCE_LABEL[c.audience] : "");

/** The title and one-line summary a step shows on the canvas. */
export function describeStep(x: WorkflowStep, s?: AppState): { title: string; summary: string } {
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
    case "send_text": return t(c.ai ? "AI sends a text" : "Send a text", [toWhom(c), "Goes out by itself 8 AM to 9 PM to people already working with you who agreed to texts. New owners get a draft."].filter(Boolean).join(". "));
    case "send_email": return t(c.ai ? "AI sends an email" : "Send an email", [toWhom(c), c.subject ? `“${c.subject}”` : "", "Goes out by itself from your email. New owners get a draft."].filter(Boolean).join(". "));
    case "send_document": {
      const d = s ? docChoice(s, c.doc) : undefined;
      return t(`Send ${d ? `the ${d.title}` : "a document"} to sign`, "Emailed by itself with its private signing link.");
    }
    case "notify": return t("Notify the team", c.message ?? "");
    case "task": return t(c.title || "Create a task", `For the ${c.owner ?? "VA"}, ${(c.dueDays ?? 1) === 0 ? "due that day" : `due in ${unitWord(c.dueDays ?? 1, "days")}`}`);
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
/** Every {field} a message can use: the field list, CoBunk's message fields, and what records fill in. */
const KNOWN_FIELDS = new Set([
  ...TOKENS.map((t) => t.key),
  "sender_name", "house_address", "house_area", "tour_link", "rent_amount", "due_date", "late_fee", "open_date", "chores", "clean_day", "house_lead", "house_lead_phone",
  "cleaning_fee", "caseworker_first", "waitlist", "today", "payee", "company_legal_name", "company_address", "company_email", "company_website", "signer_name", "signer_title",
]);

/** Your company's details a message can use (Settings › Business setup): empty ones would leave a gap. */
const COMPANY_FIELDS: Record<string, string> = {
  phone: "your phone number", application_link: "your link to apply", company_email: "your company email", company_address: "your company address",
  company_website: "your website", signer_name: "the signer's name", signer_title: "the signer's title", company_legal_name: "your legal company name",
};

const listOf = (xs: string[]) => (xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * Placeholders in a step that nothing can fill: a {field} CoBunk doesn't know, or a [Bracket] that
 * isn't one of the Launch Pack's. Those would sit in the message forever, so Publish refuses them.
 */
export function unknownPlaceholders(text: string): string[] {
  return placeholdersIn(text, ["signing_link"]).filter((p) => (p.startsWith("{") ? !KNOWN_FIELDS.has(p.slice(1, -1)) : !LP_BRACKETS[p.slice(1, -1).trim().toLowerCase().replace(/[‘’]/g, "'")]));
}

/**
 * The checks Publish and Resume run. `company`: your company's filled-in details (companyValues),
 * so a message that uses an empty one is caught before it goes live.
 */
export function checkWorkflow(w: Pick<Workflow, "name" | "trigger" | "steps" | "goals">, set?: Pick<AutomationSettings, "neverUse">, company?: Record<string, string>): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  for (const x of flatSteps(w.steps)) {
    const text = [x.config.body, x.config.subject, x.config.message, x.config.title].filter(Boolean).join("\n");
    if (!text) continue;
    const name = describeStep(x).title;
    const odd = unknownPlaceholders(text);
    const fields = odd.filter((p) => p.startsWith("{"));
    const brackets = odd.filter((p) => p.startsWith("["));
    if (fields.length) problems.push(`${name}: ${listOf(fields)} ${fields.length === 1 ? "isn't a field" : "aren't fields"} CoBunk can fill in. Pick a field from the list, or write the words out.`);
    if (brackets.length) warnings.push(`${name}: ${listOf(brackets)} ${brackets.length === 1 ? "is" : "are"} for a person to fill in, so this message always waits in To send for someone to finish it.`);
    if (company) {
      const empty = Object.keys(COMPANY_FIELDS).filter((k) => new RegExp(`\\{\\{?\\s*${k}\\s*\\}?\\}`).test(text) && !company[k]);
      if (empty.length) warnings.push(`${name}: it uses ${listOf(empty.map((k) => COMPANY_FIELDS[k]))}, which isn't filled in yet, so this message waits in To send until you add it in Settings › Business setup.`);
      if (/\{\{?\s*pay_link\s*\}?\}/.test(text) && !company.pay_link) warnings.push(`${name}: your link to pay rent isn't filled in, so members without their own way to pay get a draft to finish.`);
    }
  }
  if (!w.name.trim()) problems.push("Give the workflow a name.");
  if (!TRIGGERS[w.trigger.kind]) problems.push("Choose what starts it.");
  const all = flatSteps(w.steps);
  if (!all.length) problems.push("Add at least one step.");
  let docBefore = DOC_TRIGGERS.includes(w.trigger.kind);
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
    if (isMessage(x.type) && c.audience === "waitlist" && !HOUSE_TRIGGERS.includes(w.trigger.kind)) problems.push(`${name}: people who asked about a room need a house to start the workflow.`);
    if (x.type === "send_document" && !c.doc) problems.push(`${name}: choose the document.`);
    if (x.type === "send_document" && !c.body?.includes(LINK_FIELD)) problems.push(`${name}: keep {signing_link} in the email, so they can open it.`);
    if ((x.type === "if_else" && c.check === "doc_signed" || x.type === "wait_for" && c.event === "signed") && !docBefore) problems.push(`${name}: add Send a document before it, or start the workflow from a document.`);
    if (isMessage(x.type) && (c.body ?? "").includes(LINK_FIELD) && !docBefore) problems.push(`${name}: {signing_link} needs Send a document before it, or a document to start the workflow.`);
    if (x.type === "send_document") docBefore = true;
    if (x.type === "wait_for" && (!c.timeoutDays || c.timeoutDays < 1 || c.timeoutDays > 90)) problems.push(`${name}: wait 1 to 90 days.`);
    if ((isMessage(x.type) || x.type === "send_document") && !c.body?.trim()) problems.push(`${name}: write the message (the AI starts from it).`);
    if ((isEmailStep(x.type) || x.type === "send_document") && !c.subject?.trim()) problems.push(`${name}: add a subject.`);
    if (isTextStep(x.type) && (c.body ?? "").length > 480) problems.push(`${name}: keep a text under 480 characters.`);
    if (x.type === "notify" && !c.message?.trim()) problems.push(`${name}: write what the team should know.`);
    if (x.type === "notify" && (c.message ?? "").length > 500) problems.push(`${name}: keep it under 500 characters.`);
    if (x.type === "task" && !c.title?.trim()) problems.push(`${name}: name the task.`);
    for (const f of draftFlags([c.body, c.subject, c.message, c.title].filter(Boolean).join("\n"), set)) problems.push(`${name}: “${f.text}”. ${f.why}`);
    if (isBranch(x.type) && !(x.yes?.length || x.no?.length)) warnings.push(`${name}: both paths are empty, so it just waits and ends.`);
  }
  const owner = TRIGGERS[w.trigger.kind]?.audience === "owner";
  if (!owner && all.some((x) => x.type === "update_lead")) problems.push("Update the lead only works when a lead starts the workflow.");
  if (owner && !all.some((x) => x.type === "wait" || x.type === "wait_for" || x.type === "wait_until") && all.some((x) => isTextStep(x.type))) warnings.push("A text is drafted the moment it starts. Most owner follow-ups wait a day or two first.");
  if (owner && all.some((x) => sendsItself(x.type))) warnings.push("New owners and cold leads always get a draft that a person sends. Only landlords with a deal or a lease get messages by themselves.");
  if (w.trigger.kind === "applicant_declined" && all.some((x) => sendsItself(x.type))) warnings.push("A decline is best written by a person. Use a draft, so someone reads it before it goes.");
  if (owner && !w.goals.some((g) => g.kind === "replied" && g.on) && !all.some((x) => x.type === "wait_for")) warnings.push("It keeps going after the owner replies. Turn on the goal \"The owner replies\" or add a Wait for a reply.");
  return { problems: [...new Set(problems)], warnings };
}

const HOUSE_TRIGGERS: TriggerKind[] = ["room_opens", "bed_empty", "house_opening_soon", "house_opened"];
const dateOk = (k: TriggerKind, d: DateField) => (d === "move_in" ? ["move_in_set", "move_in_soon", "application_in", "applicant_placed", "applicant_approved", "doc_signed"].includes(k) : HOUSE_TRIGGERS.includes(k));

// ---------- who a run is about ----------

export type Facts = { person?: Person; lead?: Lead; house?: House; agency?: Agency; first: string; name: string; address: string };

/** How a logged agency call went, as the call screen says it. */
export const AGENCY_OUTCOME_LABEL: Record<AgencyOutcome, string> = { partner: "They’ll refer people", meeting: "Meeting booked", talked: "Talked, send info", call_back: "Call back", voicemail: "Left voicemail" };

export function factsFor(s: AppState, sub: RunSubject): Facts {
  const lead = sub.leadId ? s.leads.find((l) => l.id === sub.leadId) : undefined;
  const person = s.people.find((p) => p.id === (sub.personId ?? lead?.personId));
  const house = s.houses.find((h) => h.id === (sub.houseId ?? lead?.houseId));
  const name = person && !/^Owner of |^Unknown number/.test(person.name) ? person.name : "there";
  const agency = sub.agencyId ? s.agencies.find((a) => a.id === sub.agencyId) : undefined;
  return { person, lead, house, ...(agency ? { agency } : {}), name, first: name === "there" ? name : firstName(name), address: house?.address ?? "the house" };
}

/** Fills `{{token}}` (workflow fields) and `{merge_field}` (CoBunk's messages). What it can't fill stays as it is, and Send waits until a person fills it in. */
export function fill(text: string, s: AppState, f: Facts, extra: Record<string, string> = {}): string {
  const set = automationSettings(s);
  // The company profile (Settings › Business setup), which also reads the older Content details.
  const details = companyValues(s);
  const v: Record<string, string> = {
    first_name: f.first, owner_name: f.name, address: f.address, company: s.org.name, sign_off: set.signOff, move_in: "", rent_due: "", amount: "",
    sender_name: s.org.ownerName || set.signOff, open_beds: String(openBedCount(s)), late_fee: `$${s.settings.money.lateFee.toLocaleString("en-US")}`,
    ...(f.house ? { house_address: f.house.address, house_area: f.house.city || s.org.city } : {}),
    agency_name: f.agency?.name ?? f.person?.company ?? "their agency",
    ...details,
    // The house's own two-minute tour video (house plan) before the company's video tour link.
    ...(f.house?.plan?.tour?.url ? { tour_link: f.house.plan.tour.url } : {}),
    ...extra,
  };
  // How they pay: the member's own way when it's set, otherwise your rent link.
  if (!v.pay_via && v.pay_link) v.pay_via = v.pay_link;
  const has = (k: string) => k in v && v[k] !== "";
  // Launch Pack messages use [First Name]-style placeholders; the ones CoBunk knows fill in too.
  return fillBrackets(text, v)
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k: string) => (has(k) ? v[k] : m))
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

export const AUTO_MODE_LABEL: Record<AutoMode, { label: string; hint: string }> = {
  on: { label: "All on", hint: "Send steps and the AI's routine answers go by themselves." },
  drafts: { label: "Drafts only", hint: "Nothing goes by itself. Every message waits in To send for a person." },
  no_texts: { label: "No auto texts", hint: "Emails go by themselves. Texts wait in To send for a person." },
  off: { label: "Off", hint: "Automations skip them: no messages and no drafts. Your team writes to them by hand." },
};

/** Why this person's switch keeps a message on this channel from going by itself, or null. */
export function autoBlock(p: Person, channel: "text" | "email"): string | null {
  const first = p.name.split(" ")[0];
  switch (p.autoMode ?? "on") {
    case "off": return `Automations are off for ${first}, so a person sends this one.`;
    case "drafts": return `${first} is set to drafts only, so a person sends this one.`;
    case "no_texts": return channel === "text" ? `Automatic texts are off for ${first}, so a person sends this one.` : null;
    default: return null;
  }
}

/** How long a message a person sent keeps an automation from sending the same one. */
export const MANUAL_GUARD_DAYS = 14;

/**
 * A message a person sent this person by hand, recently, that's the same as this one: the same
 * template, or for an email the same subject. An automation skips sending it again.
 */
export function sentByHand(s: AppState, personId: string, channel: "text" | "email", now: string, m: { template?: string; subject?: string }): { at: string } | undefined {
  const since = new Date(new Date(now).getTime() - MANUAL_GUARD_DAYS * 86_400_000).toISOString();
  const subj = (x?: string) => (x ?? "").trim().toLowerCase().replace(/^(re|fwd?):\s*/i, "");
  const msg = s.messages.find((x) => x.personId === personId && x.dir === "out" && x.at >= since && x.channel === channel && !x.body.startsWith("[AI]") && !x.toSendId
    && ((!!m.template && x.template === m.template) || (channel === "email" && !!m.subject && !!x.subject && subj(x.subject) === subj(m.subject))));
  if (msg) return msg;
  // A draft from To send that a person sent counts too.
  const t = m.template ? s.toSend.find((x) => x.personId === personId && x.channel === channel && x.status === "sent" && !x.auto && !x.replyTo && x.template === m.template && (x.doneAt ?? x.createdAt) >= since) : undefined;
  return t ? { at: t.doneAt ?? t.createdAt } : undefined;
}

/**
 * The same message going to them from a different workflow (or an earlier run) in the last 14 days:
 * sent, or queued to go. The same template, or for an email the same subject. Skipped, so no one
 * gets it twice.
 */
export function sentByOther(s: AppState, personId: string, channel: "text" | "email", now: string, runId: string, m: { template?: string; subject?: string }): { at: string; workflowId?: string } | undefined {
  const since = new Date(new Date(now).getTime() - MANUAL_GUARD_DAYS * 86_400_000).toISOString();
  const subj = (x?: string) => (x ?? "").trim().toLowerCase().replace(/^(re|fwd?):\s*/i, "");
  const t = s.toSend.find((x) => x.personId === personId && x.channel === channel && x.runId !== runId && !x.replyTo
    && (x.status === "sent" || x.status === "queued") && (x.doneAt ?? x.createdAt) >= since
    && ((!!m.template && x.template === m.template) || (channel === "email" && !!m.subject && !!x.subject && subj(x.subject) === subj(m.subject))));
  return t ? { at: t.doneAt ?? t.createdAt, workflowId: t.workflowId } : undefined;
}

/** Whether automations may send this template by themselves (Message center › Templates). */
export function templateMode(s: AppState, key: string | undefined): TemplateMode {
  return (key && automationSettings(s).templates?.[key]) || "auto";
}

export const TEMPLATE_MODE_LABEL: Record<TemplateMode, { label: string; hint: string }> = {
  auto: { label: "Automations send it", hint: "Goes by itself to people already working with you. New people still get a draft." },
  draft: { label: "Always a draft", hint: "Automations write it, and a person reads it and presses Send." },
  manual: { label: "By hand only", hint: "Automations skip it. Your team sends it from the Message center." },
};

/** Why automations can't send this template by themselves, or null. "skip" means they leave it out. */
export function templateBlock(s: AppState, key: string | undefined): { skip: boolean; why: string } | null {
  const mode = templateMode(s, key);
  if (mode === "auto") return null;
  const title = snippetFor(s, key)?.title ?? "This message";
  return mode === "manual" ? { skip: true, why: `"${title}" is set to by hand only` } : { skip: false, why: `"${title}" is set to always be a draft, so a person sends it.` };
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * Already working with the company, so a "send" step's message goes out by itself: an applicant
 * with an open application, a member (or one who moved out in the last 30 days), a caseworker who
 * has referred someone, or a landlord with a deal or a company lease. New owners and cold leads aren't.
 */
export function inProcess(s: AppState, p: Person, now: string): boolean {
  const recent = addDays(dayString(new Date(now)), -30);
  if (s.accounts.some((a) => a.personId === p.id && (!a.endOn || a.endOn >= recent))) return true;
  if (s.placements.some((x) => x.personId === p.id && (x.status === "active" || x.status === "moved_in"))) return true;
  if (p.roles.includes("caseworker") && s.placements.some((x) => x.caseworkerId === p.id)) return true;
  if (s.deals.some((d) => d.ownerId === p.id)) return true;
  return s.houses.some((h) => h.ownerId === p.id && (!!h.lease || h.status === "open" || h.status === "full"));
}

/** The application a run is about: its own, or the person's newest. */
function placementOf(s: AppState, sub: RunSubject) {
  if (sub.placementId) return s.placements.find((p) => p.id === sub.placementId);
  return s.placements.filter((p) => p.personId === sub.personId && p.status !== "withdrawn").sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
}

/** The caseworker who referred the person a run is about. */
export function caseworkerFor(s: AppState, sub: RunSubject): Person | undefined {
  const id = placementOf(s, sub)?.caseworkerId;
  return id ? s.people.find((p) => p.id === id) : undefined;
}

/** The rent plan a run is about: its own, or the person's current one. */
function accountOf(s: AppState, sub: RunSubject) {
  if (sub.accountId) return s.accounts.find((a) => a.id === sub.accountId);
  return s.accounts.filter((a) => a.personId === sub.personId).sort((a, b) => (!a.endOn === !b.endOn ? (a.startOn < b.startOn ? 1 : -1) : a.endOn ? 1 : -1))[0];
}

/** The document a run sent (Send a document), or the one that started it. */
export function runDocId(s: AppState, run: Pick<WorkflowRun, "id" | "subject">): string | undefined {
  return s.toSend.filter((t) => t.runId === run.id && t.doc && t.docId).map((t) => t.docId).pop() ?? run.subject.docId;
}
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
    case "referral_in":
      for (const p of s.placements) if (p.caseworkerId && p.source === "referral") out.push({ key: `ref:${p.id}`, at: p.createdAt, subject: { placementId: p.id, personId: p.personId, houseId: p.houseId }, label: pname(p.personId) });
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
    case "rent_due_soon": {
      const ahead = remindDays(s);
      for (const r of rentRows(s, today, addDays(today, ahead), today)) {
        if (!r.account?.personId || r.paid >= r.amount) continue;
        out.push({ key: `due:${r.key}`, at: morning(addDays(r.due, -ahead)), subject: { accountId: r.account.id, personId: r.account.personId, houseId: r.house.id, bedId: r.account.bedId }, label: `${r.person?.name ?? "Member"} · ${r.house.address}` });
      }
      break;
    }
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
    case "landlord_rent_due": {
      // This month's and next month's rent to each landlord, not paid yet and not past its due date.
      const ahead = landlordDays(s);
      const ym = today.slice(0, 7);
      for (const m of [ym, addDays(ym + "-28", 7).slice(0, 7)]) {
        for (const b of billsFor(s, m)) {
          if (b.bill.kind !== "rent" || b.paidOn || b.due < today) continue;
          out.push({ key: `llrent:${b.bill.id}:${m}`, at: morning(addDays(b.due, -ahead)), subject: { billId: b.bill.id, month: m, houseId: b.house?.id, personId: b.house?.ownerId }, label: `${b.bill.payee}${b.house ? ` · ${b.house.address}` : ""}` });
        }
      }
      break;
    }
    case "chores_week":
      out.push(...choreWeekEvents(s, today));
      break;
    case "monthly_clean_soon":
      out.push(...monthlyCleanEvents(s, today));
      break;
    case "added_by_hand":
      // Nothing starts it by itself: Add contacts starts each run (startByHand).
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
    case "agency_called": {
      // One run per agency: the first logged call that matches starts it.
      const seen = new Set<string>();
      for (const a of [...s.activities].sort((x, y) => x.at.localeCompare(y.at))) {
        if (a.kind !== "call" || !a.agencyId || !a.outcome || a.outcome === "not_now" || seen.has(a.agencyId)) continue;
        if (t.outcome && a.outcome !== t.outcome) continue;
        const ag = s.agencies.find((x) => x.id === a.agencyId);
        if (!ag) continue;
        seen.add(ag.id);
        const cw = agencyContact(s, ag);
        out.push({ key: `agency:${ag.id}`, at: a.at, subject: { agencyId: ag.id, ...(cw ? { personId: cw.id } : {}) }, label: ag.name });
      }
      break;
    }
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
    case "applicant_approved":
    case "applicant_declined": {
      const want = t.kind === "applicant_approved" ? "approved" : "declined";
      for (const p of s.placements) if (p.decision === want) out.push({ key: `${want}:${p.id}`, at: p.savedAt, subject: { placementId: p.id, personId: p.personId, houseId: p.houseId, bedId: p.bedId }, label: pname(p.personId) });
      break;
    }
    case "doc_signed":
    case "doc_declined":
    case "doc_unsigned":
      for (const d of s.docs) {
        if (t.template && d.template !== t.template && d.esign?.sourceId !== t.template) continue;
        const sub: RunSubject = { docId: d.id, personId: d.personId, houseId: d.houseId, dealId: d.dealId, placementId: d.placementId };
        const label = `${d.title}${d.personId ? ` · ${pname(d.personId)}` : ""}`;
        if (t.kind === "doc_signed" && isSignedDoc(d)) out.push({ key: `docsigned:${d.id}`, at: signedAt(d), subject: sub, label });
        if (t.kind === "doc_declined" && d.status === "declined") out.push({ key: `docdeclined:${d.id}`, at: d.esign?.signers.map((x) => x.declinedAt).filter(Boolean).sort().pop() ?? (d.sentOn ? morning(d.sentOn) : d.createdAt), subject: sub, label });
        // Documents an automation sent (wfd-...) have their own reminders in that automation.
        if (t.kind === "doc_unsigned" && !d.id.startsWith("wfd-") && (d.status === "sent" || d.status === "opened") && isDay(d.sentOn) && !d.esign?.voidedAt) out.push({ key: `unsigned:${d.id}`, at: morning(addDays(d.sentOn, 3)), subject: sub, label });
      }
      break;
    case "house_opened":
      for (const l of s.launches) if (l.status === "open" && l.openedAt) out.push({ key: `opened:${l.id}`, at: l.openedAt, subject: { houseId: l.houseId, personId: s.houses.find((h) => h.id === l.houseId)?.managerId }, label: addr(l.houseId) });
      break;
    case "move_out":
      for (const a of s.accounts) if (a.personId && isDay(a.endOn) && a.endOn <= today) out.push({ key: `out:${a.id}:${a.endOn}`, at: morning(a.endOn), subject: { accountId: a.id, personId: a.personId, houseId: a.houseId, bedId: a.bedId }, label: `${pname(a.personId)} · ${addr(a.houseId)}` });
      break;
    case "rent_paid":
      for (const p of s.payments) {
        const a = p.accountId ? s.accounts.find((x) => x.id === p.accountId) : undefined;
        const personId = p.personId ?? a?.personId;
        if (personId) out.push({ key: `paid:${p.id}`, at: p.createdAt, subject: { accountId: a?.id, personId, houseId: p.houseId, bedId: a?.bedId }, label: `${pname(personId)} · $${p.amount.toLocaleString("en-US")}` });
      }
      break;
    case "house_opening_soon":
      for (const l of s.launches) {
        const day = l.fields.openDate;
        if (l.status === "active" && isDay(day) && day >= today) out.push({ key: `opening:${l.id}:${day}`, at: morning(addDays(day, -14)), subject: { houseId: l.houseId, personId: s.houses.find((h) => h.id === l.houseId)?.managerId }, label: addr(l.houseId) });
      }
      break;
  }
  return out;
}

/** When everyone had signed: the document's own time, or the last signer's. */
function signedAt(d: Doc): string {
  return d.teamSignedAt ?? d.signedAt ?? d.esign?.signers.map((x) => x.signedAt).filter(Boolean).sort().pop() ?? (d.signedOn ? morning(d.signedOn) : d.createdAt);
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

function happened(s: AppState, ev: WaitForEvent, f: Facts, since: string, run: Pick<WorkflowRun, "id" | "subject">): boolean {
  if (ev === "reply") return replied(s, f.person?.id, since);
  if (ev === "signed") {
    const id = runDocId(s, run);
    const d = id ? s.docs.find((x) => x.id === id) : undefined;
    return !!d && isSignedDoc(d);
  }
  return f.lead?.status === "interested" || f.lead?.status === "deal";
}

/** Whether a workflow texts anyone: texting STOP only stops the ones that do. */
const texts = (ver: Pick<PublishedVersion, "steps">) => flatSteps(ver.steps).some((x) => isTextStep(x.type));

function goalHit(s: AppState, run: WorkflowRun, goals: Goal[], f: Facts, at?: WorkflowStep, sendsTexts = true): string | null {
  const on = (k: GoalKind) => k === "opted_out" || goals.some((g) => g.kind === k && g.on);
  const waitingFor = run.status === "waiting" && at?.type === "wait_for" ? at.config.event : undefined;
  if (f.person?.unsubscribed) return "They asked you to stop contacting them.";
  if (on("opted_out") && sendsTexts && f.person?.textOptOut) return "They texted STOP.";
  if (on("replied") && waitingFor !== "reply" && replied(s, f.person?.id, run.startedAt)) return "They replied. Goal reached.";
  if (on("interested") && waitingFor !== "interested" && (f.lead?.status === "interested" || f.lead?.status === "deal") && f.lead && run.subject.leadId) return "The lead moved to Interested. Goal reached.";
  if (on("interested") && f.agency?.call === "partner") return `${f.agency.name} said they'll refer people. Goal reached.`;
  return null;
}

function check(s: AppState, c: StepConfig, f: Facts, run: Pick<WorkflowRun, "id" | "subject">, now: string): boolean {
  const sub = run.subject;
  switch (c.check ?? "text_ok") {
    case "doc_signed": {
      if (c.doc) return s.docs.some((d) => d.personId === f.person?.id && (d.template === c.doc || d.esign?.sourceId === c.doc) && isSignedDoc(d));
      const id = runDocId(s, run);
      const d = id ? s.docs.find((x) => x.id === id) : undefined;
      return !!d && isSignedDoc(d);
    }
    case "has_caseworker": return !!caseworkerFor(s, sub);
    case "portal_joined": return !!caseworkerFor(s, sub)?.portalSince;
    // The person's written OK to share their progress with their caseworker (joining.ts released).
    case "update_ok": { const pl = placementOf(s, sub); return !!pl?.caseworkerId && !!pl.release; }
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

export function extraFields(s: AppState, sub: RunSubject, now: string): Record<string, string> {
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
  const pl = placementOf(s, sub);
  if (isDay(pl?.fields.moveIn)) out.move_in = new Date(`${pl.fields.moveIn}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric" });
  // Their own bed: from the application, or the bed they're in.
  const myBed = house?.rooms.flatMap((r) => r.beds.map((b) => ({ r, b }))).find(({ b }) => b.id === (pl?.bedId ?? sub.bedId) || (!!sub.personId && b.memberId === sub.personId));
  if (myBed) {
    out.bed = `${myBed.r.name} · ${myBed.b.label}`;
    if (myBed.b.price) out.room_price = `$${myBed.b.price.toLocaleString("en-US")}`;
  }
  const person = s.people.find((p) => p.id === sub.personId);
  if (person) out.member_name = person.name;
  const cw = caseworkerFor(s, sub);
  if (cw) { out.caseworker_name = cw.name; out.caseworker_first = cw.name.split(" ")[0]; }
  out.portal_link = `https://${APP_HOST}/signin`;
  const doc = sub.docId ? s.docs.find((d) => d.id === sub.docId) : undefined;
  if (doc) out.doc_title = doc.title;
  out.today = longDay(dayString(new Date(now)));
  const acc = accountOf(s, sub);
  if (acc) {
    out.amount = `$${acc.amount.toLocaleString("en-US")}`;
    out.fee = `$${acc.amount.toLocaleString("en-US")} ${acc.plan === "monthly" ? "a month" : acc.plan === "weekly" ? "a week" : "every two weeks"}`;
    if (isDay(acc.startOn)) out.start_date = longDay(acc.startOn, false);
    const today = dayString(new Date(now));
    const row = rentRows(s, addDays(today, -30), addDays(today, 10), today).find((r) => r.account?.id === acc.id && r.paid < r.amount);
    if (row) out.rent_due = new Date(`${row.due}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    const late = lateRows(s, today).find((r) => r.account?.id === acc.id);
    const r = row ?? late;
    out.rent_amount = `$${(r ? r.amount - r.paid : acc.amount).toLocaleString("en-US")}`;
    if (r) out.due_date = longDay(r.due);
    if (acc.payBy) out.pay_via = METHOD_LABEL[acc.payBy];
  }
  // Rent to a landlord: the bill and month the run is about.
  const bill = sub.billId ? s.bills.find((b) => b.id === sub.billId) : undefined;
  if (bill && sub.month) {
    const due = billsFor(s, sub.month).find((b) => b.bill.id === bill.id)?.due;
    out.rent_amount = `$${Math.round(bill.amount).toLocaleString("en-US")}${bill.estimated ? " (about)" : ""}`;
    out.payee = bill.payee;
    if (due) out.due_date = out.rent_due = longDay(due);
  }
  if (sub.houseId) {
    const names = waitlistFor(s, sub.houseId).map((p) => p.name);
    out.waitlist = names.length ? names.join(", ") : "no one yet";
  }
  Object.assign(out, cleaningFields(s, sub, now));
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
  if (!fields.doc_title) {
    const rd = runDocId(s, run);
    const title = s.docs.find((d) => d.id === rd)?.title ?? docChoice(s, s.toSend.find((t) => t.runId === run.id && t.doc)?.doc)?.title;
    if (title) fields.doc_title = title;
  }
  const name = describeStep(x, s).title;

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
      if (happened(s, ev, f, run.since ?? run.startedAt, run)) return { s, run: path(log(run, now, `${WAIT_FOR_LABEL[ev]}: it happened.`, x.id), "yes"), stop: false };
      if (run.until && run.until <= now) return { s, run: path(log(run, now, "Time ran out.", x.id), "no"), stop: false };
      return { s, run, stop: true };
    }
    case "if_else": {
      const yes = check(s, c, f, run, now);
      return { s, run: path(log(run, now, `${name}: ${yes ? "yes" : "no"}.`, x.id), yes ? "yes" : "no"), stop: false };
    }
    case "draft_text":
    case "draft_email":
    case "send_text":
    case "send_email": {
      const audience = c.audience ?? "subject";
      const many = audience !== "subject" && audience !== "caseworker";
      const cw = audience === "caseworker" ? caseworkerFor(s, run.subject) : undefined;
      const people = audience === "partners" ? partnersFor(s) : audience === "waitlist" ? waitlistFor(s, run.subject.houseId) : audience === "caseworker" ? (cw ? [cw] : []) : f.person ? [f.person] : [];
      const send = x.type === "send_text" || x.type === "send_email";
      if (!people.length) return { s, run: after(log(run, now, `${name}: no one to write to. Skipped.`, x.id)), stop: false };
      const set = automationSettings(s);
      // A plan you add contacts to is a list send: every email ends with your mailing address and how to stop.
      const list = ver.trigger.kind === "added_by_hand";
      const plan: { p: Person; channel: "text" | "email"; id: string }[] = [];
      const skipped: string[] = [];
      for (const p of people) {
        const canText = !!p.textOk && !!p.phone && !p.textOptOut && !p.unsubscribed;
        const canEmail = !!p.email && !p.unsubscribed;
        const channel: "text" | "email" | null = isTextStep(x.type) ? (canText ? "text" : canEmail ? "email" : null) : canEmail ? "email" : null;
        if (!channel) { skipped.push(p.textOptOut && isTextStep(x.type) ? `${p.name} texted STOP and has no email` : isTextStep(x.type) ? `${p.name} has no number that agreed to texts and no email` : `${p.name} has no email`); continue; }
        if (p.autoMode === "off") { skipped.push(`automations are off for ${p.name}`); continue; }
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
      const linkDoc = (c.body ?? "").includes(LINK_FIELD) ? runDocId(s, run) : undefined;
      for (const d of todo) {
        if (d.channel !== "text") continue;
        const q = quiet(d.p, f.house);
        if (q) return { s, run: log({ ...run, status: "held", nextAt: q, why: `Outside 8 AM to 9 PM in their time zone. Can go at ${new Date(q).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.` }, now, "Held: outside their sending window.", x.id), stop: true };
      }
      if (!todo.length) return { s, run: after(run), stop: false };
      const items: ToSend[] = todo.flatMap(({ p, channel, id }): ToSend[] => {
        const pf: Facts = many || cw ? { ...f, person: p, name: p.name, first: firstName(p.name) } : f;
        // A referral plan's words use the playbook's [Agency Name]-style slots: fill those from the agency first.
        const ref = (t: string) => (f.agency ? fillReferral(t, referralContext(s, f.agency, p)) : t);
        const body = fill(ref(c.body ?? ""), s, pf, fields) + (list && channel === "email" ? listFooter(s) : "");
        const subject = channel === "email" ? fill(ref(c.subject || `About ${f.address}`), s, pf, fields) : undefined;
        const hand = sentByHand(s, p.id, channel, now, { template: c.snippet, subject });
        if (hand) { skipped.push(`${p.name} already got it from your team on ${shortDay(hand.at)}`); return []; }
        const other = sentByOther(s, p.id, channel, now, run.id, { template: c.snippet, subject });
        if (other) { skipped.push(`${p.name} already got it${other.workflowId && other.workflowId !== wf.id ? ` from “${s.workflows.find((w) => w.id === other.workflowId)?.name ?? "another workflow"}”` : ""} on ${shortDay(other.at)}`); return []; }
        const campaign = send ? inCampaign(s, p.id) : undefined;
        const tb = templateBlock(s, c.snippet);
        if (tb?.skip) { skipped.push(`${tb.why}, so your team sends it to ${p.name}`); return []; }
        const flags = draftFlags(`${subject ?? ""}\n${body}`, set);
        const missing = placeholderProblem(`${subject ?? ""}\n${body}`, ["signing_link"]);
        // Why a "send" step left this one for a person.
        const why = !send ? undefined
          : list && channel === "email" && !s.settings.outreach.mailingAddress.trim() ? "Add your mailing address in Automations & AI › Rules & voice first: every email to a list needs it."
          : !inProcess(s, p, now) ? `${p.name} is new to you, so a person sends this one.`
          : autoBlock(p, channel) ? autoBlock(p, channel)!
          : campaign ? `${p.name.split(" ")[0]} is in the campaign “${campaign}”, so a person sends this one.`
          : tb ? tb.why
          : flags.length ? "The fair housing check flagged a word, so a person looks first."
          : missing ? missing
          : body.includes(LINK_FIELD) && !linkDoc ? "There's no document to link to."
          : undefined;
        const auto = send && !why;
        return [{
          id, orgId: s.org.id, runId: run.id, workflowId: wf.id, personId: p.id, ...(!many && !cw && f.lead ? { leadId: f.lead.id } : {}), houseId: f.house?.id,
          ...(run.subject.dealId ? { dealId: run.subject.dealId } : {}), ...(run.subject.placementId ? { placementId: run.subject.placementId } : {}),
          channel, ...(subject ? { subject } : {}), body, ...(c.ai && set.aiDrafts ? { ai: true } : {}),
          ...(isTextStep(x.type) && channel === "email" ? { instead: true } : {}),
          ...(linkDoc && body.includes(LINK_FIELD) ? { docId: linkDoc } : {}),
          ...(auto ? { auto: true } : {}), ...(why ? { note: why } : {}), ...(c.snippet ? { template: c.snippet } : {}),
          flags, status: auto ? "queued" : "waiting", createdAt: now,
        }];
      });
      if (!items.length) return { s, run: after(log(run, now, `${name}: skipped. ${skipped.join("; ")}.`, x.id)), stop: false };
      const state = { ...s, toSend: [...items, ...s.toSend] };
      const goes = items.filter((t) => t.auto);
      const waits = items.filter((t) => !t.auto);
      const names = (list: ToSend[]) => list.map((t) => s.people.find((p) => p.id === t.personId)?.name ?? "someone").join(", ");
      const kind = (list: ToSend[]) => (list.every((t) => t.channel === "text") ? "Text" : list.every((t) => t.channel === "email") ? "Email" : "Message");
      const parts = [
        goes.length ? `${kind(goes)}${goes.length > 1 ? "s" : ""} to ${names(goes)} ${goes.length > 1 ? "go" : "goes"} out by itself${goes.some((t) => t.channel === "text") ? " (8 AM to 9 PM their time)" : ""}.` : "",
        waits.length ? `${waits.length === 1 ? `${kind(waits)} drafted for ${names(waits)}` : `${waits.length} drafts written (${names(waits)})`}. Waiting in To send for a person to send ${waits.length === 1 ? "it" : "each one"}.${send && waits[0]?.note ? ` ${waits[0].note}` : ""}` : "",
        skipped.length ? `Skipped: ${skipped.join("; ")}.` : "",
      ].filter(Boolean).join(" ");
      return { s: state, run: after(log({ ...run, why: undefined }, now, parts, x.id)), stop: false };
    }
    case "send_document": {
      const id = `${run.id}~${x.id}`;
      if (s.toSend.some((t) => t.id === id)) return { s, run: after(run), stop: false };
      const p = f.person;
      const choice = docChoice(s, c.doc);
      const title = choice?.title ?? "document";
      const leave = (why: string): Step => {
        const tid = `wft-${id}`;
        const task: Task = {
          id: tid, orgId: s.org.id, title: `Send the ${title} to ${p?.name ?? "them"} for signing (Documents). ${why}`.slice(0, 500), owner: "VA", done: false,
          due: dayString(new Date(now)), ...(f.house ? { houseId: f.house.id } : {}), ...(p ? { personId: p.id } : {}),
          ...(run.subject.dealId ? { dealId: run.subject.dealId } : {}), ...(run.subject.placementId ? { placementId: run.subject.placementId } : {}),
          fromWorkflow: `Automation · ${wf.name}`, createdAt: now,
        };
        const next = s.tasks.some((t) => t.id === tid) ? s : { ...s, tasks: [...s.tasks, task] };
        return { s: next, run: after(log(run, now, `${name}: left for a person (a task on Today). ${why}`, x.id)), stop: false };
      };
      if (!choice) return leave("The document for this step isn't in Documents.");
      if (!p) return leave("No one to send it to.");
      if (choice.pdf) return leave("It's an uploaded PDF, so a person sends it.");
      if (choice.roles.includes("witness")) return leave("It needs a witness.");
      if (!p.email || p.unsubscribed) return leave(`${p.name} has no email address.`);
      if (p.autoMode === "off") return { s, run: after(log(run, now, `${name}: skipped. Automations are off for ${p.name}.`, x.id)), stop: false };
      const docFields = { ...fields, doc_title: choice.title };
      const subject = fill(c.subject || "{doc_title} to sign", s, f, docFields);
      const body = fill(c.body || DOC_EMAIL, s, f, docFields);
      const flags = draftFlags(`${subject}\n${body}`, set0(s));
      if (flags.length) return leave(`The fair housing check flagged “${flags[0].text}” in the email.`);
      // A new person, or someone set to drafts only: the document waits in To send, ready to send.
      const why = !inProcess(s, p, now) ? `${p.name} is new to you, so a person sends it.` : autoBlock(p, "email");
      const item: ToSend = {
        id, orgId: s.org.id, runId: run.id, workflowId: wf.id, personId: p.id, houseId: f.house?.id, channel: "email", subject, body,
        ...(run.subject.dealId ? { dealId: run.subject.dealId } : {}), ...(run.subject.placementId ? { placementId: run.subject.placementId } : {}),
        doc: c.doc, docId: `wfd-${id}`, ...(why ? { note: why } : { auto: true }), flags: [], status: why ? "waiting" : "queued", createdAt: now,
      };
      return { s: { ...s, toSend: [item, ...s.toSend] }, run: after(log(run, now, why ? `The ${choice.title} for ${p.name} is waiting in To send. ${why}` : `The ${choice.title} goes to ${p.name} to sign, by email from your company's address.`, x.id)), stop: false };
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
          ...(f.agency ? { agencyId: f.agency.id, cal: "care" as const } : {}),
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

const set0 = (s: AppState) => automationSettings(s);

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
    const facts = factsFor(state, r.subject);
    const goal = goalHit(state, r, ver.goals, facts, x, texts(ver)) ?? statusStop(state, r);
    if (goal) { r = { ...log(r, now, goal), status: "exited", why: goal, stepId: undefined, nextAt: undefined, resume: undefined, endedAt: now }; break; }
    // Your own call or message pauses it (automation-rules.ts), from wherever it was.
    const contact = pauseFor(state, r, facts.person?.id, now);
    if (contact && !(r.status === "paused" && r.pausedBy === "person")) {
      const was = r.status === "paused" ? r.resume : { status: r.status, ...(r.nextAt ? { nextAt: r.nextAt } : {}) };
      const why = pauseWhy(contact);
      r = log({ ...r, status: "paused", pausedBy: "rule", pausedFor: contact.at, nextAt: pauseEnds(contact), why, resume: was }, now, `Paused: ${why}`);
      break;
    }
    if (r.status === "paused") {
      if (!r.nextAt || r.nextAt > now) break;
      const back = r.resume ?? { status: "active" as const };
      r = log({ ...r, status: back.status, nextAt: back.nextAt, resume: undefined, pausedBy: undefined, why: undefined }, now, back.nextAt && back.nextAt > now ? `Picked up again. Next step ${new Date(back.nextAt).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.` : "Picked up again where it was.");
      if (back.nextAt && back.nextAt > now) break;
    }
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

/**
 * Starts a plan whose trigger is "You add contacts" for each of them: once each, ever, like a campaign.
 * Skips anyone already in it, gone from your contacts, or who asked not to be contacted.
 */
export function startByHand(s: AppState, workflowId: string, personIds: string[], now: string): { state: AppState; added: number; skipped: number } {
  const wf = s.workflows.find((w) => w.id === workflowId);
  if (!wf?.published || wf.published.trigger.kind !== "added_by_hand") return { state: s, added: 0, skipped: personIds.length };
  const have = new Set(s.workflowRuns.map((r) => r.id));
  const runs: WorkflowRun[] = [];
  let skipped = 0;
  for (const id of new Set(personIds)) {
    const p = s.people.find((x) => x.id === id);
    const key = `hand:${id}`;
    if (!p || p.unsubscribed || have.has(runId(wf.id, key))) { skipped++; continue; }
    // Their house (one they own, or the one they live in) fills {address}, like a campaign's {street}.
    const house = s.houses.find((h) => h.ownerId === id) ?? s.houses.find((h) => h.rooms.some((r) => r.beds.some((x) => x.memberId === id)));
    runs.push(startRun(s, wf, { key, at: now, subject: { personId: id, ...(house ? { houseId: house.id } : {}), ...(p.agencyId ? { agencyId: p.agencyId } : {}) }, label: p.name }, now));
  }
  return { state: runs.length ? { ...s, workflowRuns: [...runs, ...s.workflowRuns] } : s, added: runs.length, skipped };
}

/** Starts a published plan for one agency (the call screen's Start), its caseworker as the contact. Once per agency. */
export function startForAgency(s: AppState, workflowId: string, agencyId: string, now: string): { state: AppState; started: boolean; why?: string } {
  const wf = s.workflows.find((w) => w.id === workflowId);
  const ag = s.agencies.find((a) => a.id === agencyId);
  if (!wf?.published || !ag) return { state: s, started: false, why: "That plan isn't live." };
  const key = `agency:${ag.id}`;
  if (s.workflowRuns.some((r) => r.id === runId(wf.id, key))) return { state: s, started: false, why: `${ag.name} is already in it.` };
  const cw = agencyContact(s, ag);
  const run = startRun(s, wf, { key, at: now, subject: { agencyId: ag.id, ...(cw ? { personId: cw.id } : {}) }, label: ag.name }, now);
  return { state: { ...s, workflowRuns: [run, ...s.workflowRuns] }, started: true };
}

/** Open beds at open houses today, for {open_beds}. */
export function openBedCount(s: AppState): number {
  return s.houses.filter((h) => h.status === "open" || h.status === "full").reduce((a, h) => a + bedsOf(h).open, 0);
}

/** The end of every email a plan sends to a list: who it's from, your mailing address, and how to stop. */
export function listFooter(s: AppState): string {
  const addr = s.settings.outreach.mailingAddress.trim();
  return `\n\n—\n${[s.org.ownerName, s.org.name].filter(Boolean).join(", ")}${addr ? `\n${addr}` : ""}\nDon't want these emails? Reply "stop" and we won't send more.`;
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
  if (r.status === "paused" && r.pausedBy === "person" && !r.nextAt) return false;
  if (r.status === "active") return true;
  if (r.nextAt && r.nextAt <= now) return true;
  const f = factsFor(s, r.subject);
  if (f.person?.unsubscribed || f.person?.textOptOut) return true;
  if (statusStop(s, r)) return true;
  if (r.status !== "paused" && pauseFor(s, r, f.person?.id, now)) return true;
  const x = findStep(wf.published?.steps ?? [], r.stepId);
  if (r.status === "waiting" && x?.type === "wait_for" && happened(s, x.config.event ?? "reply", f, r.since ?? r.startedAt, r)) return true;
  const goals = wf.published?.goals ?? [];
  if (goals.some((g) => g.on && g.kind === "replied") && !(x?.type === "wait_for" && x.config.event === "reply") && replied(s, f.person?.id, r.startedAt)) return true;
  if (goals.some((g) => g.on && g.kind === "interested") && r.subject.leadId && (f.lead?.status === "interested" || f.lead?.status === "deal") && !(x?.type === "wait_for" && x.config.event === "interested")) return true;
  if (goals.some((g) => g.on && g.kind === "interested") && f.agency?.call === "partner") return true;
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
    for (const e of run.log.slice(seen)) lines.push({ at: e.at, text: e.text, stepId: e.stepId, tone: /drafted|by itself|to sign/.test(e.text) ? "send" : /Wait|Waiting/.test(e.text) ? "wait" : /Held|skipped|removed|left for a person/i.test(e.text) ? "warn" : undefined });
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
  const drafts = s.toSend.filter((t) => !t.auto).length;
  const goes = s.toSend.filter((t) => t.auto).length;
  const said = [goes ? `${goes} message${goes === 1 ? "" : "s"} would go out by themselves` : "", drafts ? `${drafts} draft${drafts === 1 ? "" : "s"} would wait in To send for a person` : ""].filter(Boolean).join(", and ");
  lines.push({ at: now, text: said ? `${said}.` : "Nothing would be sent or drafted.", tone: "end" });
  return lines;
}

// ---------- counts ----------

export type FlowStats = { started: number; active: number; done: number; exited: number; failed: number; held: number; paused: number; here: Record<string, number>; passed: Record<string, number>; waitingDrafts: number; sentByItself: number; queued: number; sendFailed: number };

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
    paused: runs.filter((r) => r.status === "paused").length,
    here,
    passed,
    waitingDrafts: s.toSend.filter((t) => t.workflowId === workflowId && t.status === "waiting").length,
    sentByItself: s.toSend.filter((t) => t.workflowId === workflowId && t.auto && t.status === "sent").length,
    queued: s.toSend.filter((t) => t.workflowId === workflowId && t.status === "queued").length,
    sendFailed: s.toSend.filter((t) => t.workflowId === workflowId && t.status === "failed").length,
  };
}

export const RUN_LABEL: Record<WorkflowRun["status"], { text: string; tone: string }> = {
  active: { text: "In progress", tone: "b" }, waiting: { text: "Waiting", tone: "b" }, held: { text: "Held", tone: "y" }, paused: { text: "Paused", tone: "y" },
  done: { text: "Finished", tone: "g" }, exited: { text: "Ended early", tone: "" }, failed: { text: "Failed", tone: "r" },
};

/**
 * Other live workflows started by the same thing, that message the same contact: a warning, since
 * both would run for everyone. The same message from both is still only sent once.
 */
export function liveOverlap(s: AppState, w: Pick<Workflow, "id" | "trigger">): string | null {
  const same = (t: Trigger) => t.kind === w.trigger.kind && (t.source ?? "") === (w.trigger.source ?? "") && (t.answer ?? "") === (w.trigger.answer ?? "") && (t.template ?? "") === (w.trigger.template ?? "");
  const others = s.workflows.filter((x) => x.id !== w.id && x.status === "live" && x.published && same(x.published.trigger) && flatSteps(x.published.steps).some((y) => isMessage(y.type) || y.type === "send_document"));
  // Owner nudges (follow-ups.ts) start on the same first message.
  const nudges = w.trigger.kind === "lead_messaged" && !s.settings.automations?.nudges?.off;
  if (!others.length) return nudges ? "Owner nudges (built in) are on too and start on the same first message, so an owner can get both. Turn one off in Plans if that's not what you want." : null;
  return `“${others.map((x) => x.name).join("”, “")}” ${others.length === 1 ? "is" : "are"} live and start${others.length === 1 ? "s" : ""} the same way, so contacts go through both. A message both would send goes once; the rest of each still goes. Pause one if that's not what you want.`;
}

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
    key: "list-series", name: "Email series to a list", description: "What a campaign used to be. Add landlords, caseworkers or members: an email now, another in 3 weekdays and a last one a week later. It stops the moment they reply.",
    trigger: { kind: "added_by_hand" }, goals: goals("replied"),
    steps: (id) => [
      st(id("s1"), "draft_email", { subject: "A note from {{company}}", body: "Hi {{first_name}},\n\nI'm {{sender_name}} with {{company}}. I wanted to reach out and introduce us.\n\nWould you have a few minutes this week to talk?\n\n{{sign_off}}" }),
      st(id("s2"), "wait", { amount: 3, unit: "days", weekdaysOnly: true, spread: true }),
      st(id("s3"), "draft_email", { subject: "Following up", body: "Hi {{first_name}},\n\nJust following up on my last note. Is there a good time to talk?\n\n{{sign_off}}" }),
      st(id("s4"), "wait", { amount: 7, unit: "days", weekdaysOnly: true, spread: true }),
      st(id("s5"), "draft_email", { subject: "One last note", body: "Hi {{first_name}},\n\nI'll leave it here for now. If the timing is better later, just reply to this email.\n\n{{sign_off}}" }),
    ],
  },
  {
    key: "list-once", name: "One email to a list", description: "One email to everyone you add, like an announcement. Add a list or pick contacts one by one.",
    trigger: { kind: "added_by_hand" }, goals: goals("replied"),
    steps: (id) => [
      st(id("s1"), "draft_email", { subject: "News from {{company}}", body: "Hi {{first_name}},\n\nA quick update from {{company}}: we have {{open_beds}} open beds right now.\n\nReply here with any questions.\n\n{{sign_off}}" }),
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

/**
 * CoBunk's built-in journeys. Each starts off; the company turns it on (it's published as `bi-${key}`).
 * "Send" steps go out by themselves only to people already working with the company; everyone else
 * gets a draft in To send. Texts go only to people who agreed to texts. A decline is always written
 * by a person.
 */
const doc = (key: string, more: StepConfig = {}): StepConfig => ({ doc: key, subject: "{doc_title} to sign", body: DOC_EMAIL, ...more });
const reminder: StepConfig = { subject: "Reminder: {doc_title}", body: DOC_REMINDER };

/** The referral playbook's plans (first contact, fill a new home, keep a partner warm) as built-in plans. */
export const referralBuiltInKey = (seqId: string) => `referral-${seqId}`;

const REFERRAL_STARTS: Record<string, { trigger: Trigger; goals: Goal[]; note: string }> = {
  "first-contact": { trigger: { kind: "agency_called" }, goals: goals("interested"), note: "Starts the first time you log a call with an agency. Ends when they say they'll refer people." },
  "partner-keep": { trigger: { kind: "agency_called", outcome: "partner" }, goals: goals(), note: "Starts when you log “They’ll refer people”." },
  opening: { trigger: { kind: "added_by_hand" }, goals: goals(), note: "Add your caseworkers two weeks before a home opens." },
};

export const BUILT_INS: Template[] = [
  // ---------- applicants ----------
  {
    key: "application-received", name: "Application received", description: "Thanks each applicant by email right away and asks the team to review it. No reply in 3 days: a check-in text (or an email if they haven't agreed to texts).",
    trigger: { kind: "application_in" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_email", { subject: "We got your application, {first_name}", body: "Hi {first_name},\n\nThanks for applying with {company}. We review every application by the same written standards, and we'll be in touch within 2 business days with next steps.\n\nQuestions? Just reply to this email.\n\n{sign_off}", ai: true }),
      st(id("s2"), "task", { title: "Review {owner_name}'s application", owner: "VA", dueDays: 1 }),
      st(id("s3"), "wait_for", { event: "reply", timeoutDays: 3 }, {
        yes: [],
        no: [st(id("s4"), "send_text", { body: "Hi {first_name}, it's {company}. Just checking in on your application. Any questions we can answer? {sign_off}", ai: true })],
      }),
    ],
  },
  {
    key: "applicant-approved", name: "Approved: the Member Agreement", description: "When an applicant is approved: a welcome email and the Member Agreement to sign. Not signed in 2 days: a reminder; 3 more days: a task to call. Their caseworker gets an update to send with the person's OK.",
    trigger: { kind: "applicant_approved" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_email", { subject: "Good news, {first_name}", body: "Hi {first_name},\n\nYour application with {company} is accepted. Next, we'll email you the Member Agreement to read and sign online. Once it's signed, we'll confirm your move-in details.\n\n{sign_off}", ai: true }),
      st(id("s2"), "send_document", doc("lp-11")),
      st(id("s3"), "wait_for", { event: "signed", timeoutDays: 2 }, {
        yes: [],
        no: [
          st(id("s5"), "send_email", reminder),
          st(id("s6"), "wait_for", { event: "signed", timeoutDays: 3 }, {
            yes: [],
            no: [st(id("s8"), "task", { title: "Call {first_name}: the Member Agreement isn't signed yet", owner: "VA", dueDays: 0 })],
          }),
        ],
      }),
      st(id("s9"), "if_else", { check: "has_caseworker" }, {
        yes: [st(id("s10"), "draft_email", { audience: "caseworker", subject: "An update on {member_name}", body: "Hi {first_name},\n\nGood news: {member_name}'s application is accepted, for a room at {house_address}. We'll let you know the move-in date once it's set.\n\nThanks for the referral.\n\n{sign_off}" })],
        no: [],
      }),
    ],
  },
  {
    key: "applicant-declined", name: "Declined: a note a person sends", description: "When an applicant is declined: a task to write to them, with a respectful draft for a person to check and send. Nothing goes by itself.",
    trigger: { kind: "applicant_declined" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "task", { title: "Write to {owner_name} about the decision. Use the written rule it was based on, and if a background or credit report was used, include the adverse action notice.", owner: "Owner", dueDays: 1 }),
      st(id("s2"), "draft_email", { subject: "Your application with {company}", body: "Hi {first_name},\n\nThank you for applying with {company}. We reviewed your application against our written standards, which are the same for every applicant, and we aren't able to offer a room at this time.\n\nIf you'd like to know more about the decision, reply to this email and we'll explain in writing.\n\n{sign_off}" }),
    ],
  },
  // ---------- caseworkers who refer ----------
  {
    key: "referral-portal", name: "Referral in: thanks and the partner portal", description: "When a caseworker refers someone: a thank-you email right away with the partner portal, where they can see where the referral stands. Not signed in after 2 days: a reminder; 3 more days: a task to call and help them in.",
    trigger: { kind: "referral_in" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "if_else", { check: "portal_joined" }, {
        yes: [st(id("s2"), "send_email", { audience: "caseworker", subject: "We got your referral for {member_name}", body: "Hi {first_name},\n\nThanks for referring {member_name} to {company}. We'll call you within one business day to talk about timing, open rooms and funding.\n\nYou can see where {member_name}'s referral stands in your partner portal: {portal_link}\n\n{sign_off}" })],
        no: [
          st(id("s3"), "send_email", { audience: "caseworker", subject: "We got your referral for {member_name}", body: "Hi {first_name},\n\nThanks for referring {member_name} to {company}. We'll call you within one business day to talk about timing, open rooms and funding.\n\nYou also have a partner portal with us. In it you can see where {member_name}'s referral stands, see our open beds, and refer your next client in a couple of minutes, without calling.\n\nSign in at {portal_link} with this email address.\n\nPlease don't include diagnoses or medical details in referrals.\n\n{sign_off}" }),
          st(id("s4"), "wait", { amount: 2, unit: "days", weekdaysOnly: true }),
          st(id("s5"), "if_else", { check: "portal_joined" }, {
            yes: [],
            no: [
              st(id("s6"), "send_email", { audience: "caseworker", subject: "Follow {member_name}'s referral in your partner portal", body: "Hi {first_name},\n\nA quick reminder: your partner portal with {company} is ready. It shows where {member_name}'s referral stands, our open beds, and a short form for your next referral.\n\nSign in at {portal_link} with this email address. It takes about a minute.\n\n{sign_off}" }),
              st(id("s7"), "wait", { amount: 3, unit: "days", weekdaysOnly: true }),
              st(id("s8"), "if_else", { check: "portal_joined" }, {
                yes: [],
                no: [st(id("s9"), "task", { title: "Call {caseworker_name} and help them sign in to the partner portal", owner: "VA", dueDays: 0 })],
              }),
            ],
          }),
        ],
      }),
    ],
  },
  {
    key: "referral-moved-in", name: "Moved in: thank the caseworker", description: "When someone a caseworker referred moves in, and has said yes to updates for their caseworker: a thank-you to the caseworker, with the partner portal for their next referral.",
    trigger: { kind: "applicant_placed" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "if_else", { check: "update_ok" }, {
        yes: [st(id("s2"), "send_email", { audience: "caseworker", subject: "{member_name} has moved in", body: "Hi {first_name},\n\n{member_name} has moved in with {company}. Thank you for the referral. If a program pays part of the rent, we'll send it the paperwork it needs, on time.\n\nHave another client who needs a room? Refer them in a couple of minutes in your partner portal: {portal_link}\n\n{sign_off}" })],
        no: [],
      }),
    ],
  },
  // ---------- members ----------
  {
    key: "member-move-in", name: "Member move-in", description: "When a move-in date is set: the move-in confirmation, a welcome kit and room check 2 days before, and a check-in on the 15th.",
    trigger: { kind: "move_in_set" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_email", fromSnippet("move-in-confirm")),
      st(id("s2"), "wait_until", { date: "move_in", offsetDays: -2, time: "09:00" }),
      st(id("s3"), "task", { title: "Welcome kit and room check for {first_name}", owner: "House manager", dueDays: 0 }),
      st(id("s4"), "wait_until", { date: "move_in", dayOfMonth: 15, time: "10:00" }),
      st(id("s5"), "send_email", fromSnippet("mid-month-check-in")),
    ],
  },
  {
    key: "rent-reminder", name: "Rent reminder", description: "A few days before rent is due (5 unless you change it in Money › Plans), a reminder email to each member.",
    trigger: { kind: "rent_due_soon" }, goals: goals(),
    steps: (id) => [st(id("s1"), "send_email", fromSnippet("rent-reminder"))],
  },
  {
    key: "late-rent", name: "Late rent", description: "The day after rent is late, a past-due email. If it's still unpaid 3 days later, a task to call.",
    trigger: { kind: "rent_late" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_email", fromSnippet("late-rent")),
      st(id("s2"), "wait", { amount: 3, unit: "days" }),
      st(id("s3"), "if_else", { check: "rent_unpaid" }, { yes: [st(id("s4"), "task", { title: "Call {first_name}: rent of {rent_amount} is still unpaid", owner: "Bookkeeper", dueDays: 0 })], no: [] }),
    ],
  },
  {
    key: "rent-paid", name: "Payment thank-you", description: "When a payment comes in, a short thank-you email.",
    trigger: { kind: "rent_paid" }, goals: goals(),
    steps: (id) => [st(id("s1"), "send_email", { subject: "Thanks, {first_name}: your payment came in", body: "Hi {first_name},\n\nThanks: your payment came in and you're all set.\n\n{sign_off}", ai: true })],
  },
  {
    key: "referral-ask", name: "Referral ask", description: "When a member has been in 30 days and rent isn't late, an email asking if they know someone looking for a room.",
    trigger: { kind: "member_30_days" }, goals: goals(),
    steps: (id) => [st(id("s1"), "send_email", fromSnippet("referral-ask"))],
  },
  {
    key: "weekly-chores", name: "Weekly chores", description: "Each Monday, every member with a chore on the chore chart gets this week's chores: a text if they agreed to texts, an email if not (Chapter 6.3).",
    trigger: { kind: "chores_week" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "if_else", { check: "text_ok" }, {
        yes: [st(id("s2"), "send_text", fromSnippet("chores-week-text"))],
        no: [st(id("s3"), "send_email", fromSnippet("chores-week"))],
      }),
    ],
  },
  {
    key: "monthly-clean", name: "Monthly cleaning", description: "Three days before the house's monthly cleaning list is due, every member gets a reminder to strip their bed: a text if they agreed to texts, an email if not (Chapter 6.3).",
    trigger: { kind: "monthly_clean_soon" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "if_else", { check: "text_ok" }, {
        yes: [st(id("s2"), "send_text", fromSnippet("monthly-clean-text"))],
        no: [st(id("s3"), "send_email", fromSnippet("monthly-clean"))],
      }),
    ],
  },
  {
    key: "move-out", name: "Move-out", description: "When a member's end date arrives: a move-out email, an inspection task, the move-out inspection to sign, and a week later a reminder to settle the deposit.",
    trigger: { kind: "move_out" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_email", { subject: "Your move-out, {first_name}", body: "Hi {first_name},\n\nThanks for living with {company}. Before you go: return your keys, take everything from your room and the shared spaces, and reply with the address where we should send your paperwork.\n\nWe'll email the move-out inspection to sign after the walk-through.\n\n{sign_off}", ai: true }),
      st(id("s2"), "task", { title: "Move-out inspection with photos at {house_address}, same angles as move-in", owner: "House manager", dueDays: 0 }),
      st(id("s3"), "send_document", doc("lp-40")),
      st(id("s4"), "wait", { amount: 7, unit: "days" }),
      st(id("s5"), "task", { title: "Return {first_name}'s deposit or itemize the charges (check your state's deadline)", owner: "Bookkeeper", dueDays: 0 }),
    ],
  },
  // ---------- tours and rooms ----------
  {
    key: "tour-booked", name: "Tour booked", description: "When a tour is booked, the tour confirmation email.",
    trigger: { kind: "tour_booked" }, goals: goals(),
    steps: (id) => [st(id("s1"), "send_email", fromSnippet("tour-confirm"))],
  },
  {
    key: "after-tour", name: "After a tour", description: "The day of the tour, a thank-you text. No reply in 2 days: a check-back text, or a task to call if they haven't agreed to texts.",
    trigger: { kind: "tour_done" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_text", fromSnippet("tour-follow-up")),
      st(id("s2"), "wait_for", { event: "reply", timeoutDays: 2 }, {
        yes: [],
        no: [st(id("s3"), "if_else", { check: "text_ok" }, {
          yes: [st(id("s4"), "send_text", fromSnippet("tour-no-reply"))],
          no: [st(id("s5"), "task", { title: "Call or email {first_name} about their tour", owner: "VA", dueDays: 0 })],
        })],
      }),
    ],
  },
  {
    key: "room-opens", name: "A room opens", description: "When a bed opens: a task listing the people who asked about a room, a tour-today text for each of them, and a task to post the listing.",
    trigger: { kind: "room_opens" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "task", { title: "A room is open at {house_address}. People who asked about a room: {waitlist}", owner: "VA", dueDays: 0 }),
      st(id("s2"), "send_text", fromSnippet("tour-today", { audience: "waitlist" })),
      st(id("s3"), "task", { title: "Post the listing for {house_address}", owner: "VA", dueDays: 1 }),
    ],
  },
  {
    key: "house-opening", name: "House opening", description: "Two weeks before a house opens, an email to your partners. Another on opening day, and a week later if beds are still empty.",
    trigger: { kind: "house_opening_soon" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_email", fromSnippet("house-opening", { audience: "partners" })),
      st(id("s2"), "wait_until", { date: "open_date", offsetDays: 0, time: "09:00" }),
      st(id("s3"), "send_email", fromSnippet("house-open-now", { audience: "partners" })),
      st(id("s4"), "wait_until", { date: "open_date", offsetDays: 7, time: "09:00" }),
      st(id("s5"), "if_else", { check: "beds_empty" }, { yes: [st(id("s6"), "send_email", fromSnippet("still-open", { audience: "partners" }))], no: [] }),
    ],
  },
  // ---------- partners ----------
  {
    key: "partner-nurture", name: "Partner nurture", description: "When a caseworker or partner is added, an introduction for a person to send. No reply in 4 days: a follow-up.",
    trigger: { kind: "partner_added" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "draft_email", fromSnippet("partner-intro")),
      st(id("s2"), "wait_for", { event: "reply", timeoutDays: 4 }, { yes: [], no: [st(id("s3"), "draft_email", fromSnippet("partner-follow-up")), st(id("s4"), "task", { title: "Call {first_name} and ask for a first referral", owner: "VA", dueDays: 0 })] }),
    ],
  },
  // ---------- landlords ----------
  {
    key: "lease-signed", name: "Landlord: lease signed", description: "When the company lease is signed: a thank-you to the landlord and a task to start the house launch.",
    trigger: { kind: "lease_signed" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_email", { subject: "Thank you, {first_name}", body: "Hi {first_name},\n\nThank you: the lease for {address} is signed. We'll get the house ready and keep you posted, and you can reply here any time.\n\n{sign_off}", ai: true }),
      st(id("s2"), "task", { title: "Start the house launch for {address}", owner: "Owner", dueDays: 1 }),
    ],
  },
  {
    key: "landlord-rent", name: "Landlord rent reminder", description: "A few days before your rent to a landlord is due (5 unless you change it in Money › Plans), a task on Today to pay it in full before the due date (Chapter 6.1).",
    trigger: { kind: "landlord_rent_due" }, goals: goals(),
    steps: (id) => [st(id("s1"), "task", { title: "Pay {payee} {rent_amount} for {address} by {due_date}", owner: "Owner", dueDays: 0 })],
  },
  // ---------- documents ----------
  {
    key: "doc-unsigned", name: "Document still unsigned", description: "Three days after a document goes out unsigned: a reminder with its link. Still not signed 4 days later: a task to call.",
    trigger: { kind: "doc_unsigned" }, goals: goals(),
    steps: (id) => [
      st(id("s1"), "send_email", reminder),
      st(id("s2"), "wait", { amount: 4, unit: "days" }),
      st(id("s3"), "if_else", { check: "doc_signed" }, { yes: [], no: [st(id("s4"), "task", { title: "Call {first_name}: the {doc_title} still isn't signed", owner: "VA", dueDays: 0 })] }),
    ],
  },
  ...REFERRAL_SEQUENCES.map(referralBuiltIn),
];

export const builtInId = (key: string) => `bi-${key}`;


function referralBuiltIn(seq: ReferralSequence): Template {
  const start = REFERRAL_STARTS[seq.id] ?? { trigger: { kind: "added_by_hand" as const }, goals: goals(), note: "" };
  // "Fill a new home" counts from the opening (day -14 first): the plan starts on its first day.
  const first = Math.min(0, ...seq.steps.map((x) => x.day));
  return {
    key: referralBuiltInKey(seq.id), name: `Referral: ${seq.title.charAt(0).toLowerCase()}${seq.title.slice(1)}`,
    description: `${seq.when} ${start.note}`.trim(),
    trigger: start.trigger, goals: start.goals,
    steps: (id) => {
      const out: WorkflowStep[] = [];
      let prev = first;
      seq.steps.forEach((x, i) => {
        const gap = x.day - prev;
        prev = x.day;
        if (gap > 0) out.push(st(id(`w${i + 1}`), "wait", { amount: gap, unit: "days" }));
        const sc = scriptById(x.scriptId);
        if (x.channel === "email" && sc?.body) out.push(st(id(`s${i + 1}`), "draft_email", { subject: sc.subject ?? x.title, body: sc.body }));
        else out.push(st(id(`s${i + 1}`), "task", { title: `${x.title} · {agency_name}`, owner: "VA", dueDays: 0 }));
      });
      return out;
    },
  };
}

/** Built-in automations that are part of CoBunk itself, shown in the list so you know they run. */
export const CORE_AUTOMATIONS: { name: string; what: string; href: string }[] = [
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
