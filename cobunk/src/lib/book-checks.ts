// The operating manual's checklists (playbook/manual/ch, each chapter's @check list), put on the app
// step where the work happens, so no step of the method is left out. Items the app already tracks on
// its own (a signed lease, the ID and income documents, the deposit...) aren't repeated here.
//
// Each check is ticked on the record: deal.checks, launch.checks, placement.checks (keys start "bk_").
// Required checks are part of what a step needs; moving past one unticked asks "Skip it? Why?".
// Checks marked optional only apply some of the time, so they show but never hold up a step.
//
// RHYTHM is Run homes: the monthly list for every running house (Chapters 6.1 to 6.3).

import type { Deal, House, Person } from "./types";
import type { LaunchCtx } from "./launch-steps";
import type { PlacementCtx } from "./placement-steps";
import type { FlowStep, Need } from "./flow";

export type DealCtx = { d: Deal; h: House; p: Person };
export type BookFlow = "deal" | "launch" | "placement";
type CtxOf<F extends BookFlow> = F extends "deal" ? DealCtx : F extends "launch" ? LaunchCtx : PlacementCtx;

export type BookCheck<C = unknown> = {
  key: string;
  label: string;
  /** The manual's chapter, e.g. "3.4". */
  ch: string;
  /** Only applies some of the time: shown, never required. */
  optional?: boolean;
  /** When the check applies to this record at all (default: always). */
  applies?: (c: C) => boolean;
};

const lease = ({ d }: DealCtx) => d.mode !== "buy";
const listing = ({ h }: DealCtx) => h.source === "listing";

export const DEAL_BOOK: Record<string, BookCheck<DealCtx>[]> = {
  found: [
    { key: "bk_listedByOwner", label: "Listed by the property owner", ch: "3.2", applies: listing },
    { key: "bk_landlordScript", label: "Landlord script sent through \"Ask a question\"", ch: "3.2", applies: listing },
  ],
  call: [
    { key: "bk_letterFaq", label: "Letter and FAQ emailed to the owner, and logged", ch: "3.3" },
  ],
  tour: [
    { key: "bk_meetingSet", label: "Meeting set at the property, before any application talk", ch: "3.4" },
    { key: "bk_dress", label: "Business casual, nothing revealing, not straight from the gym", ch: "3.4" },
    { key: "bk_giftCard", label: "$5 Starbucks gift card given to the owner", ch: "3.4" },
    { key: "bk_complimented", label: "Home complimented, nothing criticized", ch: "3.4" },
    { key: "bk_smellStreet", label: "Smell, street and driveway checked", ch: "3.4" },
    { key: "bk_tourVideo", label: "Two-minute tour filmed, uploaded as unlisted, link saved", ch: "3.4" },
    { key: "bk_offZillow", label: "Asked to move forward with a paper application off Zillow", ch: "3.4", applies: lease },
  ],
  offer: [
    { key: "bk_businessApp", label: "Business application filled out as the company and approved by the owner", ch: "3.5", applies: lease },
    { key: "bk_startDate", label: "Start date chosen: the 15th (limited funds) or the 1st", ch: "3.5", applies: lease },
  ],
  sign: [
    { key: "bk_arrivalDay", label: "Arrival day set five days after the start date", ch: "3.5", applies: lease },
    { key: "bk_exitClause", label: "Exit clause added if the owner asked about selling", ch: "3.5", optional: true, applies: lease },
    { key: "bk_nextProperty", label: "Asked the owner for their next property", ch: "3.6", applies: lease },
    { key: "bk_standbyLogged", label: "Standby house, date and rent logged (Leads › Standby)", ch: "3.6", optional: true, applies: lease },
    { key: "bk_cleanPaint", label: "Offered to clean and paint in exchange for $300 off every month", ch: "3.6", optional: true, applies: lease },
  ],
};

export const LAUNCH_BOOK: Record<string, BookCheck<LaunchCtx>[]> = {
  lease: [
    { key: "bk_preOpeningEmail", label: "Pre-grand-opening email sent to caseworkers the day the landlord agreed", ch: "4.8" },
    { key: "bk_fillHouseEmail", label: "Fill-the-house email sent the day you signed", ch: "4.8" },
    { key: "bk_arrivalDate", label: "Arrival date set 5 days after the lease start", ch: "5.1" },
    { key: "bk_toldCaseworkers", label: "Caseworkers told the arrival date, and the deposit date if you are using deposits", ch: "4.8" },
  ],
  furnish: [
    { key: "bk_bedroomSets", label: "One bedroom set per room you are opening: TV, mount if needed, twin frame, mattress protector, two pillows, white sheets, comforter", ch: "5.2" },
    { key: "bk_kitchenBath", label: "Kitchen, bathroom and cleaning items in the same order", ch: "5.2" },
    { key: "bk_delivered", label: "Order delivered between the lease start and arrival day", ch: "5.2" },
    { key: "bk_under50", label: "Under-$50 checklist printed and each room set up", ch: "5.2" },
    { key: "bk_oneRoomReady", label: "At least one room furnished before arrival day", ch: "5.1" },
  ],
  poster: [
    { key: "bk_choreChart", label: "Chore chart with rotating weekly tasks on the fridge", ch: "6.3" },
    { key: "bk_selfChecklist", label: "Weekly self-checklist posted in the common area", ch: "6.3" },
  ],
  listing: [
    { key: "bk_marketplace", label: "Posted on Marketplace and in at least 3 local Facebook groups, groups saved", ch: "4.1" },
    { key: "bk_addressPrivate", label: "\"Keep rental address private\" on", ch: "4.1" },
    { key: "bk_flyer", label: "Flyer edited and ready for any flyer board", ch: "4.1" },
    { key: "bk_tourLink", label: "Tour video link pasted into the two-minute tour message", ch: "4.2" },
    { key: "bk_padsplit", label: "Rooms listed on PadSplit, or for travel nurses or flight attendants, if you are near a hospital or airport", ch: "4.7", optional: true },
  ],
  open: [
    { key: "bk_scarcity", label: "Scarcity script sent once tours were scheduled", ch: "4.8" },
    { key: "bk_depositsLogged", label: "Every deposit collected and logged in the rent ledger", ch: "5.1" },
    { key: "bk_landlordPaid", label: "Landlord paid the first rent", ch: "5.1" },
    { key: "bk_grandOpening", label: "Grand opening email sent to every caseworker on your list", ch: "5.6" },
    { key: "bk_postOpening", label: "Post-grand-opening email sent to everyone who missed it", ch: "5.6", optional: true },
  ],
};

export const PLACEMENT_BOOK: Record<string, BookCheck<PlacementCtx>[]> = {
  inquiry: [
    { key: "bk_sameDay", label: "Answered the same day with line 1 of the DM script", ch: "4.2", applies: ({ p }) => p.source === "facebook" },
    { key: "bk_bonusReply", label: "Caseworker got the BONUS reply and the tour", ch: "4.2", applies: ({ p }) => p.source === "referral" },
    { key: "bk_qualified", label: "Qualified before you shared the area or sent a tour", ch: "4.2" },
    { key: "bk_tourSent", label: "Two-minute tour sent", ch: "4.2" },
    { key: "bk_serious", label: "Marked serious, not just asking", ch: "5.3" },
  ],
  application: [
    { key: "bk_threeQuestions", label: "The 3 questions asked and answers written down", ch: "5.3" },
    { key: "bk_appSigned", label: "Member Application reviewed and signed", ch: "5.3" },
    { key: "bk_tourSheet", label: "Tour Day Info Sheet given or texted", ch: "5.3" },
  ],
  agreement: [
    // The same check the hold pay link ticks (pay-links.ts) and logging it by hand ticks (joining.ts).
    { key: "hold", label: "Hold payment received and logged", ch: "5.3" },
    { key: "bk_moveInDetails", label: "Move-in details sent and basic rules shared in writing", ch: "5.4" },
  ],
  movein: [
    { key: "bk_inventory", label: "Room Inventory Form gone over item by item and signed by both of you", ch: "5.4" },
    { key: "bk_rentContact", label: "Rent collected, contact information confirmed, payment logged", ch: "5.4" },
    { key: "bk_welcomeKit", label: "Welcome kit given", ch: "5.4" },
    { key: "bk_expectations", label: "Welcome and house expectations sent", ch: "5.4" },
    { key: "bk_thankCaseworker", label: "A thank-you sent to their caseworker", ch: "5.6", applies: ({ caseworker }) => !!caseworker },
    { key: "bk_firstPost", label: "First move-in posted in the group", ch: "5.4", optional: true },
  ],
};

const BOOKS = { deal: DEAL_BOOK, launch: LAUNCH_BOOK, placement: PLACEMENT_BOOK } as const;

/** The checks that apply to this step of this record: required and optional. */
export function bookChecks<F extends BookFlow>(flow: F, stepKey: string, c: CtxOf<F>): BookCheck<CtxOf<F>>[] {
  const list = ((BOOKS[flow] as Record<string, BookCheck<CtxOf<F>>[]>)[stepKey] ?? []);
  return list.filter((x) => !x.applies || x.applies(c));
}

/** The required checks as step needs, so they count like every other item a step needs. */
export function bookNeeds<F extends BookFlow>(flow: F, stepKey: string, c: CtxOf<F>, checks: Record<string, boolean> | undefined): Need[] {
  return bookChecks(flow, stepKey, c)
    .filter((x) => !x.optional)
    .map((x) => ({ label: x.label, source: "needed" as const, value: checks?.[x.key] ? "Done" : "Not yet", ok: !!checks?.[x.key] }));
}

/** Adds each deal step's required book checks to what it needs. */
export function withDealBook<S extends { key: string; needs: (d: Deal, h: House, p: Person) => Need[] }>(steps: S[]): S[] {
  return steps.map((s) => ({ ...s, needs: (d: Deal, h: House, p: Person) => [...s.needs(d, h, p), ...bookNeeds("deal", s.key, { d, h, p }, d.checks)] }));
}

/** Adds each launch or placement step's required book checks to what it needs. */
export function withBook<F extends "launch" | "placement">(flow: F, steps: FlowStep<CtxOf<F>>[]): FlowStep<CtxOf<F>>[] {
  const checksOf = (c: CtxOf<F>) => ("l" in c ? c.l.checks : (c as PlacementCtx).p.checks);
  return steps.map((s) => ({ ...s, needs: (c: CtxOf<F>) => [...s.needs(c), ...bookNeeds(flow, s.key, c, checksOf(c))] }));
}

// ---------- Run homes: the monthly rhythm ----------

export type RhythmItem = {
  key: string;
  label: string;
  ch: string;
  /** The day of the month it's due by, given the day rent is due. */
  by: (dueDay: number, daysInMonth: number) => number;
};

/** Every running house, every month (Chapters 6.1 to 6.3). */
export const RHYTHM: RhythmItem[] = [
  { key: "logged", label: "Every payment logged in the ledger with its date and amount", ch: "6.1", by: (due) => due },
  { key: "dashboard", label: "Dashboard checked the day after the due date", ch: "6.1", by: (due, n) => Math.min(due + 1, n) },
  { key: "nudge", label: "Nudge sent to every member with a balance owed", ch: "6.1", by: (due, n) => Math.min(due + 1, n) },
  { key: "landlord", label: "Landlord paid the full rent before the due date", ch: "6.1", by: (due) => due },
  { key: "checkin", label: "Mid-month check-in sent to every member around the 15th", ch: "6.2", by: () => 17 },
  { key: "strip", label: "Whole house stripped this month", ch: "6.3", by: (_d, n) => n },
  // Rent due on the 1st to the 5th: the reminder goes out late this month, for next month's rent.
  { key: "reminder", label: "Rent reminder sent to every member 5-7 days before the due date", ch: "6.1", by: (due, n) => (due > 5 ? due - 5 : n + due - 5) },
];

/** The day rent is due at a house: its own monthly plan, else the 1st. */
export function rentDueDay(h: House) {
  return h.defaultPlan?.plan === "monthly" ? h.defaultPlan.dueDay : 1;
}

export const ymOf = (day: string) => day.slice(0, 7);
const daysIn = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
const pad = (n: number) => String(n).padStart(2, "0");

/** The date each rhythm item is due by in a month. */
export function rhythmDue(h: House, ym: string, item: RhythmItem) {
  return `${ym}-${pad(item.by(rentDueDay(h), daysIn(ym)))}`;
}

export type RhythmState = "done" | "skipped" | "overdue" | "open";
export function rhythmState(h: House, ym: string, item: RhythmItem, today: string): RhythmState {
  const m = h.rhythm?.[ym];
  if (m?.done?.[item.key]) return "done";
  if (m?.skipped?.[item.key]) return "skipped";
  return rhythmDue(h, ym, item) < today ? "overdue" : "open";
}

/** A house runs the monthly rhythm once it's open. */
export const runsRhythm = (h: House) => h.status === "open" || h.status === "full";
