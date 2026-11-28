// Automations & AI: workflows, the runs going through them, and the drafts they leave for a person
// to send. Saved like every other list (orgs/{orgId}/workflows, workflowRuns, toSend).
//
// A workflow never sends a text or an email by itself. Its "draft" steps put a message in the
// To send list; a person reads it, edits it if needed, and presses send.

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
  | "member_30_days"
  | "house_opening_soon";

export type OwnerAnswer = "interested" | "not_now" | "not_interested";
export type Trigger = { kind: TriggerKind; source?: SourceKey; answer?: OwnerAnswer };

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
  | "notify"
  | "task"
  | "update_lead"
  | "end";

export type WaitUnit = "minutes" | "hours" | "days";
export type WaitForEvent = "reply" | "interested";
export type CheckKind = "text_ok" | "has_email" | "source" | "lead_status" | "beds_empty" | "rent_unpaid";
/** Who a draft is for: the person the run is about, every partner (caseworkers), or everyone on the waitlist. */
export type DraftAudience = "subject" | "partners" | "waitlist";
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

export type RunStatus = "active" | "waiting" | "held" | "done" | "exited" | "failed";

/** Who or what a run is about. */
export type RunSubject = { personId?: ID; leadId?: ID; houseId?: ID; dealId?: ID; placementId?: ID; accountId?: ID; repairId?: ID; bedId?: ID };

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
  /** Why it ended early, was held, or failed. */
  why?: string;
  log: { at: ISO; stepId?: ID; text: string }[];
  createdAt: ISO;
};

export type ToSendFlag = { text: string; why: string; fix: string };

/** A message a workflow drafted. A person sends it, or skips it. */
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
  status: "waiting" | "sent" | "skipped";
  createdAt: ISO;
  doneAt?: ISO;
};

/** Settings → Automations & AI. The rules themselves (window, cap, STOP, fair housing) can't be turned off. */
export type AutomationSettings = {
  paused?: boolean;
  pausedAt?: ISO;
  /** The AI rewrites workflow drafts in your voice. */
  aiDrafts: boolean;
  tone: string;
  signOff: string;
  neverUse: string;
  /** Filled into CoBunk's messages: phone, application_link, pay_link, tour_link. */
  details?: Partial<Record<DetailKey, string>>;
};

export type DetailKey = "phone" | "application_link" | "pay_link" | "tour_link";
