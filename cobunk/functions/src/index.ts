// CoBunk's server code.
//   sendMail      when the app saves an email to orgs/{orgId}/outbox/{id}: check it, look up who
//                 it goes to, and send it through Resend
//   findRentals   houses listed for rent in an area (RentCast), for Leads → Find leads
//   lookupOwner   who owns a house, from public records (RentCast)
//   connectStripe, refreshStripe   a company connects its own Stripe account to take rent online
//   payRent       a member pays what they owe through Stripe Checkout, into the company's account
//   stripeWebhook Stripe says a payment went through: record it on the member's rent
//
// The app never chooses the recipient or the sender. The function reads the address from the
// person or invite record, sends from "Company via CoBunk" at MAIL_FROM, sets reply-to to the
// team member who wrote it, and counts it against the company's daily limit (mailCounts/{orgId},
// which no one can read or write from the app).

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
import { MONTH_LIMIT, RENTCAST_BASE, findProblem, listingParams, monthKey, nextMonthCount, sampleFinds, sampleOwner, toFinds, toOwner, type FindQuery } from "./rentcast";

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
        const list = d.kind === "invite" ? "invites" : "residentInvites";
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

const RENTCAST_API_KEY = defineSecret("RENTCAST_API_KEY");

type Use = { sample: true } | { sample: false; key: string; used: number; refund: () => Promise<void> };

/** Checks the caller is on the company's team, then takes one request from this month's allowance. */
async function useRentcast(uid: string | undefined, orgId: unknown): Promise<Use> {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (typeof orgId !== "string" || !orgId || orgId.includes("/")) throw new HttpsError("invalid-argument", "Which company?");
  const db = getFirestore();
  const member = await db.doc(`orgs/${orgId}/members/${uid}`).get();
  if (!member.exists) throw new HttpsError("permission-denied", "Only people on the team can search.");
  const key = emulated() ? "" : RENTCAST_API_KEY.value();
  if (!key) return { sample: true };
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

/** Houses listed for rent in an area. */
export const findRentals = onCall({ secrets: [RENTCAST_API_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, query } = (req.data ?? {}) as { orgId?: string; query?: FindQuery };
  if (!query) throw new HttpsError("invalid-argument", "What should CoBunk search for?");
  const problem = findProblem(query);
  if (problem) throw new HttpsError("invalid-argument", problem);
  const use = await useRentcast(req.auth?.uid, orgId);
  if (use.sample) return { finds: sampleFinds(query, new Date().toISOString()), sample: true, used: 0, limit: MONTH_LIMIT };
  try {
    return { finds: toFinds(await rentcast(use.key, "/listings/rental/long-term", listingParams(query))), sample: false, used: use.used, limit: MONTH_LIMIT };
  } catch (e) {
    logger.error("RentCast search failed", { orgId, error: String(e) });
    await use.refund();
    throw new HttpsError("unavailable", "RentCast didn't answer. Try again in a minute.");
  }
});

/** Who owns a house, from public records: names, owner or company, mailing address. */
export const lookupOwner = onCall({ secrets: [RENTCAST_API_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, address } = (req.data ?? {}) as { orgId?: string; address?: string };
  if (typeof address !== "string" || address.trim().length < 6 || address.length > 200) throw new HttpsError("invalid-argument", "Add the house's full address.");
  const use = await useRentcast(req.auth?.uid, orgId);
  if (use.sample) return { owner: sampleOwner(address), sample: true, used: 0, limit: MONTH_LIMIT };
  try {
    return { owner: toOwner(await rentcast(use.key, "/properties", new URLSearchParams({ address: address.trim(), limit: "1" }))), sample: false, used: use.used, limit: MONTH_LIMIT };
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
const APP_ORIGINS = defineString("APP_ORIGINS", { default: "https://cobunk.com,https://cobunk-app.web.app", description: "Comma-separated addresses the app runs at. Stripe only sends people back to these." });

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
