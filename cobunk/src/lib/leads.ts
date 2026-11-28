// Leads: every house you might lease, from every source, in one list. Pure functions with tests.
//
// A lead is a house and its owner (or whoever you reach about it) on the call list. Facebook
// posts you haven't made into a lead yet show in the same list as "New finds", so nothing lives
// in a separate place. Leads from Find leads (RentCast) carry their listing; any lead can have its
// owner looked up from public records.

import type { AppState, Deal, FbPost, House, Lead, LeadSource, Person } from "./types";
import type { OwnerRecord, RentalFind } from "../../functions/src/rentcast";
import { activity, addLead } from "./ops";
import { money as fmtMoney } from "./deal-math";
import { postCheck, type PostCheck } from "./grow";

export type Stage = "found" | "contact" | "waiting" | "interested" | "deal" | "closed";

export const STAGES: { key: Stage; label: string; tone: string }[] = [
  { key: "found", label: "New finds", tone: "b" },
  { key: "contact", label: "To contact", tone: "y" },
  { key: "waiting", label: "Waiting on a reply", tone: "y" },
  { key: "interested", label: "Interested", tone: "g" },
  { key: "deal", label: "In a deal", tone: "dark" },
  { key: "closed", label: "Not a fit", tone: "" },
];
const ORDER: Record<Stage, number> = { interested: 0, found: 1, contact: 2, waiting: 3, deal: 4, closed: 5 };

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
      sub: [house?.city, house?.bedrooms ? `${house.bedrooms} bd` : "", house?.askingRent ? `${fmtMoney(house.askingRent)}/mo` : house?.askingPrice ? `${fmtMoney(house.askingPrice)} to buy` : ""].filter(Boolean).join(" · "),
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
      source: "facebook",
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

/**
 * Adds a house found with Find leads to your leads. The listing's agent or office is who you
 * reach first; if it has none, the lead waits for the owner to be looked up.
 */
export function addRentalFind(s: AppState, f: RentalFind, now: string, sample = false): { state: AppState; leadId: string; existing: boolean } {
  const had = leadForFind(s, f);
  if (had) return { state: s, leadId: had.id, existing: true };
  const contactName = f.contact?.name ?? (f.contact?.kind === "office" ? f.office : undefined);
  const r = addLead(s, {
    address: f.address, city: f.city, bedrooms: f.bedrooms ?? 3, askingRent: f.rent, source: "listing",
    ownerName: contactName ?? `Owner of ${f.address}`, phone: f.contact?.phone, email: f.contact?.email, textOk: false,
  }, now);
  const lead = r.state.leads.find((l) => l.id === r.leadId)!;
  const listing: NonNullable<House["listing"]> = { rentcastId: f.id, listedOn: f.listedOn, daysOnMarket: f.daysOnMarket, contactKind: f.contact?.kind, office: f.office, sample: sample || undefined };
  let state: AppState = {
    ...r.state,
    houses: r.state.houses.map((h) => (h.id === lead.houseId ? { ...h, listing, state: f.state || h.state, zip: f.zip ?? h.zip, bathrooms: f.bathrooms ?? h.bathrooms } : h)),
  };
  if (contactName && !r.reused.person) {
    const title = f.contact?.kind === "agent" ? `Listing agent${f.office ? `, ${f.office}` : ""}` : "Listing office";
    state = { ...state, people: state.people.map((p) => (p.id === lead.personId ? { ...p, title, company: f.office ?? p.company } : p)) };
  }
  const bits = [f.listedOn ? `listed ${f.listedOn}` : "", f.daysOnMarket !== undefined ? `${f.daysOnMarket} days on market` : "", f.rent ? `${fmtMoney(f.rent)}/mo` : "", contactName ? `contact: ${contactName}` : "no contact on the listing"].filter(Boolean);
  state = activity(state, { at: now, kind: "note", text: `Found on RentCast${sample ? " (sample)" : ""}: ${bits.join(", ")}.`, personId: lead.personId, houseId: lead.houseId });
  return { state, leadId: r.leadId, existing: false };
}

/**
 * Saves who owns a house from public records. A lead still waiting for an owner becomes theirs.
 * `owner` null means records had no owner for that address.
 */
export function setOwnerRecord(s: AppState, houseId: string, owner: OwnerRecord | null, now: string, sample = false): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  if (!h) return s;
  const today = now.slice(0, 10);
  let state: AppState = {
    ...s,
    houses: s.houses.map((x) => (x.id === houseId ? { ...x, ownerRecord: owner ? { ...owner, checkedOn: today, sample: sample || undefined } : { names: [], checkedOn: today, sample: sample || undefined } } : x)),
  };
  const lead = state.leads.find((l) => l.houseId === houseId);
  const person = state.people.find((p) => p.id === lead?.personId);
  if (owner?.names.length && isPlaceholder(person)) {
    state = { ...state, people: state.people.map((p) => (p.id === person!.id ? { ...p, name: owner.names[0], title: owner.type === "Organization" ? "Owner (company or trust)" : "Owner" } : p)) };
  }
  const text = owner?.names.length
    ? `Owner on record${sample ? " (sample)" : ""}: ${owner.names.join(" & ")}${owner.mailing ? `, mail to ${owner.mailing}` : ""}${owner.occupied === false ? ", doesn't live there" : owner.occupied ? ", lives there" : ""}.`
    : `No owner on record for ${h.address}.`;
  return activity(state, { at: now, kind: "note", text, personId: lead?.personId, houseId });
}
