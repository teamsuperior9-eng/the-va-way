// CoBunk's own subscriptions, on CoBunk's own Stripe account (not a company's connected account).
// Pure helpers with tests; index.ts makes the calls. API reference: https://docs.stripe.com/api
// (prices, customers, checkout/sessions in subscription mode, subscriptions, billing_portal/sessions).

import { planOf, priceKey, type BillingDoc, type Plan, type PlanKey } from "./plans";

type Obj = Record<string, unknown>;

/** A new price for a plan, found again later by its lookup key. */
export function priceParams(plan: Plan) {
  return {
    currency: "usd",
    unit_amount: Math.round(plan.price * 100),
    recurring: { interval: "month" },
    lookup_key: priceKey(plan.key),
    product_data: { name: `CoBunk ${plan.name}` },
    metadata: { cobunkPlan: plan.key },
  };
}

/** Stripe needs a trial end at least 48 hours away; a shorter one isn't worth carrying over. */
const MIN_TRIAL_MS = 49 * 3_600_000;

/** Seconds to pass as the subscription's trial end, so the first charge waits for the free trial to end. */
export function trialEndFor(trialEnds: string | null, now: number): number | undefined {
  if (!trialEnds) return undefined;
  const t = Date.parse(trialEnds);
  return t - now >= MIN_TRIAL_MS ? Math.floor(t / 1000) : undefined;
}

/** Stripe Checkout for a company's subscription. It comes back to Settings → Billing. */
export function subscribeParams(o: { orgId: string; plan: PlanKey; priceId: string; customerId: string; returnTo: string; trialEnd?: number }) {
  return {
    mode: "subscription",
    customer: o.customerId,
    client_reference_id: o.orgId,
    line_items: [{ price: o.priceId, quantity: 1 }],
    subscription_data: { metadata: { orgId: o.orgId, plan: o.plan }, trial_end: o.trialEnd },
    metadata: { orgId: o.orgId, plan: o.plan, kind: "subscription" },
    success_url: `${o.returnTo}/settings/billing?billing=done`,
    cancel_url: `${o.returnTo}/settings/billing?billing=cancelled`,
  };
}

const iso = (sec: unknown) => (typeof sec === "number" ? new Date(sec * 1000).toISOString() : undefined);
const idOf = (x: unknown) => (typeof x === "string" ? x : typeof x === "object" && x && typeof (x as Obj).id === "string" ? String((x as Obj).id) : undefined);

/** What CoBunk keeps about a subscription, from Stripe's subscription object. */
export function subscriptionDoc(sub: Obj, now: string): BillingDoc {
  const item = ((sub.items as Obj | undefined)?.data as Obj[] | undefined)?.[0];
  const price = item?.price as Obj | undefined;
  const fromKey = typeof price?.lookup_key === "string" ? String(price.lookup_key).match(/^cobunk_([a-z]+)_monthly/)?.[1] : undefined;
  const plan = planOf((sub.metadata as Obj | undefined)?.plan)?.key ?? planOf(fromKey)?.key;
  // Newer Stripe API versions keep the period on the item; older ones on the subscription.
  const periodEnd = iso(item?.current_period_end ?? sub.current_period_end);
  const out: BillingDoc = { status: String(sub.status ?? "incomplete"), customerId: idOf(sub.customer), subscriptionId: idOf(sub.id), cancelAtPeriodEnd: sub.cancel_at_period_end === true, updatedAt: now };
  if (plan) out.plan = plan;
  if (periodEnd) out.periodEnd = periodEnd;
  return out;
}

/** The company a billing event is about, and the subscription to look up, or null for anything else. */
export function billingEvent(event: { type?: string; data?: { object?: Obj } }): { orgId: string; subscriptionId: string } | null {
  const o = event.data?.object ?? {};
  const okOrg = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(x);
  if (event.type === "checkout.session.completed") {
    const meta = (o.metadata ?? {}) as Obj;
    const subId = idOf(o.subscription);
    return o.mode === "subscription" && meta.kind === "subscription" && okOrg(meta.orgId) && subId ? { orgId: meta.orgId, subscriptionId: subId } : null;
  }
  if (event.type?.startsWith("customer.subscription.")) {
    const orgId = ((o.metadata ?? {}) as Obj).orgId;
    const subId = idOf(o.id);
    return okOrg(orgId) && subId ? { orgId, subscriptionId: subId } : null;
  }
  return null;
}
