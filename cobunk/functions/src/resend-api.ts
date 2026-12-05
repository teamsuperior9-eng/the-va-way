// Resend's REST API, called with a company's own key (mail-model.ts lists the doc pages). fetch
// only, no SDK. The emulator never calls Resend: resend-emulator.ts answers the same calls there.
// Nothing here logs or returns the key.

import { toDomain, type MailDomain } from "./mail-model";
import { textToHtml } from "./email-html";

const API = "https://api.resend.com";

export class ResendError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** A received email's full content (GET /emails/receiving/{id}). The webhook carries only metadata. */
export type ResendReceived = {
  from?: string;
  to?: string[];
  /** Copied recipients (the webhook's data.cc), kept so Reply all reaches them. */
  cc?: string[];
  subject?: string;
  text?: string | null;
  html?: string | null;
  headers?: Record<string, string>;
  message_id?: string;
  received_for?: string[];
  reply_to?: string[];
  attachments?: { filename?: string; size?: number; content_type?: string }[];
  authentication?: { spf?: string; dkim?: string; dmarc?: string } | null;
};

export type SendInput = { from: string; to: string[]; cc?: string[]; bcc?: string[]; subject: string; text: string; replyTo?: string; headers?: Record<string, string> };
export type RawWebhook = { id?: string; endpoint?: string; events?: string[]; status?: string };

export interface ResendClient {
  domains(): Promise<MailDomain[]>;
  enableReceiving(domainId: string): Promise<void>;
  createReceivingDomain(name: string, region?: string): Promise<MailDomain>;
  /** Adds a domain that sends, and receives too when asked (POST /domains). */
  createDomain(name: string, receiving: boolean, region?: string): Promise<MailDomain>;
  /** Asks Resend to check the domain's DNS records now (POST /domains/{id}/verify). */
  verifyDomain(domainId: string): Promise<void>;
  webhooks(): Promise<RawWebhook[]>;
  createWebhook(endpoint: string, events: readonly string[]): Promise<{ id: string; secret: string }>;
  updateWebhook(id: string, endpoint: string, events: readonly string[]): Promise<void>;
  webhookSecret(id: string): Promise<string>;
  send(e: SendInput, idempotencyKey: string): Promise<string>;
  received(emailId: string): Promise<ResendReceived>;
}

async function call<T>(key: string, method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...extra },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try { json = text ? (JSON.parse(text) as Record<string, unknown>) : {}; } catch { /* not JSON */ }
  if (!res.ok) throw new ResendError(res.status, String(json.name ?? ""), String(json.message ?? text).slice(0, 300));
  return json as T;
}

type List<T> = { data?: T[] };

export function liveClient(key: string): ResendClient {
  return {
    async domains() {
      const list = await call<List<{ id?: string }>>(key, "GET", "/domains");
      // The list has no DNS records; each domain's own page does. A company has a few domains at most.
      const full = await Promise.all((list.data ?? []).slice(0, 20).map((d) => call<Parameters<typeof toDomain>[0]>(key, "GET", `/domains/${encodeURIComponent(String(d.id))}`)));
      return full.map(toDomain).filter((d): d is MailDomain => !!d);
    },
    async enableReceiving(id) {
      await call(key, "PATCH", `/domains/${encodeURIComponent(id)}`, { capabilities: { receiving: "enabled" } });
    },
    async createReceivingDomain(name, region) {
      const d = toDomain(await call(key, "POST", "/domains", { name, ...(region ? { region } : {}), capabilities: { sending: "disabled", receiving: "enabled" } }));
      if (!d) throw new ResendError(500, "application_error", "No domain came back");
      return d;
    },
    async createDomain(name, receiving, region) {
      const d = toDomain(await call(key, "POST", "/domains", { name, ...(region ? { region } : {}), capabilities: { sending: "enabled", receiving: receiving ? "enabled" : "disabled" } }));
      if (!d) throw new ResendError(500, "application_error", "No domain came back");
      return d;
    },
    async verifyDomain(id) {
      await call(key, "POST", `/domains/${encodeURIComponent(id)}/verify`);
    },
    async webhooks() {
      return (await call<List<RawWebhook>>(key, "GET", "/webhooks?limit=100")).data ?? [];
    },
    async createWebhook(endpoint, events) {
      const r = await call<{ id?: string; signing_secret?: string }>(key, "POST", "/webhooks", { endpoint, events });
      return { id: String(r.id ?? ""), secret: String(r.signing_secret ?? "") };
    },
    async updateWebhook(id, endpoint, events) {
      await call(key, "PATCH", `/webhooks/${encodeURIComponent(id)}`, { endpoint, events, status: "enabled" });
    },
    async webhookSecret(id) {
      return String((await call<{ signing_secret?: string }>(key, "GET", `/webhooks/${encodeURIComponent(id)}`)).signing_secret ?? "");
    },
    async send(e, idempotencyKey) {
      const r = await call<{ id?: string }>(key, "POST", "/emails", {
        from: e.from, to: e.to, ...(e.cc?.length ? { cc: e.cc } : {}), ...(e.bcc?.length ? { bcc: e.bcc } : {}), subject: e.subject, text: e.text, html: textToHtml(e.text), ...(e.replyTo ? { reply_to: e.replyTo } : {}), ...(e.headers && Object.keys(e.headers).length ? { headers: e.headers } : {}),
      }, { "Idempotency-Key": idempotencyKey });
      return String(r.id ?? "");
    },
    async received(emailId) {
      return call<ResendReceived>(key, "GET", `/emails/receiving/${encodeURIComponent(emailId)}?html_format=cid`);
    },
  };
}
