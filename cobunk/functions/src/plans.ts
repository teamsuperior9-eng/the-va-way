// CoBunk's own plans: what a company pays CoBunk each month, and whether it can still make
// changes. Shared by the app and the functions (pure, no Node or browser APIs).
//
// A new company gets a free trial of everything, with no card. After the trial it needs a
// subscription in good standing to keep changing its records; until then everything stays
// readable, members can still pay rent and send repair requests, and nothing is deleted.
// firestore.rules enforces the same thing (see paidUp there), so keep the two in step.

export type PlanKey = "starter" | "growth" | "portfolio";
export type Plan = { key: PlanKey; name: string; price: number; beds: number | null; blurb: string };

export const TRIAL_DAYS = 14;

export const PLANS: Plan[] = [
  { key: "starter", name: "Starter", price: 49, beds: 12, blurb: "Up to 12 beds" },
  { key: "growth", name: "Growth", price: 149, beds: 50, blurb: "Up to 50 beds" },
  { key: "portfolio", name: "Portfolio", price: 349, beds: null, blurb: "Unlimited beds" },
];

export const planOf = (key: unknown): Plan | undefined => PLANS.find((p) => p.key === key);

/** Stripe's subscription statuses that keep a company going. past_due: Stripe is still retrying the card. */
export const GOOD_STATUSES = ["active", "trialing", "past_due"] as const;

/** orgs/{orgId}/billing/subscription, written only by the billing functions. */
export type BillingDoc = {
  status: string;
  plan?: PlanKey;
  customerId?: string;
  subscriptionId?: string;
  /** When the current month (or Stripe's trial) ends. */
  periodEnd?: string;
  cancelAtPeriodEnd?: boolean;
  test?: true;
  updatedAt: string;
};

export type Access = {
  /** legacy: set up before plans existed, so nothing is limited. */
  kind: "legacy" | "trial" | "subscribed" | "past_due" | "ended";
  /** Can the team change records? */
  writable: boolean;
  /** The plan being paid for, once subscribed. */
  plan: Plan | null;
  /** Most beds the plan allows; null for no limit (trial, Portfolio, legacy). */
  bedLimit: number | null;
  trialEnds: string | null;
  /** Days left in the free trial, counting part of a day as one (14 when it starts, 1 on its last day). */
  daysLeft: number | null;
  sub: BillingDoc | null;
};

const DAY = 86_400_000;

/** Where a company stands, from when its trial started (ms; null for a legacy company) and its subscription. */
export function access(trialStart: number | null, sub: BillingDoc | null | undefined, now: number): Access {
  const s = sub ?? null;
  const good = !!s && (GOOD_STATUSES as readonly string[]).includes(s.status);
  const plan = good ? planOf(s!.plan) ?? null : null;
  const base = { plan, bedLimit: plan?.beds ?? null, sub: s };
  const trialEndsMs = trialStart === null ? null : trialStart + TRIAL_DAYS * DAY;
  const trialEnds = trialEndsMs === null ? null : new Date(trialEndsMs).toISOString();
  const inTrial = trialEndsMs !== null && now < trialEndsMs;
  const daysLeft = inTrial ? Math.ceil((trialEndsMs! - now) / DAY) : null;
  if (good) return { ...base, kind: s!.status === "past_due" ? "past_due" : "subscribed", writable: true, trialEnds, daysLeft };
  if (trialStart === null) return { ...base, kind: "legacy", writable: true, trialEnds, daysLeft };
  if (inTrial) return { ...base, kind: "trial", writable: true, trialEnds, daysLeft };
  return { ...base, kind: "ended", writable: false, trialEnds, daysLeft };
}

/** Houses still a lead or in a deal aren't the company's yet, so their beds don't count. */
const NOT_YET = ["lead", "deal"];

/** Beds in the houses a company runs or is launching: what a plan's limit counts. */
export function bedsIn(houses: { status?: unknown; rooms?: { beds?: unknown[] }[] }[]): number {
  return houses
    .filter((h) => !NOT_YET.includes(String(h.status)))
    .reduce((n, h) => n + (h.rooms ?? []).reduce((m, r) => m + (r.beds?.length ?? 0), 0), 0);
}

/** Why a plan can't be chosen for this many beds, or null if it fits. */
export function planProblem(plan: Plan, beds: number): string | null {
  if (plan.beds === null || beds <= plan.beds) return null;
  return `${plan.name} is for up to ${plan.beds} beds, and your houses have ${beds}. Pick a bigger plan, or remove beds first.`;
}

/** The smallest plan that fits this many beds. */
export const planFor = (beds: number): Plan => PLANS.find((p) => !planProblem(p, beds)) ?? PLANS[PLANS.length - 1];

/** Stripe price lookup keys, one per plan. A new price (say, a change of price) gets a new version. */
export const priceKey = (plan: PlanKey) => `cobunk_${plan}_monthly_v1`;
