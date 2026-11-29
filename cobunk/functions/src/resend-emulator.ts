// The emulator's stand-in for a company's Resend account. The emulator never calls Resend; these
// answers follow the shapes on Resend's API pages (mail-model.ts) and are kept in the Firestore
// emulator under emulatorResend/{hash of the key}. Test keys choose what happens:
//   a key with "bad"       Resend refuses it (401)
//   a key with "sendonly"  a sending-only key (401 restricted_api_key)
//   a key with "limit"     adding a domain hits the plan's domain limit (403). The real wording of
//                          that error isn't on Resend's errors page; this one is assumed.
//   a key with "slowdns"   a new domain's records stay pending when it's checked
// A new domain starts with its records not started; checking it (verifyDomain) marks them verified.
// A webhook's signing secret is worked out from its endpoint, so the emulator test can sign events.

import { createHash } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import type { DnsRecord, MailDomain } from "./mail-model";
import { ResendError, type RawWebhook, type ResendClient } from "./resend-api";

export const emulatorWebhookSecret = (endpoint: string) => `whsec_${createHash("sha256").update(`cobunk-emulator-webhook|${endpoint}`).digest("base64")}`;

type State = { domains: MailDomain[]; webhooks: RawWebhook[]; sent: { id: string; from: string; to: string[]; cc?: string[]; bcc?: string[]; subject: string; text?: string; replyTo?: string; headers?: Record<string, string>; key: string }[] };

const RECORDS: DnsRecord[] = [
  { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto", status: "verified" },
  { record: "SPF", name: "send", type: "TXT", value: "v=spf1 include:amazonses.com ~all", ttl: "Auto", status: "verified" },
  { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC-emulator", ttl: "Auto", status: "verified" },
];
const receiving = (name: string): DnsRecord => ({ record: "Receiving", name, type: "MX", value: "inbound-smtp.us-east-1.amazonaws.com", priority: 10, ttl: "Auto", status: "pending" });

const start = (): State => ({
  domains: [{ id: "d-emu-1", name: "sunrisehomes.test", status: "verified", region: "us-east-1", sending: "enabled", receiving: "disabled", records: RECORDS }],
  webhooks: [],
  sent: [],
});

export function emulatorClient(key: string): ResendClient {
  const ref = getFirestore().doc(`emulatorResend/${createHash("sha256").update(key).digest("hex").slice(0, 24)}`);
  const check = () => {
    if (key.includes("bad")) throw new ResendError(401, "validation_error", "API key is invalid");
    if (key.includes("sendonly")) throw new ResendError(401, "restricted_api_key", "This API key is restricted to only send emails");
  };
  const load = async (): Promise<State> => ((await ref.get()).data() as State | undefined) ?? start();
  const save = (s: State) => ref.set(JSON.parse(JSON.stringify(s)) as State);
  return {
    async domains() { check(); return (await load()).domains; },
    async enableReceiving(id) {
      check();
      const s = await load();
      const d = s.domains.find((x) => x.id === id);
      if (!d) throw new ResendError(404, "not_found", "Domain not found");
      d.receiving = "enabled";
      if (!d.records.some((r) => r.record === "Receiving")) d.records.push(receiving(d.name));
      await save(s);
    },
    async createReceivingDomain(name) {
      check();
      if (key.includes("limit")) throw new ResendError(403, "validation_error", "You have reached the maximum number of domains on your plan. Upgrade to add more.");
      const s = await load();
      if (s.domains.some((d) => d.name === name)) throw new ResendError(403, "validation_error", `The ${name} domain has been registered already.`);
      const d: MailDomain = { id: `d-emu-${s.domains.length + 1}`, name, status: "not_started", region: "us-east-1", sending: "disabled", receiving: "enabled", records: [receiving(name)] };
      s.domains.push(d);
      await save(s);
      return d;
    },
    async createDomain(name, recv, region) {
      check();
      const s = await load();
      if (key.includes("limit") && s.domains.length >= 2) throw new ResendError(403, "validation_error", "You have reached the maximum number of domains on your plan. Upgrade to add more.");
      if (s.domains.some((d) => d.name === name)) throw new ResendError(403, "validation_error", `The ${name} domain has been registered already.`);
      const records = RECORDS.map((r) => ({ ...r, status: "not_started" }));
      const d: MailDomain = { id: `d-emu-${s.domains.length + 1}`, name, status: "not_started", region: region ?? "us-east-1", sending: "enabled", receiving: recv ? "enabled" : "disabled", records: recv ? [...records, { ...receiving(""), status: "not_started" }] : records };
      s.domains.push(d);
      await save(s);
      return d;
    },
    async verifyDomain(id) {
      check();
      const s = await load();
      const d = s.domains.find((x) => x.id === id);
      if (!d) throw new ResendError(404, "not_found", "Domain not found");
      const st = key.includes("slowdns") ? "pending" : "verified";
      d.status = st;
      d.records = d.records.map((r) => ({ ...r, status: st }));
      await save(s);
    },
    async webhooks() { check(); return (await load()).webhooks; },
    async createWebhook(endpoint, events) {
      check();
      const s = await load();
      const id = `wh-emu-${s.webhooks.length + 1}`;
      s.webhooks.push({ id, endpoint, events: [...events], status: "enabled" });
      await save(s);
      return { id, secret: emulatorWebhookSecret(endpoint) };
    },
    async updateWebhook(id, endpoint, events) {
      check();
      const s = await load();
      const w = s.webhooks.find((x) => x.id === id);
      if (!w) throw new ResendError(404, "not_found", "Webhook not found");
      Object.assign(w, { endpoint, events: [...events], status: "enabled" });
      await save(s);
    },
    async webhookSecret(id) {
      check();
      const w = (await load()).webhooks.find((x) => x.id === id);
      if (!w?.endpoint) throw new ResendError(404, "not_found", "Webhook not found");
      return emulatorWebhookSecret(w.endpoint);
    },
    async send(e, idempotencyKey) {
      check();
      const s = await load();
      const id = `emu-${createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 20)}`;
      // Like Resend's Idempotency-Key: the same key sends once.
      if (!s.sent.some((x) => x.id === id)) s.sent.push({ id, from: e.from, to: e.to, ...(e.cc?.length ? { cc: e.cc } : {}), ...(e.bcc?.length ? { bcc: e.bcc } : {}), subject: e.subject, text: e.text, ...(e.replyTo ? { replyTo: e.replyTo } : {}), ...(e.headers ? { headers: e.headers } : {}), key: idempotencyKey });
      await save(s);
      return id;
    },
    async received() {
      // The emulator test puts the body in the webhook itself (mail-inbound.ts reads it there).
      throw new ResendError(404, "not_found", "The emulator has no received emails");
    },
  };
}
