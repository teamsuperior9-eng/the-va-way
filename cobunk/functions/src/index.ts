// CoBunk's server code. One function: when the app saves an email to orgs/{orgId}/outbox/{id},
// check it, look up who it goes to, and send it through Resend.
//
// The app never chooses the recipient or the sender. The function reads the address from the
// person or invite record, sends from "Company via CoBunk" at MAIL_FROM, sets reply-to to the
// team member who wrote it, and counts it against the company's daily limit (mailCounts/{orgId},
// which no one can read or write from the app).

import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/firestore";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import { BLOCKED, buildEmail, canSend, dayKey, mailProblem, nextCount, validAddress, type Email, type OutboxDoc, type TeamRole } from "./compose";
import { deliver } from "./resend";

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
