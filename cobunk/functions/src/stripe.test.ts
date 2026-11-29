import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { accountDoc, allowedOrigin, checkoutParams, formBody, newAccountParams, payLinkCheckout, payLinkParams, rentCheckout, verifySignature } from "./stripe";

describe("talking to Stripe", () => {
  it("sends nested settings the way Stripe reads them", () => {
    const b = formBody({ a: 1, controller: { fees: { payer: "account" } }, items: [{ q: 1 }, { q: 2 }], skip: undefined, no: null });
    expect([...b.entries()]).toEqual([["a", "1"], ["controller[fees][payer]", "account"], ["items[0][q]", "1"], ["items[1][q]", "2"]]);
  });

  it("makes each company's Stripe account their own: full dashboard, their fees, Stripe covers losses", () => {
    const p = newAccountParams({ id: "org-1", name: "Sunrise" }, "ana@example.com");
    expect(p).toMatchObject({
      controller: { stripe_dashboard: { type: "full" }, fees: { payer: "account" }, losses: { payments: "stripe" }, requirement_collection: "stripe" },
      email: "ana@example.com", metadata: { cobunkOrg: "org-1" },
    });
  });

  it("says a company can take rent once Stripe allows charges", () => {
    expect(accountDoc({ id: "acct_1", charges_enabled: true, details_submitted: true, payouts_enabled: false, requirements: { currently_due: [] } }, "now")).toEqual({
      accountId: "acct_1", ready: true, detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: false, updatedAt: "now",
    });
    const half = accountDoc({ id: "acct_1", charges_enabled: false, details_submitted: false, requirements: { currently_due: ["external_account", "tos_acceptance.date"] } }, "now");
    expect(half).toMatchObject({ ready: false, needs: "2 items to finish in Stripe" });
  });

  it("only sends people back to CoBunk's own addresses", () => {
    expect(allowedOrigin("https://cobunk.com/settings", "https://cobunk.com, https://cobunk-app.web.app/")).toBe("https://cobunk.com");
    expect(allowedOrigin("https://cobunk-app.web.app", "https://cobunk.com,https://cobunk-app.web.app")).toBe("https://cobunk-app.web.app");
    expect(allowedOrigin("https://evil.example", "https://cobunk.com")).toBeNull();
    expect(allowedOrigin("not a url", "https://cobunk.com")).toBeNull();
    expect(allowedOrigin(undefined, "https://cobunk.com")).toBeNull();
  });

  it("builds a rent checkout in cents, one line per due date, that comes back to the member app", () => {
    const p = checkoutParams({
      orgName: "Sunrise", houseAddress: "77 Oak Ct", parts: [{ due: "2026-11-01", amount: 512.5 }], partsText: "2026-11-01:512.5",
      meta: { orgId: "org", personId: "p-roy", accountId: "acc-1" }, returnTo: "https://cobunk.com",
    });
    expect(p).toMatchObject({
      mode: "payment",
      line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: 51250, product_data: { name: "Rent due 2026-11-01" } } }],
      success_url: "https://cobunk.com/my/rent?paid={CHECKOUT_SESSION_ID}",
      cancel_url: "https://cobunk.com/my/rent?paid=cancelled",
      metadata: { orgId: "org", personId: "p-roy", accountId: "acc-1", parts: "2026-11-01:512.5", kind: "rent" },
    });
    expect(p).not.toHaveProperty("payment_intent_data.application_fee_amount");
  });
});

describe("Stripe's webhook", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const sign = (t: number, b = body, s = secret) => `t=${t},v1=${createHmac("sha256", s).update(`${t}.${b}`).digest("hex")}`;

  it("is believed only with a fresh signature made with the endpoint's secret", () => {
    const now = 1_800_000_000;
    expect(verifySignature(body, sign(now), secret, now)).toBe(true);
    expect(verifySignature(Buffer.from(body), `t=${now},v1=deadbeef,${sign(now).split(",")[1]}`, secret, now + 10)).toBe(true);
    expect(verifySignature(body, sign(now), secret, now + 301)).toBe(false);
    expect(verifySignature(body + " ", sign(now), secret, now)).toBe(false);
    expect(verifySignature(body, sign(now, body, "whsec_other"), secret, now)).toBe(false);
    expect(verifySignature(body, undefined, secret, now)).toBe(false);
    expect(verifySignature(body, sign(now), "", now)).toBe(false);
  });

  it("reads CoBunk's rent checkouts and ignores everything else", () => {
    const ev = (meta: Record<string, string>, extra: Record<string, unknown> = {}) => ({
      account: "acct_1", data: { object: { object: "checkout.session", id: "cs_1", payment_status: "paid", metadata: meta, ...extra } },
    });
    const meta = { kind: "rent", orgId: "org", personId: "p-roy", accountId: "acc-1", parts: "2026-11-01:900" };
    expect(rentCheckout(ev(meta))).toEqual({ ...meta, kind: undefined, session: "cs_1", connected: "acct_1", paid: true, orgId: "org" });
    expect(rentCheckout(ev(meta, { payment_status: "unpaid" }))?.paid).toBe(false);
    expect(rentCheckout(ev({ ...meta, kind: "other" }))).toBeNull();
    expect(rentCheckout(ev({ ...meta, orgId: "org/../x" }))).toBeNull();
    expect(rentCheckout({ data: { object: { object: "payment_intent" } } })).toBeNull();
  });

  it("makes a pay link checkout from the saved link, and reads it back", () => {
    const token = "Pa3dEfGhJkLmNpQrStUvWxYz23456789";
    const p = payLinkParams({ kind: "deposit", amount: 300, orgName: "Sunrise", houseAddress: "77 Oak Ct", payerName: "Dee", meta: { orgId: "org", token }, returnTo: "https://app.cobunk.com" });
    expect(p).toMatchObject({ mode: "payment", metadata: { orgId: "org", token, kind: "deposit" } });
    expect((p.line_items as { price_data: { unit_amount: number; product_data: { name: string } } }[])[0].price_data).toMatchObject({ unit_amount: 30000, product_data: { name: "Deposit for 77 Oak Ct" } });
    expect(p.success_url).toBe(`https://app.cobunk.com/pay/${token}?paid={CHECKOUT_SESSION_ID}`);
    const ev = (meta: Record<string, string>, extra: Record<string, unknown> = {}) => ({ account: "acct_1", data: { object: { object: "checkout.session", id: "cs_2", payment_status: "paid", metadata: meta, ...extra } } });
    expect(payLinkCheckout(ev({ orgId: "org", token, kind: "hold" }))).toEqual({ orgId: "org", token, kind: "hold", session: "cs_2", connected: "acct_1", paid: true });
    expect(payLinkCheckout(ev({ orgId: "org", token, kind: "rent" }))).toBeNull();
    expect(payLinkCheckout(ev({ orgId: "org", token: "short", kind: "deposit" }))).toBeNull();
    expect(payLinkCheckout(ev({ orgId: "a/b", token, kind: "deposit" }))).toBeNull();
    expect(rentCheckout(ev({ orgId: "org", token, kind: "deposit" }))).toBeNull();
  });
});
