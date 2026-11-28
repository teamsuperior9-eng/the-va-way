// Twilio: each company connects its own Twilio account and number. CoBunk never owns the numbers.
// Pure helpers with tests (phone numbers, opt-out keywords, quiet hours, the first-text line, the
// daily cap, credential encryption, Twilio's webhook signature), plus the calls to Twilio's REST API.
//
// The rules these enforce (the app shows the same ones, but the server is what decides):
//   - a person sends every text: one recipient, one press of Send, never a batch or a schedule
//   - no text to a number that texted STOP (or was marked opted out), until it texts START
//   - the first text to a number names the company and says "Reply STOP to opt out"
//   - texts and calls only 8am-9pm where the recipient is, judged conservatively
//   - a daily cap on texts per company
//   - calls are made by a person: Twilio rings the team member's phone, then connects the owner.
//     No artificial or AI voice ever speaks to the owner, and calls aren't recorded.
// API reference: https://www.twilio.com/docs/usage/api, signatures: https://www.twilio.com/docs/usage/security

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { STOP_LINE, TWILIO_API, okSid, toE164 } from "./sms";

export * from "./sms";

// ---------- credentials, stored encrypted ----------

/** What a company connects. The API key sends texts and places calls; the Auth Token only checks Twilio's signature on replies. */
export type TwilioCreds = { accountSid: string; keySid: string; keySecret: string; authToken: string };
export type Sealed = { v: 1; iv: string; tag: string; data: string };

/** The 32-byte key from TWILIO_CRED_KEY: base64 (openssl rand -base64 32) or 64 hex characters. */
export function credKey(secret: string): Buffer {
  const s = secret.trim();
  const key = /^[0-9a-fA-F]{64}$/.test(s) ? Buffer.from(s, "hex") : Buffer.from(s, "base64");
  if (key.length !== 32) throw new Error("TWILIO_CRED_KEY must be 32 random bytes, base64 or hex.");
  return key;
}

/** A fixed key for the emulator only, where no real credentials are ever stored. */
export const emulatorKey = () => createHash("sha256").update("cobunk-emulator-only").digest();

/** AES-256-GCM. `bind` (the company's id) is authenticated too, so a sealed value can't be moved to another company. */
export function seal(key: Buffer, value: unknown, bind: string): Sealed {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(bind, "utf8"));
  const data = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return { v: 1, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") };
}

export function unseal<T>(key: Buffer, s: Sealed, bind: string): T {
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(s.iv, "base64"));
  d.setAAD(Buffer.from(bind, "utf8"));
  d.setAuthTag(Buffer.from(s.tag, "base64"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(s.data, "base64")), d.final()]).toString("utf8")) as T;
}

/** Why these credentials can't be right, before asking Twilio. */
export function credsProblem(c: Partial<TwilioCreds>): string | null {
  if (!okSid("AC", c.accountSid?.trim())) return "The Account SID starts with AC and has 32 more letters and numbers.";
  if (!okSid("SK", c.keySid?.trim())) return "The API key SID starts with SK and has 32 more letters and numbers.";
  if (!c.keySecret || c.keySecret.trim().length < 20 || c.keySecret.length > 100) return "Paste the API key's secret (Twilio shows it once, when you make the key).";
  if (!c.authToken || !/^[0-9a-fA-F]{32}$/.test(c.authToken.trim())) return "The Auth Token is 32 letters and numbers, from the Twilio Console's home page.";
  return null;
}

// ---------- Twilio's webhook signature ----------

/** X-Twilio-Signature: base64 HMAC-SHA1 of the full URL and the POST fields sorted by name, keyed with the Auth Token. */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url);
  return createHmac("sha1", authToken).update(Buffer.from(data, "utf8")).digest("base64");
}

/** True if the signature matches for any of the URLs Twilio may have used. */
export function validSignature(authToken: string, header: string | undefined, urls: string[], params: Record<string, string>): boolean {
  if (!header || !authToken) return false;
  const got = Buffer.from(header);
  return urls.some((u) => {
    const want = Buffer.from(twilioSignature(authToken, u, params));
    return want.length === got.length && timingSafeEqual(want, got);
  });
}

/** The form fields of a webhook as strings (Express may parse repeated fields to arrays). */
export function formFields(body: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!body || typeof body !== "object") return out;
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) out[k] = Array.isArray(v) ? String(v[0] ?? "") : String(v ?? "");
  return out;
}

/** The URLs a webhook may have been signed with: the configured one, then what this request says it was. */
export function candidateUrls(bases: string[], path: string, query: string): string[] {
  const q = query ? (query.startsWith("?") ? query : `?${query}`) : "";
  return [...new Set(bases.filter(Boolean).map((b) => `${b.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}${q}`))];
}

// ---------- TwiML ----------

export const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/**
 * What the team member hears when their own phone rings: press 1 to be connected. If their voicemail
 * picks up instead, no key is pressed and the owner is never dialled.
 */
export function bridgeTwiml(i: { ownerName: string; action: string }): string {
  const who = i.ownerName.replace(/[^\p{L}\p{N} .'-]/gu, "").slice(0, 60) || "the owner";
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Gather numDigits="1" timeout="10" action="${xml(i.action)}" method="POST"><Say>CoBunk call to ${xml(who)}. Press 1 to connect.</Say></Gather><Say>No key pressed. Goodbye.</Say><Hangup/></Response>`;
}

/** Connects the owner with the company's number as caller ID. Not recorded. */
export function dialTwiml(i: { to: string; callerId: string }): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Dial callerId="${xml(i.callerId)}" timeout="30" answerOnBridge="true"><Number>${xml(i.to)}</Number></Dial></Response>`;
}

export function replyTwiml(text?: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${text ? `<Message>${xml(text)}</Message>` : ""}</Response>`;
}

export const helpReply = (orgName: string) => `${orgName.trim() || "This number"}: replies here reach our team. ${STOP_LINE}`;

// ---------- the REST API ----------

export class TwilioError extends Error {
  constructor(public status: number, public code: number | undefined, message: string) {
    super(message);
  }
}

type Auth = { user: string; pass: string };
export const keyAuth = (c: TwilioCreds): Auth => ({ user: c.keySid, pass: c.keySecret });

/** One Twilio REST request on the company's account. */
export async function twilio<T = Record<string, unknown>>(accountSid: string, auth: Auth, method: "GET" | "POST", path: string, params: Record<string, string> = {}): Promise<T> {
  const body = new URLSearchParams(params);
  const url = `${TWILIO_API}/Accounts/${accountSid}${path}${method === "GET" && [...body.keys()].length ? `?${body}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${auth.user}:${auth.pass}`).toString("base64")}`, ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: method === "POST" ? body : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as { code?: number; message?: string };
  if (!res.ok) throw new TwilioError(res.status, json.code, json.message ?? `Twilio ${res.status}`);
  return json as T;
}

export type TwilioNumber = { phone: string; sid: string; name: string; sms: boolean; voice: boolean };

export function toNumbers(list: unknown): TwilioNumber[] {
  const rows = ((list as { incoming_phone_numbers?: unknown[] })?.incoming_phone_numbers ?? []) as Record<string, unknown>[];
  return rows
    .map((r) => {
      const cap = (r.capabilities ?? {}) as Record<string, unknown>;
      return { phone: String(r.phone_number ?? ""), sid: String(r.sid ?? ""), name: String(r.friendly_name ?? ""), sms: cap.sms !== false && cap.SMS !== false, voice: cap.voice !== false };
    })
    .filter((n) => toE164(n.phone) && okSid("PN", n.sid));
}

/** Twilio's error codes that mean the number can't take texts from you: it opted out (21610) or isn't a mobile. */
export const OPTED_OUT_CODES = [21610];
export const BAD_NUMBER_CODES = [21211, 21614, 21612, 21408];

export function friendlyTwilio(e: unknown): string {
  const err = e as TwilioError;
  if (err?.code === 21610) return "This number has opted out of your texts (they texted STOP). CoBunk won't text it again.";
  if (err?.code && BAD_NUMBER_CODES.includes(err.code)) return "Twilio can't text this number. Check it's a mobile number, or call instead.";
  if (err?.code === 30034 || err?.code === 30007) return "Carriers blocked the text. Finish your A2P 10DLC registration in Twilio first.";
  if (err?.status === 401 || err?.code === 20003) return "Twilio didn't accept the company's credentials. An owner can reconnect Twilio in Settings → Integrations.";
  return "Twilio didn't take it. Try again in a minute.";
}
