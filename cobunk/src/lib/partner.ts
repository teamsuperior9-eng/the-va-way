// The partner portal: what a caseworker sees, and the referrals they send.
//
// Caseworkers never read the records. Instead, like the member app:
//   orgs/{orgId}/partnerPages/{personId}   their page (open beds, their referrals), kept current
//                                          by any open team app (partnerWrites)
//   orgs/{orgId}/partnerReferrals/{id}     a referral they send; the first team app to see it adds
//                                          the client to the waitlist (takeReferrals) and removes it
// Open beds show the city, the street without a house number, the price and when: nothing about
// who lives there.

import type { AppState } from "./types";
import { addApplicant, bedChoices, type NewApplicant } from "./ops-fill";
import { placementLabel } from "./placement-steps";
import { canon, type PortalMessage, type PortalWrite } from "./portal";
import type { PayLink } from "./pay-links";
import { profileOf } from "./company-profile";
import { tourLinkFor } from "./house-plan";
import { partnerAlertsFor, partnerAlertsOf, type PartnerAlerts } from "./alerts";
import { partnerClients, partnerNotices, partnerThread, partnerToSign, streetOnly, type PartnerClient, type PartnerNotice, type PartnerSign } from "./partner-clients";

export type PartnerBeds = { key: string; near: string; city: string; price: number; when: string; count: number; houseId?: string; tour?: string };
export type PartnerReferral = { id: string; name: string; sentOn: string; status: string; tone: string };
export type PartnerPage = {
  personId: string; name: string; company?: string; orgName: string; beds: PartnerBeds[]; referrals: PartnerReferral[];
  /** The rebuilt portal (partner-clients.ts). Older pages don't have these until a team app saves them again. */
  clients?: PartnerClient[];
  notices?: PartnerNotice[];
  toSign?: PartnerSign[];
  messages?: PortalMessage[];
  /** How to reach the team, from the company profile. */
  team?: { phone?: string; email?: string };
  /** Bed alerts: how they get them (alerts.ts), where they'd go, and the latest ones. */
  alerts?: PartnerAlerts & { emailTo?: string; phoneEnd?: string; textOk: boolean };
  bedAlerts?: { title: string; body?: string; at: string }[];
};

/** The last 4 digits of their mobile number, to show where texts go. */
const phoneEnd = (phone?: string) => { const d = (phone ?? "").replace(/\D/g, ""); return d.length >= 7 ? d.slice(-4) : undefined; };

/** Open and soon-open beds, one card per house and date, soonest first. */
export function partnerBeds(s: AppState): PartnerBeds[] {
  const out = new Map<string, PartnerBeds>();
  for (const c of bedChoices(s)) {
    const key = `${c.house.id}|${c.when}`;
    const cur = out.get(key);
    if (cur) cur.count += 1;
    else {
      const tour = tourLinkFor(s, c.house.id);
      out.set(key, { key, near: streetOnly(c.house.address), city: c.house.city, price: c.bed.price, when: c.when, count: 1, houseId: c.house.id, ...(tour ? { tour } : {}) });
    }
  }
  return [...out.values()];
}

/** A caseworker's page, or null if the person isn't a caseworker. `links`: the company's pay links (pay-link-store.ts). */
export function buildPartnerPage(s: AppState, personId: string, links: PayLink[] = [], now = new Date().toISOString()): PartnerPage | null {
  const p = s.people.find((x) => x.id === personId);
  if (!p || !p.roles.includes("caseworker")) return null;
  const referrals = s.placements
    .filter((pl) => pl.caseworkerId === personId)
    .map((pl) => {
      const who = s.people.find((x) => x.id === pl.personId);
      const lab = placementLabel(pl);
      return { id: pl.id, name: who?.name ?? "Client", sentOn: pl.createdAt.slice(0, 10), status: pl.status === "moved_in" ? "Housed" : lab.text, tone: pl.status === "moved_in" ? "g" : lab.tone };
    });
  const prof = profileOf(s);
  const team = { ...(prof.phone ? { phone: prof.phone } : {}), ...(prof.email ? { email: prof.email } : {}) };
  const page: PartnerPage = {
    personId, name: p.name, orgName: s.org.name, beds: partnerBeds(s), referrals,
    clients: partnerClients(s, personId, links, now), notices: partnerNotices(s, personId), toSign: partnerToSign(s, personId),
    messages: partnerThread(s, personId), team,
    alerts: { ...partnerAlertsOf(p), emailTo: p.email, phoneEnd: phoneEnd(p.phone), textOk: !!p.textOk && !p.textOptOut },
    bedAlerts: partnerAlertsFor(s, personId, now),
  };
  if (p.company) page.company = p.company;
  // Firestore drops undefined fields: drop them here too, so a saved page compares equal.
  return JSON.parse(JSON.stringify(page)) as PartnerPage;
}

/** The page documents that need saving (or removing) so each caseworker's page matches the records. */
export function partnerWrites(s: AppState, personIds: Iterable<string>, saved: Map<string, unknown>, links: PayLink[] = []): PortalWrite[] {
  const out: PortalWrite[] = [];
  const want = new Set<string>();
  for (const id of personIds) {
    const page = buildPartnerPage(s, id, links);
    if (!page) continue;
    want.add(id);
    if (canon(page) !== canon(saved.get(id))) out.push({ kind: "set", path: ["partnerPages", id], data: page as unknown as Record<string, unknown> });
  }
  for (const id of saved.keys()) if (!want.has(id)) out.push({ kind: "delete", path: ["partnerPages", id] });
  return out;
}

// ---------- referrals ----------

export const INCOME = ["VA benefits", "SSI / SSDI", "Job", "Voucher or program", "Other"];

export type ReferralInput = { first: string; last: string; phone: string; by: string; income: string; amount: string; note: string };
export const BLANK_REFERRAL: ReferralInput = { first: "", last: "", phone: "", by: "", income: "", amount: "", note: "" };

/** orgs/{orgId}/partnerReferrals/{id}: what a caseworker sends. firestore.rules checks its shape. */
export type ReferralDoc = ReferralInput & { id: string; orgId: string; caseworkerId: string; sentBy: string; createdAt: string };

/** Why a referral can't be sent yet, or null. */
export function referralProblem(f: ReferralInput): string | null {
  if (!f.first.trim() || f.first.trim().length > 60) return "Add the client's first name.";
  if (!/^[A-Za-z]$/.test(f.last.trim())) return "Add the first letter of their last name.";
  const digits = f.phone.replace(/\D/g, "");
  if (digits.length < 7 || f.phone.length > 30) return "Add a phone number we can reach them on.";
  if (f.by && !/^\d{4}-\d{2}-\d{2}$/.test(f.by)) return "Pick the date they need a bed by.";
  if (f.income && !INCOME.includes(f.income)) return "Pick where their income comes from.";
  if (f.amount && !/^\d{1,6}$/.test(f.amount)) return "Monthly income is a number of dollars.";
  if (f.note.length > 1000) return "Keep the note under 1,000 characters.";
  return null;
}

export function newReferral(f: ReferralInput, o: { id: string; orgId: string; caseworkerId: string; sentBy: string; now: string }): ReferralDoc {
  return {
    id: o.id, orgId: o.orgId, caseworkerId: o.caseworkerId, sentBy: o.sentBy, createdAt: o.now,
    first: f.first.trim(), last: f.last.trim().toUpperCase(), phone: f.phone.trim(), by: f.by, income: f.income, amount: f.amount, note: f.note.trim(),
  };
}

/** The waitlist entry for a referral. Only first name and last initial, as the form asks. */
export function referralApplicant(f: ReferralInput, caseworkerId: string): NewApplicant {
  return {
    name: `${f.first.trim()} ${f.last.trim().slice(0, 1).toUpperCase()}.`,
    phone: f.phone.trim(),
    textOk: false,
    source: "referral",
    caseworkerId,
    wantsBy: f.by,
    // Where the income comes from stays out of the record: every lawful source counts the same. The amount is
    // what screening reads.
    note: f.note.trim(),
    ...(Number(f.amount) > 0 ? { income: Number(f.amount) } : {}),
  };
}

/** Whether a referral is already on the waitlist (its log entry has an id made from the referral). */
export const referralTaken = (s: AppState, id: string) => s.activities.some((a) => a.id === `a-ref-${id}`);

/** Adds referrals to the waitlist, once each: the ids come from the referral, so two team apps agree. */
export function takeReferrals(s: AppState, refs: ReferralDoc[], now: string): AppState {
  let state = s;
  for (const r of refs) {
    if (referralTaken(state, r.id)) continue;
    const cw = state.people.find((p) => p.id === r.caseworkerId && p.roles.includes("caseworker"));
    if (!cw) continue;
    const before = state.activities.length;
    const added = addApplicant(state, { ...referralApplicant(r, r.caseworkerId), ids: { person: `p-${r.id}`, placement: `pl-${r.id}` } }, now);
    state = added.state;
    const mark = `a-ref-${r.id}`;
    if (state.activities.length > before) {
      // addApplicant logged "applied, referred by …": that entry marks the referral as taken.
      state = { ...state, activities: [{ ...state.activities[0], id: mark, text: `${state.activities[0].text} Sent through the partner portal.` }, ...state.activities.slice(1)] };
    } else {
      const pl = state.placements.find((p) => p.id === added.placementId);
      state = { ...state, activities: [{ id: mark, orgId: state.org.id, at: now, kind: "system", text: `${cw.name} referred ${r.first} ${r.last}. again through the partner portal. They're already on the waitlist.`, personId: pl?.personId, placementId: pl?.id }, ...state.activities] };
    }
  }
  return state;
}

/** The message that goes with a partner portal invite. */
export function partnerInviteMessage(i: { name: string; orgName: string; from: string; link: string; email: string }) {
  const word = i.name.split(" ")[0];
  const first = word.endsWith(".") ? i.name : word; // "Ms. Alvarez", not "Ms."
  return `Hi ${first},\n\n${i.from} at ${i.orgName} set you up with our partner portal on CoBunk. You can see our open beds, refer a client in a short form and follow where each referral stands, without calling.\n\nSign in at ${i.link} with this email address: ${i.email}\n\nPlease don't include diagnoses or medical details in referrals.`;
}
