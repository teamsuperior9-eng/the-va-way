// Automations & AI: workflows, the runs going through them, and the drafts they leave for a person
// to send. Saved like every other list (orgs/{orgId}/workflows, workflowRuns, toSend).
//
// "Draft" steps put a message in the To send list; a person reads it, edits it if needed, and
// presses send. "Send" steps (send_text, send_email, send_document) go out by themselves, but only
// to contacts already in a process with the company (applicants, members, caseworkers, and
// landlords with a deal), only when the fair housing check finds nothing and nothing is left to
// fill in, and texts only to contacts who agreed to them, 8 AM to 9 PM their time. Anything else
// becomes a draft for a person. What a person's own calls and messages, replies, opt-outs and
// status changes do to a run is in automation-rules.ts.

import type { ID, ISO, LeadStatus, TaskOwner } from "./types";

/** Where a lead came from, as the triggers and checks name it. */
export type SourceKey = "facebook" | "zillow" | "craigslist" | "hotpads" | "other_site" | "website" | "referral" | "mailer" | "records" | "other";

export type TriggerKind =
  | "lead_added"
  | "lead_messaged"
  | "owner_replied"
  | "owner_answered"
  | "deal_started"
  | "lease_signed"
  | "application_in"
  | "referral_in"
  | "applicant_placed"
  | "move_in_soon"
  | "rent_due_soon"
  | "rent_late"
  | "repair_in"
  | "repair_fixed"
  | "lease_ending"
  | "bed_empty"
  | "room_opens"
  | "move_in_set"
  | "tour_booked"
  | "tour_done"
  | "partner_added"
  // You log a call with an agency on the call screen (Referral partners). Starts the referral plans.
  | "agency_called"
  | "member_30_days"
  | "house_opening_soon"
  | "applicant_approved"
  | "applicant_declined"
  | "doc_signed"
  | "doc_declined"
  | "house_opened"
  | "move_out"
  | "rent_paid"
  | "doc_unsigned"
  | "landlord_rent_due"
  | "chores_week"
  | "monthly_clean_soon"
  /** You add contacts to it, from a list or one by one: what a campaign used to be. */
  | "added_by_hand";

export type OwnerAnswer = "interested" | "not_now" | "not_interested";
/** `template`: doc_signed and doc_declined only for this document (its library key or template id). */
/** How a logged agency call went, for "agency_called" (Not now never starts a plan). */
export type AgencyOutcome = "call_back" | "voicemail" | "talked" | "meeting" | "partner";
export type Trigger = { kind: TriggerKind; source?: SourceKey; answer?: OwnerAnswer; template?: string; outcome?: AgencyOutcome };

/** Goals end a run early. "opted_out" (they said stop) is always on. */
export type GoalKind = "replied" | "interested" | "opted_out";
export type Goal = { kind: GoalKind; on: boolean };

export type StepType =
  | "wait"
  | "wait_until"
  | "wait_for"
  | "if_else"
  | "draft_text"
  | "draft_email"
  | "send_text"
  | "send_email"
  | "send_document"
  | "notify"
  | "task"
  | "update_lead"
  | "end";

export type WaitUnit = "minutes" | "hours" | "days";
export type WaitForEvent = "reply" | "interested" | "signed";
export type CheckKind = "text_ok" | "has_email" | "source" | "lead_status" | "beds_empty" | "rent_unpaid" | "doc_signed" | "has_caseworker" | "portal_joined" | "update_ok";
/**
 * Who a message is for: the person the run is about, every partner (caseworkers), everyone on the
 * waitlist, or the caseworker who referred the person the run is about.
 */
export type DraftAudience = "subject" | "partners" | "waitlist" | "caseworker";
/** A date on the record a wait can count from. */
export type DateField = "move_in" | "open_date";
export type LeadMove = "standby" | "interested" | "not_interested" | "call_back";

export type StepConfig = {
  // wait
  amount?: number;
  unit?: WaitUnit;
  weekdaysOnly?: boolean;
  /** Spread the wait 85–115% so messages don't all land at once. */
  spread?: boolean;
  // wait_until: a time of day ("09:00") on chosen weekdays (0 = Sunday)
  time?: string;
  days?: number[];
  /** wait_until a date on the record, plus or minus some days (at `time`), or the next given day of the month. */
  date?: DateField;
  offsetDays?: number;
  dayOfMonth?: number;
  // wait_for: an event, up to a number of days; two paths
  event?: WaitForEvent;
  timeoutDays?: number;
  // if_else: two paths
  check?: CheckKind;
  source?: SourceKey;
  status?: LeadStatus;
  // draft_text, draft_email: into the To send list
  body?: string;
  subject?: string;
  /** The AI rewrites it in your voice when a person opens it in To send. */
  ai?: boolean;
  /** The CoBunk starter message it started from (starter-library.ts SNIPPETS). */
  snippet?: string;
  audience?: DraftAudience;
  // send_document: the document (a library key or a template id) and the email that carries its link
  doc?: string;
  // notify: a task on Today for the team
  message?: string;
  who?: TaskOwner;
  // task
  title?: string;
  owner?: TaskOwner;
  dueDays?: number;
  // update_lead
  to?: LeadMove;
  checkBackDays?: number;
};

/** wait_for and if_else have two paths, `yes` and `no`, and are the last step in their list. */
export type WorkflowStep = { id: ID; type: StepType; title?: string; config: StepConfig; yes?: WorkflowStep[]; no?: WorkflowStep[] };

export type WorkflowStatus = "draft" | "live" | "paused" | "archived";

/** What runs use: a copy made when you press Publish. */
export type PublishedVersion = { n: number; at: ISO; trigger: Trigger; goals: Goal[]; steps: WorkflowStep[] };

export type Workflow = {
  id: ID;
  orgId: ID;
  name: string;
  description?: string;
  status: WorkflowStatus;
  /** The draft you edit. */
  trigger: Trigger;
  goals: Goal[];
  steps: WorkflowStep[];
  /** The version that's live. Saving a draft doesn't change it; Publish does. */
  published?: PublishedVersion;
  /** Only things that happen after this start a run (the first time it went live). */
  liveSince?: ISO;
  /** Every publish, newest first (kept short). */
  history?: { n: number; at: ISO; by?: string }[];
  /** The draft has changes that aren't published yet. */
  edited?: boolean;
  /** One of CoBunk's built-in workflows (BUILT_INS key). They start off; the company turns them on. */
  builtIn?: string;
  createdAt: ISO;
  updatedAt: ISO;
};

/** `paused`: a person paused it, or a rule did (you called or wrote to them yourself); it picks up where it was. */
export type RunStatus = "active" | "waiting" | "held" | "paused" | "done" | "exited" | "failed";

/** Who or what a run is about. */
/** `billId` + `month` (yyyy-mm): the bill a run is about, for "Rent to a landlord is due soon". */
export type RunSubject = { agencyId?: ID; personId?: ID; leadId?: ID; houseId?: ID; dealId?: ID; placementId?: ID; accountId?: ID; repairId?: ID; bedId?: ID; docId?: ID; billId?: ID; month?: string };

export type WorkflowRun = {
  /** `${workflowId}~${event key}`: the same thing never starts the same workflow twice. */
  id: ID;
  orgId: ID;
  workflowId: ID;
  version: number;
  key: string;
  subject: RunSubject;
  label: string;
  status: RunStatus;
  /** The step it's on (waiting at), or next to run. */
  stepId?: ID;
  nextAt?: ISO;
  /** wait_for: when it started waiting, and until when. */
  since?: ISO;
  until?: ISO;
  startedAt: ISO;
  endedAt?: ISO;
  /** Why it ended early, was held, paused or failed. */
  why?: string;
  /** Paused: by a person (`nextAt` is when it picks up again, or none until they resume it) or by a rule. */
  pausedBy?: "person" | "rule";
  /** The manual call or message a rule paused it for, so the same one doesn't pause it twice. */
  pausedFor?: ISO;
  /** Where it was when it paused, put back on resume. */
  resume?: { status: RunStatus; nextAt?: ISO };
  /** What happened, step by step. `by`: the team member who did it; none means CoBunk did. */
  log: { at: ISO; stepId?: ID; text: string; by?: string }[];
  createdAt: ISO;
};

export type ToSendFlag = { text: string; why: string; fix: string };

/**
 * A message a workflow drafted (a person sends it, or skips it), or one a "send" step queued
 * (`auto`): the server sends it from the company's own mailbox and marks it sent or failed.
 */
export type ToSend = {
  /** `${runId}~${stepId}` */
  id: ID;
  orgId: ID;
  runId?: ID;
  workflowId?: ID;
  personId: ID;
  leadId?: ID;
  houseId?: ID;
  channel: "text" | "email";
  subject?: string;
  body: string;
  ai?: boolean;
  /** Fair housing check on the draft. Send waits until these are fixed. */
  flags?: ToSendFlag[];
  /** It went to email because they haven't agreed to texts. */
  instead?: boolean;
  /** Sent by the server, not a person ("queued" until it goes). */
  auto?: boolean;
  /** The document this email carries the signing link for. */
  docId?: ID;
  /** The template (starter or Launch Pack message) it was written from, for the no-double check. */
  template?: string;
  /** send_document: the document to send (a library key or a template id). The server makes it. */
  doc?: string;
  dealId?: ID;
  placementId?: ID;
  /** A campaign step (`camp~${enrollmentId}~${step}`): the campaign and the contact's place in it. */
  campaignId?: ID;
  enrollmentId?: ID;
  /** An AI answer to an email: the conversation it answers, so it goes as a reply. */
  threadId?: ID;
  /** The message an AI answer is for. */
  replyTo?: ID;
  /** When the server took it to send (it won't take it again for 10 minutes). */
  claimedAt?: ISO;
  status: "waiting" | "queued" | "sent" | "skipped" | "failed";
  /** Why it failed, or why a send step left it for a person instead. */
  note?: string;
  createdAt: ISO;
  doneAt?: ISO;
};

/** Settings → Automations & AI. The rules themselves (window, cap, STOP, fair housing) can't be turned off. */
export type AutomationSettings = {
  paused?: boolean;
  pausedAt?: ISO;
  /** Owner nudges after a first message (follow-ups.ts), shown in Plans as a built-in: off, and the days each is due. */
  nudges?: { off?: boolean; days?: [number, number] };
  /** The AI rewrites workflow drafts in your voice. */
  aiDrafts: boolean;
  tone: string;
  signOff: string;
  neverUse: string;
  /** Filled into CoBunk's messages: phone, application_link, pay_link, tour_link. */
  details?: Partial<Record<DetailKey, string>>;
  /** How the AI sounds in drafts and replies. */
  personality?: Personality;
  emoji?: EmojiLevel;
  /** Anything else about the voice, in the company's words ("say y'all", "never say 'per my last'"). */
  voiceNotes?: string;
  /** The AI answers routine questions by itself for people already working with the company. On unless turned off. */
  aiReplies?: boolean;
  /** Per message template (its key): whether automations may send it by themselves. Missing means "auto". */
  templates?: Record<string, TemplateMode>;
};

/** auto: automations send it by themselves where they can. draft: always a draft for a person. manual: automations never send it; your team sends it by hand. */
export type TemplateMode = "auto" | "draft" | "manual";

export type Personality = "professional" | "warm" | "casual" | "brief";
export type EmojiLevel = "none" | "some" | "lots";

export type DetailKey = "phone" | "application_link" | "pay_link" | "tour_link";
