// A member's saved card and autopay, on the company's own Stripe account (like rent Checkout).
//   orgs/{orgId}/memberPay/{personId}   written only by these functions; the member and the team read it
// Saving a card is Stripe Checkout in setup mode. Autopay charges the saved card off-session on the
// day rent is due (autopayRent, once a day), and records the payment like any online rent payment.
// Pure helpers with tests; index.ts makes the calls.
// API reference: https://docs.stripe.com/api (checkout/sessions mode=setup, setup_intents, payment_intents).

type Param = string | number | boolean | undefined | null | Param[] | { [k: string]: Param };

export type SavedCard = { brand: string; last4: string; expMonth: number; expYear: number; test?: true };

export type LastCharge = {
  at: string;
  amount: number;
  /** The due dates it was for, like partsText ("2026-12-01:900"). */
  parts: string;
  status: "paid" | "failed" | "processing";
  /** For a failed charge: what to do, in plain words. */
  note?: string;
  intent?: string;
  tries: number;
};

/** orgs/{orgId}/memberPay/{personId}. */
export type MemberPayDoc = {
  personId: string;
  /** The member as a Stripe customer on the company's account. */
  customer?: string;
  paymentMethod?: string;
  card?: SavedCard;
  autopay: boolean;
  lastCharge?: LastCharge;
  updatedAt: string;
};

/** Tries per due date before autopay stops and asks the member to pay themselves. */
export const AUTOPAY_TRIES = 2;
/** Days between tries after a card is declined. */
export const RETRY_DAYS = 3;
export const AUTOPAY_MAX = 50000;

const back = (returnTo: string, app: boolean | undefined, q: string) => app
  ? `${returnTo}/back-to-app?to=${encodeURIComponent("/my/rent")}&card=${q}`
  : `${returnTo}/my/rent?card=${q}`;

/** The member as a Stripe customer on the company's account. */
export function customerParams(input: { orgId: string; personId: string; name: string; email?: string }): Record<string, Param> {
  return { name: input.name || undefined, email: input.email, metadata: { cobunkOrg: input.orgId, cobunkPerson: input.personId } };
}

/** Stripe Checkout that saves a card for rent, with no charge. */
export function setupParams(input: {
  customer: string; orgName: string; meta: { orgId: string; personId: string }; autopay: boolean; returnTo: string; app?: boolean;
}): Record<string, Param> {
  const meta = { ...input.meta, kind: "card", autopay: input.autopay ? "1" : "0" };
  return {
    mode: "setup",
    customer: input.customer,
    payment_method_types: ["card"],
    success_url: back(input.returnTo, input.app, "{CHECKOUT_SESSION_ID}"),
    cancel_url: back(input.returnTo, input.app, "cancelled"),
    client_reference_id: input.meta.personId,
    metadata: meta,
    setup_intent_data: { description: `Card for rent, ${input.orgName}`, metadata: meta },
  };
}

export type CardCheckout = { orgId: string; personId: string; session: string; setupIntent: string; autopay: boolean; connected?: string };

/** The saved card a Checkout Session event is about, or null if it isn't one. */
export function cardCheckout(event: { account?: string; data?: { object?: Record<string, unknown> } }): CardCheckout | null {
  const s = event.data?.object ?? {};
  const m = (s.metadata ?? {}) as Record<string, string>;
  if (s.object !== "checkout.session" || s.mode !== "setup" || m.kind !== "card" || !m.orgId || !m.personId) return null;
  if ([m.orgId, m.personId].some((x) => x.includes("/"))) return null;
  const si = typeof s.setup_intent === "string" ? s.setup_intent : String((s.setup_intent as { id?: string } | null)?.id ?? "");
  if (!si) return null;
  return { orgId: m.orgId, personId: m.personId, session: String(s.id ?? ""), setupIntent: si, autopay: m.autopay === "1", connected: event.account };
}

/** Brand, last 4 and expiry from a Stripe PaymentMethod. Null if it isn't a card. */
export function cardSummary(pm: unknown): SavedCard | null {
  const c = (pm as { card?: { brand?: string; last4?: string; exp_month?: number; exp_year?: number } } | null)?.card;
  if (!c?.last4) return null;
  return { brand: String(c.brand ?? "card"), last4: String(c.last4), expMonth: Number(c.exp_month ?? 0), expYear: Number(c.exp_year ?? 0) };
}

/** A card past its expiry month. */
export function expired(c: SavedCard, today: string) {
  const [y, m] = today.split("-").map(Number);
  return c.expYear < y || (c.expYear === y && c.expMonth < m);
}

/** Charges the saved card for rent, now, without the member there. Amount in dollars. */
export function autopayParams(input: {
  amount: number; customer: string; paymentMethod: string; orgName: string;
  meta: { orgId: string; personId: string; accountId: string }; parts: string;
}): Record<string, Param> {
  return {
    amount: Math.round(input.amount * 100),
    currency: "usd",
    customer: input.customer,
    payment_method: input.paymentMethod,
    off_session: true,
    confirm: true,
    description: `Rent, ${input.orgName} (autopay)`,
    metadata: { ...input.meta, parts: input.parts, kind: "rent", autopay: "1" },
  };
}

export type AutopayIntent = { orgId: string; personId: string; accountId: string; parts: string; intent: string; connected?: string; status: string };

/** The autopay charge a PaymentIntent event is about, or null if it isn't one. */
export function autopayIntent(event: { account?: string; data?: { object?: Record<string, unknown> } }): AutopayIntent | null {
  const pi = event.data?.object ?? {};
  const m = (pi.metadata ?? {}) as Record<string, string>;
  if (pi.object !== "payment_intent" || m.kind !== "rent" || m.autopay !== "1" || !m.orgId || !m.personId || !m.accountId || !m.parts) return null;
  if ([m.orgId, m.personId, m.accountId].some((x) => x.includes("/"))) return null;
  return { orgId: m.orgId, personId: m.personId, accountId: m.accountId, parts: m.parts, intent: String(pi.id ?? ""), connected: event.account, status: String(pi.status ?? "") };
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86400000);

/**
 * Whether autopay charges today, and for what: only rent due today or earlier, never early, and
 * not again for the same due dates after a payment or too many declines.
 */
export function autopayCharge(
  doc: Pick<MemberPayDoc, "autopay" | "card" | "paymentMethod" | "customer" | "lastCharge">,
  acct: { autopay?: boolean; payer?: string },
  parts: { due: string; amount: number }[],
  today: string,
): { parts: { due: string; amount: number }[]; amount: number; tries: number } | { skip: string } {
  if (!doc.autopay) return { skip: "off" };
  if (!doc.card || !doc.paymentMethod || !doc.customer) return { skip: "no card" };
  if (acct.autopay === false) return { skip: "team turned it off" };
  if (acct.payer && acct.payer !== "member") return { skip: "someone else pays" };
  if (expired(doc.card, today)) return { skip: "card expired" };
  const due = parts.filter((p) => p.due <= today && p.amount > 0);
  const amount = Math.round(due.reduce((n, p) => n + p.amount, 0) * 100) / 100;
  if (!due.length || !(amount > 0)) return { skip: "nothing due" };
  if (amount > AUTOPAY_MAX) return { skip: "too much" };
  const text = due.map((p) => `${p.due}:${p.amount}`).join(",");
  const last = doc.lastCharge;
  if (last && last.parts === text) {
    if (last.status === "processing") return { skip: "processing" };
    if (last.status === "paid") return { skip: "paid" };
    if (last.tries >= AUTOPAY_TRIES) return { skip: "declined" };
    if (daysBetween(last.at, today) < RETRY_DAYS) return { skip: "waiting to retry" };
    return { parts: due, amount, tries: last.tries + 1 };
  }
  return { parts: due, amount, tries: 1 };
}

/** What to tell the member when an autopay charge doesn't go through. */
export function declineNote(code?: string): string {
  if (code === "authentication_required") return "Your bank wants you to approve this payment. Pay it yourself on the Rent page.";
  if (code === "expired_card") return "Your card has expired. Save a new card, or pay another way.";
  if (code === "insufficient_funds") return "Your card didn't have enough money on it. Pay another way, or save a different card.";
  return "Your card was declined. Pay another way, or save a different card.";
}
