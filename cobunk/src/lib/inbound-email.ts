// Emails the company receives through its own Resend account (functions/src/mail-model.ts). The
// inboundEmail function keeps each one in the Email inbox and also saves it to
// orgs/{orgId}/inboundEmails/{id}; like a website form message (web-inquiry.ts), the first open team
// app adds it to the lead's records here and then removes it.
//
// Each email becomes an inbound message on a person's Inbox thread (channel email, via "received"),
// the same as a text to the company's Twilio number, so it counts as a reply everywhere replies
// count (logMessage). The message id comes from the email, so two team apps agree.
//
// Who it's from, in order:
//   1. the sender's address is on a person's record (not for a relay, or a sender that failed DMARC)
//   2. an earlier email from the same address was already on someone's thread (relays reuse one
//      address per conversation)
//   3. a listing site's relay (Zillow and the like) hides the owner's email, so: the house address
//      in the subject or body, and the owner's name in the sender's name, subject or body. One house
//      and one name that agree, or only one of them pointing at exactly one person.
//   0. the team already linked the email's conversation to a lead (Inbox → Email → Link to a lead)
//   4. otherwise it stays in the Email inbox only, where "Link to a lead" adds it

import type { AppState, FbPost, House, Lead } from "./types";
import { logMessage } from "./ops-run";
import { addPastedListing, updatePost } from "./ops-grow";
import { cleanName, toInboundDoc, type InboundEmailDoc } from "../../functions/src/inbound";
import { withAlert } from "../../functions/src/zillow-alert";
import type { ListingRead } from "../../functions/src/listing-read";

export const inboundMark = (id: string) => `msg-${id}`;
/** A Zillow alert isn't a message: its log entry marks it as taken. */
export const alertMark = (id: string) => `a-alert-${id}`;
export const inboundTaken = (s: AppState, id: string) => s.messages.some((m) => m.id === inboundMark(id)) || s.activities.some((a) => a.id === alertMark(id));

const OPEN: Lead["status"][] = ["new", "no_answer", "voicemail", "call_back", "interested", "deal"];
const lower = (x?: string) => (x ?? "").trim().toLowerCase();
const words = (x: string) => lower(x).replace(/[^a-z0-9'&.\s-]/g, " ").replace(/\s+/g, " ").trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const placeholderName = (n: string) => !n || /^owner of |^unknown number/i.test(n);

export type MatchHow = "thread" | "email" | "earlier" | "house and name" | "house" | "name";
export type InboundMatch = { personId: string; houseId?: string; how: MatchHow };

/** A pattern for a house's street address: "1450 W Elm St" matches "1450 Elm", "1450 w. elm street". */
export function streetPattern(address: string): RegExp | null {
  const street = lower(address.split(",")[0]);
  const m = /^(\d+[a-z]?)\s+(?:(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\.?\s+)?([a-z0-9]+)/.exec(street);
  if (!m || m[2].length < 2) return null;
  return new RegExp(`\\b${esc(m[1])}\\s+(?:(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\\.?\\s+)?${esc(m[2])}\\b`, "i");
}

function openLeadOf(s: AppState, personId: string) {
  return s.leads.find((l) => l.personId === personId && OPEN.includes(l.status)) ?? s.leads.find((l) => l.personId === personId);
}

/** Who a house's reply would be from: its leads' contacts (open leads first), the owner, the owner on record. */
function peopleFor(s: AppState, h: House): string[] {
  const leads = s.leads.filter((l) => l.houseId === h.id).sort((a, b) => Number(OPEN.includes(b.status)) - Number(OPEN.includes(a.status)));
  return [...new Set([...leads.map((l) => l.personId), h.ownerId, h.ownerRecord?.personId].filter((x): x is string => !!x && s.people.some((p) => p.id === x)))];
}

function houseOf(s: AppState, personId: string, hint?: string): string | undefined {
  if (hint) return hint;
  const lead = openLeadOf(s, personId);
  return lead?.houseId ?? s.houses.find((h) => h.ownerId === personId)?.id;
}

/** The person (and house) an email is from, or null. */
export function matchInbound(s: AppState, q: InboundEmailDoc): InboundMatch | null {
  const people = s.people.filter((p) => !p.roles.includes("team"));
  const from = lower(q.from);

  const linked = q.personId ? people.find((p) => p.id === q.personId) : undefined;
  if (linked) return { personId: linked.id, houseId: houseOf(s, linked.id), how: "thread" };

  if (from && !q.relay && q.senderCheck !== "fail") {
    const byEmail = people.filter((p) => lower(p.email) === from);
    if (byEmail.length) {
      const p = byEmail.find((x) => openLeadOf(s, x.id)) ?? byEmail[0];
      return { personId: p.id, houseId: houseOf(s, p.id), how: "email" };
    }
  }
  if (from && q.senderCheck !== "fail") {
    const earlier = [...s.messages].reverse().find((m) => m.dir === "in" && lower(m.fromEmail) === from && people.some((p) => p.id === m.personId));
    if (earlier) return { personId: earlier.personId, houseId: houseOf(s, earlier.personId, earlier.houseId), how: "earlier" };
  }

  const hay = words(`${q.subject}\n${q.text}\n${q.fromName}`);
  const houses = s.houses.filter((h) => streetPattern(h.address)?.test(hay));
  const byHouse = new Map<string, string>(); // personId → houseId
  for (const h of houses) for (const pid of peopleFor(s, h)) if (!byHouse.has(pid)) byHouse.set(pid, h.id);

  const sender = words(cleanName(q.fromName));
  const named = people.filter((p) => {
    const n = words(p.name);
    if (placeholderName(p.name) || n.split(" ").length < 2) return false;
    return n === sender || new RegExp(`(?<![a-z0-9])${esc(n)}(?![a-z0-9])`).test(hay);
  });

  const both = named.filter((p) => byHouse.has(p.id));
  if (both.length === 1) return { personId: both[0].id, houseId: byHouse.get(both[0].id), how: "house and name" };
  if (both.length > 1) return null;
  if (houses.length === 1 && byHouse.size >= 1 && !named.length) {
    const [pid, hid] = [...byHouse.entries()][0];
    return { personId: pid, houseId: hid, how: "house" };
  }
  if (!houses.length && named.length === 1) return { personId: named[0].id, houseId: houseOf(s, named[0].id), how: "name" };
  return null;
}

/** What the thread shows: their words, and the names of any attachments (which aren't kept). */
export function inboundBody(q: InboundEmailDoc) {
  const files = q.attachments.length ? `\n\nAttachments (not saved in CoBunk): ${q.attachments.join(", ")}` : "";
  return `${q.text || "(No message text.)"}${files}`;
}

/**
 * Adds received emails to the lead's records, once each. One CoBunk can't match stays in the Email
 * inbox only (the intake removes it), so newsletters and the like never become people.
 */
export function takeInboundEmails(s: AppState, qs: InboundEmailDoc[], now: string): AppState {
  let state = s;
  for (const q of qs) {
    if (q.orgId !== state.org.id || inboundTaken(state, q.id)) continue;
    if (q.alert?.length) { state = fileAlert(state, q, now); continue; }
    const match = matchInbound(state, q);
    if (!match) continue;
    state = logMessage(state, {
      id: inboundMark(q.id), personId: match.personId, channel: "email", dir: "in", at: q.receivedAt || now,
      subject: q.subject || undefined, body: inboundBody(q), houseId: match.houseId, via: "received", read: false,
      fromEmail: q.from || undefined, ...(q.sample ? { simulated: true as const } : {}),
    });
  }
  return state;
}

/**
 * "Link to a lead" on an email conversation: its emails from them go on that lead's person, each
 * once, and count as their reply (logMessage stops sequences and closes follow-ups).
 */
export function linkEmails(s: AppState, leadId: string, emails: InboundEmailDoc[], now: string): AppState {
  const lead = s.leads.find((l) => l.id === leadId);
  if (!lead) return s;
  let state = s;
  for (const q of [...emails].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))) {
    if (q.alert?.length || inboundTaken(state, q.id)) continue;
    state = logMessage(state, {
      id: inboundMark(q.id), personId: lead.personId, channel: "email", dir: "in", at: q.receivedAt || now,
      subject: q.subject || undefined, body: inboundBody(q), houseId: lead.houseId, via: "received", read: true,
      fromEmail: q.from || undefined, ...(q.sample ? { simulated: true as const } : {}),
    });
  }
  return state;
}

/** Leads to offer in "Link to a lead": open ones first, with the house address. */
export function linkChoices(s: AppState): { leadId: string; label: string }[] {
  return [...s.leads]
    .sort((a, b) => Number(OPEN.includes(b.status)) - Number(OPEN.includes(a.status)))
    .map((l) => {
      const p = s.people.find((x) => x.id === l.personId);
      const h = s.houses.find((x) => x.id === l.houseId);
      return { leadId: l.id, label: `${h?.address ?? "House"}${p && !placeholderName(p.name) ? ` · ${p.name}` : ""}` };
    });
}

/** A Sample reply for sample mode, from an owner on a lead with a house: relayed by Zillow, like a real one. */
export function sampleInbound(s: AppState, now: string, id: string): InboundEmailDoc | null {
  const lead = s.leads.find((l) => OPEN.includes(l.status) && s.houses.some((h) => h.id === l.houseId) && s.people.some((p) => p.id === l.personId && !placeholderName(p.name))) ?? s.leads[0];
  const h = lead && s.houses.find((x) => x.id === lead.houseId);
  const p = lead && s.people.find((x) => x.id === lead.personId);
  if (!h || !p) return null;
  const first = p.name.split(" ")[0];
  return {
    id, orgId: s.org.id, from: `${id.slice(-8)}@convo.zillow.com`, fromName: `${p.name} via Zillow`,
    subject: `Re: ${h.address}`,
    text: `Hi, this is ${first}. Thanks for reaching out about ${h.address}. It's still available. I'd consider a company lease if the rent is paid on time. When could you see it?`,
    attachments: [], relay: true, senderCheck: "pass", receivedAt: now, sample: true,
  };
}

// ---------- Zillow saved-search alerts ----------

export const alertTitle = (n: number) => `Zillow alert: ${n} new listing${n === 1 ? "" : "s"}`;

/**
 * A Zillow alert: each listing is filed as a New find the same way as "Add a listing"
 * (addPastedListing: once per link and per address, and not when the house is already in Leads).
 * Never logged as a reply, never on anyone's thread. Only what the email clearly says is kept;
 * the person checks "Listed by" on Zillow and sends any message by hand.
 */
export function fileAlert(s: AppState, q: InboundEmailDoc, now: string): AppState {
  let state = s;
  let added = 0;
  let already = 0;
  for (const l of q.alert ?? []) {
    const read: ListingRead = { site: "zillow", address: l.address, city: l.city, state: l.state, zip: l.zip, rent: l.rent, bedrooms: l.bedrooms, bathrooms: l.bathrooms, sqft: l.sqft, who: "owner" };
    const r = addPastedListing(state, { text: l.snippet || l.url, url: l.url, read, where: "Zillow" }, now);
    if (r.duplicate) { already += 1; continue; }
    state = updatePost(r.state, r.postId, { alertId: q.id, ...(q.sample ? { sample: true } : {}) });
    added += 1;
  }
  const text = `${alertTitle(added)}${already ? ` (${already} already in CoBunk)` : ""}, from a Zillow saved search${q.sample ? " (Sample)" : ""}. They're in Leads → Find leads.`;
  return { ...state, activities: [{ id: alertMark(q.id), orgId: state.org.id, at: q.receivedAt || now, kind: "system", text }, ...state.activities] };
}

export type AlertSummary = { id: string; at: string; added: number; text: string; posts: FbPost[] };

/** Zillow alerts filed in the last week, newest first, with their finds. */
export function recentAlerts(s: AppState, now: string, days = 7): AlertSummary[] {
  const since = new Date(Date.parse(now) - days * 86_400_000).toISOString();
  return s.activities
    .filter((a) => a.id.startsWith("a-alert-") && a.at >= since)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((a) => {
      const id = a.id.slice("a-alert-".length);
      const posts = s.posts.filter((p) => p.alertId === id);
      return { id, at: a.at, added: posts.length, text: a.text, posts };
    });
}

/** Sample mode: a Sample Zillow alert email, read by the same code as a real one would be. */
export function sampleAlert(s: AppState, now: string, id: string): InboundEmailDoc | null {
  const city = (s.org.city || "Riverside").replace(/[^A-Za-z ]/g, " ").replace(/\s+/g, " ").trim() || "Riverside";
  const rows = [
    { street: "4127 Larkspur Ln", rent: 1895, bd: 3, ba: 2, sf: 1240 },
    { street: "908 Sycamore Ave", rent: 1975, bd: 4, ba: 2, sf: 1510 },
    { street: "2231 Quail Run Dr", rent: 1850, bd: 3, ba: 1.5, sf: 1180 },
  ];
  const html = `<p>Sample: 3 new listings match your saved search</p>${rows.map((r, i) => {
    const url = `https://www.zillow.com/homedetails/${`${r.street} ${city} CA 92501`.split(" ").join("-")}/${90000001 + i}_zpid/`;
    return `<table><tr><td><a href="${url}">Photo</a></td><td><a href="${url}">$${r.rent.toLocaleString("en-US")}/mo</a><br>${r.bd} bds | ${r.ba} ba | ${r.sf.toLocaleString("en-US")} sqft<br>${r.street}, ${city}, CA 92501</td></tr></table>`;
  }).join("")}<p>Please do not reply to this email.</p>`;
  const e = { from: "instant-updates@mail.zillow.com", headerFrom: "Zillow <instant-updates@mail.zillow.com>", subject: "Sample: new listings for your saved search", html };
  const d = withAlert(toInboundDoc(e, { id, orgId: s.org.id, now }), e);
  return d.alert?.length ? { ...d, sample: true } : null;
}
