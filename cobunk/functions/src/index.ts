// CoBunk's server code.
//   sendMail      when the app saves an email to orgs/{orgId}/outbox/{id}: check it, look up who
//                 it goes to, and send it through Resend
//   findRentals   houses listed for rent in an area (RentCast), for Leads → Find leads
//   lookupOwner   who owns a house, from public records (RentCast)
//   connectStripe, refreshStripe   a company connects its own Stripe account to take rent online
//   payRent       a member pays what they owe through Stripe Checkout, into the company's account
//   stripeWebhook Stripe says a payment went through: record it on the member's rent
//   webForm       a message from a company's website contact form (cobunk.com/form/{orgId}, in an
//                 iframe on their site): check it and save it to orgs/{orgId}/webInquiries/{id}
//
// The app never chooses the recipient or the sender. The function reads the address from the
// person or invite record, sends from "Company via CoBunk" at MAIL_FROM, sets reply-to to the
// team member who wrote it, and counts it against the company's daily limit (mailCounts/{orgId},
// which no one can read or write from the app).

import { createHash, randomBytes } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import { BLOCKED, buildEmail, canSend, dayKey, mailProblem, nextCount, validAddress, type Email, type OutboxDoc, type TeamRole } from "./compose";
import { deliver } from "./resend";
import { currentAccount, dayString, dueRows, onlinePayments, partsText, readParts, toPay, total, type OnlineMethod, type Schedule } from "./rent";
import { accountDoc, allowedOrigin, checkoutParams, newAccountParams, rentCheckout, stripe, verifySignature, type RentCheckout, type StripeAccountDoc } from "./stripe";
import { billingEvent, priceParams, subscribeParams, subscriptionDoc, trialEndFor } from "./billing";
import { GOOD_STATUSES, access, bedsIn, planOf, planProblem, priceKey, type BillingDoc, type Plan } from "./plans";
import { FORM_MESSAGES, IP_HOUR_LIMIT, ORG_DAY_LIMIT, dayOf, formProblem, hourOf, ipHashInput, isBot, newInquiry, nextWindowCount, readForm, readInput, tooQuick } from "./webform";
import { MONTH_LIMIT, RENTCAST_BASE, addressKey, findProblem, keepFits, listingParams, monthKey, nextMonthCount, sampleFinds, sampleOwner, toFinds, toOwner, usedThisMonth, type FindQuery, type OwnerRecord } from "./rentcast";

initializeApp();

const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
const MAIL_FROM = defineString("MAIL_FROM", { default: "mail@cobunk.com", description: "The address CoBunk sends from. Its domain must be verified in Resend." });

/** In the emulator, emails are written to the log instead of being sent. */
const emulated = () => process.env.FUNCTIONS_EMULATOR === "true";

export const sendMail = onDocumentCreated(
  { document: "orgs/{orgId}/outbox/{id}", secrets: [RESEND_API_KEY], maxInstances: 5, timeoutSeconds: 60 },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const { orgId } = event.params;
    const db = getFirestore();
    const ref = snap.ref;
    const now = new Date().toISOString();

    // Take the email and count it, once, even if this runs twice for the same document.
    const claim = await db.runTransaction(async (tx): Promise<Email | null> => {
      const cur = await tx.get(ref);
      const d = cur.data() as OutboxDoc | undefined;
      if (!d || d.status !== "queued") return null;
      const block = (error: string) => { tx.update(ref, { status: "blocked", error, sentAt: now }); return null; };
      const key = d.kind === "message" ? d.personId : d.inviteEmail;
      if (typeof key !== "string" || !key || key.includes("/")) return block(d.kind === "message" ? BLOCKED.noPerson : BLOCKED.noInvite);

      const [org, member, counter] = await Promise.all([
        tx.get(db.doc(`orgs/${orgId}`)),
        tx.get(db.doc(`orgs/${orgId}/members/${d.createdBy}`)),
        tx.get(db.doc(`mailCounts/${orgId}`)),
      ]);
      if (!member.exists) return block(BLOCKED.notTeam);
      const sender = member.data() as { name?: string; email?: string; role?: TeamRole };
      if (!canSend(d.kind, sender.role)) return block(BLOCKED.role);
      if (mailProblem({ subject: String(d.subject ?? ""), text: String(d.text ?? "") })) return block(BLOCKED.bad);

      let to: string | undefined;
      if (d.kind === "message") {
        const person = await tx.get(db.doc(`orgs/${orgId}/people/${d.personId}`));
        if (!person.exists) return block(BLOCKED.noPerson);
        to = String(person.data()?.email ?? "").trim().toLowerCase();
        if (!validAddress(to)) return block(BLOCKED.noEmail);
      } else {
        const list = d.kind === "invite" ? "invites" : d.kind === "partnerInvite" ? "caseworkerInvites" : "residentInvites";
        const invite = await tx.get(db.doc(`orgs/${orgId}/${list}/${d.inviteEmail}`));
        if (!invite.exists) return block(BLOCKED.noInvite);
        to = String(invite.data()?.email ?? "");
        if (!validAddress(to)) return block(BLOCKED.noInvite);
      }

      const today = dayKey(now);
      const count = nextCount(counter.data(), today);
      if (count === null) return block(BLOCKED.limit);
      tx.set(counter.ref, { day: today, count });
      tx.update(ref, { status: "sending", to });

      return buildEmail({
        fromAddress: MAIL_FROM.value(),
        orgName: String(org.data()?.name ?? ""),
        sender: { name: String(sender.name ?? ""), email: String(sender.email ?? "") },
        to,
        subject: d.subject,
        text: d.text,
      });
    });
    if (!claim) return;

    const key = emulated() ? "" : RESEND_API_KEY.value();
    try {
      if (!key) {
        logger.info("Email not sent (no RESEND_API_KEY, or running in the emulator)", { orgId, id: event.params.id, ...claim });
        await ref.update({ status: "sent", sentAt: new Date().toISOString(), test: true });
        return;
      }
      await deliver(key, claim, `${orgId}/${event.params.id}`);
      await ref.update({ status: "sent", sentAt: new Date().toISOString() });
    } catch (e) {
      logger.error("Email failed", { orgId, id: event.params.id, error: String(e) });
      await ref.update({ status: "failed", error: "The email service didn't take it. Try again in a few minutes, or copy it and send it yourself.", sentAt: new Date().toISOString() });
    }
  },
);

// ---------- RentCast: houses listed for rent, and who owns a house ----------
// The key stays here on the server. Each search or owner lookup is one RentCast request, counted
// against the company's monthly limit in rentcastCounts/{orgId} (no one can read or write it from
// the app). With no RENTCAST_API_KEY, or in the emulator, both return made-up sample results.

/** Where a company stands with CoBunk's plans (see plans.ts), from its trial start and subscription. */
async function orgAccess(orgId: string) {
  const db = getFirestore();
  const [org, sub] = await Promise.all([db.doc(`orgs/${orgId}`).get(), db.doc(`orgs/${orgId}/billing/subscription`).get()]);
  const t = org.get("trialStart") as { toMillis?: () => number } | undefined;
  return access(typeof t?.toMillis === "function" ? t.toMillis() : null, sub.data() as BillingDoc | undefined, Date.now());
}
const TRIAL_ENDED = "The company's free trial has ended. An owner can choose a plan in Settings → Billing; all your records are still here.";

const RENTCAST_API_KEY = defineSecret("RENTCAST_API_KEY");

type Use = { sample: true } | { sample: false; key: string; used: number; refund: () => Promise<void> };

/** Checks the caller is on the company's team and the company can still write. The RentCast key, or "" for samples. */
async function rentcastTeam(uid: string | undefined, orgId: unknown): Promise<{ orgId: string; key: string }> {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (typeof orgId !== "string" || !orgId || orgId.includes("/")) throw new HttpsError("invalid-argument", "Which company?");
  const member = await getFirestore().doc(`orgs/${orgId}/members/${uid}`).get();
  if (!member.exists) throw new HttpsError("permission-denied", "Only people on the team can search.");
  if (!(await orgAccess(orgId)).writable) throw new HttpsError("failed-precondition", TRIAL_ENDED);
  return { orgId, key: emulated() ? "" : RENTCAST_API_KEY.value() };
}

/** Takes one request from this month's allowance. */
async function takeRentcast(orgId: string, key: string): Promise<Use> {
  if (!key) return { sample: true };
  const db = getFirestore();
  const ref = db.doc(`rentcastCounts/${orgId}`);
  const month = monthKey(new Date().toISOString());
  const used = await db.runTransaction(async (tx) => {
    const n = nextMonthCount((await tx.get(ref)).data(), month);
    if (n !== null) tx.set(ref, { month, count: n });
    return n;
  });
  if (used === null) throw new HttpsError("resource-exhausted", `Your company has used its ${MONTH_LIMIT} RentCast searches this month. They start again on the 1st.`);
  const refund = async () => {
    await db.runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data();
      if (d?.month === month && d.count > 0) tx.set(ref, { month, count: d.count - 1 });
    });
  };
  return { sample: false, key, used, refund };
}

async function rentcast(key: string, path: string, params: URLSearchParams): Promise<unknown> {
  const res = await fetch(`${RENTCAST_BASE}${path}?${params}`, { headers: { "X-Api-Key": key, Accept: "application/json" } });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`RentCast ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/**
 * Houses listed for rent in an area. The filters RentCast can't apply (owner-listed only) and a
 * second check of the rest run here, after the fetch (keepFits in rentcast.ts).
 */
export const findRentals = onCall({ secrets: [RENTCAST_API_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, query } = (req.data ?? {}) as { orgId?: string; query?: FindQuery };
  if (!query || typeof query !== "object") throw new HttpsError("invalid-argument", "What should CoBunk search for?");
  const problem = findProblem(query);
  if (problem) throw new HttpsError("invalid-argument", problem);
  const team = await rentcastTeam(req.auth?.uid, orgId);
  const use = await takeRentcast(team.orgId, team.key);
  if (use.sample) return { finds: sampleFinds(query, new Date().toISOString()), sample: true, used: 0, limit: MONTH_LIMIT };
  try {
    return { finds: keepFits(toFinds(await rentcast(use.key, "/listings/rental/long-term", listingParams(query))), query), sample: false, used: use.used, limit: MONTH_LIMIT };
  } catch (e) {
    logger.error("RentCast search failed", { orgId, error: String(e) });
    await use.refund();
    throw new HttpsError("unavailable", "RentCast didn't answer. Try again in a minute.");
  }
});

/**
 * Who owns a house, from public records: names, owner or company, mailing address. Each answer
 * is kept per company and address in rentcastOwners/{orgId}_{hash} (server only, like
 * rentcastCounts), so looking up the same house again doesn't use another request.
 */
export const lookupOwner = onCall({ secrets: [RENTCAST_API_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, address } = (req.data ?? {}) as { orgId?: string; address?: string };
  if (typeof address !== "string" || address.trim().length < 6 || address.length > 200) throw new HttpsError("invalid-argument", "Add the house's full address.");
  const team = await rentcastTeam(req.auth?.uid, orgId);
  if (!team.key) return { owner: sampleOwner(address), sample: true, used: 0, limit: MONTH_LIMIT };
  const db = getFirestore();
  const cacheRef = db.doc(`rentcastOwners/${team.orgId}_${createHash("sha256").update(addressKey(address)).digest("hex").slice(0, 40)}`);
  const cached = await cacheRef.get();
  if (cached.exists) {
    const count = await db.doc(`rentcastCounts/${team.orgId}`).get();
    return { owner: (cached.get("owner") as OwnerRecord | null) ?? null, sample: false, cached: true, used: usedThisMonth(count.data(), monthKey(new Date().toISOString())), limit: MONTH_LIMIT };
  }
  const use = await takeRentcast(team.orgId, team.key);
  if (use.sample) return { owner: sampleOwner(address), sample: true, used: 0, limit: MONTH_LIMIT };
  try {
    // A single-property lookup sends only the address (RentCast: "omit all other query parameters").
    const owner = toOwner(await rentcast(use.key, "/properties", new URLSearchParams({ address: address.trim().replace(/\s+/g, " ") })));
    await cacheRef.set({ owner, address: address.trim(), at: new Date().toISOString() });
    return { owner, sample: false, used: use.used, limit: MONTH_LIMIT };
  } catch (e) {
    logger.error("RentCast owner lookup failed", { orgId, error: String(e) });
    await use.refund();
    throw new HttpsError("unavailable", "RentCast didn't answer. Try again in a minute.");
  }
});

// ---------- Stripe: rent paid online, straight into the company's own Stripe account ----------
// A company owner connects (or creates) the company's Stripe account through Stripe's own
// sign-up. Members then pay rent with Stripe Checkout as a direct charge on that account: the
// money never passes through CoBunk, and CoBunk takes no fee. The amount is worked out here from
// the rent records, never taken from the app. When Stripe says the money arrived, stripeWebhook
// records the payment; the team's app then marks the bed paid and logs it (settleOnline).
// With no STRIPE_SECRET_KEY, or in the emulator, nothing is real: connecting marks the company
// as connected in test mode, and paying records the payment at once, marked "no money moved".

const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY");
const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET");
const APP_ORIGINS = defineString("APP_ORIGINS", { default: "https://app.cobunk.com,https://cobunk.com,https://cobunk-app.web.app", description: "Comma-separated addresses the app runs at. Stripe only sends people back to these." });

const stripeKey = () => (emulated() ? "" : STRIPE_SECRET_KEY.value());
const origins = () => (emulated() ? `${APP_ORIGINS.value()},http://localhost:3100,http://127.0.0.1:3100` : APP_ORIGINS.value());
const okId = (x: unknown): x is string => typeof x === "string" && !!x && !x.includes("/") && x.length < 200;

async function teamRole(orgId: unknown, uid: string | undefined) {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (!okId(orgId)) throw new HttpsError("invalid-argument", "Which company?");
  const m = await getFirestore().doc(`orgs/${orgId}/members/${uid}`).get();
  if (!m.exists) throw new HttpsError("permission-denied", "Only people on the team can do that.");
  return m.data() as { role?: TeamRole; email?: string };
}

/** Opens Stripe's sign-up for the company's own Stripe account (an owner only). */
export const connectStripe = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, origin } = (req.data ?? {}) as { orgId?: string; origin?: string };
  const me = await teamRole(orgId, req.auth?.uid);
  if (me.role !== "owner") throw new HttpsError("permission-denied", "Only an owner can connect the company's Stripe account.");
  const back = allowedOrigin(origin, origins());
  if (!back) throw new HttpsError("invalid-argument", "CoBunk can't send you back to this address after Stripe.");
  const db = getFirestore();
  const ref = db.doc(`orgs/${orgId}/stripe/account`);
  const now = new Date().toISOString();
  const key = stripeKey();
  if (!key) {
    const doc: StripeAccountDoc = { accountId: `acct_test_${orgId!.slice(0, 16)}`, ready: true, detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: true, test: true, updatedAt: now };
    await ref.set(doc);
    return { url: `${back}/settings/integrations?stripe=done`, test: true };
  }
  try {
    let accountId = (await ref.get()).data()?.accountId as string | undefined;
    if (!accountId || accountId.startsWith("acct_test_")) {
      const org = await db.doc(`orgs/${orgId}`).get();
      const a = await stripe(key, "POST", "/accounts", newAccountParams({ id: orgId!, name: String(org.data()?.name ?? "") }, me.email), { idempotencyKey: `cobunk-account-${orgId}` });
      accountId = String(a.id);
      await ref.set(accountDoc(a, now));
    }
    const link = await stripe<{ url: string }>(key, "POST", "/account_links", {
      account: accountId, type: "account_onboarding",
      refresh_url: `${back}/settings/integrations?stripe=again`, return_url: `${back}/settings/integrations?stripe=done`,
    });
    return { url: link.url };
  } catch (e) {
    logger.error("Stripe connect failed", { orgId, error: String(e) });
    throw new HttpsError("unavailable", "Stripe didn't answer. Try again in a minute.");
  }
});

/** Asks Stripe whether the company's account can take payments yet. */
export const refreshStripe = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId } = (req.data ?? {}) as { orgId?: string };
  await teamRole(orgId, req.auth?.uid);
  const ref = getFirestore().doc(`orgs/${orgId}/stripe/account`);
  const cur = (await ref.get()).data() as StripeAccountDoc | undefined;
  const key = stripeKey();
  if (!cur || cur.test || !key) return { account: cur ?? null };
  try {
    const doc = accountDoc(await stripe(key, "GET", `/accounts/${cur.accountId}`), new Date().toISOString());
    await ref.set(doc);
    return { account: doc };
  } catch (e) {
    logger.error("Stripe refresh failed", { orgId, error: String(e) });
    throw new HttpsError("unavailable", "Stripe didn't answer. Try again in a minute.");
  }
});

type RentAccountDoc = Schedule & { personId?: string; houseId: string; payer?: string };

/** A member's current rent account and the payments toward it, from the records. */
async function rentFor(orgId: string, personId: string) {
  const db = getFirestore();
  const accounts = (await db.collection(`orgs/${orgId}/accounts`).where("personId", "==", personId).get()).docs.map((d) => d.data() as RentAccountDoc);
  const acct = currentAccount(accounts, personId);
  if (!acct) return null;
  const [byAccount, byPerson] = await Promise.all([
    db.collection(`orgs/${orgId}/payments`).where("accountId", "==", acct.id).get(),
    db.collection(`orgs/${orgId}/payments`).where("personId", "==", personId).get(),
  ]);
  const seen = new Map<string, { amount: number; forDue: string }>();
  for (const d of [...byAccount.docs, ...byPerson.docs]) seen.set(d.id, d.data() as { amount: number; forDue: string });
  return { acct, payments: [...seen.values()] };
}

/** Saves the payments an online payment covered, once, and shows them in the member's app right away. */
async function recordRent(rc: RentCheckout, method: OnlineMethod, test = false): Promise<number> {
  const db = getFirestore();
  const acct = (await db.doc(`orgs/${rc.orgId}/accounts/${rc.accountId}`).get()).data() as RentAccountDoc | undefined;
  if (!acct || acct.personId !== rc.personId) {
    logger.error("Online payment for a rent account that doesn't match", { orgId: rc.orgId, accountId: rc.accountId, session: rc.session });
    return 0;
  }
  const parts = readParts(rc.parts);
  const now = new Date().toISOString();
  const docs = onlinePayments({ orgId: rc.orgId, account: { id: acct.id, personId: acct.personId, houseId: acct.houseId }, parts, session: rc.session, method, now, test });
  const portalRef = db.doc(`orgs/${rc.orgId}/portal/${rc.personId}`);
  return db.runTransaction(async (tx) => {
    const refs = docs.map((p) => db.doc(`orgs/${rc.orgId}/payments/${p.id}`));
    const [portal, ...existing] = await Promise.all([tx.get(portalRef), ...refs.map((r) => tx.get(r))]);
    const fresh = docs.filter((_, i) => !existing[i].exists);
    const order = Date.now();
    fresh.forEach((p, i) => tx.set(db.doc(`orgs/${rc.orgId}/payments/${p.id}`), { ...p, _o: order + i }));
    if (fresh.length && portal.exists) {
      const shown = (portal.data()?.payments ?? []) as { id: string }[];
      const add = fresh.map((p) => ({ id: p.id, amount: p.amount, on: p.on, forDue: p.forDue, method: p.method, label: p.label }));
      tx.update(portalRef, { payments: [...add, ...shown.filter((x) => !add.some((a) => a.id === x.id))].slice(0, 24) });
    }
    return fresh.length;
  });
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A member pays what they owe now (or their next rent, early). Returns Stripe Checkout's address. */
export const payRent = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId, origin, today: theirToday } = (req.data ?? {}) as { orgId?: string; origin?: string; today?: string };
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (!okId(orgId)) throw new HttpsError("invalid-argument", "Which house?");
  const back = allowedOrigin(origin, origins());
  if (!back) throw new HttpsError("invalid-argument", "CoBunk can't send you back to this address after paying.");
  const db = getFirestore();
  const [resident, stripeDoc, org] = await Promise.all([db.doc(`orgs/${orgId}/residents/${uid}`).get(), db.doc(`orgs/${orgId}/stripe/account`).get(), db.doc(`orgs/${orgId}`).get()]);
  if (!resident.exists) throw new HttpsError("permission-denied", "Only members of this house can pay rent here.");
  const personId = String(resident.data()?.personId ?? "");
  const sa = stripeDoc.data() as StripeAccountDoc | undefined;
  if (!sa?.ready) throw new HttpsError("failed-precondition", "Your house doesn't take rent online yet. Pay the usual way.");
  const rent = await rentFor(orgId, personId);
  if (!rent) throw new HttpsError("failed-precondition", "Your rent plan isn't set up yet. Ask your house manager.");
  if (rent.acct.payer && rent.acct.payer !== "member") throw new HttpsError("failed-precondition", "Someone else pays your rent, so there's nothing for you to pay here.");
  // The member's own date if it's within a day of the server's (time zones), so "due today" matches their app.
  const server = dayString(new Date());
  const today = typeof theirToday === "string" && ISO_DAY.test(theirToday) && Math.abs(Date.parse(theirToday) - Date.parse(server)) <= 86400000 ? theirToday : server;
  const parts = toPay(dueRows(rent.acct, rent.payments, today, 0), today);
  const amount = total(parts);
  if (!parts.length || !(amount > 0)) throw new HttpsError("failed-precondition", "There's nothing to pay right now.");
  if (amount > 50000) throw new HttpsError("failed-precondition", "That's more than CoBunk takes online. Ask your house manager.");
  const meta = { orgId: orgId!, personId, accountId: rent.acct.id };

  const key = stripeKey();
  if (!key || sa.test) {
    await recordRent({ ...meta, parts: partsText(parts), session: `test-${Date.now()}-${uid.slice(0, 8)}`, paid: true }, "card", true);
    return { test: true, amount, url: `${back}/my/rent?paid=test` };
  }
  try {
    const house = (await db.doc(`orgs/${orgId}/houses/${rent.acct.houseId}`).get()).data();
    const s = await stripe<{ url: string }>(key, "POST", "/checkout/sessions", checkoutParams({
      orgName: String(org.data()?.name ?? ""), houseAddress: String(house?.address ?? ""), parts, partsText: partsText(parts),
      meta, email: typeof req.auth?.token.email === "string" ? req.auth.token.email : undefined, returnTo: back,
    }), { account: sa.accountId });
    return { amount, url: s.url };
  } catch (e) {
    logger.error("Stripe checkout failed", { orgId, error: String(e) });
    throw new HttpsError("unavailable", "Payments aren't working right now. Try again in a few minutes, or pay the usual way.");
  }
});

/** Stripe calls this when a payment goes through or fails, or a company's account changes. */
export const stripeWebhook = onRequest({ secrets: [STRIPE_WEBHOOK_SECRET], maxInstances: 10, timeoutSeconds: 30 }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).send("POST only"); return; }
  if (!verifySignature(req.rawBody, req.get("stripe-signature"), STRIPE_WEBHOOK_SECRET.value(), Math.floor(Date.now() / 1000))) {
    res.status(400).send("Bad signature");
    return;
  }
  const event = JSON.parse(req.rawBody.toString("utf8")) as { type?: string; account?: string; data?: { object?: Record<string, unknown> } };
  const db = getFirestore();
  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const rc = rentCheckout(event);
      // A bank payment completes the checkout unpaid and succeeds days later; it's recorded then.
      const bank = event.type === "checkout.session.async_payment_succeeded";
      if (rc && (rc.paid || bank)) {
        const sa = (await db.doc(`orgs/${rc.orgId}/stripe/account`).get()).data() as StripeAccountDoc | undefined;
        if (!sa || sa.accountId !== rc.connected) logger.error("Payment from a Stripe account that isn't the company's", { orgId: rc.orgId, account: rc.connected });
        else await recordRent(rc, bank ? "bank" : "card");
      }
    } else if (event.type === "checkout.session.async_payment_failed") {
      const rc = rentCheckout(event);
      if (rc) logger.warn("A bank payment for rent failed", { orgId: rc.orgId, personId: rc.personId, session: rc.session });
    } else if (event.type === "account.updated") {
      const a = event.data?.object ?? {};
      const orgId = (a.metadata as Record<string, string> | undefined)?.cobunkOrg;
      if (okId(orgId)) {
        const ref = db.doc(`orgs/${orgId}/stripe/account`);
        const cur = (await ref.get()).data() as StripeAccountDoc | undefined;
        if (cur?.accountId === a.id) await ref.set(accountDoc(a, new Date().toISOString()));
      }
    }
    res.json({ received: true });
  } catch (e) {
    logger.error("Stripe webhook failed", { type: event.type, error: String(e) });
    res.status(500).send("Try again");
  }
});

// ---------- CoBunk's own plans: companies pay CoBunk, on CoBunk's own Stripe account ----------
// A new company gets a free trial (orgs/{orgId}.trialStart, set when it's created). To keep
// changing records after that, an owner subscribes with Stripe Checkout. Stripe then tells
// billingWebhook (an endpoint for CoBunk's own account, not connected accounts) about every
// change, and orgs/{orgId}/billing/subscription is kept matching Stripe. firestore.rules reads it.
// With no STRIPE_SECRET_KEY, or in the emulator, subscribing turns the plan on in test mode.

const STRIPE_BILLING_WEBHOOK_SECRET = defineSecret("STRIPE_BILLING_WEBHOOK_SECRET");
const GOOD: readonly string[] = GOOD_STATUSES;
const isGood = (b?: BillingDoc | null) => !!b && GOOD.includes(b.status);
const billingRef = (orgId: string) => getFirestore().doc(`orgs/${orgId}/billing/subscription`);

async function bedCount(orgId: string) {
  return bedsIn((await getFirestore().collection(`orgs/${orgId}/houses`).get()).docs.map((d) => d.data()));
}

async function ownerOnly(orgId: unknown, uid: string | undefined, what: string) {
  const me = await teamRole(orgId, uid);
  if (me.role !== "owner") throw new HttpsError("permission-denied", `Only an owner can ${what}.`);
  return me;
}

/** The Stripe price for a plan, made the first time anyone picks it. */
async function priceFor(key: string, plan: Plan): Promise<string> {
  const found = await stripe<{ data: { id: string }[] }>(key, "GET", "/prices", { lookup_keys: [priceKey(plan.key)], active: true, limit: 1 });
  if (found.data[0]) return found.data[0].id;
  return (await stripe<{ id: string }>(key, "POST", "/prices", priceParams(plan), { idempotencyKey: `cobunk-price-${priceKey(plan.key)}` })).id;
}

/** Opens Stripe Checkout for a plan. Subscribing during the free trial charges nothing until it ends. */
export const subscribe = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, plan: planKey, origin } = (req.data ?? {}) as { orgId?: string; plan?: string; origin?: string };
  const me = await ownerOnly(orgId, req.auth?.uid, "choose the company's plan");
  const plan = planOf(planKey);
  if (!plan) throw new HttpsError("invalid-argument", "Which plan?");
  const back = allowedOrigin(origin, origins());
  if (!back) throw new HttpsError("invalid-argument", "CoBunk can't send you back to this address after Stripe.");
  const ref = billingRef(orgId!);
  const cur = (await ref.get()).data() as BillingDoc | undefined;
  const real = cur && !cur.test ? cur : undefined;
  const key = stripeKey();
  // A test plan (no Stripe key at the time) gives way to a real one once there's a key.
  if (isGood(key ? real : cur)) throw new HttpsError("failed-precondition", "The company already has a plan. Switch plans instead.");
  const problem = planProblem(plan, await bedCount(orgId!));
  if (problem) throw new HttpsError("failed-precondition", problem);
  const now = new Date().toISOString();
  if (!key) {
    const doc: BillingDoc = { status: "active", plan: plan.key, test: true, periodEnd: new Date(Date.now() + 30 * 86_400_000).toISOString(), cancelAtPeriodEnd: false, updatedAt: now };
    await ref.set(doc);
    return { url: `${back}/settings/billing?billing=test`, test: true };
  }
  try {
    let customerId = real?.customerId;
    if (!customerId) {
      const org = await getFirestore().doc(`orgs/${orgId}`).get();
      const c = await stripe(key, "POST", "/customers", { name: String(org.data()?.name ?? "") || undefined, email: me.email, metadata: { cobunkOrg: orgId! } }, { idempotencyKey: `cobunk-customer-${orgId}` });
      customerId = String(c.id);
      await ref.set({ status: real?.status ?? "none", customerId, updatedAt: now });
    }
    const where = await orgAccess(orgId!);
    const session = await stripe<{ url: string }>(key, "POST", "/checkout/sessions", subscribeParams({
      orgId: orgId!, plan: plan.key, priceId: await priceFor(key, plan), customerId, returnTo: back,
      trialEnd: where.kind === "trial" ? trialEndFor(where.trialEnds, Date.now()) : undefined,
    }));
    return { url: session.url };
  } catch (e) {
    logger.error("Subscribe failed", { orgId, error: String(e) });
    throw new HttpsError("unavailable", "Stripe didn't answer. Try again in a minute.");
  }
});

/** Moves a subscribed company to another plan. Stripe charges or credits the difference. */
export const changePlan = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, plan: planKey } = (req.data ?? {}) as { orgId?: string; plan?: string };
  await ownerOnly(orgId, req.auth?.uid, "change the company's plan");
  const plan = planOf(planKey);
  if (!plan) throw new HttpsError("invalid-argument", "Which plan?");
  const ref = billingRef(orgId!);
  const cur = (await ref.get()).data() as BillingDoc | undefined;
  if (!cur || !isGood(cur)) throw new HttpsError("failed-precondition", "Choose a plan first.");
  const problem = planProblem(plan, await bedCount(orgId!));
  if (problem) throw new HttpsError("failed-precondition", problem);
  if (cur.plan === plan.key) return { billing: cur };
  const now = new Date().toISOString();
  const key = stripeKey();
  if (cur.test || !key) {
    const doc: BillingDoc = { ...cur, plan: plan.key, updatedAt: now };
    await ref.set(doc);
    return { billing: doc };
  }
  try {
    const sub = await stripe<{ items: { data: { id: string }[] } }>(key, "GET", `/subscriptions/${cur.subscriptionId}`);
    const updated = await stripe(key, "POST", `/subscriptions/${cur.subscriptionId}`, {
      items: [{ id: sub.items.data[0].id, price: await priceFor(key, plan) }],
      proration_behavior: "create_prorations",
      metadata: { orgId: orgId!, plan: plan.key },
    });
    const doc = subscriptionDoc(updated, now);
    await ref.set(doc);
    return { billing: doc };
  } catch (e) {
    logger.error("Plan change failed", { orgId, error: String(e) });
    throw new HttpsError("unavailable", "Stripe didn't answer. Try again in a minute.");
  }
});

/** Stripe's billing page for the company: card, invoices, cancelling. In test mode, ends the test plan. */
export const billingPortal = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, origin, endTest } = (req.data ?? {}) as { orgId?: string; origin?: string; endTest?: boolean };
  await ownerOnly(orgId, req.auth?.uid, "manage the company's billing");
  const ref = billingRef(orgId!);
  const cur = (await ref.get()).data() as BillingDoc | undefined;
  if (cur?.test) {
    if (!endTest) throw new HttpsError("failed-precondition", "This is a test plan: there's no Stripe billing to manage.");
    await ref.delete();
    return { ended: true };
  }
  const back = allowedOrigin(origin, origins());
  if (!back) throw new HttpsError("invalid-argument", "CoBunk can't send you back to this address after Stripe.");
  const key = stripeKey();
  if (!cur?.customerId || !key) throw new HttpsError("failed-precondition", "There's nothing to manage in Stripe yet. Choose a plan first.");
  try {
    const s = await stripe<{ url: string }>(key, "POST", "/billing_portal/sessions", { customer: cur.customerId, return_url: `${back}/settings/billing` });
    return { url: s.url };
  } catch (e) {
    logger.error("Billing portal failed", { orgId, error: String(e) });
    throw new HttpsError("unavailable", "Stripe didn't answer. Try again in a minute.");
  }
});

/** Saves a subscription from Stripe, unless it's an old one ending while a newer one is in good standing. */
async function saveSubscription(orgId: string, sub: Record<string, unknown>) {
  const ref = billingRef(orgId);
  const cur = (await ref.get()).data() as BillingDoc | undefined;
  const doc = subscriptionDoc(sub, new Date().toISOString());
  if (cur?.customerId && doc.customerId && cur.customerId !== doc.customerId) {
    logger.error("A subscription for another Stripe customer", { orgId, subscription: doc.subscriptionId });
    return cur;
  }
  if (!cur?.test && cur?.subscriptionId && cur.subscriptionId !== doc.subscriptionId && isGood(cur) && !isGood(doc)) return cur;
  await ref.set(doc);
  return doc;
}

/** Asks Stripe for the company's latest subscription (after coming back from Checkout). */
export const refreshBilling = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId } = (req.data ?? {}) as { orgId?: string };
  await teamRole(orgId, req.auth?.uid);
  const cur = (await billingRef(orgId!).get()).data() as BillingDoc | undefined;
  const key = stripeKey();
  if (!cur?.customerId || cur.test || !key) return { billing: cur ?? null };
  try {
    const list = await stripe<{ data: Record<string, unknown>[] }>(key, "GET", "/subscriptions", { customer: cur.customerId, status: "all", limit: 1 });
    return { billing: list.data[0] ? await saveSubscription(orgId!, list.data[0]) : cur };
  } catch (e) {
    logger.error("Billing refresh failed", { orgId, error: String(e) });
    throw new HttpsError("unavailable", "Stripe didn't answer. Try again in a minute.");
  }
});

/** Stripe's events about CoBunk's own subscriptions. */
export const billingWebhook = onRequest({ secrets: [STRIPE_SECRET_KEY, STRIPE_BILLING_WEBHOOK_SECRET], maxInstances: 10, timeoutSeconds: 30 }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).send("POST only"); return; }
  if (!verifySignature(req.rawBody, req.get("stripe-signature"), STRIPE_BILLING_WEBHOOK_SECRET.value(), Math.floor(Date.now() / 1000))) {
    res.status(400).send("Bad signature");
    return;
  }
  const event = JSON.parse(req.rawBody.toString("utf8")) as { type?: string; account?: string; data?: { object?: Record<string, unknown> } };
  try {
    // Events from companies' connected accounts go to stripeWebhook, not here.
    const hit = event.account ? null : billingEvent(event);
    if (hit && (await getFirestore().doc(`orgs/${hit.orgId}`).get()).exists) {
      const key = stripeKey();
      // Always save Stripe's latest, so events arriving out of order can't leave an old status.
      // In the emulator there's no key: the event's own subscription is used.
      const obj = event.data?.object;
      const sub = key ? await stripe(key, "GET", `/subscriptions/${hit.subscriptionId}`) : obj?.object === "subscription" ? obj : null;
      if (sub) await saveSubscription(hit.orgId, sub);
    }
    res.json({ received: true });
  } catch (e) {
    logger.error("Billing webhook failed", { type: event.type, error: String(e) });
    res.status(500).send("Try again");
  }
});

// ---------- the website contact form ----------
// A company's own website embeds cobunk.com/form/{orgId}; the page posts here. Anyone can, so:
// the company must have turned the form on (publicForms/{orgId}.enabled, set by an owner), a
// filled-in hidden field is taken as a script and quietly dropped, a form sent within a couple of
// seconds of opening is turned back, and there are limits. webFormCounts/{orgId} counts a
// company's messages per day, and webFormIps/{hash} each address per hour, where the hash is of
// the address with a secret salt (webFormSalt/current, made on first use) and the hour, so the
// address itself is never saved. No rule in firestore.rules allows any of the three.
// The message lands in orgs/{orgId}/webInquiries/{id}, which only the team can read; the first
// team app to see it adds it to the records and removes it (src/lib/web-inquiry.ts).

let salt: string | null = null;
async function formSalt() {
  if (salt) return salt;
  const db = getFirestore();
  const ref = db.doc("webFormSalt/current");
  salt = await db.runTransaction(async (tx) => {
    const v = (await tx.get(ref)).get("value");
    if (typeof v === "string" && v.length >= 32) return v;
    const fresh = randomBytes(32).toString("hex");
    tx.set(ref, { value: fresh });
    return fresh;
  });
  return salt;
}

/** The visitor's address, as Google's front end saw it. Only ever hashed. */
function visitorIp(req: { ip?: string; get(name: string): string | undefined }) {
  return req.ip || (req.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

export const webForm = onRequest({ maxInstances: 10, timeoutSeconds: 20, memory: "256MiB" }, async (req, res) => {
  // Only CoBunk's own form page posts here (the iframe on the company's site is that page).
  const from = allowedOrigin(req.get("origin"), origins());
  if (from) {
    res.set("Access-Control-Allow-Origin", from);
    res.set("Vary", "Origin");
    res.set("Access-Control-Allow-Methods", "POST");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.set("Access-Control-Max-Age", "3600");
  }
  if (req.method === "OPTIONS") { res.status(from ? 204 : 403).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "POST only" }); return; }
  if (!from) { res.status(403).json({ ok: false, error: FORM_MESSAGES.broken }); return; }
  if ((req.rawBody?.length ?? 0) > 8000) { res.status(413).json({ ok: false, error: "That message is too long." }); return; }

  const f = readInput(req.body);
  if (isBot(f)) { res.json({ ok: true }); return; }
  const problem = formProblem(f);
  if (problem) { res.status(400).json({ ok: false, error: problem }); return; }
  if (tooQuick(f)) { res.status(400).json({ ok: false, error: FORM_MESSAGES.quick }); return; }

  const db = getFirestore();
  try {
    const [formSnap, org] = await Promise.all([db.doc(`publicForms/${f.orgId}`).get(), db.doc(`orgs/${f.orgId}`).get()]);
    const form = readForm(formSnap.data(), f.orgId);
    if (!org.exists || !form?.enabled) { res.status(403).json({ ok: false, error: FORM_MESSAGES.closed }); return; }

    const now = new Date().toISOString();
    const hour = hourOf(now);
    const hash = createHash("sha256").update(ipHashInput(await formSalt(), visitorIp(req), hour)).digest("hex");
    const orgRef = db.doc(`webFormCounts/${f.orgId}`);
    const ipRef = db.doc(`webFormIps/${hash}`);
    const ref = db.collection(`orgs/${f.orgId}/webInquiries`).doc();
    const saved = await db.runTransaction(async (tx) => {
      const [o, ip] = await Promise.all([tx.get(orgRef), tx.get(ipRef)]);
      const day = dayOf(now);
      const orgCount = nextWindowCount(o.data(), day, ORG_DAY_LIMIT);
      const ipCount = nextWindowCount(ip.data(), hour, IP_HOUR_LIMIT);
      if (orgCount === null || ipCount === null) return false;
      tx.set(orgRef, { window: day, count: orgCount });
      // expireAt: for a Firestore TTL policy on webFormIps, if one is set up. Nothing depends on it.
      tx.set(ipRef, { window: hour, count: ipCount, expireAt: new Date(Date.now() + 2 * 3600_000) });
      tx.create(ref, newInquiry(f, { id: ref.id, now }));
      return true;
    });
    if (!saved) { res.status(429).json({ ok: false, error: FORM_MESSAGES.busy }); return; }
    res.json({ ok: true });
  } catch (e) {
    logger.error("Website form failed", { orgId: f.orgId, error: String(e) });
    res.status(500).json({ ok: false, error: FORM_MESSAGES.broken });
  }
});

// ---------- contacting house owners (outreach.ts) ----------
//   draftOutreach, summarizeCall   AI drafts and call summaries (Gemini on Vertex AI). The AI never sends anything.
//   connectTwilio, disconnectTwilio  an owner connects the company's own Twilio account
//   sendText, startCall            one text or one call, started by the team member who pressed the button
//   twilioVoice, twilioInbound     Twilio webhooks: the "press 1" step of a call, and replies / STOP
//   emailOwner                     an email to an owner, with the postal address and an unsubscribe line
export { connectTwilio, disconnectTwilio, draftOutreach, emailOwner, sendText, startCall, summarizeCall, twilioInbound, twilioVoice } from "./outreach";

// ---------- email through the company's own Resend account (mail-model.ts) ----------
//   connectResend, disconnectResend  an owner pastes the company's Full access key (sealed, server-only)
//   resendSetup, saveMailbox         domains, receiving, the webhook ("Set it up for me") and mailboxes
//   inboundEmail                     Resend's webhook, ?org=<orgId>: email in, delivery of email out. Never replies.
//   retryMailEvents                  every 10 minutes: webhook events that failed, with backoff
//   sendEmail                        a new email, reply, reply all or forward, sent when a person presses Send
//   sendEmailReply                   the first version's reply (older app builds)
export { connectResend, disconnectResend, resendSetup, saveMailbox } from "./mail-account";
export { inboundEmail, retryMailEvents } from "./mail-inbound";
export { sendEmail, sendEmailReply } from "./mail-reply";

// ---------- reading a pasted rental listing (listing.ts) ----------
//   readListing      Gemini reads a listing a team member copied from Zillow, Craigslist, Facebook or anywhere
export { readListing } from "./listing";
