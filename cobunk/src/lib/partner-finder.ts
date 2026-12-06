// Find partners: the places near you that send people who need a room (Referral network › Find partners).
// The search runs on the server (app/api/partners/find, server/partner-sources.ts) over public directories:
//   SAMHSA's treatment locator   treatment and behavioral health programs
//   CMS's hospital list          hospitals and VA medical centers
//   The VA Facilities API        VA medical centers and clinics, Vet Centers and VA benefits offices (needs VA_API_KEY)
//   The NPI Registry             case management and social service agencies, with an authorized official
//   The IRS nonprofit list       veteran groups, shelters and housing programs, reentry, job programs, churches
// What's found is a lead, not a partner: "Add to partners" puts it in the Referral network, where the book's
// agency call script (Chapter 4) and the LinkedIn search for its discharge planners and caseworkers take over.
// Pure functions, shared by the server and the screen.

import type { Agency, AgencyKind, AppState, PartnerContact } from "./types";
import type { LookupContact, LookupPlace } from "../../functions/src/contact-lookup-model";
import { activity, addDays, task } from "./ops";
import { addAgency, updateAgency } from "./ops-fill";

export type FinderCategory = "va" | "vetcenter" | "vabenefits" | "hospital" | "treatment" | "veterans" | "shelter" | "reentry" | "services" | "jobs" | "faith" | "furniture" | "food" | "clothing" | "benefits";

/** Each kind of place: who to ask for there, and why they refer. Government and health first, as in the book. */
export const FINDER_CATEGORIES: Record<FinderCategory, { label: string; kind: AgencyKind; ask: string; why: string }> = {
  va: { label: "VA medical centers & clinics", kind: "government", ask: "HUD-VASH social worker", why: "Veterans leaving the hospital or waiting on a housing voucher." },
  vetcenter: { label: "Vet Centers", kind: "government", ask: "Vet Center counselor or outreach specialist", why: "Veterans and families in counseling who need a steady place to live." },
  vabenefits: { label: "VA benefits offices", kind: "government", ask: "Homeless or outreach coordinator", why: "Veterans whose disability pay or pension just started and can now afford a room." },
  hospital: { label: "Hospitals", kind: "health", ask: "Discharge planner", why: "Patients who can't go home and need a room fast." },
  treatment: { label: "Treatment programs", kind: "health", ask: "Discharge or aftercare coordinator", why: "Clients finishing a program who are ready to live on their own." },
  veterans: { label: "Veteran groups", kind: "nonprofit", ask: "Program or case manager", why: "Veterans who need housing, often with rental help." },
  shelter: { label: "Shelters and housing programs", kind: "nonprofit", ask: "Housing navigator", why: "People ready to move out of a shelter into their own room." },
  reentry: { label: "Reentry programs", kind: "nonprofit", ask: "Reentry coordinator", why: "People coming home who need an address." },
  services: { label: "Case management agencies", kind: "nonprofit", ask: "Caseworker", why: "Caseworkers placing clients on fixed incomes." },
  jobs: { label: "Job programs", kind: "jobs", ask: "Job coach", why: "People starting work who need a room near it." },
  faith: { label: "Churches and faith groups", kind: "faith", ask: "Pastor or outreach lead", why: "Members of their community who need a place to live." },
  furniture: { label: "Furniture & household goods", kind: "nonprofit", ask: "Furniture bank intake", why: "Beds, dressers and household goods for a new room." },
  food: { label: "Food", kind: "nonprofit", ask: "Food pantry", why: "Groceries and meals while money is tight." },
  clothing: { label: "Clothing & daily needs", kind: "nonprofit", ask: "Intake or donation desk", why: "Clothing, hygiene and household basics." },
  benefits: { label: "Benefits & referrals", kind: "government", ask: "Benefits counselor", why: "Benefits, local referrals and crisis help." },
};
/**
 * The job titles a contact lookup (Hunter, Apollo) asks for at each kind of place, closest first: the people
 * who place someone in housing there, then the ones who run the program and can point you to them. Apollo also
 * matches similar titles; Hunter returns everyone it knows at the website and these put the right ones first.
 */
export const LOOKUP_TITLES: Record<FinderCategory, string[]> = {
  va: [
    "HUD-VASH social worker", "HUD-VASH case manager", "Social worker", "Homeless program social worker", "HCHV social worker", "Housing specialist",
    "Case manager", "Discharge planner", "Veterans Justice Outreach specialist", "Grant and Per Diem liaison", "Peer support specialist",
    "Homeless program coordinator", "Homeless program manager", "Social work supervisor",
  ],
  vetcenter: [
    "Vet Center counselor", "Outreach specialist", "Readjustment counseling therapist", "Social worker", "Peer support specialist",
    "Office manager", "Vet Center director",
  ],
  vabenefits: [
    "Homeless veterans outreach coordinator", "Outreach coordinator", "Veterans service representative", "Public contact representative",
    "Veterans service center manager", "Assistant service center manager",
  ],
  hospital: [
    "Discharge planner", "Social worker", "Medical social worker", "Case manager", "RN case manager", "Care coordinator", "Transitional care coordinator",
    "Care manager", "Patient navigator", "Behavioral health social worker", "Psychiatric social worker", "Emergency department social worker",
    "Social work supervisor", "Director of case management",
  ],
  treatment: [
    "Discharge coordinator", "Discharge planner", "Aftercare coordinator", "Continuing care coordinator", "Transition coordinator", "Case manager",
    "Admissions coordinator", "Intake coordinator", "Substance abuse counselor", "Recovery coach", "Peer recovery specialist", "Therapist",
    "Clinical director", "Program director",
  ],
  veterans: [
    "SSVF case manager", "Case manager", "Housing specialist", "Veteran service officer", "County veterans service officer", "Outreach coordinator",
    "Peer mentor", "Social worker", "SSVF program director", "Program manager", "Executive director", "Post commander",
  ],
  shelter: [
    "Housing navigator", "Housing specialist", "Housing locator", "Case manager", "Rapid rehousing case manager", "Coordinated entry specialist",
    "Housing stability coordinator", "Landlord liaison", "Intake coordinator", "Street outreach worker", "Social worker", "Shelter director", "Program director",
  ],
  reentry: [
    "Reentry coordinator", "Reentry case manager", "Reentry specialist", "Transition specialist", "Case manager", "Housing specialist",
    "Community resource specialist", "Peer mentor", "Workforce development specialist", "Social worker", "Program director",
  ],
  services: [
    "Caseworker", "Case manager", "Housing case manager", "Intensive case manager", "Targeted case manager", "Mental health case manager", "Care coordinator",
    "Service coordinator", "Support coordinator", "Benefits specialist", "Social worker", "Peer support specialist", "Clinical supervisor", "Program director",
  ],
  jobs: [
    "Job coach", "Employment specialist", "Job developer", "Career counselor", "Employment counselor", "Vocational rehabilitation counselor",
    "Workforce development specialist", "Placement specialist", "Case manager", "Business services representative", "Program manager",
  ],
  faith: [
    "Pastor", "Outreach pastor", "Outreach coordinator", "Community outreach director", "Benevolence coordinator", "Care ministry leader",
    "Missions director", "Associate pastor", "Senior pastor", "Deacon", "Church administrator",
  ],
  furniture: ["Furniture bank intake", "Client services", "Donation coordinator", "Store manager"],
  food: ["Food pantry", "Intake coordinator", "Client services", "Volunteer coordinator"],
  clothing: ["Intake or donation desk", "Client services", "Store manager", "Outreach coordinator"],
  benefits: ["Benefits counselor", "Intake specialist", "Resource navigator", "Community services"],
};

export const FINDER_ORDER: FinderCategory[] = ["va", "vetcenter", "vabenefits", "hospital", "treatment", "veterans", "shelter", "reentry", "services", "jobs", "faith", "furniture", "food", "clothing", "benefits"];
export const RADII = [5, 10, 25, 50, 100] as const;

export type FinderSource = "SAMHSA" | "CMS" | "VA" | "NPI" | "IRS" | "OSM" | "PDF" | "COMMUNITY";
export const SOURCE_LABEL: Record<FinderSource, string> = {
  SAMHSA: "SAMHSA treatment locator",
  CMS: "CMS hospital list",
  VA: "VA facility directory",
  NPI: "NPI Registry",
  IRS: "IRS nonprofit list",
  OSM: "OpenStreetMap",
  PDF: "Partner PDF directory",
  COMMUNITY: "Community resource directory",
};

export type FoundPlace = {
  /** Fixed by the source and its record, so the same place keeps its id from one search to the next. */
  id: string;
  name: string;
  category: FinderCategory;
  /** What it is, in the source's words ("Acute Care Hospitals", "Substance use treatment"). */
  type: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  phone?: string;
  website?: string;
  lat?: number;
  lng?: number;
  miles?: number;
  /** Distance from the ZIP code's center rather than the address. */
  milesApprox?: boolean;
  /** Past the distance picked: the nearest one of its kind, shown because none was closer. */
  beyond?: boolean;
  about?: string;
  tags: string[];
  /** A named person the source lists (the NPI Registry's authorized official). */
  contact?: { name: string; title?: string; phone?: string };
  /** A VA place whose service list shows a homeless program or social work office, or a Vet Center: the referral desk. */
  referralDesk?: boolean;
  /** The role to ask for when the source names one more precisely than its category. */
  askFor?: string;
  /** Listed for the whole state, not tied to a street address or distance. */
  statewide?: boolean;
  /** A national network or resource, shown in every state. */
  nationwide?: boolean;
  source: FinderSource;
  /** The day the server read it from the source; empty when the source gives no date. */
  checkedOn: string;
};

export type FinderQuery = { name?: string; where: string; state: string; radius: number; categories: FinderCategory[] };
export type FinderCenter = { label: string; lat: number; lng: number };
export type FinderResult = { center: FinderCenter; places: FoundPlace[]; notes: string[]; nameOnly?: boolean; queryName?: string };

export const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT",
  "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "PR", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
] as const;

/** Why this search can't run, or null. A name search can run without a place; an area search needs one. */
export function findProblem(q: Partial<FinderQuery>): string | null {
  const name = q.name?.trim() ?? "";
  if (name.length > 100) return "Keep the organization name short.";
  if (q.where?.trim()) {
    if (q.where.trim().length > 80) return "Keep the place short: a city or a ZIP code.";
    if (!US_STATES.includes(q.state as (typeof US_STATES)[number])) return "Pick the state.";
    if (!RADII.includes(q.radius as (typeof RADII)[number])) return "Pick how far to look.";
  } else if (!name) {
    return "Type a city or a ZIP code, or search an organization name.";
  }
  if (q.categories?.some((c) => !FINDER_CATEGORIES[c])) return "Pick a kind of place from the list.";
  if (!name && !q.categories?.length) return "Pick at least one kind of place.";
  return null;
}

/** A kind of place inside a sentence: "VA medical centers", "treatment programs". */
export const kindWords = (c: FinderCategory) => FINDER_CATEGORIES[c].label.replace(/^(?!VA\b|Vet\b)./, (ch) => ch.toLowerCase());

/** Miles between two points (haversine). */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A name compared without case, punctuation or "Inc". */
export const placeKey = (name: string) => name.toLowerCase().replace(/&/g, " and ").replace(/\b(inc|llc|corp|corporation|the|co)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

/** The same place from two sources once. Keep the best identity, but fill missing fields from the other source. */
export function dedupe(places: FoundPlace[]): FoundPlace[] {
  const score = (p: FoundPlace) =>
    (p.source === "CMS" || p.source === "SAMHSA" ? 4 : p.source === "NPI" || p.source === "IRS" ? 3 : 1) +
    (p.phone ? 2 : 0) + (p.website ? 2 : 0) + (p.contact ? 1 : 0) + (p.milesApprox ? 0 : 1);
  const best = new Map<string, FoundPlace>();
  for (const p of places) {
    const k = p.source === "PDF" ? `${placeKey(p.name)}|${p.state}` : p.source === "COMMUNITY" ? placeKey(p.name) : `${placeKey(p.name)}|${p.zip.slice(0, 5)}`;
    const had = best.get(k);
    if (!had) { best.set(k, p); continue; }
    const [winner, other] = score(p) > score(had) ? [p, had] : [had, p];
    best.set(k, {
      ...winner,
      phone: winner.phone ?? other.phone,
      website: winner.website ?? other.website,
      address: winner.address || other.address,
      city: winner.city || other.city,
      state: winner.state || other.state,
      zip: winner.zip || other.zip,
      lat: winner.lat ?? other.lat,
      lng: winner.lng ?? other.lng,
      miles: winner.miles ?? other.miles,
      milesApprox: winner.milesApprox ?? other.milesApprox,
      about: winner.about ?? other.about,
      contact: winner.contact ?? other.contact,
      tags: Array.from(new Set([...winner.tags, ...other.tags])),
    });
  }
  return [...best.values()].sort((a, b) => (a.miles ?? 999) - (b.miles ?? 999) || a.name.localeCompare(b.name));
}

/** "Bronx Outreach Center" in Title Case when a source shouts it ("BRONX OUTREACH CENTER"). */
export function tidyName(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t !== t.toUpperCase()) return t;
  const small = new Set(["of", "and", "the", "for", "in", "at", "on", "a"]);
  return t.toLowerCase().split(" ").map((w, i) => (i && small.has(w) ? w : /^(va|ny|nj|nyc|llc|usa|ymca|ywca|hud|ii|iii|iv|dav|vfw|amvets|ceo|cfo|coo|lcsw|rn|act)$/.test(w) ? w.toUpperCase() : w.replace(/(^|[(\-./])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()))).join(" ");
}

/** Pretty phone: (718) 518-9007, keeping an extension. */
export function tidyPhone(s?: string): string | undefined {
  if (!s) return undefined;
  const [main, ext] = s.split(/\s*(?:x|ext\.?)\s*/i);
  const d = main.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (d.length !== 10) return s.trim() || undefined;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}${ext ? ` x${ext.replace(/\D/g, "")}` : ""}`;
}

// ---------- into the Referral network ----------

/** The partner this place already is, by name. */
export const partnerFor = (s: AppState, p: Pick<FoundPlace, "name">): Agency | undefined => s.agencies.find((a) => placeKey(a.name) === placeKey(p.name));

/** Adds a found place as a referral partner, not called yet, with who to ask for there. */
export function addFoundPartner(s: AppState, p: FoundPlace, now: string): { state: AppState; agencyId: string } {
  const had = partnerFor(s, p);
  if (had) return { state: s, agencyId: had.id };
  const c = FINDER_CATEGORIES[p.category];
  const ask = p.askFor ?? c.ask;
  const kind: AgencyKind = p.source === "NPI" && /\b(county|department|dept|state of|city of)\b/i.test(p.name) ? "government" : c.kind;
  const r = addAgency(s, { name: p.name, area: p.city, kind, contactRole: ask, phone: p.phone }, now);
  const contact = p.contact ? ` Listed contact: ${p.contact.name}${p.contact.title ? `, ${p.contact.title}` : ""}${p.contact.phone ? `, ${p.contact.phone}` : ""}.` : "";
  let state = updateAgency(r.state, r.agencyId, {
    address: [p.address, p.city, `${p.state} ${p.zip}`.trim()].filter(Boolean).join(", "),
    website: p.website,
    found: { source: p.source, checkedOn: p.checkedOn, type: p.type },
    notes: `${p.type}.${contact}`,
  });
  state = activity(state, { at: now, kind: "system", text: `${p.name} added from Find partners (${SOURCE_LABEL[p.source]}). Ask for the ${ask.toLowerCase()}.`, agencyId: r.agencyId });
  return { state, agencyId: r.agencyId };
}

/** What a contact lookup is told about a place: its public details only. */
export function lookupPlace(p: FoundPlace): LookupPlace {
  const c = FINDER_CATEGORIES[p.category];
  return { name: p.name, website: p.website, address: p.address, city: p.city, state: p.state, zip: p.zip, phone: p.phone, kind: `${c.label.replace(/s$/, "")} · ${p.type}`, askFor: p.askFor ?? c.ask };
}

const sameContact = (a: Pick<PartnerContact, "name" | "email">, b: Pick<PartnerContact, "name" | "email">) =>
  (!!a.email && !!b.email && a.email.toLowerCase() === b.email.toLowerCase()) || a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

/** Saves a person from a contact lookup on the place's partner (adding the partner first). Once each. */
export function saveFoundContact(s: AppState, p: FoundPlace, c: LookupContact, now: string): { state: AppState; agencyId: string } {
  const r = addFoundPartner(s, p, now);
  const a = r.state.agencies.find((x) => x.id === r.agencyId)!;
  const contact: PartnerContact = {
    name: c.name, title: c.title, email: c.email, phone: c.phone, linkedin: c.linkedin,
    source: c.provider === "apollo" ? "Apollo" : "Hunter", foundOn: now.slice(0, 10),
  };
  const had = (a.contacts ?? []).find((x) => sameContact(x, contact));
  if (had && (had.email || !contact.email)) return r;
  const contacts = had ? (a.contacts ?? []).map((x) => (x === had ? { ...had, ...Object.fromEntries(Object.entries(contact).filter(([, v]) => v)) } as PartnerContact : x)) : [...(a.contacts ?? []), contact];
  let state = updateAgency(r.state, r.agencyId, { contacts });
  state = activity(state, { at: now, kind: "system", text: `${c.name}${c.title ? `, ${c.title},` : ""} saved as a contact at ${p.name} (from ${contact.source}).`, agencyId: r.agencyId });
  return { state, agencyId: r.agencyId };
}

/** The order to drop in on these places: nearest first from where you start, then nearest to each one after. */
export function visitOrder<T extends { lat?: number; lng?: number }>(start: { lat: number; lng: number }, stops: T[]): T[] {
  const left = stops.filter((x) => x.lat != null && x.lng != null);
  const out: T[] = [];
  let at = start;
  while (left.length) {
    let i = 0;
    for (let j = 1; j < left.length; j++) if (milesBetween(at, left[j] as { lat: number; lng: number }) < milesBetween(at, left[i] as { lat: number; lng: number })) i = j;
    const [next] = left.splice(i, 1);
    out.push(next);
    at = next as { lat: number; lng: number };
  }
  return [...out, ...stops.filter((x) => x.lat == null || x.lng == null)];
}

/** Google Maps directions through the stops, in order. */
export function directionsUrl(stops: Pick<FoundPlace, "address" | "city" | "state" | "zip">[]): string {
  const at = (p: Pick<FoundPlace, "address" | "city" | "state" | "zip">) => encodeURIComponent(`${p.address}, ${p.city}, ${p.state} ${p.zip}`);
  if (!stops.length) return "https://www.google.com/maps";
  const dest = at(stops[stops.length - 1]);
  const way = stops.slice(0, -1).map(at).join("|");
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}${way ? `&waypoints=${way}` : ""}&travelmode=driving`;
}

/**
 * A visit day: each place is added as a partner (if it isn't one yet) and gets a drop-in task on that
 * day, in driving order, on the calendar. The book: bring flyers, ask for the person by role.
 */
export function planVisits(s: AppState, places: FoundPlace[], day: string, now: string): AppState {
  let state = s;
  places.forEach((p, i) => {
    const r = addFoundPartner(state, p, now);
    state = r.state;
    const ask = (p.askFor ?? FINDER_CATEGORIES[p.category].ask).toLowerCase();
    state = task(state, { title: `Visit ${i + 1} of ${places.length}: drop in at ${p.name}, ${p.address}. Ask for the ${ask} and leave a flyer.`, owner: "VA", due: day, agencyId: r.agencyId, fromWorkflow: "Find partners", cal: "care" }, now);
  });
  return activity(state, { at: now, kind: "system", text: `Visit day planned for ${day}: ${places.length} ${places.length === 1 ? "place" : "places"}.` });
}

/** The first weekday from tomorrow, for a visit day. */
export function nextVisitDay(today: string): string {
  let d = addDays(today, 1);
  while ([0, 6].includes(new Date(`${d}T12:00:00`).getDay())) d = addDays(d, 1);
  return d;
}
