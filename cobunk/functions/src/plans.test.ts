import { describe, expect, it } from "vitest";
import { access, bedsIn, planFor, planOf, planProblem, PLANS, TRIAL_DAYS } from "./plans";
import { billingEvent, priceParams, subscribeParams, subscriptionDoc, trialEndFor } from "./billing";

const DAY = 86_400_000;
const START = Date.parse("2026-11-01T12:00:00.000Z");

describe("CoBunk's plans", () => {
  it("are $49, $149 and $349 a month, for 12, 50 and any number of beds", () => {
    expect(PLANS.map((p) => [p.key, p.price, p.beds])).toEqual([["starter", 49, 12], ["growth", 149, 50], ["portfolio", 349, null]]);
    expect(TRIAL_DAYS).toBe(14);
  });

  it("fit a company by its beds", () => {
    const houses = [{ status: "open", rooms: [{ beds: [1, 2] }, { beds: [3] }] }, { status: "launching", rooms: [{ beds: [4] }] }, { rooms: [{ beds: [] }] }, {}, { status: "deal", rooms: [{ beds: [5, 6] }] }, { status: "lead", rooms: [{ beds: [7] }] }];
    expect(bedsIn(houses)).toBe(4);
    expect(planFor(12).key).toBe("starter");
    expect(planFor(13).key).toBe("growth");
    expect(planFor(51).key).toBe("portfolio");
    expect(planProblem(planOf("starter")!, 12)).toBeNull();
    expect(planProblem(planOf("starter")!, 13)).toMatch(/up to 12 beds, and your houses have 13/);
    expect(planProblem(planOf("portfolio")!, 900)).toBeNull();
  });
});

describe("what a company can do", () => {
  it("is everything during the 14-day free trial, with the days counted down", () => {
    expect(access(START, null, START)).toMatchObject({ kind: "trial", writable: true, bedLimit: null, daysLeft: 14, trialEnds: "2026-11-15T12:00:00.000Z" });
    expect(access(START, null, START + 3 * DAY + 5)).toMatchObject({ kind: "trial", daysLeft: 11 });
    expect(access(START, null, START + 14 * DAY - 1)).toMatchObject({ kind: "trial", daysLeft: 1 });
  });

  it("is read-only once the trial ends without a plan, or the plan has ended", () => {
    expect(access(START, null, START + 14 * DAY)).toMatchObject({ kind: "ended", writable: false });
    expect(access(START, { status: "canceled", plan: "growth", updatedAt: "" }, START + 30 * DAY)).toMatchObject({ kind: "ended", writable: false, plan: null });
    expect(access(START, { status: "incomplete_expired", updatedAt: "" }, START + 30 * DAY).writable).toBe(false);
  });

  it("follows the plan once subscribed, including while Stripe retries a card", () => {
    expect(access(START, { status: "active", plan: "starter", updatedAt: "" }, START + 40 * DAY)).toMatchObject({ kind: "subscribed", writable: true, bedLimit: 12 });
    // Subscribed during the trial: Stripe calls it trialing, and the plan's bed limit applies.
    expect(access(START, { status: "trialing", plan: "growth", updatedAt: "" }, START + 2 * DAY)).toMatchObject({ kind: "subscribed", bedLimit: 50 });
    expect(access(START, { status: "past_due", plan: "portfolio", updatedAt: "" }, START + 40 * DAY)).toMatchObject({ kind: "past_due", writable: true, bedLimit: null });
  });

  it("isn't limited for a company set up before plans", () => {
    expect(access(null, null, START)).toMatchObject({ kind: "legacy", writable: true, bedLimit: null });
  });
});

describe("subscribing with Stripe", () => {
  it("makes one monthly price per plan, in cents", () => {
    expect(priceParams(planOf("growth")!)).toMatchObject({ currency: "usd", unit_amount: 14900, recurring: { interval: "month" }, lookup_key: "cobunk_growth_monthly_v1", product_data: { name: "CoBunk Growth" } });
  });

  it("waits to charge until the free trial ends, when there's enough of it left", () => {
    const ends = "2026-11-15T12:00:00.000Z";
    expect(trialEndFor(ends, Date.parse(ends) - 3 * DAY)).toBe(Date.parse(ends) / 1000);
    expect(trialEndFor(ends, Date.parse(ends) - DAY)).toBeUndefined();
    expect(trialEndFor(null, START)).toBeUndefined();
    const p = subscribeParams({ orgId: "org-1", plan: "starter", priceId: "price_1", customerId: "cus_1", returnTo: "https://cobunk.com", trialEnd: 1_800_000_000 });
    expect(p).toMatchObject({
      mode: "subscription", customer: "cus_1", line_items: [{ price: "price_1", quantity: 1 }],
      subscription_data: { metadata: { orgId: "org-1", plan: "starter" }, trial_end: 1_800_000_000 },
      success_url: "https://cobunk.com/settings/billing?billing=done", cancel_url: "https://cobunk.com/settings/billing?billing=cancelled",
    });
  });

  it("keeps what matters from Stripe's subscription", () => {
    const sub = {
      id: "sub_1", object: "subscription", status: "active", customer: "cus_1", cancel_at_period_end: true, metadata: { orgId: "org-1" },
      items: { data: [{ id: "si_1", current_period_end: 1_800_000_000, price: { id: "price_1", lookup_key: "cobunk_portfolio_monthly_v1" } }] },
    };
    expect(subscriptionDoc(sub, "now")).toEqual({
      status: "active", plan: "portfolio", customerId: "cus_1", subscriptionId: "sub_1", cancelAtPeriodEnd: true,
      periodEnd: new Date(1_800_000_000_000).toISOString(), updatedAt: "now",
    });
    // Older API versions: the period sits on the subscription, and the plan in its metadata.
    expect(subscriptionDoc({ id: "sub_2", status: "past_due", customer: { id: "cus_2" }, current_period_end: 1_800_000_000, metadata: { plan: "starter" } }, "now")).toMatchObject({ plan: "starter", customerId: "cus_2", periodEnd: new Date(1_800_000_000_000).toISOString() });
  });

  it("reads which company an event is about, and ignores the rest", () => {
    expect(billingEvent({ type: "checkout.session.completed", data: { object: { mode: "subscription", subscription: "sub_1", metadata: { kind: "subscription", orgId: "org-1" } } } })).toEqual({ orgId: "org-1", subscriptionId: "sub_1" });
    expect(billingEvent({ type: "customer.subscription.deleted", data: { object: { id: "sub_1", metadata: { orgId: "org-1" } } } })).toEqual({ orgId: "org-1", subscriptionId: "sub_1" });
    expect(billingEvent({ type: "checkout.session.completed", data: { object: { mode: "payment", metadata: { kind: "rent", orgId: "org-1" } } } })).toBeNull();
    expect(billingEvent({ type: "customer.subscription.updated", data: { object: { id: "sub_1", metadata: { orgId: "../x" } } } })).toBeNull();
    expect(billingEvent({ type: "invoice.paid", data: { object: {} } })).toBeNull();
  });
});
