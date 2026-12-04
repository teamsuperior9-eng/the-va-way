// What the mail functions share (mail-model.ts has the whole picture): who may do what, the sealed
// Resend key and webhook secret, the client for the company's account, and Settings' status doc.
//
// The key and the secret are sealed with TWILIO_CRED_KEY (the same AES-256-GCM sealing as the
// Twilio credentials, twilio.ts), bound to the company, in resendAccounts/{orgId}, which no rule
// allows. There is no plaintext fallback: without the sealing key nothing is stored.

import { getFirestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret } from "firebase-functions/params";
import type { TeamRole } from "./compose";
import { WEBHOOK_EVENTS, friendlyResend, okSigningSecret, webhookEndpoint, webhookPlan, type MailStatusDoc, type WebhookState } from "./mail-model";
import { access, type BillingDoc } from "./plans";
import { ResendError, liveClient, type ResendClient } from "./resend-api";
import { emulatorClient } from "./resend-emulator";
import { credKey, emulatorKey, seal, unseal, type Sealed } from "./twilio";

export const TWILIO_CRED_KEY = defineSecret("TWILIO_CRED_KEY");

export const emulated = () => process.env.FUNCTIONS_EMULATOR === "true";
/** A company id: never empty, never a path. */
export const okId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length < 200 && !x.includes("/") && x.trim() === x;
const project = () => process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "demo-cobunk";
/** Where these functions are reached, for the webhook's address. */
export const functionsBase = () => (emulated() ? `http://127.0.0.1:5101/${project()}/us-central1` : `https://us-central1-${project()}.cloudfunctions.net`);
export const compact = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

type Member = { role?: TeamRole; name?: string; email?: string };

export async function member(orgId: unknown, uid: string | undefined): Promise<Member & { uid: string; orgId: string }> {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (!okId(orgId)) throw new HttpsError("invalid-argument", "Which company?");
  const m = await getFirestore().doc(`orgs/${orgId}/members/${uid}`).get();
  if (!m.exists) throw new HttpsError("permission-denied", "Only people on the team can do that.");
  return { ...(m.data() as Member), uid, orgId };
}

export async function ownerOnly(orgId: unknown, uid: string | undefined, what: string) {
  const me = await member(orgId, uid);
  if (me.role !== "owner") throw new HttpsError("permission-denied", `Only an owner can ${what}.`);
  return me;
}

/** Sending stops when the free trial has ended without a plan, like every other change. */
export async function mustBeWritable(orgId: string) {
  const db = getFirestore();
  const [org, sub] = await Promise.all([db.doc(`orgs/${orgId}`).get(), db.doc(`orgs/${orgId}/billing/subscription`).get()]);
  const t = org.get("trialStart") as { toMillis?: () => number } | undefined;
  const a = access(typeof t?.toMillis === "function" ? t.toMillis() : null, sub.data() as BillingDoc | undefined, Date.now());
  if (!a.writable) throw new HttpsError("failed-precondition", "The company's free trial has ended. An owner can choose a plan in Settings → Billing.");
}

// ---------- the sealed account ----------

export type ResendAccountDoc = {
  orgId: string;
  key: Sealed;
  keyEnd: string;
  connectedBy: string;
  connectedAt: string;
  webhookId?: string;
  webhookEndpoint?: string;
  webhookSecret?: Sealed;
};

export function sealKey(): Buffer {
  if (emulated()) return emulatorKey();
  try {
    return credKey(TWILIO_CRED_KEY.value());
  } catch {
    logger.error("TWILIO_CRED_KEY is missing or not 32 bytes");
    throw new HttpsError("failed-precondition", "Email accounts can't be connected on this CoBunk server yet.");
  }
}
const keyBind = (orgId: string) => `resend:${orgId}`;
const secretBind = (orgId: string) => `resend-webhook:${orgId}`;
export const sealApiKey = (orgId: string, key: string) => seal(sealKey(), key, keyBind(orgId));
export const sealSecret = (orgId: string, secret: string) => seal(sealKey(), secret, secretBind(orgId));

export const accountRef = (orgId: string) => getFirestore().doc(`resendAccounts/${orgId}`);
export const statusRef = (orgId: string) => getFirestore().doc(`orgs/${orgId}/mail/status`);

export async function loadAccount(orgId: string): Promise<{ doc: ResendAccountDoc; key: string; secret: string | null } | null> {
  const doc = (await accountRef(orgId).get()).data() as ResendAccountDoc | undefined;
  if (!doc?.key) return null;
  const k = sealKey();
  return {
    doc,
    key: unseal<string>(k, doc.key, keyBind(orgId)),
    secret: doc.webhookSecret ? unseal<string>(k, doc.webhookSecret, secretBind(orgId)) : null,
  };
}

export const clientFor = (key: string): ResendClient => (emulated() ? emulatorClient(key) : liveClient(key));

/** A Resend error as an HttpsError the app shows as it is. Anything else stays vague. */
export function resendFail(e: unknown, orgId: string, what: string): HttpsError {
  if (e instanceof HttpsError) return e;
  if (e instanceof ResendError) {
    logger.warn(`Resend refused: ${what}`, { orgId, status: e.status, code: e.code });
    return new HttpsError(e.status === 401 ? "invalid-argument" : "failed-precondition", friendlyResend(e.status, e.code, e.message));
  }
  logger.error(`Resend call failed: ${what}`, { orgId, error: String(e) });
  return new HttpsError("unavailable", "Resend didn't answer. Try again in a minute.");
}

// ---------- the webhook ----------

/**
 * ensureInboxWebhook: CoBunk's webhook in the company's Resend account, pointing at
 * inboundEmail?org=<orgId>, with every event CoBunk uses. Made or fixed if needed; its signing
 * secret is sealed with the account.
 */
export async function ensureInboxWebhook(orgId: string, client: ResendClient, account: ResendAccountDoc): Promise<WebhookState> {
  const endpoint = webhookEndpoint(functionsBase(), orgId);
  const plan = webhookPlan(await client.webhooks(), endpoint);
  let id: string;
  let secret: string | null = null;
  if (plan.action === "create") {
    const made = await client.createWebhook(endpoint, WEBHOOK_EVENTS);
    id = made.id;
    secret = made.secret;
  } else {
    id = plan.id;
    if (plan.action === "update") await client.updateWebhook(id, endpoint, WEBHOOK_EVENTS);
    if (!(account.webhookSecret && account.webhookId === id)) secret = await client.webhookSecret(id);
  }
  if (secret !== null) {
    if (!okSigningSecret(secret)) throw new ResendError(500, "application_error", "The webhook's signing secret didn't come back");
    await accountRef(orgId).set({ webhookId: id, webhookEndpoint: endpoint, webhookSecret: sealSecret(orgId, secret) }, { merge: true });
  }
  return { state: "on", id, endpoint, events: [...WEBHOOK_EVENTS], at: new Date().toISOString() };
}

/** Settings' view of the account: its domains with their DNS records, and whether the webhook is there. */
export async function refreshStatus(orgId: string, client: ResendClient, account: ResendAccountDoc, extra: Partial<MailStatusDoc> = {}): Promise<MailStatusDoc> {
  const domains = await client.domains();
  let webhook: WebhookState = { state: "missing" };
  try {
    const endpoint = webhookEndpoint(functionsBase(), orgId);
    const plan = webhookPlan(await client.webhooks(), endpoint);
    if (plan.action !== "create") webhook = { state: plan.action === "keep" && account.webhookId === plan.id && account.webhookSecret ? "on" : "off", id: plan.id, endpoint };
  } catch (e) {
    logger.warn("Couldn't list Resend webhooks", { orgId, status: (e as ResendError).status });
  }
  // The one-step setup's choices outlive a refresh; a new setup or a disconnect replaces them.
  const setup = extra.setup ?? ((await statusRef(orgId).get()).data() as MailStatusDoc | undefined)?.setup;
  const status: MailStatusDoc = compact({
    connected: true, keyEnd: account.keyEnd, connectedAt: account.connectedAt, connectedBy: account.connectedBy,
    domains, webhook, checkedAt: new Date().toISOString(), ...extra, setup,
  });
  await statusRef(orgId).set(JSON.parse(JSON.stringify(status)) as MailStatusDoc);
  return status;
}
