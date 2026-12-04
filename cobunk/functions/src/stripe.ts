// Stripe: each company connects its own Stripe account, and members pay rent straight into it
// (direct charges with Stripe Checkout). CoBunk never holds the money and takes no fee.
// Pure helpers with tests, plus the one function that calls Stripe's API.
// API reference: https://docs.stripe.com/api (accounts, account_links, checkout/sessions).

import { createHmac, timingSafeEqual } from "node:crypto";

export const STRIPE_API = "https://api.stripe.com/v1";

type Param = string | number | boolean | undefined | null | Param[] | { [k: string]: Param };

/** Stripe's form encoding: nested objects as a[b][c]=v, lists as a[0]=v. */
export function formBody(params: Record<string, Param>): URLSearchParams {
  const out = new URLSearchParams();
  const walk = (key: string, v: Param) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => walk(`${key}[${i}]`, x));
    else if (typeof v === "object") for (const [k, x] of Object.entries(v)) walk(`${key}[${k}]`, x);
    else out.append(key, String(v));
  };
  for (const [k, v] of Object.entries(params)) walk(k, v);
  return out;
}

export class StripeError extends Error {
  constructor(public status: number, public code: string | undefined, message: string) {
    super(message);
  }
}

/** One Stripe API request. `account` makes it on a company's connected account. */
export async function stripe<T = Record<string, unknown>>(key: string, method: "GET" | "POST", path: string, params: Record<string, Param> = {}, opts: { account?: string; idempotencyKey?: string } = {}): Promise<T> {
  const body = formBody(params);
  const url = method === "GET" && [...body.keys()].length ? `${STRIPE_API}${path}?${body}` : `${STRIPE_API}${path}`;
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  if (method === "POST") headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (opts.account) headers["Stripe-Account"] = opts.account;
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  const res = await fetch(url, { method, headers, body: method === "POST" ? body : undefined });
  const json = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
  if (!res.ok) throw new StripeError(res.status, json.error?.code, json.error?.message ?? `Stripe ${res.status}`);
  return json as T;
}

// ---------- connecting a company's Stripe account ----------

/**
 * A new connected account for a company. It gets the full Stripe Dashboard and pays its own
 * Stripe fees, and Stripe (not CoBunk) covers losses and collects what Stripe needs to know.
 */
export function newAccountParams(org: { id: string; name: string }, email?: string): Record<string, Param> {
  return {
    controller: { stripe_dashboard: { type: "full" }, fees: { payer: "account" }, losses: { payments: "stripe" }, requirement_collection: "stripe" },
    country: "US",
    email,
    business_profile: { name: org.name || undefined },
    metadata: { cobunkOrg: org.id },
  };
}

/** What CoBunk keeps about a company's Stripe account (orgs/{orgId}/stripe/account). */
export type StripeAccountDoc = {
  accountId: string;
  /** Members can pay: Stripe has what it needs and allows charges. */
  ready: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  /** Something Stripe still needs, in Stripe's words, if any. */
  needs?: string;
  /** Emulators or no STRIPE_SECRET_KEY: nothing is real. */
  test?: true;
  updatedAt: string;
};

export function accountDoc(a: Record<string, unknown>, now: string): StripeAccountDoc {
  const req = (a.requirements ?? {}) as { currently_due?: string[]; disabled_reason?: string | null };
  const charges = a.charges_enabled === true;
  const details = a.details_submitted === true;
  const due = req.currently_due ?? [];
  return {
    accountId: String(a.id ?? ""),
    ready: charges && details,
    detailsSubmitted: details,
    chargesEnabled: charges,
    payoutsEnabled: a.payouts_enabled === true,
    ...(req.disabled_reason ? { needs: String(req.disabled_reason) } : due.length ? { needs: `${due.length} ${due.length === 1 ? "item" : "items"} to finish in Stripe` } : {}),
    updatedAt: now,
  };
}

/** Where Stripe may send people back to: only CoBunk's own addresses. */
export function allowedOrigin(origin: unknown, allowed: string): string | null {
  if (typeof origin !== "string") return null;
  let o: string;
  try {
    o = new URL(origin).origin;
  } catch {
    return null;
  }
  const list = allowed.split(",").map((x) => x.trim().replace(/\/$/, "")).filter(Boolean);
  return list.includes(o) ? o : null;
}

// ---------- a member paying rent ----------

/** Stripe Checkout for a rent payment, made on the company's own account. Amounts in dollars. */
export function checkoutParams(input: {
  orgName: string; houseAddress: string; parts: { due: string; amount: number; charge?: string; label?: string }[]; partsText: string;
  meta: { orgId: string; personId: string; accountId: string }; email?: string; returnTo: string;
  /** Paid from the iPhone / Android app: Stripe ends on /back-to-app, which hands the member back to the app. */
  app?: boolean;
}): Record<string, Param> {
  const rent = (paid: string) => input.app
    ? `${input.returnTo}/back-to-app?to=${encodeURIComponent("/my/rent")}&paid=${paid}`
    : `${input.returnTo}/my/rent?paid=${paid}`;
  return {
    mode: "payment",
    line_items: input.parts.map((p) => ({
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: Math.round(p.amount * 100),
        product_data: { name: p.charge ? `${(p.label ?? "Fee").slice(0, 60)}, due ${p.due}` : `Rent due ${p.due}`, description: input.houseAddress ? `${input.houseAddress}, ${input.orgName}` : input.orgName },
      },
    })),
    customer_email: input.email,
    success_url: rent("{CHECKOUT_SESSION_ID}"),
    cancel_url: rent("cancelled"),
    client_reference_id: input.meta.personId,
    metadata: { ...input.meta, parts: input.partsText, kind: "rent" },
    payment_intent_data: { description: `Rent, ${input.orgName}`, metadata: { ...input.meta, kind: "rent" } },
  };
}

// ---------- a hold payment or deposit, from a pay link (no account needed) ----------

export type PayLinkKind = "hold" | "deposit";
const KIND_NAME: Record<PayLinkKind, string> = { hold: "Hold payment", deposit: "Deposit" };

/** Stripe Checkout for one pay link, made on the company's own account. Amount in dollars. */
export function payLinkParams(input: {
  kind: PayLinkKind; amount: number; orgName: string; houseAddress: string; payerName: string;
  meta: { orgId: string; token: string }; returnTo: string;
}): Record<string, Param> {
  const name = `${KIND_NAME[input.kind]} for ${input.houseAddress || input.orgName}`;
  return {
    mode: "payment",
    line_items: [{
      quantity: 1,
      price_data: { currency: "usd", unit_amount: Math.round(input.amount * 100), product_data: { name, description: `For ${input.payerName}, ${input.orgName}` } },
    }],
    success_url: `${input.returnTo}/pay/${input.meta.token}?paid={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.returnTo}/pay/${input.meta.token}?paid=cancelled`,
    metadata: { orgId: input.meta.orgId, token: input.meta.token, kind: input.kind },
    payment_intent_data: { description: `${name}, ${input.orgName}`, metadata: { orgId: input.meta.orgId, token: input.meta.token, kind: input.kind } },
  };
}

export type PayLinkCheckout = { orgId: string; token: string; kind: PayLinkKind; session: string; connected?: string; paid: boolean };

/** The pay link a Checkout Session event is about, or null if it isn't one. */
export function payLinkCheckout(event: { account?: string; data?: { object?: Record<string, unknown> } }): PayLinkCheckout | null {
  const s = event.data?.object ?? {};
  const m = (s.metadata ?? {}) as Record<string, string>;
  if (s.object !== "checkout.session" || (m.kind !== "hold" && m.kind !== "deposit") || !m.orgId || !m.token) return null;
  if (m.orgId.includes("/") || !/^[A-Za-z0-9]{32,64}$/.test(m.token)) return null;
  return { orgId: m.orgId, token: m.token, kind: m.kind, session: String(s.id ?? ""), connected: event.account, paid: s.payment_status === "paid" };
}

// ---------- webhooks ----------

/**
 * Checks a webhook really came from Stripe: the Stripe-Signature header's v1 signature is an
 * HMAC-SHA256 of "{timestamp}.{raw body}" with the endpoint's signing secret, made within 5 minutes.
 */
export function verifySignature(rawBody: string | Buffer, header: string | undefined, secret: string, nowSeconds: number, tolerance = 300): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowSeconds - t) > tolerance) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${typeof rawBody === "string" ? rawBody : rawBody.toString("utf8")}`).digest();
  return sigs.some((s) => {
    const got = Buffer.from(s, "hex");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export type RentCheckout = { orgId: string; personId: string; accountId: string; parts: string; session: string; connected?: string; paid: boolean };

/** The rent payment a Checkout Session event is about, or null if it isn't one of CoBunk's. */
export function rentCheckout(event: { account?: string; data?: { object?: Record<string, unknown> } }): RentCheckout | null {
  const s = event.data?.object ?? {};
  const m = (s.metadata ?? {}) as Record<string, string>;
  if (s.object !== "checkout.session" || m.kind !== "rent" || !m.orgId || !m.personId || !m.accountId || !m.parts) return null;
  if ([m.orgId, m.personId, m.accountId].some((x) => x.includes("/"))) return null;
  return { orgId: m.orgId, personId: m.personId, accountId: m.accountId, parts: m.parts, session: String(s.id ?? ""), connected: event.account, paid: s.payment_status === "paid" };
}
