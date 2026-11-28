// RentCast: houses listed for rent, and who owns a house. Pure functions with tests, used by the
// findRentals and lookupOwner functions (index.ts) and by the app (sample results, the same shapes).
// API reference: https://developers.rentcast.io (GET /listings/rental/long-term, GET /properties).

export const RENTCAST_BASE = "https://api.rentcast.io/v1";
/** RentCast requests one company may use in a month (each search or owner lookup is one). */
export const MONTH_LIMIT = 40;
/** Listings asked for per search. A search costs one request whatever the size. */
export const PAGE = 100;

export const PROPERTY_TYPES = ["Single Family", "Townhouse", "Multi-Family", "Condo", "Manufactured"] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export type FindQuery = {
  city: string;
  /** Two letters, e.g. "CA". */
  state: string;
  zip?: string;
  minBeds?: number;
  maxRent?: number;
  /** Listed in the last N days. */
  maxDays?: number;
  types?: PropertyType[];
};

export type ListingContact = { kind: "agent" | "office"; name?: string; phone?: string; email?: string };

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
};

/** The owner of a house, from public records. */
export type OwnerRecord = { names: string[]; type?: "Individual" | "Organization"; mailing?: string; occupied?: boolean };

export const cleanState = (s: string) => s.trim().toUpperCase().slice(0, 2);

/** Why this search can't run, or null if it can. */
export function findProblem(q: FindQuery): string | null {
  if (!q.city?.trim()) return "Add a city.";
  if (!/^[A-Za-z]{2}$/.test(q.state?.trim() ?? "")) return "Add the state as two letters, like CA.";
  if (q.zip && !/^\d{5}$/.test(q.zip.trim())) return "A ZIP code is 5 digits.";
  if (q.minBeds !== undefined && (q.minBeds < 0 || q.minBeds > 12)) return "Bedrooms should be between 0 and 12.";
  if (q.maxRent !== undefined && (q.maxRent < 0 || q.maxRent > 50000)) return "Check the most rent.";
  if (q.maxDays !== undefined && (q.maxDays < 1 || q.maxDays > 365)) return "Days listed should be between 1 and 365.";
  return null;
}

/** The query string for GET /listings/rental/long-term. */
export function listingParams(q: FindQuery): URLSearchParams {
  const p = new URLSearchParams();
  // City and state are case-sensitive in RentCast: "Riverside", "CA".
  p.set("city", q.city.trim().replace(/\s+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));
  p.set("state", cleanState(q.state));
  if (q.zip?.trim()) p.set("zipCode", q.zip.trim());
  p.set("status", "Active");
  if (q.minBeds) p.set("bedrooms", `${Math.floor(q.minBeds)}:*`);
  if (q.maxRent) p.set("price", `*:${Math.floor(q.maxRent)}`);
  if (q.maxDays) p.set("daysOld", `*:${Math.floor(q.maxDays)}`);
  const types = q.types?.length ? q.types.filter((t) => (PROPERTY_TYPES as readonly string[]).includes(t)) : [];
  if (types.length) p.set("propertyType", types.join("|"));
  p.set("limit", String(PAGE));
  return p;
}

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Raw) : undefined);

function contactOf(r: Raw): ListingContact | undefined {
  for (const kind of ["agent", "office"] as const) {
    const c = obj(r[kind === "agent" ? "listingAgent" : "listingOffice"]);
    if (c && (str(c.name) || str(c.phone) || str(c.email))) return { kind, name: str(c.name), phone: str(c.phone), email: str(c.email) };
  }
  return undefined;
}

/** One RentCast rental listing as CoBunk keeps it. Null if it has no street address. */
export function toFind(r: Raw): RentalFind | null {
  const address = str(r.addressLine1) ?? str(r.formattedAddress)?.split(",")[0];
  const id = str(r.id);
  if (!address || !id) return null;
  return {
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
    contact: contactOf(r),
    office: str(obj(r.listingOffice)?.name),
  };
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

/** The owner from a RentCast property record (GET /properties?address=...), or null if none is listed. */
export function toOwner(body: unknown): OwnerRecord | null {
  const r = Array.isArray(body) ? obj(body[0]) : obj(body);
  const o = obj(r?.owner);
  const names = Array.isArray(o?.names) ? (o!.names as unknown[]).map(str).filter((x): x is string => !!x) : [];
  if (!r || !names.length) return null;
  const type = o?.type === "Individual" || o?.type === "Organization" ? o.type : undefined;
  return { names, type, mailing: str(obj(o?.mailingAddress)?.formattedAddress), occupied: typeof r.ownerOccupied === "boolean" ? r.ownerOccupied : undefined };
}

/** "Street, City, State, Zip" for an owner lookup. */
export function lookupAddress(h: { address: string; city?: string; state?: string; zip?: string }) {
  return [h.address, h.city, h.state, h.zip].map((x) => x?.trim()).filter(Boolean).join(", ");
}

/** This month's count after one more request, or null at the limit. */
export function nextMonthCount(saved: { month?: string; count?: number } | undefined, month: string, limit = MONTH_LIMIT): number | null {
  const n = saved?.month === month ? saved.count ?? 0 : 0;
  return n >= limit ? null : n + 1;
}
export const monthKey = (iso: string) => iso.slice(0, 7);

// ---------- sample results ----------
// Sample mode, the emulators and a project with no RENTCAST_API_KEY get these instead. Every
// address and name is made up, and they're marked as samples everywhere they show.

const STREETS = ["Juniper Ln", "Harbor View Dr", "Sycamore St", "Mesa Verde Ave", "Linden Ct", "Orchard Way", "Canyon Crest Dr", "Bluebell Rd", "Foxglove St", "Granite Ave", "Willowbrook Dr", "Quail Run"];
const AGENTS = ["Sam Ortega", "Priya Nand", "Leo Brandt", "Maya Chen"];

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** Made-up listings that fit the search, the same every time for the same search. */
export function sampleFinds(q: FindQuery, today: string): RentalFind[] {
  const r = rng(`${q.city}|${q.state}|${q.zip ?? ""}`.toLowerCase());
  const city = q.city.trim() || "Riverside";
  const state = cleanState(q.state || "CA");
  const out: RentalFind[] = [];
  for (let i = 0; i < 12; i++) {
    const bedrooms = 2 + Math.floor(r() * 4);
    const rent = Math.round((1300 + bedrooms * 350 + r() * 900) / 25) * 25;
    const days = 1 + Math.floor(r() * 60);
    const listed = new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
    const byOwner = r() < 0.45;
    const agent = AGENTS[Math.floor(r() * AGENTS.length)];
    const f: RentalFind = {
      id: `sample-${i}-${city.toLowerCase().replace(/\W+/g, "-")}`,
      address: `${100 + Math.floor(r() * 9800)} ${STREETS[(i + Math.floor(r() * 3)) % STREETS.length]}`,
      city,
      state,
      zip: q.zip,
      bedrooms,
      bathrooms: Math.max(1, bedrooms - 1 - Math.floor(r() * 2) + (r() < 0.5 ? 0.5 : 0)),
      sqft: 900 + bedrooms * 380 + Math.floor(r() * 300),
      rent,
      propertyType: i % 5 === 4 ? "Townhouse" : "Single Family",
      listedOn: listed,
      daysOnMarket: days,
      contact: byOwner ? undefined : { kind: "agent", name: agent, phone: `(555) 01${Math.floor(r() * 10)}-${String(1000 + Math.floor(r() * 8999))}`, email: `${agent.split(" ")[0].toLowerCase()}@example-realty.com` },
      office: byOwner ? undefined : "Example Realty",
    };
    if ((q.minBeds && bedrooms < q.minBeds) || (q.maxRent && rent > q.maxRent) || (q.maxDays && days > q.maxDays)) continue;
    if (q.types?.length && !q.types.includes(f.propertyType as PropertyType)) continue;
    out.push(f);
  }
  return out;
}

export function sampleOwner(address: string): OwnerRecord {
  const r = rng(address.toLowerCase());
  const first = ["Gail", "Robert", "Teresa", "Hector", "Joan", "Marcus"][Math.floor(r() * 6)];
  const last = ["Whitfield", "Okafor", "Delgado", "Lindqvist", "Park", "Moreau"][Math.floor(r() * 6)];
  const org = r() < 0.25;
  return {
    names: [org ? `${last} Family Trust` : `${first} ${last}`],
    type: org ? "Organization" : "Individual",
    mailing: `${200 + Math.floor(r() * 9000)} Example Ave, Sample City, CA 90000`,
    occupied: false,
  };
}
