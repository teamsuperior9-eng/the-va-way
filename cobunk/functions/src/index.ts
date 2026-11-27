// CoBunk's server code.
//   sendMail      when the app saves an email to orgs/{orgId}/outbox/{id}: check it, look up who
//                 it goes to, and send it through Resend
//   findRentals   houses listed for rent in an area (RentCast), for Leads → Find leads
//   lookupOwner   who owns a house, from public records (RentCast)
//
// The app never chooses the recipient or the sender. The function reads the address from the
// person or invite record, sends from "Company via CoBunk" at MAIL_FROM, sets reply-to to the
// team member who wrote it, and counts it against the company's daily limit (mailCounts/{orgId},
// which no one can read or write from the app).

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import { BLOCKED, buildEmail, canSend, dayKey, mailProblem, nextCount, validAddress, type Email, type OutboxDoc, type TeamRole } from "./compose";
import { deliver } from "./resend";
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
