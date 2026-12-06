// Notifications on phones: the CoBunk member app and the CoBunk Partners app for iPhone and Android
// (docs/MEMBER_APP.md), through Firebase Cloud Messaging. Built the way Cycle Leads' Cleaner app does it.
//
//   registerAppDevice   the app saves this phone's FCM token for whoever is signed in, and which app it is
//   removeAppDevice     the app removes it (the caller's own only)
//   pushToMember()      the house emailed a member (sendMail) or an automation sent them something,
//                       such as a rent reminder (automations.ts deliver): the same news, on their phone
//   memberChatPush      the house answered in the member app's Messages (a new "out" message on the
//                       member's page, orgs/{orgId}/portal/{personId}): a notification that opens Messages
//   partnerChatPush     the same for a referral partner (orgs/{orgId}/partnerPages/{personId}): a new
//                       message from the team opens Messages, and a new bed alert opens Open beds
//
// A phone gets only its own app's news: member news goes to member app phones, partner news to
// partner app phones (phones saved before there were two apps are member app phones).
//
// Phones are kept in appDevices/{sha256("app:" + token)}, which no rule in firestore.rules opens to
// the app. A token belongs to one phone: signing in as someone else there moves it to them, and the
// app deletes its token on sign-out. A token FCM reports as gone is switched off
// (https://firebase.google.com/docs/cloud-messaging/manage-tokens). Never throws into the sender:
// an email or text that went out stays sent even if the phone can't be reached.

import { createHash } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";

export const MAX_PHONES = 10;
export const GONE_CODES = new Set(["messaging/registration-token-not-registered", "messaging/invalid-registration-token"]);
const TOKEN_RE = /^[A-Za-z0-9_:\-]{20,4096}$/;

export type AppKind = "member" | "partner";

export type AppDevice = {
  uid: string;
  token: string;
  platform: "ios" | "android";
  /** Which app the phone runs. Unset on phones saved before the partner app: the member app. */
  app?: AppKind;
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
  lastOkAt?: string | null;
  lastError?: string | null;
};

export type MemberPush = { title: string; body: string; url: string; channel: "messages" | "rent" | "beds" };

export const deviceId = (token: string) => createHash("sha256").update(`app:${token}`, "utf8").digest("hex");

/** A token, phone type and app from the app, or the reason they can't be saved. */
export function readDevice(data: unknown): { token: string; platform: "ios" | "android"; app: AppKind } | string {
  const d = (data ?? {}) as { token?: unknown; platform?: unknown; app?: unknown };
  const token = typeof d.token === "string" ? d.token.trim() : "";
  if (!TOKEN_RE.test(token)) return "That notification token isn't valid.";
  if (d.platform !== "ios" && d.platform !== "android") return "Which kind of phone is this?";
  if (d.app !== undefined && d.app !== "member" && d.app !== "partner") return "Which app is this?";
  return { token, platform: d.platform, app: d.app === "partner" ? "partner" : "member" };
}

/** The app a saved phone runs. */
export const deviceApp = (d: { app?: unknown }): AppKind => (d.app === "partner" ? "partner" : "member");

/**
 * What a member's phone shows for a message the house sent them. A rent reminder (by its words or
 * its template) goes to the Rent channel and opens Rent; anything else opens Messages.
 */
export function memberPush(orgName: string, m: { subject?: string; text: string; template?: string }): MemberPush {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const subject = clean(m.subject ?? "");
  const text = clean(m.text);
  const rent = /(^|[^a-z])rent/i.test(m.template ?? "") || /\brent\b/i.test(subject) || /^(your )?rent\b/i.test(text);
  const from = clean(orgName) || "Your house";
  const body = subject ? subject : text;
  return {
    title: rent ? `Rent · ${from}` : `Message from ${from}`,
    body: body.length > 160 ? `${body.slice(0, 157)}…` : body || "You have a new message.",
    url: rent ? "/my/rent" : "/my/messages",
    channel: rent ? "rent" : "messages",
  };
}

/** The FCM message for one phone. */
export function fcmMessage(token: string, p: MemberPush) {
  return {
    token,
    notification: { title: p.title.slice(0, 120), body: p.body.slice(0, 500) },
    data: { url: p.url },
    android: { priority: "high" as const, notification: { channelId: p.channel, sound: "default" } },
    apns: { payload: { aps: { sound: "default" } } },
  };
}

export const registerAppDevice = onCall({ maxInstances: 10, timeoutSeconds: 20 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  const d = readDevice(req.data);
  if (typeof d === "string") throw new HttpsError("invalid-argument", d);
  const db = getFirestore();
  const id = deviceId(d.token);
  const mine = await db.collection("appDevices").where("uid", "==", uid).get();
  const others = mine.docs.filter((x) => x.id !== id && !x.get("disabledAt"));
  // Too many phones: the oldest stops getting notifications.
  if (others.length >= MAX_PHONES) {
    const oldest = [...others].sort((a, b) => String(a.get("updatedAt")).localeCompare(String(b.get("updatedAt"))))[0];
    await oldest.ref.delete();
  }
  const ref = db.doc(`appDevices/${id}`);
  const before = await ref.get();
  const now = new Date().toISOString();
  const same = before.exists && before.get("uid") === uid;
  const device: AppDevice = { uid, token: d.token, platform: d.platform, app: d.app, createdAt: same ? String(before.get("createdAt")) : now, updatedAt: now, disabledAt: null, lastError: null };
  await ref.set(device);
  return { ok: true };
});

export const removeAppDevice = onCall({ maxInstances: 10, timeoutSeconds: 20 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  const token = typeof (req.data as { token?: unknown })?.token === "string" ? String((req.data as { token: string }).token).trim() : "";
  if (!TOKEN_RE.test(token)) throw new HttpsError("invalid-argument", "Which phone?");
  const ref = getFirestore().doc(`appDevices/${deviceId(token)}`);
  const snap = await ref.get();
  if (!snap.exists || snap.get("uid") !== uid) return { removed: false };
  await ref.delete();
  return { removed: true };
});

/** Tests replace the FCM sender. */
let sendOverride: ((msg: ReturnType<typeof fcmMessage>) => Promise<string>) | null = null;
export function setPushSender(fn: typeof sendOverride) { sendOverride = fn; }

/**
 * Sends one notification to the app phones of whoever uses this person record's member app in this
 * company (orgs/{orgId}/residents where personId matches). Returns how many phones FCM took it for.
 * In the emulator, it only logs.
 */
export function pushToMember(orgId: string, personId: string, p: MemberPush): Promise<number> {
  return pushTo("member", orgId, personId, p);
}

/**
 * The same for a referral partner: the partner app phones of whoever is linked to this person record
 * as a caseworker in this company (orgs/{orgId}/caseworkers where personId matches).
 */
export function pushToPartner(orgId: string, personId: string, p: MemberPush): Promise<number> {
  return pushTo("partner", orgId, personId, p);
}

async function pushTo(app: AppKind, orgId: string, personId: string, p: MemberPush): Promise<number> {
  try {
    if (!orgId || !personId) return 0;
    const db = getFirestore();
    const people = await db.collection(`orgs/${orgId}/${app === "partner" ? "caseworkers" : "residents"}`).where("personId", "==", personId).get();
    const uids = [...new Set(people.docs.map((r) => String(r.get("uid") || r.id)))].slice(0, 10);
    if (!uids.length) return 0;
    const phones = (await db.collection("appDevices").where("uid", "in", uids).get()).docs.filter((x) => !x.get("disabledAt") && x.get("token") && deviceApp(x.data()) === app);
    if (!phones.length) return 0;
    if (process.env.FUNCTIONS_EMULATOR === "true" && !sendOverride) {
      logger.info("App notification not sent (emulator)", { app, orgId, personId, phones: phones.length, ...p });
      return 0;
    }
    const send = sendOverride ?? ((msg: ReturnType<typeof fcmMessage>) => getMessaging().send(msg));
    const now = () => new Date().toISOString();
    const results = await Promise.all(phones.map(async (ph) => {
      try {
        await send(fcmMessage(String(ph.get("token")), p));
        await ph.ref.update({ lastOkAt: now(), lastError: null }).catch(() => undefined);
        return 1;
      } catch (e) {
        const code = String((e as { code?: string; errorInfo?: { code?: string } })?.code ?? (e as { errorInfo?: { code?: string } })?.errorInfo?.code ?? "");
        if (GONE_CODES.has(code)) await ph.ref.update({ disabledAt: now(), lastError: "This phone no longer takes notifications (the app was removed or signed out)." }).catch(() => undefined);
        else await ph.ref.update({ lastError: "Firebase Cloud Messaging didn't take it. The next one tries again." }).catch(() => undefined);
        return 0;
      }
    }));
    return results.reduce<number>((n, x) => n + x, 0);
  } catch (e) {
    logger.warn("App notification failed", { orgId, error: String(e) });
    return 0;
  }
}

// ---------- the member app's Messages ----------

type PageMessage = { id?: unknown; dir?: unknown; channel?: unknown; at?: unknown; body?: unknown; subject?: unknown };

/**
 * Messages from the house that are new on a member's page and were sent in the member app (an email
 * or text already reached them, and sendMail / deliver push those). None when the page is new: the
 * history the team app writes the first time is not news.
 */
export function newAppMessages(before: { messages?: PageMessage[] } | undefined, after: { messages?: PageMessage[] } | undefined): { body: string; subject?: string }[] {
  if (!before || !after) return [];
  const seen = new Set((before.messages ?? []).map((m) => String(m.id)));
  return (after.messages ?? [])
    .filter((m) => m.dir === "out" && m.channel === "app" && typeof m.id === "string" && !seen.has(m.id) && typeof m.body === "string")
    .slice(-3)
    .map((m) => ({ body: String(m.body), ...(typeof m.subject === "string" && m.subject ? { subject: m.subject } : {}) }));
}

export const memberChatPush = onDocumentWritten({ document: "orgs/{orgId}/portal/{personId}", maxInstances: 5, timeoutSeconds: 30 }, async (event) => {
  const before = event.data?.before.exists ? event.data.before.data() : undefined;
  const after = event.data?.after.exists ? event.data.after.data() : undefined;
  const fresh = newAppMessages(before as { messages?: PageMessage[] } | undefined, after as { messages?: PageMessage[] } | undefined);
  if (!fresh.length) return;
  const { orgId, personId } = event.params;
  const org = String((after as { orgName?: unknown } | undefined)?.orgName ?? "") || String((await getFirestore().doc(`orgs/${orgId}`).get()).get("name") ?? "");
  const last = fresh[fresh.length - 1];
  const p = memberPush(org, { subject: last.subject, text: last.body });
  await pushToMember(orgId, personId, { ...p, url: "/my/messages", channel: "messages", ...(fresh.length > 1 ? { body: `${fresh.length} new messages. ${p.body}`.slice(0, 160) } : {}) });
});


// ---------- the partner app ----------

type BedAlert = { title?: unknown; body?: unknown; at?: unknown };

/** Bed alerts that are new on a partner's page (by time and title). None when the page is new. */
export function newBedAlerts(before: { bedAlerts?: BedAlert[] } | undefined, after: { bedAlerts?: BedAlert[] } | undefined): { title: string; body?: string }[] {
  if (!before || !after) return [];
  const key = (a: BedAlert) => `${String(a.at)}|${String(a.title)}`;
  const seen = new Set((before.bedAlerts ?? []).map(key));
  return (after.bedAlerts ?? [])
    .filter((a) => typeof a.title === "string" && a.title.trim() && !seen.has(key(a)))
    .slice(-3)
    .map((a) => ({ title: String(a.title), ...(typeof a.body === "string" && a.body.trim() ? { body: a.body } : {}) }));
}

/** What a partner's phone shows: a message from the team, or open beds. */
export function partnerPush(orgName: string, m: { kind: "message"; text: string; subject?: string; count: number } | { kind: "beds"; title: string; body?: string; count: number }): MemberPush {
  const clean = (x: string) => x.replace(/\s+/g, " ").trim();
  const from = clean(orgName) || "The house";
  const cut = (x: string) => (x.length > 160 ? `${x.slice(0, 157)}…` : x);
  if (m.kind === "beds") {
    const text = clean([m.title, m.body ?? ""].filter(Boolean).join(". "));
    return { title: `Open beds · ${from}`, body: cut(m.count > 1 ? `${m.count} new bed alerts. ${text}` : text || "A bed is open."), url: "/partner/beds", channel: "beds" };
  }
  const text = clean(m.subject ? m.subject : m.text) || "You have a new message.";
  return { title: `Message from ${from}`, body: cut(m.count > 1 ? `${m.count} new messages. ${text}` : text), url: "/partner/messages", channel: "messages" };
}

export const partnerChatPush = onDocumentWritten({ document: "orgs/{orgId}/partnerPages/{personId}", maxInstances: 5, timeoutSeconds: 30 }, async (event) => {
  const before = event.data?.before.exists ? event.data.before.data() : undefined;
  const after = event.data?.after.exists ? event.data.after.data() : undefined;
  const fresh = newAppMessages(before as { messages?: PageMessage[] } | undefined, after as { messages?: PageMessage[] } | undefined);
  // Bed alerts only for a partner who chose to get them in the app (alerts.app, on unless they turned it off).
  const appAlerts = (after as { alerts?: { app?: unknown } } | undefined)?.alerts?.app !== false;
  const beds = appAlerts ? newBedAlerts(before as { bedAlerts?: BedAlert[] } | undefined, after as { bedAlerts?: BedAlert[] } | undefined) : [];
  if (!fresh.length && !beds.length) return;
  const { orgId, personId } = event.params;
  const org = String((after as { orgName?: unknown } | undefined)?.orgName ?? "") || String((await getFirestore().doc(`orgs/${orgId}`).get()).get("name") ?? "");
  if (fresh.length) {
    const last = fresh[fresh.length - 1];
    await pushToPartner(orgId, personId, partnerPush(org, { kind: "message", text: last.body, subject: last.subject, count: fresh.length }));
  }
  if (beds.length) {
    const last = beds[beds.length - 1];
    await pushToPartner(orgId, personId, partnerPush(org, { kind: "beds", title: last.title, body: last.body, count: beds.length }));
  }
});
