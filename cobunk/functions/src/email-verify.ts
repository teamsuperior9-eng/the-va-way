// The send guard: before Resend is asked to deliver anything, CoBunk checks every recipient. The
// first check is syntax + MX (does the domain have a mail server?); the answer is cached under
// orgs/{orgId}/emailChecks/{sha256(address)}. Resend's bounce, complaint and suppression webhooks
// replace a cached answer with invalid, so a bad address is blocked next time without paying for a
// verifier.
//
// An MX-only answer is "unverified", which is allowed: most real addresses pass this and a paid
// platform is not required. The separate SMTP worker (workers/smtp-verifier) can write "valid",
// "invalid", "catch_all" or "unknown" for high-value addresses; this guard already holds the last
// two and blocks invalid. No raw SMTP probing belongs in Firebase Functions: outbound port 25 is
// not available there.

import { createHash } from "node:crypto";
import { promises as dns } from "node:dns";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { gateEmail, holdReason, normalizeEmail, type EmailCheck, type EmailVerdict } from "../../src/lib/email-verify";
import { emulated } from "./mail-server";

const DNS_TIMEOUT_MS = 5_000;
const MAX_AGE_MS = 30 * 24 * 60 * 60_000;
const MAX_INVALID_AGE_MS = 180 * 24 * 60 * 60_000;
const MAX_UNKNOWN_AGE_MS = 60 * 60_000;
const EMAIL_EVENTS = /^email\.(bounced|complained|suppressed)$/;

const refFor = (orgId: string, email: string) =>
  getFirestore().doc(`orgs/${orgId}/emailChecks/${createHash("sha256").update(email).digest("hex")}`);

const fresh = (check: EmailCheck) => {
  const at = Date.parse(check.checkedAt);
  if (!Number.isFinite(at)) return false;
  const age = Date.now() - at;
  return age < (check.verdict === "invalid" ? MAX_INVALID_AGE_MS : check.verdict === "unknown" ? MAX_UNKNOWN_AGE_MS : MAX_AGE_MS);
};

async function save(orgId: string, check: EmailCheck) {
  const doc: Record<string, unknown> = { email: check.email, verdict: check.verdict, source: check.source, checkedAt: check.checkedAt };
  if (check.reason) doc.reason = check.reason;
  if (check.mx?.length) doc.mx = check.mx.slice(0, 20);
  await refFor(orgId, check.email).set(doc, { merge: true }).catch((e) => {
    // A cache write must not break a real send. The verdict was still enforced in memory.
    logger.warn("Email check wasn't saved", { orgId, error: String(e).slice(0, 200) });
  });
}

/** RFC 6761 keeps these for tests and documentation: no real domain, so no real MX record either. */
const RESERVED = /\.(test|example|invalid|localhost)$/i;

/** The domain's mail servers, or a verdict when DNS can't answer. */
async function mxCheck(domain: string): Promise<{ verdict: EmailVerdict; reason?: string; mx?: string[] }> {
  // The emulator's tests write made-up addresses (ana@sunrisehomes.test), which have no MX record
  // by design. Asking the real DNS would block every send there, so a reserved domain counts as
  // unverified instead. Deployed, the same address is checked like any other.
  if (emulated() && RESERVED.test(domain)) return { verdict: "unverified", mx: [`mx.${domain}`] };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("DNS timed out"), { code: "ETIMEOUT" })), DNS_TIMEOUT_MS);
      }),
    ]);
    const mx = records
      .filter((r) => typeof r.exchange === "string" && r.exchange.trim())
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
      .map((r) => r.exchange.replace(/\.$/, "").toLowerCase().slice(0, 300));
    if (!mx.length) return { verdict: "invalid", reason: "That domain has no mail server (no MX record)." };
    return { verdict: "unverified", mx: [...new Set(mx)] };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "ENOTFOUND" || code === "ENODATA" || code === "ENOTFOUND_DOMAIN") {
      return { verdict: "invalid", reason: "That domain doesn't exist or has no mail server (no MX record)." };
    }
    if (code === "ETIMEOUT") return { verdict: "unknown", reason: "The mail-server check timed out. A person should confirm this address." };
    return { verdict: "unknown", reason: "The mail server couldn't be checked. A person should confirm this address." };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** One address, from the cache when the answer is still fresh, otherwise from DNS. */
export async function checkEmailForSend(orgId: string, raw: string): Promise<EmailCheck> {
  const email = normalizeEmail(raw);
  const checkedAt = new Date().toISOString();
  if (!email) {
    return { email: String(raw ?? "").trim().slice(0, 254), verdict: "invalid", source: "syntax", reason: "That isn't a valid email address.", checkedAt };
  }
  const cached = (await refFor(orgId, email).get().catch(() => null))?.data() as EmailCheck | undefined;
  if (cached && cached.email === email && fresh(cached)) return cached;

  const mx = await mxCheck(email.slice(email.lastIndexOf("@") + 1));
  const check: EmailCheck = { email, verdict: mx.verdict, source: "mx", checkedAt, ...(mx.reason ? { reason: mx.reason } : {}), ...(mx.mx ? { mx: mx.mx } : {}) };
  await save(orgId, check);
  return check;
}

/**
 * Refuse a send with a plain reason. Invalid addresses are blocked while their cached answer is
 * fresh (180 days for a bounce); catch-all and unknown addresses are held for a person. The
 * HttpsError messages start with "Blocked:" or
 * "Held:" so automations can put the message in To send instead of marking it failed.
 */
export async function assertRecipientsSendable(orgId: string, recipients: string[]): Promise<void> {
  const unique = new Map<string, string>();
  for (const raw of recipients) {
    const email = normalizeEmail(raw);
    const key = email || String(raw ?? "").trim();
    if (key && !unique.has(key)) unique.set(key, String(raw ?? ""));
  }
  if (!unique.size) return;
  const checks = await Promise.all([...unique.values()].map((email) => checkEmailForSend(orgId, email)));
  for (const check of checks) {
    const gate = gateEmail(check);
    if (gate.action === "allow") continue;
    throw new HttpsError("failed-precondition", holdReason(check.email, gate));
  }
}

/**
 * A bounce, complaint or Resend suppression makes the address invalid for this company. Called
 * from the webhook after the event is recorded, so a retry is harmless.
 */
export async function markEmailEvent(orgId: string, raw: string, event: string): Promise<void> {
  if (!EMAIL_EVENTS.test(event)) return;
  const email = normalizeEmail(raw);
  if (!email) return;
  const reason = event.endsWith("complained")
    ? "This address marked CoBunk email as spam."
    : event.endsWith("suppressed")
      ? "Resend's suppression list is blocking this address."
      : "This address bounced.";
  await save(orgId, { email, verdict: "invalid", source: "resend", reason, checkedAt: new Date().toISOString() });
}
