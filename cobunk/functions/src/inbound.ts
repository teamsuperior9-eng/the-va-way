// Emails a company receives through its own Resend account (mail-*.ts has the whole picture).
// This file reads one received email: the sender, the plain text without the quoted history, a
// hand-forwarded email's original sender, listing-site relays (Zillow and the like) and Gmail's
// forwarding confirmation. The inboundEmail webhook (mail-inbound.ts) saves what it reads to
//   orgs/{orgId}/inboundEmails/{id}  for the team's app to add to the lead's thread as a reply
//                                    (src/lib/inbound-email.ts) and then remove, like a website
//                                    form message (webform.ts).
// CoBunk never replies to these emails and never sends anything because one arrived.
//
// Pure functions with no server imports, so the app shares them (sample mode, matching, tests).
// Resend docs followed (read 2026-11-28):
//   https://resend.com/docs/dashboard/receiving/introduction
//   https://resend.com/docs/dashboard/receiving/custom-domains          (the MX record, a subdomain)
//   https://resend.com/docs/dashboard/receiving/create-receiving-webhook (the email.received payload)
//   https://resend.com/docs/webhooks/emails/received                    (data.from is the bare address)
//   https://resend.com/docs/dashboard/receiving/get-email-content       (the webhook has no body)
//   https://resend.com/docs/api-reference/emails/retrieve-received-email (GET /emails/receiving/{id})

import type { AlertListing } from "./zillow-alert";

export const INBOUND_LIMITS = { subject: 300, text: 6000, html: 300_000, name: 120, email: 200, attachments: 10, attachmentName: 120 } as const;

/** orgs/{orgId}/inboundEmails/{id}: one email, as plain text. Only the inboundEmail function writes it. */
export type InboundEmailDoc = {
  id: string;
  orgId: string;
  /** Who it's from: the original sender when someone forwarded it by hand. Lowercase, bare. */
  from: string;
  fromName: string;
  subject: string;
  /** Plain text only, quoted history cut. HTML is never kept or shown. */
  text: string;
  /** Names only: attachments aren't saved. */
  attachments: string[];
  /** From a listing site's relay address (Zillow and the like), which hides the owner's own email. */
  relay: boolean;
  /** The receiving server's DMARC result. "fail": the sender may be forged, so it's not matched by address. */
  senderCheck: "pass" | "fail" | "unknown";
  /** Forwarded by hand: who forwarded it. */
  forwardedBy?: string;
  receivedAt: string;
  /** Sample mode: made up in this browser, nothing was received. */
  sample?: boolean;
  /** A Zillow saved-search alert (zillow-alert.ts): its listings, filed as New finds, not a reply. */
  alert?: AlertListing[];
  /** The email thread it's in (orgs/{orgId}/emailThreads), and the person the team linked that thread to. */
  threadId?: string;
  personId?: string;
};

// ---------- addresses ----------

export const okDomain = (x: unknown): x is string => typeof x === "string" && x.length <= 120 && /^(?=.{3,120}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(x);
/** "Jane Doe <Jane@X.com>", "<jane@x.com>" or "jane@x.com" as a lowercase address and a name. */
export function parseAddress(raw: unknown): { email: string; name: string } {
  const s = typeof raw === "string" ? raw.trim().slice(0, 400) : "";
  const angle = /<\s*([^<>\s]+@[^<>\s]+)\s*>/.exec(s);
  const email = (angle ? angle[1] : (/[^\s<>"',;:()]+@[^\s<>"',;:()]+/.exec(s)?.[0] ?? "")).toLowerCase().replace(/^mailto:/, "").slice(0, INBOUND_LIMITS.email);
  const name = angle ? s.slice(0, angle.index).trim().replace(/^"(.*)"$/, "$1").replace(/\\"/g, '"').trim() : "";
  return { email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : "", name: name.slice(0, INBOUND_LIMITS.name) };
}

// ---------- listing-site relays ----------

/**
 * Sites that relay messages through their own addresses, so the owner's email never shows. Their
 * replies are matched by the house address or the owner's name instead. Domain suffixes.
 */
export const RELAY_DOMAINS = ["zillow.com", "trulia.com", "hotpads.com", "apartments.com", "rent.com", "realtor.com", "craigslist.org", "facebookmail.com", "furnishedfinder.com", "zumper.com", "padmapper.com", "rentler.com", "avail.co", "turbotenant.com"];
export const RELAY_NAMES: Record<string, string> = { "zillow.com": "Zillow", "trulia.com": "Trulia", "hotpads.com": "HotPads", "apartments.com": "Apartments.com", "craigslist.org": "Craigslist", "facebookmail.com": "Facebook", "realtor.com": "Realtor.com", "zumper.com": "Zumper", "furnishedfinder.com": "Furnished Finder" };

export function relayOf(email: string): string | null {
  const domain = email.slice(email.lastIndexOf("@") + 1);
  return RELAY_DOMAINS.find((d) => domain === d || domain.endsWith(`.${d}`)) ?? null;
}

/** A sender's name without the site's words: "Jane Doe via Zillow" is "Jane Doe"; "Zillow Rentals" is "". */
export function cleanName(name: string): string {
  let n = name.replace(/\s+/g, " ").trim();
  n = n.replace(/\s*[(\[][^()\[\]]*[)\]]\s*$/, "").replace(/\s+(via|from|through|on)\s+\S+(\s+\S+)?$/i, "").trim();
  if (/^(zillow|trulia|hotpads|apartments\.com|craigslist|facebook|realtor\.com|zumper|no-?reply|notifications?)\b/i.test(n)) return "";
  if (n.includes("@")) return "";
  return n.slice(0, INBOUND_LIMITS.name);
}

// ---------- text ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™", bull: "•", middot: "·" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
}

/**
 * HTML to plain text, for an email with no text part. Only string work: nothing is parsed into a
 * page, run or shown as HTML. Scripts, styles and comments go, block ends become new lines, every
 * other tag goes, then entities are decoded (after the tags, so "&lt;b&gt;" stays as text).
 * A link keeps its web address after its words, "words (https://…)", so the app can show it as a link.
 */
export function htmlToText(html: string): string {
  let s = html.slice(0, INBOUND_LIMITS.html);
  s = s.replace(/<!--[\s\S]*?(-->|$)/g, "");
  s = s.replace(/<(script|style|head|title|template|noscript|svg|object|iframe)\b[\s\S]*?(<\/\1\s*>|$)/gi, "");
  s = s.replace(/<a\b[^>]*?\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi, (_all, _q, a, b, c, inner: string) => {
    const href = String(a ?? b ?? c ?? "").trim();
    const words = tidy(decodeEntities(inner.replace(/<[^>]*>/g, " ")));
    const bare = (x: string) => decodeEntities(x).replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "").toLowerCase();
    if (!/^https?:\/\/[^\s<>"]+$/i.test(href) || !words || bare(href) === bare(words)) return inner;
    return `${inner} (${href})`;
  });
  s = s.replace(/<br\b[^>]*>/gi, "\n");
  s = s.replace(/<li\b[^>]*>/gi, "\n• ");
  s = s.replace(/<\/(p|div|tr|li|h[1-6]|blockquote|table|section|article|header|footer|ul|ol)\s*>/gi, "\n");
  s = s.replace(/<(p|div|tr|h[1-6]|table|blockquote)\b[^>]*>/gi, "\n");
  s = s.replace(/<\/?[a-z][^>]*>/gi, "");
  s = s.replace(/<[^>]*$/, "").replace(/[<>]/g, "");
  return tidy(decodeEntities(s));
}

/** One space between words, at most one blank line, no control characters. */
export function tidy(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​‎‏‪-‮⁦-⁩﻿]/g, "")
    .replace(/[^\S\n]+/g, " ")
    .split("\n").map((l) => l.trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const FORWARD_MARK = /^(-{2,}\s*forwarded message\s*-{2,}|begin forwarded message:?|-{2,}\s*original message\s*-{2,})\s*$/i;

/**
 * An email forwarded by hand ("Fwd:"): the original sender and the original message, from the
 * header block Gmail, Apple Mail and Outlook put above it. Null if it isn't one.
 */
export function unwrapForward(text: string, subject: string): { from: string; fromName: string; subject: string; text: string } | null {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => FORWARD_MARK.test(l.trim()));
  const fwdSubject = /^\s*(fwd?|fw)\s*:/i.test(subject);
  if (at < 0 || (/original message/i.test(lines[at]) && !fwdSubject)) return null;
  let i = at + 1;
  const head: Record<string, string> = {};
  for (; i < lines.length && i < at + 14; i++) {
    const l = lines[i].trim().replace(/^>\s?/, "");
    if (!l) { if (Object.keys(head).length) break; continue; }
    const m = /^\*?(from|date|sent|subject|to|cc|reply-to)\*?\s*:\s*(.*)$/i.exec(l);
    if (!m) break;
    head[m[1].toLowerCase()] = m[2].trim();
  }
  const sender = parseAddress(head.from ?? "");
  if (!sender.email) return null;
  return {
    from: sender.email,
    fromName: sender.name || (head.from ?? "").replace(/<[^>]*>/, "").replace(/\[mailto:[^\]]*\]/i, "").trim().replace(/^"(.*)"$/, "$1").slice(0, INBOUND_LIMITS.name),
    subject: head.subject ?? subject.replace(/^\s*(fwd?|fw)\s*:\s*/i, ""),
    text: lines.slice(i).join("\n").replace(/^>\s?/gm, "").trim(),
  };
}

/** The new part of a reply: everything above "On … wrote:", an "Original Message" line or a quoted block. */
export function stripQuoted(text: string): string {
  const lines = text.split("\n");
  let cut = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    const two = `${l} ${(lines[i + 1] ?? "").trim()}`;
    if (/^on\b.{4,240}\bwrote:\s*$/i.test(l) || (/^on\b/i.test(l) && /^on\b.{4,300}\bwrote:\s*$/i.test(two))) { cut = i; break; }
    if (/^-{2,}\s*original message\s*-{2,}$/i.test(l) || /^_{8,}$/.test(l)) { cut = i; break; }
    if (/^from:\s.+/i.test(l) && lines.slice(i + 1, i + 4).some((x) => /^(sent|date):\s/i.test(x.trim()))) { cut = i; break; }
    if (/^>/.test(l) && lines.slice(i).every((x) => /^>/.test(x.trim()) || !x.trim())) { cut = i; break; }
  }
  const kept = lines.slice(0, cut).join("\n").trim();
  return kept || text.trim();
}

/** Gmail's "confirm this forwarding address" email: its code and whose Gmail it is. */
export function gmailConfirmation(from: string, subject: string, text: string): { code: string; for: string } | null {
  if (from !== "forwarding-noreply@google.com") return null;
  const code = /confirmation code:\s*(\d{6,12})/i.exec(text)?.[1] ?? /\(#(\d{6,12})\)/.exec(subject)?.[1];
  if (!code) return null;
  const who = /receive mail from\s+(\S+@\S+)/i.exec(subject)?.[1] ?? /(\S+@\S+)\s+has requested/i.exec(text)?.[1] ?? "";
  return { code, for: parseAddress(who).email };
}

// ---------- from Resend's webhook and message to the saved email ----------

/** What the email.received webhook and GET /emails/receiving/{id} give us. */
export type ReceivedEmail = {
  from?: unknown;
  /** headers.from on the retrieve endpoint keeps the display name; data.from is the bare address. */
  headerFrom?: unknown;
  subject?: unknown;
  text?: unknown;
  html?: unknown;
  attachments?: unknown;
  dmarc?: unknown;
};

const cut = (x: unknown, max: number) => (typeof x === "string" ? x : "").replace(/\s+/g, " ").trim().slice(0, max);

export function attachmentNames(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((a) => cut((a as { filename?: unknown })?.filename, INBOUND_LIMITS.attachmentName))
    .filter(Boolean)
    .slice(0, INBOUND_LIMITS.attachments);
}

/** The email as saved for the team's app: plain text, the original sender, sizes capped. */
export function toInboundDoc(e: ReceivedEmail, o: { id: string; orgId: string; now: string }): InboundEmailDoc {
  const head = parseAddress(e.headerFrom);
  const bare = parseAddress(e.from);
  let from = bare.email || head.email;
  let fromName = head.name;
  let subject = cut(e.subject, INBOUND_LIMITS.subject);
  const raw = typeof e.text === "string" && e.text.trim() ? tidy(e.text.slice(0, INBOUND_LIMITS.html)) : typeof e.html === "string" ? htmlToText(e.html) : "";
  let body = raw;
  let forwardedBy: string | undefined;
  const fwd = unwrapForward(raw, subject);
  if (fwd) {
    forwardedBy = from;
    from = fwd.from;
    fromName = fwd.fromName;
    subject = cut(fwd.subject, INBOUND_LIMITS.subject);
    body = fwd.text;
  }
  const dmarc = typeof e.dmarc === "string" ? e.dmarc : "";
  return {
    id: o.id,
    orgId: o.orgId,
    from,
    fromName: cut(fromName, INBOUND_LIMITS.name),
    subject,
    text: tidy(stripQuoted(tidy(body))).slice(0, INBOUND_LIMITS.text),
    attachments: attachmentNames(e.attachments),
    relay: !!relayOf(from),
    // A hand-forwarded email is checked as the forwarder's, so its result says nothing about the original sender.
    senderCheck: forwardedBy ? "unknown" : dmarc === "pass" ? "pass" : dmarc === "fail" ? "fail" : "unknown",
    ...(forwardedBy ? { forwardedBy } : {}),
    receivedAt: o.now,
  };
}

/** A Firestore-safe id for an email, from Resend's id, so a retried webhook saves it once. */
export const inboundId = (emailId: string) => `e-${emailId.replace(/[^A-Za-z0-9-]/g, "").slice(0, 80)}`;
export const okEmailId = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9-]{1,100}$/.test(x);
