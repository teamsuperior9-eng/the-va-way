// The guided placement: six steps from inquiry to move-in, with the same written rules for everyone.

import type { AppState, Bed, House, Person, Placement, RentPlanKind } from "./types";
import { has, type FlowStep, type Need } from "./flow";
import { withBook } from "./book-checks";

export type PlacementCtx = { p: Placement; person: Person; s: AppState; house?: House; bed?: Bed; caseworker?: Person };

const yes = (v: boolean | undefined, label: string, source: Need["source"] = "needed"): Need => ({ label, source, value: v ? "Done" : "Not yet", ok: !!v });

export type RentPlan = RentPlanKind;
export const RENT_PLAN_LABEL: Record<RentPlan, string> = { weekly: "Weekly", biweekly: "Every two weeks", monthly: "Monthly" };

/** What each payment is on a plan, from the monthly bed price. Rounded up to the next dollar,
 *  so a year of weekly payments is never less than 12 monthly ones. */
export function planAmount(monthly: number, plan: RentPlan) {
  if (plan === "weekly") return Math.ceil((monthly * 12) / 52);
  if (plan === "biweekly") return Math.ceil((monthly * 12) / 26);
  return monthly;
}

/** Weekly plans are due Fridays and monthly plans on the 1st, unless the house has its own default. */
export const DEFAULT_DUE: Record<RentPlan, number> = { weekly: 5, biweekly: 5, monthly: 1 };
export function dueDayFor(house: House | undefined, plan: RentPlan) {
  return house?.defaultPlan && house.defaultPlan.plan === plan ? house.defaultPlan.dueDay : DEFAULT_DUE[plan];
}

/**
 * The first payment covers move-in day up to the first regular due date, so nobody pays twice.
 * Monthly plans due on the 1st: the rest of the month. Weekly plans: the days until the first payday.
 */
export function firstPayment(monthly: number, plan: RentPlan, moveIn: string, dueDay: number): { amount: number; until: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(moveIn);
  if (!m) return null;
  const start = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  const next = new Date(start);
  if (plan === "monthly") {
    next.setDate(1);
    next.setMonth(next.getMonth() + (Number(m[3]) >= dueDay ? 1 : 0));
    next.setDate(Math.min(dueDay, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  } else {
    next.setDate(next.getDate() + 1 + ((dueDay - ((start.getDay() + 1) % 7) + 7) % 7));
  }
  const days = Math.round((next.getTime() - start.getTime()) / 86400000);
  const monthDays = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const amount = plan === "monthly" ? Math.ceil((monthly * days) / monthDays) : Math.ceil(((monthly * 12) / 365) * days);
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = new Date(next);
  lastDay.setDate(lastDay.getDate() - 1);
  return { amount: Math.min(amount, plan === "monthly" ? monthly : amount), until: `${lastDay.getFullYear()}-${pad(lastDay.getMonth() + 1)}-${pad(lastDay.getDate())}` };
}

export function firstPaymentText(price: number, plan: RentPlan, moveIn: string, house?: House) {
  const f = firstPayment(price, plan, moveIn, dueDayFor(house, plan));
  if (!f) return "Needs a move-in date";
  const until = new Date(f.until + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `$${f.amount.toLocaleString()} for move-in day through ${until}`;
}

/** Rent for the rest of the move-in month. */
export function proRated(monthly: number, moveIn: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(moveIn);
  if (!m) return monthly;
  const days = new Date(Number(m[1]), Number(m[2]), 0).getDate();
  const left = days - Number(m[3]) + 1;
  return Math.round((monthly * left) / days);
}

export function placementCtx(s: AppState, p: Placement): PlacementCtx | null {
  const person = s.people.find((x) => x.id === p.personId);
  if (!person) return null;
  const house = s.houses.find((h) => h.id === p.houseId);
  const bed = house?.rooms.flatMap((r) => r.beds).find((b) => b.id === p.bedId);
  return { p, person, s, house, bed, caseworker: s.people.find((x) => x.id === p.caseworkerId) };
}

export function bedName(house?: House, bed?: Bed) {
  if (!house || !bed) return "";
  const room = house.rooms.find((r) => r.beds.some((b) => b.id === bed.id));
  return `${house.address} · ${room?.name ?? ""}, bed ${bed.label}`;
}

export const PLACEMENT_STEPS: FlowStep<PlacementCtx>[] = withBook("placement", [
  {
    key: "inquiry",
    title: "Inquiry",
    owner: "VA",
    what: "Save the person once. A referral links them to their caseworker.",
    automatic: ["Adds them to the waitlist", "Their caseworker sees the status in the portal"],
    needs: ({ p, person, caseworker }) => [
      { label: "Name", source: "record", value: person.name, ok: has(person.name) },
      { label: "Phone or email", source: "record", value: person.phone || person.email, ok: has(person.phone) || has(person.email) },
      { label: "Wants to move by", source: "needed", value: p.fields.wantsBy, ok: has(p.fields.wantsBy) },
      ...(p.source === "referral" ? [{ label: "Caseworker", source: "record" as const, value: caseworker ? `${caseworker.name}${caseworker.company ? " · " + caseworker.company : ""}` : "", ok: !!caseworker }] : []),
    ],
  },
  {
    key: "application",
    title: "Application",
    owner: "VA",
    what: "The same questions for everyone. They can fill it in on their phone, or you can fill it in with them.",
    automatic: ["Starts the documents checklist, with a task for the VA"],
    needs: ({ p }) => [
      yes(p.checks.applied, "Application filled in"),
      { label: "Move-in date", source: "needed", value: p.fields.moveIn, ok: has(p.fields.moveIn) },
      yes(p.checks.rulesRead, "Read the house rules"),
    ],
  },
  {
    key: "documents",
    title: "Documents",
    owner: "VA",
    what: "Collect a photo ID and proof of income. Any lawful source of income counts the same way.",
    automatic: ["A reminder task if anything is still missing", "Tells you when everything is in"],
    needs: ({ p }) => [yes(p.checks.id, "Photo ID"), yes(p.checks.income, "Proof of income"), yes(p.checks.consent, "Background check consent signed")],
  },
  {
    key: "screening",
    title: "Screening decision",
    owner: "Owner",
    what: "Decide with your written screening rules and choose the bed. If the answer is no, the reason must be one of those rules.",
    automatic: ["Approved: holds the bed and moves on to the agreement", "Not approved: saves the rule it was based on and frees the bed"],
    needs: ({ p, s, bed, house }) => {
      const rules = s.settings.screeningRules;
      const passed = rules.filter((r) => p.screen[r.id] === "pass").length;
      return [
        { label: "Screening rules", source: "record", value: `${passed} of ${rules.length} passed`, ok: rules.length > 0 && passed === rules.length },
        { label: "Bed", source: "needed", value: bed ? bedName(house, bed) : "", ok: !!bed },
      ];
    },
  },
  {
    key: "agreement",
    title: "Agreement & deposit",
    owner: "VA",
    what: "The membership agreement and house rules are signed, and the deposit goes into the separate deposit account.",
    automatic: ["A move-in task for the house manager on the move-in date"],
    needs: ({ p, bed, house, s }) => {
      const plan = (p.fields.plan as RentPlan) || "";
      const price = bed?.price ?? 0;
      return [
        { label: "Bed", source: "record", value: bed ? bedName(house, bed) : "", ok: !!bed },
        { label: "Rent plan", source: "needed", value: plan ? `${RENT_PLAN_LABEL[plan]} · $${planAmount(price, plan).toLocaleString()}` : "", ok: !!plan },
        { label: "First payment", source: "calculated", value: firstPaymentText(price, plan || "monthly", p.fields.moveIn, house), ok: has(p.fields.moveIn) },
        { label: "Deposit", source: "record", value: `$${s.settings.deposit.toLocaleString()} · held apart`, ok: true },
        yes(p.checks.agreement, "Agreement signed"),
        yes(p.checks.deposit, "Deposit paid"),
      ];
    },
  },
  {
    key: "movein",
    title: "Move-in",
    owner: "House manager",
    what: "Hand over the keys, walk the room together with photos, and show them the house.",
    automatic: ["Their window lights up on the Room board", "They become a member on their record", "Their caseworker is told they moved in"],
    link: { href: () => "/rooms", label: "Open the Room board" },
    needs: ({ p }) => [
      { label: "Move-in date", source: "record", value: p.fields.moveIn, ok: has(p.fields.moveIn) },
      yes(p.checks.keys, "Keys handed over"),
      yes(p.checks.walkthrough, "Room walk-through photos"),
    ],
  },
]);

export const SOURCE_APPLICANT: Record<Placement["source"], string> = {
  referral: "Referral",
  facebook: "Facebook listing",
  website: "Your website",
  walk_in: "Walk-in or call",
  other: "Other",
};

/** Simple list status for the waitlist. */
export function placementLabel(p: Placement): { text: string; tone: string } {
  if (p.status === "moved_in") return { text: "Moved in", tone: "dark" };
  if (p.status === "declined") return { text: "Not approved", tone: "r" };
  if (p.status === "withdrawn") return { text: "Withdrew", tone: "" };
  if (p.decision === "approved") return { text: p.step >= 5 ? "Moving in" : "Approved", tone: "g" };
  if (p.step === 3) return { text: "Screening", tone: "b" };
  if (p.step === 2) return { text: "Documents needed", tone: "y" };
  return { text: "New", tone: "" };
}
