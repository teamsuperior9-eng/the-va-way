// RentCast: houses listed for rent, and who owns a house. Pure functions with tests, used by the
// findRentals and lookupOwner functions (index.ts) and by the app (sample results, the same shapes).
// API reference: https://developers.rentcast.io (GET /listings/rental/long-term, GET /properties).
// Ranges are "min:max" with "*" for an open end; several values are joined with "|"
// (https://developers.rentcast.io/reference/search-queries).

export const RENTCAST_BASE = "https://api.rentcast.io/v1";
/** RentCast requests one company may use in a month (each search or owner lookup is one). */
export const MONTH_LIMIT = 40;
/** Listings asked for per search. A search costs one request whatever the size. */
export const PAGE = 100;
/** With "owner-listed only" on, ask for more (RentCast allows up to 500), since many are dropped after. */
export const OWNER_PAGE = 500;
/** Most houses one search hands back to the app. */
export const MAX_FINDS = 100;
/** The furthest a radius search reaches, in miles (RentCast's own limit is 100). */
export const MAX_RADIUS = 100;

export const PROPERTY_TYPES = ["Single Family", "Townhouse", "Multi-Family", "Condo", "Manufactured"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];
/** Houses only, as the course teaches: no apartments, condos or townhomes. */
export const DEFAULT_TYPES: PropertyType[] = ["Single Family"];

/** Where to search: a city and state, a ZIP code, or around an address. */
export type FindArea = "city" | "zip" | "near";

export type FindQuery = {
  /** Left out: around `address` if one is given, else by ZIP if there's no city, else the city. */
  area?: FindArea;
  city?: string;
  /** Two letters, e.g. "CA". */
  state?: string;
  zip?: string;
  /** "Street, City, State, Zip", the center of a radius search. */
  address?: string;
  /** Miles around `address`. */
  radius?: number;
  minBeds?: number;
  maxBeds?: number;
  minBaths?: number;
  minSqft?: number;
  maxRent?: number;
  /** Listed in the last N days. */
  maxDays?: number;
  /** Left out or empty: Single Family. */
  types?: PropertyType[];
  /** Keep only listings that look listed by the owner (see listedByOwner), checked after the fetch. */
  ownerListed?: boolean;
};

export type ListingContact = { kind: "agent" | "office"; name?: string; phone?: string; email?: string; website?: string };

/** A house listed for rent. */
export type RentalFind = {
  id: string;
  address: string;
  city: string;
  state: string;
  zip?: string;
  bedrooms?: number;
  bathrooms?: number;
  sqft?: number;
  rent?: number;
  propertyType?: string;
  listedOn?: string;
  daysOnMarket?: number;
  /** Who to call about the listing: the agent, or else the office. Often an owner listing has neither. */
  contact?: ListingContact;
  office?: string;
  /** The office's own phone and email, when the contact is the agent. */
  officePhone?: string;
  officeEmail?: string;
  /** Our guess, never a promise: the listing looks like the owner's own (see listedByOwner). */
  byOwner?: boolean;
  /** Why we guessed that, in a few words. */
  byWhy?: string;
};

/** The owner of a house, from public records. */
export type OwnerRecord = { names: string[]; type?: "Individual" | "Organization"; mailing?: string; occupied?: boolean };

export const cleanState = (s: string) => s.trim().toUpperCase().slice(0, 2);

/** Which kind of area this search uses. */
export function areaOf(q: FindQuery): FindArea {
  if (q.area) return q.area;
  if (q.address?.trim()) return "near";
  if (q.zip?.trim() && !q.city?.trim()) return "zip";
  return "city";
}

/** The property types to ask for: the valid ones picked, or Single Family. */
export function typesOf(q: FindQuery): PropertyType[] {
  const t = (q.types ?? []).filter((x): x is PropertyType => (PROPERTY_TYPES as readonly string[]).includes(x));
  return t.length ? [...new Set(t)] : DEFAULT_TYPES;
}

const bad = (v: number | undefined, lo: number, hi: number) => v !== undefined && (!Number.isFinite(v) || v < lo || v > hi);

/** Why this search can't run, or null if it can. The server checks it again before calling RentCast. */
export function findProblem(q: FindQuery): string | null {
  const area = areaOf(q);
  if (area === "city") {
    if (!q.city?.trim()) return "Add a city.";
    if (!/^[A-Za-z]{2}$/.test(q.state?.trim() ?? "")) return "Add the state as two letters, like CA.";
    if (q.zip?.trim() && !/^\d{5}$/.test(q.zip.trim())) return "A ZIP code is 5 digits.";
  } else if (area === "zip") {
    if (!/^\d{5}$/.test(q.zip?.trim() ?? "")) return "A ZIP code is 5 digits.";
  } else {
    const a = q.address?.trim() ?? "";
    if (a.length < 8 || a.length > 200 || !a.includes(",")) return "Add the full address: street, city, state, ZIP.";
    if (q.radius === undefined || bad(q.radius, 0.5, MAX_RADIUS)) return `Pick a distance from half a mile to ${MAX_RADIUS} miles.`;
  }
  if (bad(q.minBeds, 0, 12) || bad(q.maxBeds, 0, 12)) return "Bedrooms should be between 0 and 12.";
  if (q.minBeds !== undefined && q.maxBeds !== undefined && q.maxBeds < q.minBeds) return "The most bedrooms is less than the fewest.";
  if (bad(q.minBaths, 0, 10)) return "Bathrooms should be between 0 and 10.";
  if (bad(q.minSqft, 0, 20000)) return "Check the square feet.";
  if (bad(q.maxRent, 0, 50000)) return "Check the most rent.";
  if (bad(q.maxDays, 1, 365)) return "Days listed should be between 1 and 365.";
  if (q.types?.some((t) => !(PROPERTY_TYPES as readonly string[]).includes(t))) return "Pick a kind of house from the list.";
  return null;
}

/** A RentCast range: "3:5", "3:*", "*:5", or one number when both ends match. */
export function range(min?: number, max?: number): string | undefined {
  const lo = min ? Math.floor(min * 2) / 2 : undefined;
  const hi = max !== undefined ? Math.floor(max * 2) / 2 : undefined;
  if (lo === undefined && hi === undefined) return undefined;
  if (lo !== undefined && hi !== undefined && lo === hi) return String(lo);
  return `${lo ?? "*"}:${hi ?? "*"}`;
}

/** The query string for GET /listings/rental/long-term. */
export function listingParams(q: FindQuery): URLSearchParams {
  const p = new URLSearchParams();
  const area = areaOf(q);
  if (area === "city") {
    // City and state are case-sensitive in RentCast: "Riverside", "CA".
    p.set("city", q.city!.trim().replace(/\s+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
    p.set("state", cleanState(q.state!));
    if (q.zip?.trim()) p.set("zipCode", q.zip.trim());
  } else if (area === "zip") {
    p.set("zipCode", q.zip!.trim());
  } else {
    p.set("address", q.address!.trim().replace(/\s+/g, " "));
    p.set("radius", String(Math.min(MAX_RADIUS, Math.max(0.1, Number(q.radius)))));
  }
  p.set("status", "Active");
  p.set("propertyType", typesOf(q).join("|"));
  const beds = range(q.minBeds, q.maxBeds);
  if (beds) p.set("bedrooms", beds);
  const baths = range(q.minBaths);
  if (baths) p.set("bathrooms", baths);
  const sqft = range(q.minSqft ? Math.floor(q.minSqft) : undefined);
  if (sqft) p.set("squareFootage", sqft);
  if (q.maxRent) p.set("price", `*:${Math.floor(q.maxRent)}`);
  if (q.maxDays) p.set("daysOld", `*:${Math.floor(q.maxDays)}`);
  p.set("limit", String(q.ownerListed ? OWNER_PAGE : PAGE));
  return p;
}

// ---------- who listed it ----------
// RentCast doesn't say whether a listing is the owner's own. We guess from who's named on it:
//   1. No office and no agent named: likely the owner (owners often list with neither).
//   2. An office named "owner", "by owner", "FRBO", "private landlord" and the like: likely the owner.
//   3. Any name or email domain with a company word (LLC, Inc, Realty, Properties, Management,
//      Leasing, Homes, Group, a big brokerage...): a company.
//   4. No office, and the agent's name reads like a person's: likely the owner listing it themselves.
//   5. An office whose name is the agent's own name, or reads like a person's: likely the owner.
//   6. Anything else with an office: a company.
// It's a guess. The app calls it "Likely listed by the owner" and never promises it.

const OWNER_WORDS = /\b(owner|owners|by owner|fsbo|frbo|private (owner|landlord|party)|landlord|self|individual)\b/i;
const COMPANY_WORDS = new RegExp(
  "\\b(" + [
    "llc", "l\\.l\\.c", "inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "lp", "llp", "pllc", "trust",
    "realty", "realtor", "realtors", "real estate", "re", "brokerage", "broker", "brokers", "properties", "property", "prop",
    "management", "mgmt", "managers", "pm", "leasing", "lease", "rentals", "rental", "homes", "housing", "residential", "residences",
    "communities", "apartments", "estates", "group", "partners", "associates", "assoc", "advisors", "agency", "team",
    "investments", "investors", "capital", "holdings", "ventures", "services", "solutions", "enterprises", "assets", "portfolio",
    "keller williams", "kw", "re/max", "remax", "coldwell", "century 21", "c21", "exp", "compass", "redfin", "sotheby", "berkshire",
    "invitation", "progress residential", "american homes", "mynd", "roofstock", "evernest", "pmi", "renters warehouse", "home partners",
  ].join("|") + ")\\b",
  "i",
);
const PERSONAL_MAIL = /@(gmail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|comcast|att|sbcglobal|verizon|proton|protonmail|gmx|mail)\.[a-z.]+$/i;

/** True when a name reads like a company's. */
export const companyName = (name?: string) => !!name && COMPANY_WORDS.test(name.replace(/[.,]/g, (m) => (m === "." ? "" : " ")));
/** True when a name reads like a person's: two to four plain words, no company words. */
export const personName = (name?: string) => !!name && !companyName(name) && !OWNER_WORDS.test(name) && /^[A-Za-z][A-Za-z'’-]*(\s+[A-Za-z][A-Za-z'’.-]*){1,3}$/.test(name.trim());
/** True when an email is at a company's domain with a company word in it (realty, properties...). */
const companyMail = (email?: string) => {
  if (!email || PERSONAL_MAIL.test(email)) return false;
  const domain = email.split("@")[1]?.split(".").slice(0, -1).join(" ") ?? "";
  return /(realty|realtor|propert|manage|mgmt|leasing|rental|homes|housing|residential|group|partners|kw|remax|coldwell|century21|compass|redfin|invitation)/i.test(domain);
};

/** Our guess at whether the owner listed this house themselves, and why. */
export function listedByOwner(f: Pick<RentalFind, "contact" | "office" | "officeEmail">): { owner: boolean; why: string } {
  const agent = f.contact?.kind === "agent" ? f.contact : undefined;
  const office = f.office?.trim();
  if (!office && !agent?.name && !f.contact?.name) return { owner: true, why: "No agent or office on the listing" };
  if (office && OWNER_WORDS.test(office) && !companyName(office)) return { owner: true, why: `Office is "${office}"` };
  if (companyName(office) || companyName(agent?.name) || companyName(f.contact?.name)) return { owner: false, why: `Listed by ${office || agent?.name || f.contact?.name}` };
  if (companyMail(agent?.email) || companyMail(f.officeEmail) || companyMail(f.contact?.email)) return { owner: false, why: "Listed from a company email" };
  if (!office) return personName(agent?.name) ? { owner: true, why: `Listed by ${agent!.name}, with no office` } : { owner: false, why: "Listed by an agent" };
  if (agent?.name && office.toLowerCase() === agent.name.toLowerCase()) return { owner: true, why: `${office} lists it under their own name` };
  if (personName(office)) return { owner: true, why: `Office is a person's name (${office})` };
  return { owner: false, why: `Listed by ${office}` };
}

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Raw) : undefined);

function contactOf(r: Raw): ListingContact | undefined {
  for (const kind of ["agent", "office"] as const) {
    const c = obj(r[kind === "agent" ? "listingAgent" : "listingOffice"]);
    if (c && (str(c.name) || str(c.phone) || str(c.email))) return { kind, name: str(c.name), phone: str(c.phone), email: str(c.email), website: str(c.website) };
  }
  return undefined;
}

/** One RentCast rental listing as CoBunk keeps it. Null if it has no street address. */
export function toFind(r: Raw): RentalFind | null {
  const address = str(r.addressLine1) ?? str(r.formattedAddress)?.split(",")[0];
  const id = str(r.id);
  if (!address || !id) return null;
  const office = obj(r.listingOffice);
  const contact = contactOf(r);
  const f: RentalFind = {
    id,
    address: [address, str(r.addressLine2)].filter(Boolean).join(" "),
    city: str(r.city) ?? "",
    state: str(r.state) ?? "",
    zip: str(r.zipCode),
    bedrooms: num(r.bedrooms),
    bathrooms: num(r.bathrooms),
    sqft: num(r.squareFootage),
    rent: num(r.price),
    propertyType: str(r.propertyType),
    listedOn: str(r.listedDate)?.slice(0, 10),
    daysOnMarket: num(r.daysOnMarket),
    contact,
    office: str(office?.name),
    officePhone: contact?.kind === "agent" ? str(office?.phone) : undefined,
    officeEmail: contact?.kind === "agent" ? str(office?.email) : undefined,
  };
  const by = listedByOwner(f);
  return { ...f, byOwner: by.owner, byWhy: by.why };
}

export function toFinds(body: unknown): RentalFind[] {
  if (!Array.isArray(body)) return [];
  const seen = new Set<string>();
  const out: RentalFind[] = [];
  for (const r of body) {
    const f = obj(r) && toFind(r as Raw);
    if (!f) continue;
    const key = `${f.address}|${f.zip ?? f.city}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

/**
 * Whether a listing fits the search. RentCast filters most of this already; checking again
 * keeps sample results honest and drops anything that slipped through. A detail the listing
 * doesn't have (no square feet, say) doesn't rule it out.
 */
export function fits(f: RentalFind, q: FindQuery): boolean {
  const out = (v: number | undefined, lo?: number, hi?: number) => v !== undefined && ((lo !== undefined && v < lo) || (hi !== undefined && v > hi));
  if (out(f.bedrooms, q.minBeds, q.maxBeds) || out(f.bathrooms, q.minBaths) || out(f.sqft, q.minSqft) || out(f.rent, undefined, q.maxRent) || out(f.daysOnMarket, undefined, q.maxDays)) return false;
  if (f.propertyType && !(typesOf(q) as string[]).includes(f.propertyType)) return false;
  if (q.ownerListed && !f.byOwner) return false;
  return true;
}

/** The listings worth showing for this search. */
export const keepFits = (finds: RentalFind[], q: FindQuery) => finds.filter((f) => fits(f, q)).slice(0, MAX_FINDS);

/** The owner from a RentCast property record (GET /properties?address=...), or null if none is listed. */
export function toOwner(body: unknown): OwnerRecord | null {
  const r = Array.isArray(body) ? obj(body[0]) : obj(body);
  const o = obj(r?.owner);
  const names = Array.isArray(o?.names) ? (o!.names as unknown[]).map(str).filter((x): x is string => !!x) : [];
  if (!r || !names.length) return null;
  const type = o?.type === "Individual" || o?.type === "Organization" ? o.type : undefined;
  const m = obj(o?.mailingAddress);
  const mailing = str(m?.formattedAddress) ?? ([str(m?.addressLine1), str(m?.addressLine2), str(m?.city), [str(m?.state), str(m?.zipCode)].filter(Boolean).join(" ")].filter(Boolean).join(", ") || undefined);
  return { names, type, mailing, occupied: typeof r.ownerOccupied === "boolean" ? r.ownerOccupied : undefined };
}

/** True when a company, trust or other organization owns it: RentCast's owner type, or the name when the type is missing. */
export const companyOwned = (o: Pick<OwnerRecord, "names" | "type">) => (o.type ? o.type === "Organization" : o.names.some((n) => companyName(n)));

/** "Street, City, State, Zip" for an owner lookup. */
export function lookupAddress(h: { address: string; city?: string; state?: string; zip?: string }) {
  return [h.address, h.city, h.state, h.zip].map((x) => x?.trim()).filter(Boolean).join(", ");
}

/** The same address however it's typed, for keeping one owner lookup per house. */
export function addressKey(address: string) {
  return address.toLowerCase().replace(/[.,#]/g, " ").replace(/\b(street)\b/g, "st").replace(/\b(avenue)\b/g, "ave").replace(/\b(drive)\b/g, "dr").replace(/\b(road)\b/g, "rd").replace(/\b(lane)\b/g, "ln").replace(/\b(court)\b/g, "ct").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
}

/** This month's count after one more request, or null at the limit. */
export function nextMonthCount(saved: { month?: string; count?: number } | undefined, month: string, limit = MONTH_LIMIT): number | null {
  const n = saved?.month === month ? saved.count ?? 0 : 0;
  return n >= limit ? null : n + 1;
}
/** Requests used so far this month. */
export const usedThisMonth = (saved: { month?: string; count?: number } | undefined, month: string) => (saved?.month === month ? saved.count ?? 0 : 0);
export const monthKey = (iso: string) => iso.slice(0, 7);

// ---------- sample results ----------
// Sample mode, the emulators and a project with no RENTCAST_API_KEY get these instead. Every
// address, name, phone (555-01xx) and email (.test) is made up, and they're marked as samples
// everywhere they show.

const STREETS = ["Juniper Ln", "Harbor View Dr", "Sycamore St", "Mesa Verde Ave", "Linden Ct", "Orchard Way", "Canyon Crest Dr", "Bluebell Rd", "Foxglove St", "Granite Ave", "Willowbrook Dr", "Quail Run", "Aster Pl", "Cottonwood Dr", "Ridgeline Rd", "Larkspur Ln"];
/** Who listed each sample: owners on their own, and companies. */
const LISTERS: { agent?: string; office?: string; mail?: string; officeMail?: string }[] = [
  {},
  { agent: "Denise Whitaker", mail: "denise.whitaker@mail.test" },
  { office: "For Rent By Owner", agent: "Ray Castillo", mail: "raycastillo@mail.test" },
  { agent: "Sam Ortega", office: "Harbor Property Management", mail: "sam@harborpm.test", officeMail: "leasing@harborpm.test" },
  {},
  { agent: "Priya Nand", office: "Sunbelt Realty Group", mail: "priya@sunbeltrealty.test" },
  { office: "Tom Becker", agent: "Tom Becker", mail: "tbecker@mail.test" },
  { agent: "Leo Brandt", office: "Keystone Homes Leasing LLC", mail: "leo@keystonehomes.test", officeMail: "rent@keystonehomes.test" },
  { agent: "Maya Chen", office: "Mesa Residential", mail: "maya@mesaresidential.test" },
  { agent: "Rosa Jimenez", mail: "rosaj@mail.test" },
  {},
];

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** City and state from "Street, City, State Zip" (sample radius searches). */
function placeOf(q: FindQuery) {
  const parts = (q.address ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const st = parts[2]?.match(/^[A-Za-z]{2}/)?.[0];
  const zip = (q.address ?? "").match(/\b\d{5}\b/)?.[0];
  return { city: q.city?.trim() || parts[1] || "Riverside", state: cleanState(q.state || st || "CA"), zip: q.zip?.trim() || zip };
}

const phone = (r: () => number) => `(555) 01${Math.floor(r() * 10)}-${String(1000 + Math.floor(r() * 8999))}`;

const SAMPLE_PAGE = 14;

/** Made-up listings that fit the search, the same every time for the same area. */
export function sampleFinds(q: FindQuery, today: string): RentalFind[] {
  const place = placeOf(q);
  const r = rng(`${place.city}|${place.state}|${place.zip ?? ""}`.toLowerCase());
  const all: RentalFind[] = [];
  for (let i = 0; i < 60; i++) {
    const bedrooms = 2 + Math.floor(r() * 4);
    const rent = Math.round((1150 + bedrooms * 150 + r() * 800) / 25) * 25;
    const days = 1 + Math.floor(r() * 60);
    const listed = new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
    const who = LISTERS[(i + Math.floor(r() * 2)) % LISTERS.length];
    const contact: ListingContact | undefined = who.agent
      ? { kind: "agent", name: who.agent, phone: phone(r), email: who.mail }
      : undefined;
    const f: RentalFind = {
      id: `sample-${i}-${place.city.toLowerCase().replace(/\W+/g, "-")}`,
      address: `${100 + Math.floor(r() * 9800)} ${STREETS[(i + Math.floor(r() * 3)) % STREETS.length]}`,
      city: place.city,
      state: place.state,
      zip: place.zip,
      bedrooms,
      bathrooms: Math.max(1, Math.min(3, bedrooms - 1 - Math.floor(r() * 2) + (r() < 0.4 ? 0.5 : 0))),
      sqft: 850 + bedrooms * 260 + Math.floor(r() * 400),
      rent,
      propertyType: i % 6 === 5 ? "Townhouse" : i % 9 === 8 ? "Condo" : "Single Family",
      listedOn: listed,
      daysOnMarket: days,
      contact,
      office: who.office,
      officePhone: who.office && contact ? phone(r) : undefined,
      officeEmail: who.officeMail,
    };
    const by = listedByOwner(f);
    all.push({ ...f, byOwner: by.owner, byWhy: by.why });
  }
  // Plenty to pick from, so the course filters still leave a page of houses.
  return keepFits(all, q).slice(0, SAMPLE_PAGE);
}

/** A made-up owner for an address: mostly people, some companies and trusts. */
export function sampleOwner(address: string): OwnerRecord {
  const r = rng(addressKey(address));
  const first = ["Gail", "Robert", "Teresa", "Hector", "Joan", "Marcus", "Alma", "Dwight"][Math.floor(r() * 8)];
  const last = ["Whitfield", "Okafor", "Delgado", "Lindqvist", "Park", "Moreau", "Haddad", "Brennan"][Math.floor(r() * 8)];
  const kind = r();
  const parts = address.split(",").map((x) => x.trim());
  const city = parts[1] || "Riverside";
  const state = (parts[2]?.match(/^[A-Za-z]{2}/)?.[0] ?? "CA").toUpperCase();
  const away = r() < 0.4;
  const mailing = `${200 + Math.floor(r() * 9000)} ${["Hillcrest Rd", "Bayview Ave", "Pinecrest Dr", "Monarch Way"][Math.floor(r() * 4)]}, ${away ? "Henderson, NV 89052" : `${city}, ${state}`}`;
  if (kind < 0.18) return { names: [`${last} Holdings LLC`], type: "Organization", mailing, occupied: false };
  if (kind < 0.3) return { names: [`${last} Family Trust`], type: "Organization", mailing, occupied: false };
  if (kind < 0.55) return { names: [`${first} ${last}`, `${["Ann", "Luis", "Mei", "Paul"][Math.floor(r() * 4)]} ${last}`], type: "Individual", mailing, occupied: false };
  return { names: [`${first} ${last}`], type: "Individual", mailing, occupied: false };
}
