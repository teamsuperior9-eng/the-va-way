import { describe, expect, it } from "vitest";
import { AUTOPAY_TRIES, autopayCharge, autopayIntent, autopayParams, cardCheckout, cardSummary, declineNote, expired, setupParams, type MemberPayDoc } from "./member-pay";

const withCard: MemberPayDoc = {
  personId: "p-1", customer: "cus_1", paymentMethod: "pm_1", autopay: true, updatedAt: "2026-11-01T00:00:00Z",
  card: { brand: "visa", last4: "4242", expMonth: 12, expYear: 2029 },
};
const dec = [{ due: "2026-12-01", amount: 900 }];

describe("saving a card", () => {
  it("opens Checkout in setup mode on the member's customer, back to Rent", () => {
    const p = setupParams({ customer: "cus_1", orgName: "Sunrise", meta: { orgId: "o1", personId: "p-1" }, autopay: true, returnTo: "https://app.cobunk.com" });
    expect(p.mode).toBe("setup");
    expect(p.customer).toBe("cus_1");
    expect(p.success_url).toBe("https://app.cobunk.com/my/rent?card={CHECKOUT_SESSION_ID}");
    expect(p.metadata).toEqual({ orgId: "o1", personId: "p-1", kind: "card", autopay: "1" });
    const app = setupParams({ customer: "cus_1", orgName: "Sunrise", meta: { orgId: "o1", personId: "p-1" }, autopay: false, returnTo: "https://app.cobunk.com", app: true });
    expect(String(app.cancel_url)).toContain("/back-to-app?to=%2Fmy%2Frent&card=cancelled");
  });

  it("reads the card checkout from the webhook, and ignores rent checkouts", () => {
    const e = { account: "acct_1", data: { object: { object: "checkout.session", id: "cs_1", mode: "setup", setup_intent: "seti_1", metadata: { orgId: "o1", personId: "p-1", kind: "card", autopay: "1" } } } };
    expect(cardCheckout(e)).toEqual({ orgId: "o1", personId: "p-1", session: "cs_1", setupIntent: "seti_1", autopay: true, connected: "acct_1" });
    expect(cardCheckout({ data: { object: { object: "checkout.session", mode: "payment", metadata: { kind: "rent", orgId: "o1", personId: "p-1" } } } })).toBeNull();
    expect(cardCheckout({ data: { object: { ...e.data.object, metadata: { ...e.data.object.metadata, personId: "a/b" } } } })).toBeNull();
  });

  it("keeps only brand, last 4 and expiry", () => {
    expect(cardSummary({ id: "pm_1", card: { brand: "mastercard", last4: "4444", exp_month: 3, exp_year: 2028, fingerprint: "x" } })).toEqual({ brand: "mastercard", last4: "4444", expMonth: 3, expYear: 2028 });
    expect(cardSummary({ id: "pm_2", us_bank_account: {} })).toBeNull();
    expect(expired({ brand: "visa", last4: "1", expMonth: 11, expYear: 2026 }, "2026-11-29")).toBe(false);
    expect(expired({ brand: "visa", last4: "1", expMonth: 10, expYear: 2026 }, "2026-11-29")).toBe(true);
  });
});

describe("autopay", () => {
  it("charges rent on its due day, never early", () => {
    expect(autopayCharge(withCard, {}, dec, "2026-11-30")).toEqual({ skip: "nothing due" });
    expect(autopayCharge(withCard, {}, dec, "2026-12-01")).toEqual({ parts: dec, amount: 900, tries: 1 });
  });

  it("doesn't charge when it's off, there's no card, the team turned it off or someone else pays", () => {
    expect(autopayCharge({ ...withCard, autopay: false }, {}, dec, "2026-12-01")).toEqual({ skip: "off" });
    expect(autopayCharge({ ...withCard, card: undefined }, {}, dec, "2026-12-01")).toEqual({ skip: "no card" });
    expect(autopayCharge(withCard, { autopay: false }, dec, "2026-12-01")).toEqual({ skip: "team turned it off" });
    expect(autopayCharge(withCard, { payer: "agency" }, dec, "2026-12-01")).toEqual({ skip: "someone else pays" });
    expect(autopayCharge({ ...withCard, card: { ...withCard.card!, expYear: 2025 } }, {}, dec, "2026-12-01")).toEqual({ skip: "card expired" });
  });

  it("doesn't charge twice for the same rent, and retries a decline a few days later, then stops", () => {
    const last = { at: "2026-12-01T14:00:00Z", amount: 900, parts: "2026-12-01:900", tries: 1 };
    expect(autopayCharge({ ...withCard, lastCharge: { ...last, status: "paid" } }, {}, dec, "2026-12-02")).toEqual({ skip: "paid" });
    expect(autopayCharge({ ...withCard, lastCharge: { ...last, status: "processing" } }, {}, dec, "2026-12-02")).toEqual({ skip: "processing" });
    expect(autopayCharge({ ...withCard, lastCharge: { ...last, status: "failed" } }, {}, dec, "2026-12-02")).toEqual({ skip: "waiting to retry" });
    expect(autopayCharge({ ...withCard, lastCharge: { ...last, status: "failed" } }, {}, dec, "2026-12-04")).toEqual({ parts: dec, amount: 900, tries: 2 });
    expect(autopayCharge({ ...withCard, lastCharge: { ...last, status: "failed", tries: AUTOPAY_TRIES } }, {}, dec, "2026-12-09")).toEqual({ skip: "declined" });
    // Next month's rent is new: it's charged even after December's was declined.
    const both = [...dec, { due: "2027-01-01", amount: 900 }];
    expect(autopayCharge({ ...withCard, lastCharge: { ...last, status: "failed", tries: AUTOPAY_TRIES } }, {}, both, "2027-01-01")).toEqual({ parts: both, amount: 1800, tries: 1 });
  });

  it("charges off-session on the saved card, marked as rent from autopay", () => {
    const p = autopayParams({ amount: 900.5, customer: "cus_1", paymentMethod: "pm_1", orgName: "Sunrise", meta: { orgId: "o1", personId: "p-1", accountId: "a1" }, parts: "2026-12-01:900.5" });
    expect(p).toMatchObject({ amount: 90050, currency: "usd", off_session: true, confirm: true, customer: "cus_1", payment_method: "pm_1" });
    expect(p.metadata).toEqual({ orgId: "o1", personId: "p-1", accountId: "a1", parts: "2026-12-01:900.5", kind: "rent", autopay: "1" });
    const e = { account: "acct_1", data: { object: { object: "payment_intent", id: "pi_1", status: "succeeded", metadata: p.metadata as Record<string, string> } } };
    expect(autopayIntent(e)).toEqual({ orgId: "o1", personId: "p-1", accountId: "a1", parts: "2026-12-01:900.5", intent: "pi_1", connected: "acct_1", status: "succeeded" });
    expect(autopayIntent({ data: { object: { object: "payment_intent", metadata: { kind: "rent", orgId: "o1" } } } })).toBeNull();
  });

  it("says what to do when a charge doesn't go through", () => {
    expect(declineNote("authentication_required")).toMatch(/approve/);
    expect(declineNote("expired_card")).toMatch(/expired/);
    expect(declineNote(undefined)).toMatch(/declined/);
  });
});
