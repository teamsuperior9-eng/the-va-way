// CoBunk's server code.
//   sendMail      when the app saves an email to orgs/{orgId}/outbox/{id}: check it, look up who
//                 it goes to, and send it through Resend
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
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import { BLOCKED, buildEmail, canSend, dayKey, mailProblem, nextCount, validAddress, type Email, type OutboxDoc, type TeamRole } from "./compose";
import { deliver } from "./resend";
import { currentAccount, dayString, dueRows, onlinePayments, partsText, readParts, toPay, total, type OnlineMethod, type Schedule } from "./rent";
import { accountDoc, allowedOrigin, checkoutParams, newAccountParams, payLinkCheckout, payLinkParams, rentCheckout, stripe, StripeError, verifySignature, type PayLinkCheckout, type RentCheckout, type StripeAccountDoc } from "./stripe";
import { billingEvent, priceParams, subscribeParams, subscriptionDoc, trialEndFor } from "./billing";
import { GOOD_STATUSES, access, bedsIn, planOf, planProblem, priceKey, type BillingDoc, type Plan } from "./plans";
import { FORM_MESSAGES, IP_HOUR_LIMIT, ORG_DAY_LIMIT, dayOf, formProblem, hourOf, ipHashInput, isBot, newInquiry, nextWindowCount, readForm, readInput, tooQuick } from "./webform";

import { memberApplicationHandler } from "./member-application-fn";
import { voucherRentsHandler } from "./hud-fmr";
import { helperApiHandler } from "./helper-fn";
import { memberPush, pushToMember } from "./app-push";
import { onSchedule } from "firebase-functions/scheduler";
import { autopayCharge, autopayIntent, autopayParams, cardCheckout, cardSummary, customerParams, declineNote, setupParams, type LastCharge, type MemberPayDoc } from "./member-pay";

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

    // A message to a member also goes to their phone, if they use the member app (app-push.ts).
    let toMember: { personId: string; orgName: string; subject: string; text: string } | null = null;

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
      toMember = d.kind === "message" && d.personId ? { personId: d.personId, orgName: String(org.data()?.name ?? ""), subject: String(d.subject ?? ""), text: String(d.text ?? "") } : null;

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
      const m = toMember as { personId: string; orgName: string; subject: string; text: string } | null;
      if (m) await pushToMember(orgId, m.personId, memberPush(m.orgName, m));
    } catch (e) {
      logger.error("Email failed", { orgId, id: event.params.id, error: String(e) });
      await ref.update({ status: "failed", error: "The email service didn't take it. Try again in a few minutes, or copy it and send it yourself.", sentAt: new Date().toISOString() });
    }
  },
);

// ---------- the company's plan ----------

/** Where a company stands with CoBunk's plans (see plans.ts), from its trial start and subscription. */
async function orgAccess(orgId: string) {
  const db = getFirestore();
  const [org, sub] = await Promise.all([db.doc(`orgs/${orgId}`).get(), db.doc(`orgs/${orgId}/billing/subscription`).get()]);
  const t = org.get("trialStart") as { toMillis?: () => number } | undefined;
  return access(typeof t?.toMillis === "function" ? t.toMillis() : null, sub.data() as BillingDoc | undefined, Date.now());
}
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
      const add = fresh.map((p) => ({ id: p.id, amount: p.amount, on: p.on, forDue: p.forDue, ...(p.charge ? { charge: p.charge } : {}), method: p.method, label: p.label }));
      tx.update(portalRef, { payments: [...add, ...shown.filter((x) => !add.some((a) => a.id === x.id))].slice(0, 24) });
    }
    return fresh.length;
  });
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A member pays what they owe now (or their next rent, early). Returns Stripe Checkout's address. */
export const payRent = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId, origin, today: theirToday, app } = (req.data ?? {}) as { orgId?: string; origin?: string; today?: string; app?: boolean };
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
      meta, email: typeof req.auth?.token.email === "string" ? req.auth.token.email : undefined, returnTo: back, app: app === true,
    }), { account: sa.accountId });
    return { amount, url: s.url };
  } catch (e) {
    logger.error("Stripe checkout failed", { orgId, error: String(e) });
    throw new HttpsError("unavailable", "Payments aren't working right now. Try again in a few minutes, or pay the usual way.");
  }
});

// ---------- a member's saved card and autopay (functions/src/member-pay.ts) ----------
// orgs/{orgId}/memberPay/{personId} is written only here. Turning autopay on or off also sets the
// rent account's autopay, so the team sees it. With no STRIPE_SECRET_KEY, in the emulator or on a
// test Stripe account, saving a card saves a test card and autopay records test payments.

const memberPayRef = (orgId: string, personId: string) => getFirestore().doc(`orgs/${orgId}/memberPay/${personId}`);

/** The signed-in member of this house, the house's Stripe account, and their saved card doc. */
async function payingMember(orgId: unknown, uid: string | undefined) {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (!okId(orgId)) throw new HttpsError("invalid-argument", "Which house?");
  const db = getFirestore();
  const [resident, stripeDoc, org] = await Promise.all([db.doc(`orgs/${orgId}/residents/${uid}`).get(), db.doc(`orgs/${orgId}/stripe/account`).get(), db.doc(`orgs/${orgId}`).get()]);
  if (!resident.exists) throw new HttpsError("permission-denied", "Only members of this house can do that here.");
  const personId = String(resident.data()?.personId ?? "");
  if (!okId(personId)) throw new HttpsError("failed-precondition", "Your access isn't set up yet. Ask your house manager.");
  const sa = stripeDoc.data() as StripeAccountDoc | undefined;
  if (!sa?.ready) throw new HttpsError("failed-precondition", "Your house doesn't take cards online yet. Pay the usual way.");
  const ref = memberPayRef(orgId, personId);
  const cur = (await ref.get()).data() as MemberPayDoc | undefined;
  return { orgId, personId, sa, ref, cur, orgName: String(org.data()?.name ?? "") };
}

/** Sets autopay on the member's current rent account too, so the team's app shows it. */
async function mirrorAutopay(orgId: string, personId: string, on: boolean) {
  const rent = await rentFor(orgId, personId);
  if (rent && (rent.acct as { autopay?: boolean }).autopay !== on) await getFirestore().doc(`orgs/${orgId}/accounts/${rent.acct.id}`).update({ autopay: on });
}

/** A member saves a card for rent (and can turn on autopay at the same time). Returns Stripe Checkout's address. */
export const saveCard = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId, origin, autopay, app } = (req.data ?? {}) as { orgId?: string; origin?: string; autopay?: boolean; app?: boolean };
  const back = allowedOrigin(origin, origins());
  if (!back) throw new HttpsError("invalid-argument", "CoBunk can't send you back to this address after saving your card.");
  const m = await payingMember(orgId, req.auth?.uid);
  const now = new Date().toISOString();
  const key = stripeKey();
  if (!key || m.sa.test) {
    const doc: MemberPayDoc = {
      personId: m.personId, customer: "cus_test", paymentMethod: "pm_test",
      card: { brand: "visa", last4: "4242", expMonth: 12, expYear: new Date().getUTCFullYear() + 3, test: true },
      autopay: autopay === true || m.cur?.autopay === true, updatedAt: now,
    };
    await m.ref.set(doc);
    if (autopay === true) await mirrorAutopay(m.orgId, m.personId, true);
    return { test: true, url: `${back}/my/rent?card=test` };
  }
  try {
    let customer = m.cur?.customer;
    if (!customer) {
      const person = (await getFirestore().doc(`orgs/${m.orgId}/people/${m.personId}`).get()).data();
      const email = typeof req.auth?.token.email === "string" ? req.auth.token.email : undefined;
      customer = (await stripe<{ id: string }>(key, "POST", "/customers", customerParams({ orgId: m.orgId, personId: m.personId, name: String(person?.name ?? ""), email }), {
        account: m.sa.accountId, idempotencyKey: `cobunk-customer-${m.orgId}-${m.personId}`,
      })).id;
      await m.ref.set({ personId: m.personId, customer, autopay: m.cur?.autopay === true, updatedAt: now }, { merge: true });
    }
    const s = await stripe<{ url: string }>(key, "POST", "/checkout/sessions", setupParams({
      customer, orgName: m.orgName, meta: { orgId: m.orgId, personId: m.personId }, autopay: autopay === true, returnTo: back, app: app === true,
    }), { account: m.sa.accountId });
    return { url: s.url };
  } catch (e) {
    logger.error("Stripe card setup failed", { orgId: m.orgId, error: String(e) });
    throw new HttpsError("unavailable", "Saving cards isn't working right now. Try again in a few minutes.");
  }
});

/** A member turns autopay on or off. On needs a saved card. */
export const setAutopay = onCall({ maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId, on } = (req.data ?? {}) as { orgId?: string; on?: boolean };
  if (typeof on !== "boolean") throw new HttpsError("invalid-argument", "On or off?");
  const m = await payingMember(orgId, req.auth?.uid);
  if (on && !m.cur?.card) throw new HttpsError("failed-precondition", "Save a card first.");
  if (on) {
    const rent = await rentFor(m.orgId, m.personId);
    if (!rent) throw new HttpsError("failed-precondition", "Your rent plan isn't set up yet. Ask your house manager.");
    if (rent.acct.payer && rent.acct.payer !== "member") throw new HttpsError("failed-precondition", "Someone else pays your rent, so there's nothing to set up.");
  }
  await m.ref.update({ autopay: on, updatedAt: new Date().toISOString() });
  await mirrorAutopay(m.orgId, m.personId, on);
  return { autopay: on };
});

/** A member removes their saved card, which turns autopay off. */
export const removeCard = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId } = (req.data ?? {}) as { orgId?: string };
  const m = await payingMember(orgId, req.auth?.uid);
  const pm = m.cur?.paymentMethod;
  const key = stripeKey();
  if (pm && key && !m.sa.test && !m.cur?.card?.test) {
    await stripe(key, "POST", `/payment_methods/${pm}/detach`, {}, { account: m.sa.accountId }).catch((e) => logger.warn("Card detach failed", { orgId: m.orgId, error: String(e) }));
  }
  if (m.cur) await m.ref.update({ card: FieldValue.delete(), paymentMethod: FieldValue.delete(), autopay: false, updatedAt: new Date().toISOString() });
  if (m.cur?.autopay) await mirrorAutopay(m.orgId, m.personId, false);
  return { removed: true };
});

/** Saves the card a member set up in Checkout, from the webhook. Replaces (and detaches) an older card. */
async function recordCard(orgId: string, personId: string, accountId: string, setupIntent: string, autopay: boolean) {
  const key = stripeKey();
  const si = await stripe<{ payment_method?: unknown; customer?: string }>(key, "GET", `/setup_intents/${setupIntent}`, { expand: ["payment_method"] }, { account: accountId });
  const pm = si.payment_method as { id?: string } | undefined;
  const card = cardSummary(pm);
  if (!pm?.id || !card) return;
  const ref = memberPayRef(orgId, personId);
  const cur = (await ref.get()).data() as MemberPayDoc | undefined;
  if (cur?.paymentMethod && cur.paymentMethod !== pm.id) {
    await stripe(key, "POST", `/payment_methods/${cur.paymentMethod}/detach`, {}, { account: accountId }).catch(() => undefined);
  }
  const on = autopay || cur?.autopay === true;
  const doc: MemberPayDoc = { personId, customer: String(si.customer ?? cur?.customer ?? ""), paymentMethod: pm.id, card, autopay: on, updatedAt: new Date().toISOString(), ...(cur?.lastCharge ? { lastCharge: cur.lastCharge } : {}) };
  await ref.set(doc);
  if (on) await mirrorAutopay(orgId, personId, true);
}

/** Notes how an autopay charge went, and tells the member's phone if it didn't go through. */
async function noteCharge(orgId: string, personId: string, charge: LastCharge, orgName?: string) {
  await memberPayRef(orgId, personId).update({ lastCharge: charge, updatedAt: new Date().toISOString() });
  if (charge.status === "failed") {
    await pushToMember(orgId, personId, { title: orgName || "Rent", body: `Autopay didn't go through. ${charge.note ?? ""}`.trim(), url: "/my/rent", channel: "rent" }).catch(() => 0);
  }
}

/** Once a day: charges saved cards for rent that's due, for members with autopay on. Never early. */
export const autopayRent = onSchedule({ schedule: "every day 09:00", timeZone: "America/New_York", secrets: [STRIPE_SECRET_KEY], maxInstances: 1, timeoutSeconds: 540 }, async () => {
  const db = getFirestore();
  const key = stripeKey();
  const today = dayString(new Date());
  const on = await db.collectionGroup("memberPay").where("autopay", "==", true).get();
  for (const d of on.docs) {
    const orgId = d.ref.parent.parent?.id;
    const doc = d.data() as MemberPayDoc;
    if (!orgId || !okId(doc.personId)) continue;
    try {
      const [stripeDoc, org] = await Promise.all([db.doc(`orgs/${orgId}/stripe/account`).get(), db.doc(`orgs/${orgId}`).get()]);
      const sa = stripeDoc.data() as StripeAccountDoc | undefined;
      if (!sa?.ready) continue;
      const rent = await rentFor(orgId, doc.personId);
      if (!rent) continue;
      const plan = autopayCharge(doc, rent.acct as { autopay?: boolean; payer?: string }, toPay(dueRows(rent.acct, rent.payments, today, 0), today), today);
      if ("skip" in plan) continue;
      const parts = partsText(plan.parts);
      const meta = { orgId, personId: doc.personId, accountId: rent.acct.id };
      const orgName = String(org.data()?.name ?? "");
      const at = new Date().toISOString();
      if (!key || sa.test || doc.card?.test) {
        await recordRent({ ...meta, parts, session: `autopay-test-${today}-${doc.personId.slice(0, 20)}`, paid: true }, "card", true);
        await noteCharge(orgId, doc.personId, { at, amount: plan.amount, parts, status: "paid", tries: plan.tries });
        continue;
      }
      await noteCharge(orgId, doc.personId, { at, amount: plan.amount, parts, status: "processing", tries: plan.tries });
      try {
        const pi = await stripe<{ id: string; status: string }>(key, "POST", "/payment_intents", autopayParams({
          amount: plan.amount, customer: doc.customer!, paymentMethod: doc.paymentMethod!, orgName, meta, parts,
        }), { account: sa.accountId, idempotencyKey: `cobunk-autopay-${orgId}-${doc.personId}-${createHash("sha256").update(parts).digest("hex").slice(0, 16)}-${plan.tries}` });
        if (pi.status === "succeeded") {
          await recordRent({ ...meta, parts, session: pi.id, paid: true }, "card");
          await noteCharge(orgId, doc.personId, { at, amount: plan.amount, parts, status: "paid", intent: pi.id, tries: plan.tries });
        } else if (pi.status !== "processing") {
          await noteCharge(orgId, doc.personId, { at, amount: plan.amount, parts, status: "failed", note: declineNote("authentication_required"), intent: pi.id, tries: plan.tries }, orgName);
        }
      } catch (e) {
        const code = e instanceof StripeError ? e.code : undefined;
        logger.warn("Autopay charge didn't go through", { orgId, personId: doc.personId, code });
        await noteCharge(orgId, doc.personId, { at, amount: plan.amount, parts, status: "failed", note: declineNote(code), tries: plan.tries }, orgName);
      }
    } catch (e) {
      logger.error("Autopay failed", { orgId, personId: doc.personId, error: String(e) });
    }
  }
});

// ---------- pay links: a hold payment or deposit, paid with no account ----------
// The team saves payLinks/{token} (firestore.rules). Anyone with the link can pay it by card on the
// company's own Stripe account. The amount always comes from the saved link, never from the page.
// Only this server marks a link paid online; the team's app then copies it onto the placement.

const PAY_TOKEN = /^[A-Za-z0-9]{32,64}$/;

/** Marks a link paid, once. Returns false if it was already paid, taken back, or isn't this company's. */
async function recordPayLink(pc: Pick<PayLinkCheckout, "orgId" | "token" | "session">, method: "card" | "bank", test = false): Promise<boolean> {
  const db = getFirestore();
  const ref = db.doc(`payLinks/${pc.token}`);
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    const l = cur.data();
    if (!l || l.orgId !== pc.orgId || l.paidAt || l.cancelledAt) return false;
    tx.update(ref, { paidAt: new Date().toISOString(), paidBy: "online", method, session: pc.session, ...(test ? { test: true } : {}) });
    return true;
  });
}

/** Someone with a pay link presses Pay. Returns Stripe Checkout's address. */
export const payLink = onCall({ secrets: [STRIPE_SECRET_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { token, origin } = (req.data ?? {}) as { token?: string; origin?: string };
  if (typeof token !== "string" || !PAY_TOKEN.test(token)) throw new HttpsError("invalid-argument", "This link doesn't work.");
  const back = allowedOrigin(origin, origins());
  if (!back) throw new HttpsError("invalid-argument", "CoBunk can't send you back to this address after paying.");
  const db = getFirestore();
  const l = (await db.doc(`payLinks/${token}`).get()).data();
  if (!l || !okId(l.orgId)) throw new HttpsError("not-found", "This link doesn't work.");
  if (l.paidAt) throw new HttpsError("failed-precondition", "This is already paid.");
  if (l.cancelledAt) throw new HttpsError("failed-precondition", "This link was taken back.");
  const amount = Number(l.amount);
  if (!(amount > 0) || amount > 10000 || (l.kind !== "hold" && l.kind !== "deposit")) throw new HttpsError("failed-precondition", "This link can't be paid online. Ask whoever sent it.");
  const sa = (await db.doc(`orgs/${l.orgId}/stripe/account`).get()).data() as StripeAccountDoc | undefined;
  if (!sa?.ready) throw new HttpsError("failed-precondition", `${String(l.orgName ?? "This company")} doesn't take card payments online yet. Ask how to pay.`);
  const key = stripeKey();
  if (!key || sa.test) {
    await recordPayLink({ orgId: l.orgId, token, session: `test-${Date.now()}` }, "card", true);
    return { test: true, url: `${back}/pay/${token}?paid=test` };
  }
  try {
    const s = await stripe<{ url: string }>(key, "POST", "/checkout/sessions", payLinkParams({
      kind: l.kind, amount, orgName: String(l.orgName ?? ""), houseAddress: String(l.houseAddress ?? ""), payerName: String(l.payerName ?? ""),
      meta: { orgId: l.orgId, token }, returnTo: back,
    }), { account: sa.accountId, idempotencyKey: `cobunk-paylink-${token}-${Math.floor(Date.now() / 600000)}` });
    return { url: s.url };
  } catch (e) {
    logger.error("Stripe checkout for a pay link failed", { orgId: l.orgId, error: String(e) });
    throw new HttpsError("unavailable", "Payments aren't working right now. Try again in a few minutes.");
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
      const pc = payLinkCheckout(event);
      if (pc && (pc.paid || bank)) {
        const sa = (await db.doc(`orgs/${pc.orgId}/stripe/account`).get()).data() as StripeAccountDoc | undefined;
        if (!sa || sa.accountId !== pc.connected) logger.error("Pay link paid from a Stripe account that isn't the company's", { orgId: pc.orgId, account: pc.connected });
        else await recordPayLink(pc, bank ? "bank" : "card");
      }
      if (rc && (rc.paid || bank)) {
        const sa = (await db.doc(`orgs/${rc.orgId}/stripe/account`).get()).data() as StripeAccountDoc | undefined;
        if (!sa || sa.accountId !== rc.connected) logger.error("Payment from a Stripe account that isn't the company's", { orgId: rc.orgId, account: rc.connected });
        else await recordRent(rc, bank ? "bank" : "card");
      }
      const cc = cardCheckout(event);
      if (cc) {
        const sa = (await db.doc(`orgs/${cc.orgId}/stripe/account`).get()).data() as StripeAccountDoc | undefined;
        if (!sa || sa.accountId !== cc.connected) logger.error("Card saved on a Stripe account that isn't the company's", { orgId: cc.orgId, account: cc.connected });
        else await recordCard(cc.orgId, cc.personId, sa.accountId, cc.setupIntent, cc.autopay);
      }
    } else if (event.type === "checkout.session.async_payment_failed") {
      const rc = rentCheckout(event);
      if (rc) logger.warn("A bank payment for rent failed", { orgId: rc.orgId, personId: rc.personId, session: rc.session });
    } else if (event.type === "payment_intent.succeeded" || event.type === "payment_intent.payment_failed") {
      // An autopay charge that finished later (autopayRent).
      const ai = autopayIntent(event);
      if (ai) {
        const sa = (await db.doc(`orgs/${ai.orgId}/stripe/account`).get()).data() as StripeAccountDoc | undefined;
        const last = ((await memberPayRef(ai.orgId, ai.personId).get()).data() as MemberPayDoc | undefined)?.lastCharge;
        const amount = total(readParts(ai.parts));
        if (!sa || sa.accountId !== ai.connected) logger.error("Autopay from a Stripe account that isn't the company's", { orgId: ai.orgId, account: ai.connected });
        else if (event.type === "payment_intent.succeeded") {
          await recordRent({ orgId: ai.orgId, personId: ai.personId, accountId: ai.accountId, parts: ai.parts, session: ai.intent, paid: true }, "card");
          await noteCharge(ai.orgId, ai.personId, { at: new Date().toISOString(), amount, parts: ai.parts, status: "paid", intent: ai.intent, tries: last?.tries ?? 1 });
        } else {
          const err = (event.data?.object?.last_payment_error ?? {}) as { code?: string; decline_code?: string };
          await noteCharge(ai.orgId, ai.personId, { at: new Date().toISOString(), amount, parts: ai.parts, status: "failed", note: declineNote(err.decline_code ?? err.code), intent: ai.intent, tries: last?.tries ?? 1 });
        }
      }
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
  if ((req.rawBody?.length ?? 0) > 16_000) { res.status(413).json({ ok: false, error: "That message is too long." }); return; }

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

// ---------- open rooms on the company's website (open-rooms.ts) ----------
export { openRooms } from "./open-rooms";

// ---------- the Member Application (member-application.ts) ----------
// cobunk.com/apply/{orgId}: Brandi's Member Application, filled in by an applicant or their caseworker.
export const memberApplication = onRequest({ maxInstances: 10, timeoutSeconds: 20, memory: "256MiB" }, memberApplicationHandler({ origins, salt: formSalt }));

// ---------- the CoBunk helper (helper-fn.ts) ----------
//   helperApi      the paired Chrome helper's steps (pair, hello, next, job-check, submit, report, post-action, profile, unpair)
//   helperOffice   CoBunk's side: pairing codes, computers, stop and resume, run now, queue and approve
export const helperApi = onRequest({ maxInstances: 10, timeoutSeconds: 60, memory: "512MiB" }, helperApiHandler({ salt: formSalt }));
export { helperOffice } from "./helper-fn";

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
export { answerEmail, answerText, autoSend, runAutomations, runAutomationsNow, sendToSendNow, suggestReply } from "./automations";
export { setPartnerAlerts } from "./alerts-send";
export { memberChatPush, partnerChatPush, registerAppDevice, removeAppDevice } from "./app-push";
//   signingIntake      finishes a document once everyone signs: the signed PDF, Files, each signer's copy by email
//   noteSigningDevice  the browser and IP address of each signing step, for the audit trail
export { noteSigningDevice, signingIntake } from "./esign";

// ---------- the company's own Facebook Page (facebook.ts, facebook-model.ts) ----------
//   facebookConnect, facebookOAuth, facebookPickPage, facebookDisconnect  an owner connects the Page through Meta;
//                       the Page's token is sealed, server-only
//   facebookPost        one post on the Page, pressed by a team member
//   facebookDraft       the AI writes a post from the company's real data. It never posts.
export { facebookConnect, facebookDisconnect, facebookDraft, facebookOAuth, facebookPickPage, facebookPost } from "./facebook";

// ---------- who to talk to at a partner (contact-lookup.ts) ----------
//   connectLookup, disconnectLookup   an owner connects the company's own Hunter or Apollo account
//   lookupContacts, revealContact      a team member asks Hunter or Apollo who works at a place, and for an email
export { connectLookup, disconnectLookup, lookupContacts, revealContact } from "./contact-lookup";

// ---------- what a housing voucher pays near a house lead (hud-fmr.ts, hud-fmr-model.ts) ----------
//   voucherRents   HUD's Fair Market Rents by ZIP (Small Area FMRs where HUD sets them), cached a year in hudFmr/.
//                  HUD_API_TOKEN: a free token from huduser.gov. Until one is saved (or it's "none"), it answers
//                  configured: false and the app shows nothing.
const HUD_API_TOKEN = defineSecret("HUD_API_TOKEN");
export const voucherRents = onCall({ secrets: [HUD_API_TOKEN], maxInstances: 5, timeoutSeconds: 60, memory: "256MiB" }, voucherRentsHandler(() => HUD_API_TOKEN.value()));

// ---------- the ring finder (ring-zips.ts, ring-zips-model.ts) ----------
//   ringZips     a city's ZIP codes as the book's rings: Census year built, rent, houses, renters (cached 30 days)
//   ringCities   city names as you type
export { ringCities, ringZips } from "./ring-zips";

// ---------- the RentCast feed (rentcast-feed.ts, rentcast-feed-fn.ts) ----------
//   rentcastFeed  every morning, houses newly listed for rent in each company's pinned ZIPs, into Find leads.
//                 RENTCAST_API_KEY: the key from app.rentcast.io; RENTCAST_MONTHLY: requests a month (45).
export { rentcastFeed } from "./rentcast-feed-fn";
