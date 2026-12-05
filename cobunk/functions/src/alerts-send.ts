// Sends alerts (src/lib/alerts.ts) by email and text. Called from the 5-minute schedule
// (automations.ts tickOrg) after tickAlerts has added what's new.
//
//   the team      each team member whose role the alert is for (orgs/{orgId}/members): email to their
//                 sign-in address, text to the mobile number in Settings › Team, from the company's
//                 Twilio number. Texts wait out quiet hours (Settings › Alerts) unless it's urgent.
//   partners      bed alerts to each referral partner by their own choice (Person.partnerAlerts):
//                 email, and text through the same checks as any text (consent, STOP, 8 AM to 9 PM).
//                 The Monday list (alerts.ts, `weekly`) is a bed alert with email only: it goes to the
//                 partners who asked for it, and like every bed alert, only to those with email on.
//
// Each alert is claimed in a transaction (claimedAt), so two runs never send it twice. An alert
// older than 18 hours isn't sent any more: by then it's in the app, and old news by text helps no one.

import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import type { AppState } from "../../src/lib/types";
import { ROLE_OWNER, alertText, inQuiet, partnerAlertText, partnerAlertsOf, partnerChoiceProblem, type Alert, type PartnerAlerts } from "../../src/lib/alerts";
import type { Person } from "../../src/lib/types";
import { toE164 } from "./sms";
import { senderName, validAddress, type Email, type TeamRole } from "./compose";
import { deliver } from "./resend";
import { deliverText, textTeam } from "./outreach";

export const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
const MAIL_FROM = defineString("MAIL_FROM", { default: "mail@cobunk.com", description: "The address CoBunk sends from. Its domain must be verified in Resend." });
const emulated = () => process.env.FUNCTIONS_EMULATOR === "true";

const MAX_AGE_MS = 18 * 3600_000;
const CLAIM_MS = 10 * 60_000;
const PER_TICK = 25;

type TeamMember = { uid: string; email?: string; name?: string; role?: TeamRole; phone?: string };
type Sent = NonNullable<Alert["sent"]>;

/** What still has to go: an email or a text not sent yet, fresh enough, not being sent right now. */
export function unsent(a: Alert, nowMs: number): { email: boolean; text: boolean } {
  if (nowMs - Date.parse(a.at) > MAX_AGE_MS) return { email: false, text: false };
  return { email: !!a.email && !a.sent?.email, text: !!a.text && !a.sent?.text };
}

export async function sendAlerts(orgId: string, s: AppState, origin: string, now = new Date().toISOString()) {
  const nowMs = Date.parse(now);
  const todo = s.alerts.filter((a) => { const u = unsent(a, nowMs); return u.email || u.text; }).slice(0, PER_TICK);
  if (!todo.length) return 0;
  const db = getFirestore();
  const team = (await db.collection(`orgs/${orgId}/members`).get()).docs.map((d) => ({ uid: d.id, ...d.data() }) as TeamMember);
  const orgName = s.settings.profile?.displayName || s.org.name;
  const replyTo = s.settings.profile?.email && validAddress(s.settings.profile.email) ? s.settings.profile.email : MAIL_FROM.value();
  const key = emulated() ? "" : RESEND_API_KEY.value();
  const quiet = inQuiet(s, now);
  let done = 0;

  for (const a of todo) {
    const ref = db.doc(`orgs/${orgId}/alerts/${a.id}`);
    const claimed = await db.runTransaction(async (tx) => {
      const cur = (await tx.get(ref)).data() as (Alert & { claimedAt?: string }) | undefined;
      if (!cur) return null;
      if (cur.claimedAt && Date.parse(cur.claimedAt) > Date.now() - CLAIM_MS) return null;
      const u = unsent(cur, nowMs);
      if (!u.email && !u.text) return null;
      tx.update(ref, { claimedAt: new Date().toISOString() });
      return { cur, u };
    });
    if (!claimed) continue;
    const { cur, u } = claimed;
    const sent: Sent = { ...(cur.sent ?? {}) };
    const notes: string[] = [];
    const mail = async (to: string, subject: string, text: string, idem: string) => {
      const e: Email = { from: `"${senderName(orgName)}" <${MAIL_FROM.value()}>`, to, replyTo, subject: subject.slice(0, 200), text };
      if (!key) { logger.info("Alert email not sent (no RESEND_API_KEY, or running in the emulator)", { orgId, alert: a.id, to }); return; }
      await deliver(key, e, idem);
    };

    if (cur.kind === "partner_beds") {
      const msg = partnerAlertText(cur, origin, orgName);
      const partners = s.people.filter((p) => cur.personIds?.includes(p.id) && !p.unsubscribed);
      if (u.email) {
        let n = 0;
        for (const p of partners) {
          if (!partnerAlertsOf(p).email || !p.email || !validAddress(p.email)) continue;
          try { await mail(p.email, msg.subject, msg.text, `${orgId}/${a.id}/${p.id}`); n++; } catch (e) { logger.warn("Bed alert email failed", { orgId, alert: a.id, error: String(e) }); }
        }
        sent.email = now;
        notes.push(`emailed ${n} ${n === 1 ? "partner" : "partners"}`);
      }
      if (u.text && !quiet) {
        let n = 0;
        for (const p of partners) {
          if (!partnerAlertsOf(p).text || !p.textOk || !p.phone || p.textOptOut) continue;
          try { await deliverText(orgId, { id: p.id, name: p.name, phone: p.phone, email: p.email, unsubscribed: p.unsubscribed, textOptOut: p.textOptOut, roles: p.roles }, undefined, msg.sms, "Bed alerts"); n++; }
          catch (e) { logger.warn("Bed alert text failed", { orgId, alert: a.id, error: String(e) }); }
        }
        sent.text = now;
        notes.push(`texted ${n} ${n === 1 ? "partner" : "partners"}`);
      }
    } else {
      const msg = alertText(cur, origin, orgName);
      const who = team.filter((m) => m.role && (cur.roles ?? []).includes(ROLE_OWNER[m.role]));
      if (u.email) {
        let n = 0;
        for (const m of who) {
          if (!m.email || !validAddress(m.email)) continue;
          try { await mail(m.email, cur.urgent ? `Urgent: ${msg.subject}` : msg.subject, msg.text, `${orgId}/${a.id}/${m.uid}`); n++; } catch (e) { logger.warn("Alert email failed", { orgId, alert: a.id, error: String(e) }); }
        }
        sent.email = now;
        if (!n) notes.push("no one to email");
      }
      if (u.text && (cur.urgent || !quiet)) {
        let n = 0;
        let why = "";
        for (const m of who) {
          if (!m.phone) continue;
          try { await textTeam(orgId, m.phone, msg.sms); n++; } catch (e) { why = (e as Error).message; logger.warn("Alert text failed", { orgId, alert: a.id, error: String(e) }); }
        }
        sent.text = now;
        if (!n) notes.push(why ? `not texted: ${why}` : "no one with a mobile number in Settings › Team to text");
      }
    }
    if (notes.length) sent.note = notes.join(" · ").slice(0, 200);
    await ref.update({ sent, claimedAt: FieldValue.delete() });
    done++;
  }
  return done;
}

const okId = (x: unknown): x is string => typeof x === "string" && !!x && !x.includes("/") && x.length < 400;

/**
 * A referral partner changes how they get bed alerts, in their partner portal: email, text, the portal,
 * and the weekly email of open beds.
 * Only for themselves (orgs/{orgId}/caseworkers/{uid}). Saved on their record and on their portal page,
 * so it shows right away even with no team app open.
 */
export const setPartnerAlerts = onCall({ maxInstances: 5, timeoutSeconds: 30, memory: "256MiB" }, async (req) => {
  const d = (req.data ?? {}) as Record<string, unknown>;
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (!okId(d.orgId)) throw new HttpsError("invalid-argument", "Which housing company?");
  const db = getFirestore();
  const cw = (await db.doc(`orgs/${d.orgId}/caseworkers/${uid}`).get()).data() as { personId?: string } | undefined;
  if (!cw?.personId || !okId(cw.personId)) throw new HttpsError("permission-denied", "Only the referral partner can change their alerts.");
  const patch: Partial<PartnerAlerts> & { phone?: string } = {};
  for (const k of ["email", "text", "app", "weekly"] as const) if (typeof d[k] === "boolean") patch[k] = d[k] as boolean;
  if (d.phone !== undefined) {
    const e164 = typeof d.phone === "string" ? toE164(d.phone) : null;
    if (!e164) throw new HttpsError("invalid-argument", "That doesn't look like a US mobile number.");
    patch.phone = e164;
  }
  const personRef = db.doc(`orgs/${d.orgId}/people/${cw.personId}`);
  const pageRef = db.doc(`orgs/${d.orgId}/partnerPages/${cw.personId}`);
  return db.runTransaction(async (tx) => {
    const [ps, pg] = await Promise.all([tx.get(personRef), tx.get(pageRef)]);
    const p = ps.data() as Person | undefined;
    if (!p) throw new HttpsError("not-found", "The housing team removed you from their records.");
    const bad = partnerChoiceProblem(p, patch);
    if (bad) throw new HttpsError("failed-precondition", bad);
    const { phone, ...choice } = patch;
    const alerts = { ...partnerAlertsOf(p), ...choice };
    const upd: Record<string, unknown> = { partnerAlerts: alerts };
    if (phone) upd.phone = phone;
    if (choice.text) upd.textOk = true;
    tx.update(personRef, upd);
    const digits = (phone ?? p.phone ?? "").replace(/\D/g, "");
    if (pg.exists) tx.update(pageRef, { alerts: JSON.parse(JSON.stringify({ ...alerts, emailTo: p.email, phoneEnd: digits.length >= 7 ? digits.slice(-4) : undefined, textOk: (choice.text || !!p.textOk) && !p.textOptOut })) });
    return { alerts };
  });
});
