// Email through each company's own Resend account: the shapes and the pure rules, shared with the
// app (sample mode, the Settings checklist, the Inbox) and tested on their own. No server imports.
//
// The pieces, each in its own file:
//   mail-model.ts     this file: records, threading, Reply-To, spam, the checklist, plain errors
//   resend-api.ts     the calls to Resend's REST API with the company's own key (fetch only)
//   svix.ts           the webhook signature check
//   inbound.ts        reading one received email (plain text, forwards, relays)
//   zillow-alert.ts   Zillow saved-search alerts, filed as New finds
//   mail-account.ts   connectResend, disconnectResend, resendSetup, saveMailbox (owner only)
//   mail-inbound.ts   the inboundEmail webhook, its event log and the retry schedule
//   mail-reply.ts     sendEmailReply: one reply, sent when a person presses Send
//
// Firestore:
//   resendAccounts/{orgId}            the key and the webhook's signing secret, sealed. No rule allows it.
//   resendEvents/{orgId}_{svixId}     one webhook event, written before the 200. No rule allows it.
//   orgs/{orgId}/mail/status          what Settings shows: domains, their DNS records, the webhook. Team reads.
//   orgs/{orgId}/mailboxes/{id}       sending addresses and receiving routes. Team reads; owners change them through saveMailbox.
//   orgs/{orgId}/emailThreads/{id}    one conversation. Team reads; may change only its folder, unread count and lead.
//   orgs/{orgId}/emailMessages/{id}   one email in or out, plain text. Team reads.
//   orgs/{orgId}/inboundEmails/{id}   a received email for the team's app to add to the lead's thread (inbound.ts).
//   orgs/{orgId}/emailChecks/{hash}   syntax/MX/SMTP verdicts and Resend bounces for the send guard (email-verify.ts).
//
// Resend docs followed (read 2026-11-28):
//   https://resend.com/docs/api-reference/domains/list-domains      GET /domains: id, name, status, capabilities
//   https://resend.com/docs/api-reference/domains/get-domain        GET /domains/{id}: records[] {record, name, type, value, priority, status, ttl}
//   https://resend.com/docs/api-reference/domains/update-domain     PATCH /domains/{id} {capabilities: {receiving: "enabled"}}
//   https://resend.com/docs/api-reference/domains/create-domain     POST /domains {name, capabilities: {sending: "disabled", receiving: "enabled"}}
//   https://resend.com/docs/api-reference/webhooks/list-webhooks    GET /webhooks: id, endpoint, events, status
//   https://resend.com/docs/api-reference/webhooks/create-webhook   POST /webhooks {endpoint, events} → {id, signing_secret}
//   https://resend.com/docs/api-reference/webhooks/update-webhook   PATCH /webhooks/{id} {endpoint, events, status}
//   https://resend.com/docs/api-reference/webhooks/get-webhook      GET /webhooks/{id} → signing_secret
//   https://resend.com/docs/api-reference/emails/send-email         POST /emails {from, to, subject, text, reply_to, headers}, Idempotency-Key
//   https://resend.com/docs/api-reference/emails/retrieve-received-email  headers, message_id, authentication {spf, dkim, dmarc}, attachments[].size
//   https://resend.com/docs/dashboard/receiving/custom-domains      MX on a subdomain; it must be the lowest priority
//   https://resend.com/docs/dashboard/receiving/introduction        every account's <id>.resend.app address
//   https://resend.com/docs/webhooks/event-types                    the event names below
//   https://resend.com/docs/api-reference/errors                    error names and statuses

import { okDomain, parseAddress } from "./inbound";

export const MAIL_LIMITS = { subject: 300, text: 20_000, snippet: 160, references: 20, mailboxes: 20, name: 80, to: 10 } as const;

/** The events CoBunk's webhook asks Resend for: mail in, and what happened to mail out. */
export const WEBHOOK_EVENTS = ["email.received", "email.sent", "email.delivered", "email.bounced", "email.complained", "email.suppressed", "suppression.added", "email.failed", "email.delivery_delayed"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export type MailFolder = "inbox" | "sent" | "other" | "spam" | "done";
export const FOLDERS: { id: MailFolder; label: string }[] = [
  { id: "inbox", label: "Inbox" },
  { id: "sent", label: "Sent" },
  { id: "other", label: "Other" },
  { id: "spam", label: "Spam" },
  { id: "done", label: "Done" },
];

export type DnsRecord = { record: string; name: string; type: string; value: string; priority?: number; ttl?: string; status?: string };
export type MailDomain = {
  id: string;
  name: string;
  /** Resend's status: not_started, pending, verified, failed, temporary_failure. */
  status: string;
  region?: string;
  sending: "enabled" | "disabled";
  receiving: "enabled" | "disabled";
  records: DnsRecord[];
};
export type WebhookState = { state: "on" | "off" | "missing"; id?: string; endpoint?: string; events?: string[]; at?: string };

/** orgs/{orgId}/mail/status. Only the functions write it. */
export type MailStatusDoc = {
  connected: boolean;
  keyEnd?: string;
  connectedAt?: string;
  connectedBy?: string;
  domains: MailDomain[];
  webhook?: WebhookState;
  checkedAt?: string;
  /** The last thing that went wrong, in plain words. */
  problem?: string;
  /** What the one-step setup chose (autoSetup in mail-account.ts), for the simple screen. */
  setup?: MailSetup;
  sample?: boolean;
};

/**
 * The one-step setup: the company's domain, the address it sends from, and where replies come in.
 *   same       the domain itself receives (it had no other email, or already received through Resend)
 *   subdomain  the domain has its own email (Google Workspace and the like), so replies come in at
 *              a receiving subdomain, reply.<domain>, and the team's own inboxes keep working
 *   none       no receiving: the plan had no room for the subdomain, so replies go to the sending
 *              address's usual inbox
 */
export type MailSetup = {
  domain: string;
  address: string;
  name: string;
  receiving: "same" | "subdomain" | "none";
  /** The receiving subdomain, when receiving is "subdomain". */
  receivingDomain?: string;
  /** Where the domain's DNS is managed, when CoBunk can tell from its name servers. */
  dnsHost?: { name: string; url: string };
  at: string;
};

/**
 * orgs/{orgId}/mailboxes/{id}. An identity is an address the company sends from (on a verified
 * sending domain), with the name people see. A receiving route is an address that receives
 * through Resend (a receiving domain, or the account's <id>.resend.app address); a test email
 * with its verify token proves it does.
 */
export type MailboxDoc = {
  id: string;
  kind: "identity" | "receiving";
  address: string;
  /** Identity: the name in From. */
  name?: string;
  domain: string;
  isDefault?: boolean;
  /** Receiving: the code a test email carries, "CB-VERIFY-" and 12 hex characters. */
  verifyToken?: string;
  verifiedAt?: string;
  /** Identity: an email to this very address reached CoBunk, so replies can come straight back to it. */
  receivesAt?: string;
  createdAt: string;
  createdBy?: string;
  sample?: boolean;
};

export type EmailThreadDoc = {
  id: string;
  orgId: string;
  subject: string;
  folder: MailFolder;
  unread: number;
  count: number;
  lastAt: string;
  lastFrom: string;
  lastFromName?: string;
  snippet: string;
  /** The other side's addresses, for the list. */
  people: string[];
  /** The mailbox it came in on or went out from. */
  mailboxId?: string;
  /** Set by the team (Link to a lead) or by the app when it matched the sender. */
  personId?: string;
  leadId?: string;
  sample?: boolean;
};

export type DeliveryStatus = "sending" | "sent" | "delivery_delayed" | "delivered" | "bounced" | "complained" | "failed";

export type EmailMessageDoc = {
  id: string;
  orgId: string;
  threadId: string;
  dir: "in" | "out";
  from: string;
  fromName?: string;
  to: string[];
  cc?: string[];
  /** Sent mail only: blind copies, kept so the team can see who got it. */
  bcc?: string[];
  subject: string;
  /** Plain text, quoted history kept for the reader. HTML is never stored or shown. */
  text: string;
  /** Names and sizes only: attachments aren't downloaded. */
  attachments: { name: string; size?: number }[];
  /** The RFC Message-ID, without its angle brackets. Sent mail learns it from Resend's events. */
  messageId?: string;
  references?: string[];
  at: string;
  /** Resend's email id. */
  emailId?: string;
  /** Received: the sender's Reply-To, where a reply goes. */
  replyTo?: string;
  status?: DeliveryStatus;
  sentBy?: string;
  spam?: boolean;
  auth?: { spf?: string; dkim?: string; dmarc?: string };
  /** The CoBunk intake id (inboundEmails/{id}), so the app can find the lead's message. */
  intakeId?: string;
  sample?: boolean;
};

// ---------- keys, domains, the webhook ----------

/** A Resend API key: "re_" and letters, numbers and underscores. Checked before Resend is asked. */
export const okResendKey = (x: unknown): x is string => typeof x === "string" && /^re_[A-Za-z0-9_]{16,200}$/.test(x.trim());
export const keyEnd = (key: string) => key.trim().slice(-4);

export const RESEND_APP = /\.resend\.app$/i;
/** The account's own Resend-managed address domain, "<id>.resend.app". */
export const okResendApp = (domain: string) => /^[a-z0-9-]{3,63}\.resend\.app$/i.test(domain);

type RawRecord = { record?: unknown; name?: unknown; type?: unknown; value?: unknown; priority?: unknown; ttl?: unknown; status?: unknown };
type RawDomain = { id?: unknown; name?: unknown; status?: unknown; region?: unknown; capabilities?: { sending?: unknown; receiving?: unknown }; records?: unknown };

const str = (x: unknown, max = 500) => (typeof x === "string" ? x.slice(0, max) : "");

/** A domain from Resend, with only the fields CoBunk shows. */
export function toDomain(raw: RawDomain): MailDomain | null {
  const id = str(raw.id, 100);
  const name = str(raw.name, 120).toLowerCase();
  if (!id || !name) return null;
  const records = (Array.isArray(raw.records) ? (raw.records as RawRecord[]) : []).slice(0, 20).map((r): DnsRecord => ({
    record: str(r.record, 40), name: str(r.name, 255), type: str(r.type, 10), value: str(r.value, 2000),
    ...(typeof r.priority === "number" ? { priority: r.priority } : {}),
    ...(typeof r.ttl === "string" ? { ttl: str(r.ttl, 20) } : {}),
    ...(typeof r.status === "string" ? { status: str(r.status, 40) } : {}),
  }));
  return {
    id, name, status: str(raw.status, 40) || "not_started", ...(typeof raw.region === "string" ? { region: str(raw.region, 30) } : {}),
    sending: raw.capabilities?.sending === "disabled" ? "disabled" : "enabled",
    receiving: raw.capabilities?.receiving === "enabled" ? "enabled" : "disabled",
    records,
  };
}

/** Receiving's MX record: Resend labels it "Receiving". (Sending has an MX too, on "send", labelled SPF.) */
const isReceiving = (r: DnsRecord) => /receiv/i.test(r.record) || (r.type === "MX" && /inbound|receive/i.test(r.value));
export const receivingRecords = (d: MailDomain) => d.records.filter(isReceiving);
export const sendingRecords = (d: MailDomain) => d.records.filter((r) => !isReceiving(r));
export const verified = (status?: string) => status === "verified";

const TWO_PART_TLDS = /\.(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/i;
/** example.com or example.co.uk: an MX record here moves all of that domain's email to Resend. */
export function isRootDomain(name: string): boolean {
  const labels = name.toLowerCase().split(".").filter(Boolean);
  return labels.length <= (TWO_PART_TLDS.test(name) ? 3 : 2);
}

/** A receiving subdomain the person types: "mail" under "example.com" is "mail.example.com". */
export function receivingName(sub: string, parent: string): string | null {
  const s = sub.trim().toLowerCase().replace(/\.$/, "");
  const name = s.endsWith(`.${parent}`) ? s : `${s}.${parent}`;
  return okDomain(name) && !isRootDomain(name) && name.endsWith(`.${parent}`) ? name : null;
}

// ---------- the one-step setup ----------

/** "reply.mail.example.co.uk" → "example.co.uk": the zone the DNS records go in. */
export function registrableDomain(name: string): string {
  const labels = name.toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
  return labels.slice(-(TWO_PART_TLDS.test(name) ? 3 : 2)).join(".");
}

/** A domain as a person types it: "https://www.Example.com/contact" or "me@example.com" → "example.com". */
export function cleanDomain(raw: unknown): string | null {
  let s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  s = s.replace(/^[a-z]+:\/\//, "").replace(/^[^@/]*@/, "").split(/[/?#:]/)[0].replace(/^www\./, "").replace(/\.$/, "");
  return okDomain(s) && !RESEND_APP.test(s) ? s : null;
}

/** The part before @ of the sending address: letters, numbers, dots, dashes and underscores. */
export const okLocalPart = (x: unknown): x is string => typeof x === "string" && /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/i.test(x.trim()) && !x.includes("..");

/** The receiving subdomain CoBunk adds when the domain already has its own email. */
export const REPLY_SUB = "reply";

/**
 * Where replies come in. A domain that already receives through Resend keeps doing so. A domain
 * with mail servers of its own (an MX record that isn't Resend's) must keep them, so replies go to
 * reply.<domain>. A domain with no email at all can receive itself.
 */
export function receivingChoice(o: { alreadyReceives: boolean; otherMx: boolean }): "same" | "subdomain" {
  if (o.alreadyReceives) return "same";
  return o.otherMx ? "subdomain" : "same";
}

/** An MX host that's Resend's own (receiving, or the "send" return path), not the company's email. */
export const resendMx = (host: string) => /amazonaws\.com\.?$|amazonses\.com\.?$|rmta\.net\.?$|resend\./i.test(host);

const DNS_HOSTS: { re: RegExp; name: string; url: string }[] = [
  { re: /cloudflare\.com$/, name: "Cloudflare", url: "https://dash.cloudflare.com/" },
  { re: /domaincontrol\.com$/, name: "GoDaddy", url: "https://dcc.godaddy.com/control/portfolio" },
  { re: /registrar-servers\.com$/, name: "Namecheap", url: "https://ap.www.namecheap.com/domains/list/" },
  { re: /googledomains\.com$/, name: "Google Cloud DNS", url: "https://console.cloud.google.com/net-services/dns/zones" },
  { re: /squarespacedns\.com$|squarespace\.com$/, name: "Squarespace", url: "https://account.squarespace.com/domains" },
  { re: /awsdns-/, name: "Amazon Route 53", url: "https://console.aws.amazon.com/route53/v2/hostedzones" },
  { re: /wixdns\.net$/, name: "Wix", url: "https://manage.wix.com/account/domains" },
  { re: /dns-parking\.com$|hostinger\./, name: "Hostinger", url: "https://hpanel.hostinger.com/domains" },
  { re: /porkbun\.com$/, name: "Porkbun", url: "https://porkbun.com/account/domainsSpeedy" },
  { re: /ui-dns\.|ionos\./, name: "IONOS", url: "https://my.ionos.com/domains" },
  { re: /bluehost\.com$/, name: "Bluehost", url: "https://my.bluehost.com/hosting/app#/domains" },
  { re: /hostgator\.com$/, name: "HostGator", url: "https://portal.hostgator.com/domains" },
  { re: /name\.com$/, name: "Name.com", url: "https://www.name.com/account/domain" },
  { re: /dnsimple\.com$/, name: "DNSimple", url: "https://dnsimple.com/dashboard" },
  { re: /vercel-dns\.com$/, name: "Vercel", url: "https://vercel.com/dashboard/domains" },
  { re: /netlify/, name: "Netlify", url: "https://app.netlify.com/teams/-/dns" },
  { re: /azure-dns\./, name: "Azure DNS", url: "https://portal.azure.com/#browse/Microsoft.Network%2FdnsZones" },
];

/** Where a domain's DNS is managed, from its name servers. Null when CoBunk can't tell. */
export function dnsHostOf(nameServers: string[]): { name: string; url: string } | null {
  for (const ns of nameServers) {
    const h = ns.toLowerCase().replace(/\.$/, "");
    const hit = DNS_HOSTS.find((d) => d.re.test(h));
    if (hit) return { name: hit.name, url: hit.url };
  }
  return null;
}

/**
 * A record's name as a DNS provider wants it in the zone (the registrable domain), "@" for the zone
 * itself. Resend gives names like "send" or "" (the domain); for a subdomain they may already
 * carry it ("send.reply"), so a name ending in the subdomain's own labels isn't added twice.
 */
export function hostIn(recordName: string, domain: string, zone: string): string {
  const n = recordName.trim().replace(/\.$/, "").toLowerCase();
  const prefix = domain === zone ? "" : domain.slice(0, -(zone.length + 1));
  let full: string;
  if (!n || n === "@" || n === domain) full = domain;
  else if (n === zone || n.endsWith(`.${zone}`)) full = n;
  else if (prefix && (n === prefix || n.endsWith(`.${prefix}`))) full = `${n}.${zone}`;
  else full = `${n}.${domain}`;
  return full === zone ? "@" : full.endsWith(`.${zone}`) ? full.slice(0, -(zone.length + 1)) : full;
}

/** One record for the simple screen: what to add, where, and whether Resend has seen it. */
export type SetupRecord = DnsRecord & { host: string; domainId: string; purpose: "sending" | "receiving" };

/** Every record the company still has to add (or has added) for its setup, in one list. */
export function setupRecords(s: MailStatusDoc): SetupRecord[] {
  const setup = s.setup;
  if (!setup) return [];
  const zone = registrableDomain(setup.domain);
  const out: SetupRecord[] = [];
  const main = s.domains.find((d) => d.name === setup.domain);
  if (main) {
    for (const r of sendingRecords(main)) out.push({ ...r, host: hostIn(r.name, main.name, zone), domainId: main.id, purpose: "sending" });
    if (setup.receiving === "same") for (const r of receivingRecords(main)) out.push({ ...r, host: hostIn(r.name, main.name, zone), domainId: main.id, purpose: "receiving" });
  }
  const sub = setup.receiving === "subdomain" ? s.domains.find((d) => d.name === setup.receivingDomain) : undefined;
  if (sub) for (const r of receivingRecords(sub)) out.push({ ...r, host: hostIn(r.name, sub.name, zone), domainId: sub.id, purpose: "receiving" });
  return out;
}

/** The domains the setup uses: the sending domain, and the receiving subdomain if there is one. */
export function setupDomains(s: MailStatusDoc): MailDomain[] {
  const setup = s.setup;
  if (!setup) return [];
  return s.domains.filter((d) => d.name === setup.domain || (setup.receiving === "subdomain" && d.name === setup.receivingDomain));
}

/** Where the simple screen is: connect, add the DNS records, or ready. */
export function setupStage(s: MailStatusDoc | null | undefined): "connect" | "choose" | "dns" | "ready" {
  if (!s?.connected) return "connect";
  if (!s.setup) return "choose";
  const ds = setupDomains(s);
  return ds.length && ds.every((d) => verified(d.status)) ? "ready" : "dns";
}

/** Where Resend sends this company's events. The company is in the address, so one secret is checked. */
export const webhookEndpoint = (base: string, orgId: string) => `${base.replace(/\/+$/, "")}/inboundEmail?org=${encodeURIComponent(orgId)}`;

type RawWebhook = { id?: unknown; endpoint?: unknown; events?: unknown; status?: unknown };
/**
 * What ensureInboxWebhook does with the account's webhooks: keep the one already pointing here,
 * fix it (events or turned off), or make one.
 */
export function webhookPlan(list: RawWebhook[], endpoint: string): { action: "create" } | { action: "keep" | "update"; id: string } {
  const mine = list.find((w) => w.endpoint === endpoint && typeof w.id === "string");
  if (!mine) return { action: "create" };
  const events = Array.isArray(mine.events) ? mine.events : [];
  const complete = WEBHOOK_EVENTS.every((e) => events.includes(e));
  return { action: complete && mine.status !== "disabled" ? "keep" : "update", id: mine.id as string };
}

export const okSigningSecret = (x: unknown): x is string => typeof x === "string" && /^whsec_[A-Za-z0-9+/=]{16,200}$/.test(x);

/** Resend's error, in words a person can act on. Never includes the key. */
export function friendlyResend(status: number, name: string, message: string): string {
  const m = `${name} ${message}`.toLowerCase();
  if (status === 401 && /restricted/.test(m)) return "That key can only send email. In Resend → API Keys, make a key with Full access and paste it here.";
  if (status === 401 || /invalid_api_key|missing_api_key|api key is invalid/.test(m)) return "Resend didn't accept that key. Copy it again from Resend → API Keys (it starts with re_).";
  if (/suspended/.test(m)) return "Resend has suspended this API key. Check your Resend account.";
  if (status === 403 && /domain/.test(m) && /limit|plan|upgrade|reached|maximum/.test(m)) return "Your Resend plan is at its domain limit: upgrade in Resend or use your resend.app address.";
  if (/registered already|already been registered|already exists/.test(m)) return "That domain is already in a Resend account. Check you're using the right Resend account.";
  if (/not verified/.test(m)) return "That domain isn't verified in Resend yet. Add its DNS records, then check again.";
  if (status === 403 && /invalid_permission|permission/.test(m)) return "That key can't do this. In Resend → API Keys, make a key with Full access.";
  if (status === 429 && /quota/.test(m)) return "Your Resend plan's email quota is used up for now. Upgrade in Resend or wait for it to reset.";
  if (status === 429) return "Resend is busy. Try again in a minute.";
  if (status === 404) return "Resend couldn't find that. Refresh and try again.";
  if (status === 422 || status === 400) return `Resend said: ${message.slice(0, 200) || "that isn't valid"}`;
  return "Resend didn't answer. Try again in a minute.";
}

// ---------- the Settings checklist ----------

export type ChecklistStep = { id: "key" | "domain" | "dns" | "sending" | "receiving" | "webhook" | "mailboxes"; label: string; done: boolean; detail: string };

const receivingRoute = (m: MailboxDoc[]) => m.find((x) => x.kind === "receiving" && x.verifiedAt);
export const sendingDomains = (s: MailStatusDoc) => s.domains.filter((d) => d.sending === "enabled");
export const receivingDomains = (s: MailStatusDoc) => s.domains.filter((d) => d.receiving === "enabled");

export function checklist(s: MailStatusDoc | null, boxes: MailboxDoc[]): ChecklistStep[] {
  const st: MailStatusDoc = s ?? { connected: false, domains: [] };
  const domains = st.domains;
  const sendOk = sendingDomains(st).some((d) => verified(d.status));
  const recvDomain = receivingDomains(st).some((d) => verified(d.status));
  const route = receivingRoute(boxes);
  const identity = boxes.some((b) => b.kind === "identity");
  return [
    { id: "key", label: "API key", done: st.connected, detail: st.connected ? `Connected${st.keyEnd ? `, key ending …${st.keyEnd}` : ""}.` : "Paste a Full access key from your Resend account." },
    { id: "domain", label: "Domain", done: domains.length > 0, detail: domains.length ? domains.map((d) => d.name).join(", ") : "Add your domain in Resend → Domains, then refresh here." },
    { id: "dns", label: "DNS records", done: domains.some((d) => verified(d.status)), detail: domains.some((d) => verified(d.status)) ? "Verified." : "Add the records Resend lists at your DNS provider. CoBunk never changes your DNS." },
    { id: "sending", label: "Sending", done: sendOk, detail: sendOk ? "A verified domain can send." : "Needs a verified domain with sending on." },
    { id: "receiving", label: "Receiving", done: recvDomain || !!route, detail: recvDomain ? "A verified domain receives email." : route ? `Receiving at ${route.address}.` : "Turn on receiving for a subdomain, or use your resend.app address." },
    { id: "webhook", label: "Webhook", done: st.webhook?.state === "on", detail: st.webhook?.state === "on" ? "Resend tells CoBunk about email in and out." : "Set it up for me: CoBunk adds its webhook to your Resend account." },
    { id: "mailboxes", label: "Mailboxes", done: identity && (recvDomain || !!route), detail: identity ? `${boxes.filter((b) => b.kind === "identity").length} sending address(es).` : "Add the address your team replies from." },
  ];
}

/**
 * The address to send Zillow alerts (or anything else meant for CoBunk) to, or null when nothing
 * receives yet. A verified receiving mailbox first; then the default sending address, when an
 * email already reached it or its domain receives through Resend; then that address's name on the
 * company's own receiving subdomain. Any address on a receiving domain of the company's comes in.
 */
export function inboundAddress(s: MailStatusDoc | null | undefined, boxes: MailboxDoc[]): string | null {
  const route = receivingRoute(boxes);
  if (route) return route.address;
  const sender = boxes.find((b) => b.kind === "identity" && b.isDefault) ?? boxes.find((b) => b.kind === "identity");
  const own = ownDomains(boxes, s?.setup);
  const recv = s ? receivingDomains(s).filter((d) => verified(d.status) && own.includes(d.name)).map((d) => d.name) : [];
  if (sender && (sender.receivesAt || recv.includes(sender.domain))) return sender.address;
  if (sender && recv.length) {
    const sub = recv.find((d) => d === s?.setup?.receivingDomain) ?? recv[0];
    return `${sender.address.slice(0, sender.address.lastIndexOf("@")).split("+")[0]}@${sub}`;
  }
  return null;
}

// ---------- threading and replies ----------

/** "<abc@x>" or "abc@x" as "abc@x". Message-IDs keep their case. */
export function normalizeMessageId(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  const m = /<([^<>\s]{1,300})>/.exec(s);
  const id = m ? m[1] : s.replace(/^<|>$/g, "");
  return /^[^\s<>]{3,300}$/.test(id) && id.includes("@") ? id : "";
}

/** The Message-IDs in an In-Reply-To or References header, oldest first. */
export function messageIdsIn(raw: unknown): string[] {
  const s = typeof raw === "string" ? raw.slice(0, 20_000) : "";
  const out: string[] = [];
  for (const m of s.matchAll(/<([^<>\s]{3,300})>/g)) if (m[1].includes("@") && !out.includes(m[1])) out.push(m[1]);
  return out;
}

/** A header from Resend's headers object, which uses lowercase names. */
export function header(headers: unknown, name: string): string {
  if (!headers || typeof headers !== "object") return "";
  const h = headers as Record<string, unknown>;
  const v = h[name] ?? h[name.toLowerCase()] ?? Object.entries(h).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
  return Array.isArray(v) ? v.map(String).join(" ") : typeof v === "string" ? v : "";
}

export const okThreadId = (x: unknown): x is string => typeof x === "string" && /^t-[a-z0-9]{8,40}$/.test(x);

/** The thread a reply is for, from the "+t_<threadId>" tag CoBunk put in Reply-To. */
export function threadTokenOf(addresses: unknown[]): string | null {
  for (const a of addresses) {
    const { email } = parseAddress(a);
    const m = /\+t_(t-[a-z0-9]{8,40})@/.exec(email);
    if (m) return m[1];
  }
  return null;
}

/** "ana@x.com" and "ana+anything@x.com" are the same mailbox. */
export function baseAddress(raw: unknown): string {
  const { email } = parseAddress(raw);
  const at = email.lastIndexOf("@");
  return at < 1 ? "" : `${email.slice(0, at).split("+")[0]}@${email.slice(at + 1)}`;
}

/** A tag in the local part: "replies@x.com" with "t-abc" is "replies+t_t-abc@x.com". */
export function tagged(address: string, threadId: string): string {
  const at = address.lastIndexOf("@");
  return `${address.slice(0, at).split("+")[0]}+t_${threadId}${address.slice(at)}`;
}

/**
 * The domains a company's email is on: its sending and receiving addresses, and the domain (and
 * receiving subdomain) its setup chose. A Resend account can hold other businesses' domains too;
 * those are not the company's, so CoBunk neither shows nor receives for them.
 */
export function ownDomains(boxes: MailboxDoc[], setup?: Pick<MailSetup, "domain" | "receivingDomain"> | null): string[] {
  const all = [...boxes.map((b) => b.domain), setup?.domain, setup?.receivingDomain];
  return [...new Set(all.map((d) => String(d ?? "").trim().toLowerCase()).filter(Boolean))];
}

/** Whether a received email is for this company: one of its recipients is on one of the company's domains. */
export function forCompany(recipients: unknown[], domains: string[]): boolean {
  if (!domains.length) return true; // nothing set up yet to tell by: as before
  return recipients.map(baseAddress).some((a) => domains.includes(a.slice(a.lastIndexOf("@") + 1)));
}

/** The mailbox an email was sent to: the exact address first, then a receiving route's domain (resend.app takes any name). */
export function findMailbox(boxes: MailboxDoc[], recipients: unknown[]): MailboxDoc | null {
  const bases = recipients.map(baseAddress).filter(Boolean);
  const exact = boxes.find((b) => bases.includes(b.address));
  if (exact) return exact;
  return boxes.find((b) => b.kind === "receiving" && bases.some((x) => x.endsWith(`@${b.domain}`))) ?? null;
}

/**
 * Reply-To for a reply sent from `from`: none when that address itself is known to reach CoBunk;
 * otherwise the receiving route, tagged with the thread, so the answer comes back to this thread.
 */
export function replyToFor(from: MailboxDoc, boxes: MailboxDoc[], receivingDomainNames: string[], threadId: string): string | undefined {
  if (from.receivesAt || receivingDomainNames.includes(from.domain)) return undefined;
  const route = boxes.find((b) => b.kind === "receiving" && b.verifiedAt) ?? boxes.find((b) => b.kind === "receiving");
  return route ? tagged(route.address, threadId) : undefined;
}

/** In-Reply-To and References for a reply to `parent`, built on the server from the stored parent. */
export function replyHeaders(parent: Pick<EmailMessageDoc, "messageId" | "references">): Record<string, string> {
  if (!parent.messageId) return {};
  const refs = [...new Set([...(parent.references ?? []), parent.messageId])].slice(-MAIL_LIMITS.references);
  return { "In-Reply-To": `<${parent.messageId}>`, References: refs.map((r) => `<${r}>`).join(" ") };
}

export const stripReplyPrefixes = (subject: string) => subject.replace(/^\s*((re|fwd?|fw|aw|sv|antw)\s*(\[\d+\])?\s*:\s*)+/i, "").trim();
export const replySubject = (subject: string) => `Re: ${stripReplyPrefixes(subject) || "(no subject)"}`.slice(0, MAIL_LIMITS.subject);

/** Likely forged: DMARC failed, or both SPF and DKIM failed. Results come from Resend's receiving server. */
export function suspicious(auth: { spf?: unknown; dkim?: unknown; dmarc?: unknown } | null | undefined): boolean {
  if (!auth) return false;
  return auth.dmarc === "fail" || (auth.spf === "fail" && auth.dkim === "fail");
}

export const VERIFY_RE = /CB-VERIFY-[0-9A-F]{12}/;
export const verifyTokenIn = (subject: string, text: string) => VERIFY_RE.exec(`${subject}\n${text.slice(0, 2000)}`)?.[0] ?? null;

/** Statuses only move forward; a bounce, complaint or failure is final. */
const RANK: Record<DeliveryStatus, number> = { sending: 0, sent: 1, delivery_delayed: 2, delivered: 3, bounced: 9, complained: 9, failed: 9 };
export function nextStatus(cur: DeliveryStatus | undefined, event: string): DeliveryStatus | null {
  const next = event.replace(/^email\./, "") as DeliveryStatus;
  if (!(next in RANK) || next === "sending") return null;
  if (cur && RANK[cur] >= 9) return null;
  return !cur || RANK[next] >= RANK[cur] ? next : null;
}

export const snippetOf = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, MAIL_LIMITS.snippet);

/** Retry waits after a failed event: 1, 5, 30 minutes, then 2 and 6 hours. Null: give up. */
export function retryDelay(attempts: number): number | null {
  const mins = [1, 5, 30, 120, 360][attempts - 1];
  return mins === undefined ? null : mins * 60_000;
}

// ---------- writing: Compose, Reply, Reply all, Forward (like Cycle Leads' composer) ----------

export type ComposeMode = "new" | "reply" | "replyAll" | "forward";
export const COMPOSE_MODES: ComposeMode[] = ["new", "reply", "replyAll", "forward"];

/** Addresses typed in a To, Cc or Bcc box: split on commas, semicolons and spaces, checked, no repeats. */
export function splitAddresses(raw: string | string[] | undefined): { ok: string[]; bad: string[] } {
  const parts = (Array.isArray(raw) ? raw : (raw ?? "").split(/[,;\s]+/)).map((x) => String(x).trim()).filter(Boolean);
  const ok: string[] = [];
  const bad: string[] = [];
  for (const p of parts) {
    const { email } = parseAddress(p);
    if (!email) bad.push(p);
    else if (!ok.includes(email)) ok.push(email);
  }
  return { ok, bad };
}

/**
 * Who a Reply or Reply all goes to, from the stored email being answered. Reply: their Reply-To,
 * else the sender. Reply all: that, plus everyone else on To and Cc, without the company's own
 * addresses (any mailbox, any address on a receiving domain, any thread-tagged route).
 */
export function replyRecipients(parent: Pick<EmailMessageDoc, "from" | "replyTo" | "to" | "cc">, mode: "reply" | "replyAll", ours: string[], ourDomains: string[]): { to: string[]; cc: string[] } {
  const own = (a: string) => {
    const base = baseAddress(a);
    return !base || ours.includes(base) || ourDomains.some((d) => base.endsWith(`@${d}`));
  };
  const first = parseAddress(parent.replyTo || parent.from).email;
  const to = first && !own(first) ? [first] : [];
  if (mode === "reply") return { to, cc: [] };
  const others = [...parent.to, ...(parent.cc ?? [])].map((a) => parseAddress(a).email).filter((a) => a && !own(a) && !to.includes(a));
  return { to, cc: [...new Set(others)] };
}

/**
 * The email a Reply, Reply all or Forward answers: the newest one from them; when they haven't
 * written yet (an email the team sent), the team's newest one, so a follow-up stays in the thread.
 * A forward takes the newest email of either side. Spam is never answered.
 */
export function answerParent<M extends Pick<EmailMessageDoc, "dir" | "spam" | "at">>(msgs: M[], mode: ComposeMode): M | undefined {
  if (mode === "new") return undefined;
  const rev = [...msgs].sort((a, b) => b.at.localeCompare(a.at));
  if (mode === "forward") return rev.find((m) => !m.spam);
  return rev.find((m) => m.dir === "in" && !m.spam) ?? rev.find((m) => m.dir === "out");
}

/** Who an answer goes to: replyRecipients for their email; for a follow-up to the team's own email, the same people again. */
export function answerRecipients(parent: Pick<EmailMessageDoc, "dir" | "from" | "replyTo" | "to" | "cc">, mode: "reply" | "replyAll", ours: string[], ourDomains: string[]): { to: string[]; cc: string[] } {
  if (parent.dir === "out") return { to: [...parent.to], cc: mode === "replyAll" ? [...(parent.cc ?? [])] : [] };
  return replyRecipients(parent, mode, ours, ourDomains);
}

export const forwardSubject = (subject: string) => `Fwd: ${stripReplyPrefixes(subject) || "(no subject)"}`.slice(0, MAIL_LIMITS.subject);

const quoteWhen = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" }) + " UTC";
};

/** The earlier email under a reply or a forward, added on the server from what was stored (plain text). */
export function quoteOf(parent: Pick<EmailMessageDoc, "from" | "fromName" | "to" | "subject" | "text" | "at">, mode: ComposeMode): string {
  if (mode === "new") return "";
  const who = parent.fromName ? `${parent.fromName} <${parent.from}>` : parent.from;
  const body = parent.text.slice(0, 8000);
  if (mode === "forward") {
    return ["", "", "---------- Forwarded message ----------", `From: ${who}`, `Date: ${quoteWhen(parent.at)}`, `Subject: ${parent.subject}`, `To: ${parent.to.join(", ")}`, "", body].join("\n");
  }
  return ["", "", `On ${quoteWhen(parent.at)}, ${who} wrote:`, ...body.split("\n").map((l) => `> ${l}`)].join("\n");
}

/** A new conversation's id, from the request id, so pressing Send twice makes one thread. */
export function newThreadId(requestId: string): string {
  const base = requestId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 32);
  return `t-${base.padEnd(8, "0")}`;
}

export type ComposeInput = { mode: ComposeMode; to: string[]; cc: string[]; bcc: string[]; subject: string; text: string };

/** Why this email can't be sent yet, or null. Checked in the app and again on the server. */
export function composeProblem(c: ComposeInput, bad: string[] = []): string | null {
  if (bad.length) return `Not an email address: ${bad.slice(0, 3).join(", ")}`;
  const all = c.to.length + c.cc.length + c.bcc.length;
  if (!all) return "Add who to send it to.";
  if (all > MAIL_LIMITS.to) return `Send to ${MAIL_LIMITS.to} people at most.`;
  if (!c.subject.trim()) return "Add a subject.";
  if (c.subject.length > MAIL_LIMITS.subject) return `Keep the subject under ${MAIL_LIMITS.subject} characters.`;
  if (!c.text.trim() && c.mode !== "forward") return "Write your message first.";
  if (c.text.length > MAIL_LIMITS.text) return `Keep it under ${MAIL_LIMITS.text.toLocaleString()} characters.`;
  return null;
}
