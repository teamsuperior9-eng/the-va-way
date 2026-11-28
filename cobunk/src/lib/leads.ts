// Leads: every house you might lease, from every source, in one list. Pure functions with tests.
//
// A lead is a house and its owner (or whoever you reach about it) on the call list. Facebook
// posts you haven't made into a lead yet show in the same list as "New finds", so nothing lives
// in a separate place. Leads from Find leads (RentCast) carry their listing; any lead can have its
// owner looked up from public records.

import type { AppState, Deal, FbPost, House, Lead, LeadSource, Person } from "./types";
import { companyOwned, noAgent, type OwnerRecord, type RentalFind } from "../../functions/src/rentcast";
import { activity, addDays, addLead, dayString, task, uid } from "./ops";
import { money as fmtMoney } from "./deal-math";
import { postCheck, type PostCheck } from "./grow";

export type Stage = "found" | "contact" | "waiting" | "interested" | "deal" | "standby" | "closed";

export const STAGES: { key: Stage; label: string; tone: string }[] = [
  { key: "found", label: "New finds", tone: "b" },
  { key: "contact", label: "To contact", tone: "y" },
  { key: "waiting", label: "Waiting on a reply", tone: "y" },
  { key: "interested", label: "Interested", tone: "g" },
  { key: "deal", label: "In a deal", tone: "dark" },
  { key: "standby", label: "Standby", tone: "b" },
  { key: "closed", label: "Not a fit", tone: "" },
];
const ORDER: Record<Stage, number> = { interested: 0, found: 1, contact: 2, waiting: 3, deal: 4, standby: 5, closed: 6 };

export type LeadRow = {
  key: string;
  stage: Stage;
  source: LeadSource;
  title: string;
  sub: string;
  rent?: number;
  bedrooms?: number;
  check: PostCheck;
  /** When it was found or added, for sorting. */
  at: string;
  lead?: Lead;
  house?: House;
  person?: Person;
  deal?: Deal;
  /** The Facebook post it came from (or is, for a new find). */
  post?: FbPost;
};

/** A person made for a lead before you know who owns the house. */
export const isPlaceholder = (p?: Person) => !!p && p.name.startsWith("Owner of ") && !p.phone && !p.email;

function leadStage(l: Lead, post?: FbPost): Stage {
  if (l.status === "deal") return "deal";
  if (l.status === "interested") return "interested";
  if (l.status === "not_interested") return "closed";
  // A house an owner said is coming free waits on standby until they say yes to it or no.
  if (l.standby) return "standby";
  if (post?.status === "messaged" && l.attempts === 0) return "waiting";
  return "contact";
}

export function leadRows(s: AppState): LeadRow[] {
  const rows: LeadRow[] = [];
  for (const l of s.leads) {
    const house = s.houses.find((h) => h.id === l.houseId);
    const person = s.people.find((p) => p.id === l.personId);
    const post = s.posts.find((p) => p.leadId === l.id);
    const deal = s.deals.find((d) => d.houseId === l.houseId && d.status !== "lost");
    rows.push({
      key: l.id,
      stage: leadStage(l, post),
      source: house?.source ?? "other",
      title: house?.address ?? "House",
      sub: [house?.city, house?.bedrooms ? `${house.bedrooms} bd` : "", house?.askingRent ? `${fmtMoney(house.askingRent)}/mo` : house?.askingPrice ? `${fmtMoney(house.askingPrice)} to buy` : "", l.standby?.freeOn ? `free about ${l.standby.freeOn}` : ""].filter(Boolean).join(" · "),
      rent: house?.askingRent,
      bedrooms: house?.bedrooms,
      check: postCheck(s, { who: "owner", bedrooms: house?.bedrooms, rent: house?.askingRent }),
      at: l.createdAt,
      lead: l, house, person, deal, post,
    });
  }
  for (const p of s.posts) {
    if (p.leadId && s.leads.some((l) => l.id === p.leadId)) continue;
    rows.push({
      key: p.id,
      stage: p.status === "skipped" ? "closed" : p.status === "messaged" ? "waiting" : "found",
      source: p.site && p.site !== "facebook" ? "listing" : "facebook",
      title: p.title,
      sub: [p.area, p.where, p.bedrooms ? `${p.bedrooms} bd` : "", p.rent ? `${fmtMoney(p.rent)}/mo` : ""].filter(Boolean).join(" · "),
      rent: p.rent,
      bedrooms: p.bedrooms,
      check: postCheck(s, p),
      at: p.foundOn,
      post: p,
    });
  }
  return rows.sort((a, b) => ORDER[a.stage] - ORDER[b.stage] || b.at.localeCompare(a.at));
}

/** The same row a lead or post shows as, to keep a selection while its stage changes. */
export function rowFor(rows: LeadRow[], key: string | null) {
  if (!key) return undefined;
  return rows.find((r) => r.key === key || r.post?.id === key || r.lead?.id === key);
}

const sameAddress = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The lead you already have for this listing, if any. */
export function leadForFind(s: AppState, f: Pick<RentalFind, "address" | "city">) {
  const h = s.houses.find((x) => sameAddress(x.address, f.address) && (!x.city || !f.city || sameAddress(x.city, f.city)));
  return h ? s.leads.find((l) => l.houseId === h.id) : undefined;
}

/** True when one of the owner's names looks like this person's (same last name and first letter, or the same name). */
function sameName(a?: string, b?: string) {
  const w = (x?: string) => (x ?? "").toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  const x = w(a), y = w(b);
  if (!x.length || !y.length) return false;
  return x.join(" ") === y.join(" ") || (x[x.length - 1] === y[y.length - 1] && x[0][0] === y[0][0]) || (x[0] === y[y.length - 1] && x[x.length - 1][0] === y[0][0]);
}

const ownerTitle = (o: Pick<OwnerRecord, "type">) => (companyOwned(o) ? "Owner (organization)" : "Owner");

/**
 * The person record for the owner on record, when the lead's contact is someone else (an agent
 * or office). Reuses a person with the same name and mailing address, so one owner with three
 * houses is one person.
 */
function ownerPerson(s: AppState, owner: OwnerRecord, now: string): { state: AppState; personId: string } {
  const name = owner.names[0];
  const had = s.people.find((p) => p.name.toLowerCase() === name.toLowerCase() && (!owner.mailing || !p.mailingAddress || p.mailingAddress === owner.mailing));
  if (had) {
    const patch: Partial<Person> = { mailingAddress: had.mailingAddress ?? owner.mailing, roles: had.roles.includes("owner_lead") || had.roles.includes("landlord") ? had.roles : [...had.roles, "owner_lead"] };
    return { state: { ...s, people: s.people.map((p) => (p.id === had.id ? { ...p, ...patch } : p)) }, personId: had.id };
  }
  const p: Person = {
    id: uid("p"), orgId: s.org.id, name, textOk: false, roles: ["owner_lead"], title: `${ownerTitle(owner)} on record`, mailingAddress: owner.mailing,
    notes: owner.names.length > 1 ? `Also on record: ${owner.names.slice(1).join(", ")}.` : undefined, createdAt: now,
  };
  return { state: { ...s, people: [...s.people, p] }, personId: p.id };
}

/**
 * Saves who owns a house on the house and on a person: a lead still waiting for an owner
 * becomes theirs; a lead whose contact is the owner gets their mailing address; a lead whose
 * contact is an agent or office keeps that contact, and the owner gets their own person record.
 */
function applyOwner(s: AppState, houseId: string, owner: OwnerRecord | null, now: string, sample: boolean): AppState {
  let state: AppState = s;
  const lead = state.leads.find((l) => l.houseId === houseId);
  const person = state.people.find((p) => p.id === lead?.personId);
  let personId: string | undefined;
  if (owner?.names.length) {
    if (isPlaceholder(person)) {
      state = { ...state, people: state.people.map((p) => (p.id === person!.id ? { ...p, name: owner.names[0], title: ownerTitle(owner), mailingAddress: owner.mailing ?? p.mailingAddress } : p)) };
    } else if (person && owner.names.some((n) => sameName(n, person.name))) {
      state = { ...state, people: state.people.map((p) => (p.id === person.id ? { ...p, mailingAddress: owner.mailing ?? p.mailingAddress } : p)) };
    } else {
      const r = ownerPerson(state, owner, now);
      state = r.state;
      personId = r.personId;
    }
  }
  const rec: NonNullable<House["ownerRecord"]> = { ...(owner ?? { names: [] }), checkedOn: now.slice(0, 10), sample: sample || undefined, personId };
  return { ...state, houses: state.houses.map((x) => (x.id === houseId ? { ...x, ownerRecord: rec } : x)) };
}

const ownerNote = (owner: OwnerRecord | null, address: string, sample: boolean) =>
  owner?.names.length
    ? `Owner on record${sample ? " (sample)" : ""}: ${owner.names.join(" & ")}${companyOwned(owner) ? " (an organization)" : owner.type === "Individual" ? " (an individual)" : ""}${owner.mailing ? `, mail to ${owner.mailing}` : ""}${owner.occupied === false ? ", doesn't live there" : owner.occupied ? ", lives there" : ""}.`
    : `No owner on record for ${address}.`;

/**
 * Adds a house found with Find leads to your leads. The listing's agent or office is who you
 * reach first, with their phone and email (the office's when the agent has none). With no one
 * on the listing, the owner is the contact: named from records if you looked them up, otherwise
 * the lead waits for the owner to be looked up. An owner you looked up goes on the house and on
 * a person record, with their mailing address.
 */
export function addRentalFind(s: AppState, f: RentalFind, now: string, sample = false, owner?: OwnerRecord | null): { state: AppState; leadId: string; existing: boolean } {
  const had = leadForFind(s, f);
  if (had) return { state: s, leadId: had.id, existing: true };
  const contactName = f.contact?.name ?? (f.contact?.kind === "office" ? f.office : undefined);
  const named = owner?.names.length ? owner.names[0] : undefined;
  const phone = f.contact?.phone ?? f.officePhone;
  const email = f.contact?.email ?? f.officeEmail;
  const r = addLead(s, {
    address: f.address, city: f.city, bedrooms: f.bedrooms ?? 3, askingRent: f.rent, source: "listing",
    ownerName: contactName ?? named ?? `Owner of ${f.address}`, phone, email, textOk: false,
  }, now);
  const lead = r.state.leads.find((l) => l.id === r.leadId)!;
  const listing: NonNullable<House["listing"]> = { rentcastId: f.id, listedOn: f.listedOn, daysOnMarket: f.daysOnMarket, contactKind: f.contact?.kind, office: f.office, sample: sample || undefined, noAgent: noAgent(f) || undefined };
  let state: AppState = {
    ...r.state,
    houses: r.state.houses.map((h) => (h.id === lead.houseId ? { ...h, listing, state: f.state || h.state, zip: f.zip ?? h.zip, bathrooms: f.bathrooms ?? h.bathrooms } : h)),
  };
  if (!r.reused.person) {
    const title = contactName
      ? f.contact?.kind === "agent" ? `Listing agent${f.office ? `, ${f.office}` : ""}` : "Listing office"
      : named ? ownerTitle(owner!) : undefined;
    if (title) state = { ...state, people: state.people.map((p) => (p.id === lead.personId ? { ...p, title, company: f.office ?? p.company } : p)) };
  }
  const bits = [f.listedOn ? `listed ${f.listedOn}` : "", f.daysOnMarket !== undefined ? `${f.daysOnMarket} days on market` : "", f.rent ? `${fmtMoney(f.rent)}/mo` : "", contactName ? `contact: ${contactName}` : "no contact on the listing", noAgent(f) ? "no agent, office or broker named" : ""].filter(Boolean);
  state = activity(state, { at: now, kind: "note", text: `Found on RentCast${sample ? " (sample)" : ""}: ${bits.join(", ")}.`, personId: lead.personId, houseId: lead.houseId });
  if (owner !== undefined) {
    const lookedUp = !!owner?.names.length;
    state = applyOwner(state, lead.houseId, owner, now, sample);
    if (lookedUp || owner === null) state = activity(state, { at: now, kind: "note", text: ownerNote(owner, f.address, sample), personId: lead.personId, houseId: lead.houseId });
  }
  return { state, leadId: r.leadId, existing: false };
}

/**
 * Saves who owns a house from public records. A lead still waiting for an owner becomes theirs;
 * otherwise the owner gets their own person record, with their mailing address.
 * `owner` null means records had no owner for that address.
 */
export function setOwnerRecord(s: AppState, houseId: string, owner: OwnerRecord | null, now: string, sample = false): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  if (!h) return s;
  const state = applyOwner(s, houseId, owner, now, sample);
  const lead = state.leads.find((l) => l.houseId === houseId);
  return activity(state, { at: now, kind: "note", text: ownerNote(owner, h.address, sample), personId: lead?.personId, houseId });
}

// ---------- 20 on 20 ----------
// The course: message 20 owners in 20 minutes a day, and expect about 9 in 10 to say no.
//
// Who counts today: each lead (an owner, or whoever you reach about the house) counts once a day
// when, today (your own time zone), any of these is logged on its person or house:
//   - an activity of kind "call", "text" or "email" (calls you log, and calls, texts and emails sent from CoBunk);
//   - a note that records a message you sent: "Text to…", "Email to…", "Call to…" (logMessage)
//     or "Messaged … on Facebook" (markPostMessaged);
//   - an outbound message (Inbox) to the lead's person.
// A Facebook post you messaged before it was a lead counts once by itself.

export const DAILY_GOAL = 20;
export const OUTREACH_KINDS = new Set(["call", "text", "email", "listing-message"]);
export const SENT_NOTE = /^(Text|Email|Call) to |^Messaged .+ on Facebook/;

/** How many owners you've reached out to today, toward 20, and which leads. */
export function outreachToday(s: AppState, now: string): { count: number; goal: number; leadIds: string[] } {
  const today = dayString(new Date(now));
  const onDay = (at?: string) => !!at && dayString(new Date(at)) === today;
  const byPerson = new Map<string, string>();
  const byHouse = new Map<string, string>();
  for (const l of s.leads) {
    if (!byPerson.has(l.personId)) byPerson.set(l.personId, l.id);
    byHouse.set(l.houseId, l.id);
  }
  const seen = new Set<string>();
  const loose = new Set<string>();
  for (const a of s.activities) {
    if (!onDay(a.at)) continue;
    if (!OUTREACH_KINDS.has(a.kind as string) && !(a.kind === "note" && SENT_NOTE.test(a.text))) continue;
    const id = (a.personId && byPerson.get(a.personId)) || (a.houseId && byHouse.get(a.houseId));
    if (id) seen.add(id);
    else if (!a.personId && !a.houseId && /^Messaged .+ on Facebook/.test(a.text)) loose.add(a.id);
  }
  for (const m of s.messages) {
    if (m.dir !== "out" || !onDay(m.at)) continue;
    const id = byPerson.get(m.personId) || (m.houseId && byHouse.get(m.houseId));
    if (id) seen.add(id);
  }
  return { count: seen.size + loose.size, goal: DAILY_GOAL, leadIds: [...seen] };
}

// ---------- standby ----------

/** Lead stages where the owner has answered (yes, or no to this house), so asking about their next house makes sense. */
export const canAskStandby = (stage: Stage) => stage === "interested" || stage === "deal" || stage === "closed";

/** The standby leads that came from this lead. */
export const standbyFrom = (s: AppState, leadId: string) => s.leads.filter((l) => l.standby?.fromLeadId === leadId);

/**
 * The owner of a lead has another house coming free: adds it as its own lead, on standby, with
 * the same owner, and a task to call them two weeks before it's free (or today, if sooner).
 */
export function addStandby(s: AppState, fromLeadId: string, input: { address?: string; city?: string; bedrooms?: number; freeOn: string; notes?: string }, now: string): { state: AppState; leadId: string } | null {
  const from = s.leads.find((l) => l.id === fromLeadId);
  const fromHouse = s.houses.find((h) => h.id === from?.houseId);
  const owner = s.people.find((p) => p.id === from?.personId);
  if (!from || !fromHouse || !owner || !/^\d{4}-\d{2}-\d{2}$/.test(input.freeOn)) return null;
  const address = input.address?.trim() || `${owner.name}'s next house`;
  const house: House = {
    id: uid("h"), orgId: s.org.id, address, city: input.city?.trim() || fromHouse.city, ownerId: owner.id, bedrooms: input.bedrooms ?? 0, state: fromHouse.state,
    status: "lead", source: "referral", rooms: [], createdAt: now,
  };
  const lead: Lead = { id: uid("l"), orgId: s.org.id, houseId: house.id, personId: owner.id, status: "new", attempts: 0, standby: { fromLeadId, freeOn: input.freeOn, notes: input.notes?.trim() || undefined }, createdAt: now };
  let state: AppState = { ...s, houses: [...s.houses, house], leads: [lead, ...s.leads] };
  const today = dayString(new Date(now));
  const callOn = addDays(input.freeOn, -14) < today ? today : addDays(input.freeOn, -14);
  state = task(state, { title: `Call ${owner.name} about ${address} (free about ${input.freeOn})`, owner: "Owner", due: callOn, houseId: house.id, personId: owner.id, fromWorkflow: "Standby" }, now);
  state = activity(state, { at: now, kind: "note", text: `Standby: ${owner.name} has another house coming free about ${input.freeOn}${input.address?.trim() ? ` (${address})` : ""}, after ${fromHouse.address}.${input.notes?.trim() ? " " + input.notes.trim() : ""}`, personId: owner.id, houseId: house.id });
  return { state, leadId: lead.id };
}
