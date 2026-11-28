// Leads › Find leads: the search form, the course preset, "One room pays the rent?", sorting by
// best fit, saved searches and the company's owner lookups. Pure functions with tests.
//
// The course's test for a house: one room's rent covers the house's rent, and ideally the
// utilities too. A room here is what one bedroom brings in (every bed in it), as in deal-math's
// leaseDeal (peoplePerRoom × pricePerPerson).

import type { AppState, FindForm, OwnerLookup, RentSearch } from "./types";
import { addressKey, PROPERTY_TYPES, type FindQuery, type OwnerRecord, type PropertyType, type RentalFind } from "../../functions/src/rentcast";
import { uid } from "./ops";

/** About what utilities and internet cost a month, as in a new deal (ops.ts blankDeal). */
export const UTILITIES = 250;
/** What a room rents for when there's nothing to go on: one person at a new deal's $950 (ops.ts blankDeal). */
export const DEFAULT_ROOM = 950;
/** Within this share of the rent counts as close. */
export const CLOSE_SHARE = 0.85;


export const blankForm = (city = ""): FindForm => ({
  area: "city", city, state: "", zip: "", address: "", radius: "5",
  minBeds: "3", maxBeds: "", minBaths: "", minSqft: "", maxRent: "", maxDays: "30",
  types: ["Single Family"], ownerListed: false, roomPrice: "",
});

/** The course's search: houses only, 3+ bedrooms, 1,100+ sq ft, rent up to $2,000, owner-listed only. Keeps the area. */
export const COURSE_PRESET: Pick<FindForm, "types" | "minBeds" | "maxBeds" | "minBaths" | "minSqft" | "maxRent" | "ownerListed"> = {
  types: ["Single Family"], minBeds: "3", maxBeds: "", minBaths: "", minSqft: "1100", maxRent: "2000", ownerListed: true,
};
export const applyPreset = (f: FindForm): FindForm => ({ ...f, ...COURSE_PRESET, types: [...COURSE_PRESET.types] });
export const isPreset = (f: FindForm) => (Object.keys(COURSE_PRESET) as (keyof typeof COURSE_PRESET)[]).every((k) => JSON.stringify(f[k]) === JSON.stringify(COURSE_PRESET[k]));

const num = (v: string) => (v.trim() && Number.isFinite(Number(v.replace(/[$,\s]/g, ""))) ? Number(v.replace(/[$,\s]/g, "")) : undefined);

/** The form as a RentCast search. Only the fields for the chosen area go along. */
export function formQuery(f: FindForm): FindQuery {
  const q: FindQuery = {
    area: f.area,
    minBeds: num(f.minBeds), maxBeds: num(f.maxBeds), minBaths: num(f.minBaths), minSqft: num(f.minSqft), maxRent: num(f.maxRent), maxDays: num(f.maxDays),
    types: f.types.filter((t): t is PropertyType => (PROPERTY_TYPES as readonly string[]).includes(t)),
    ownerListed: f.ownerListed || undefined,
  };
  if (f.area === "city") Object.assign(q, { city: f.city.trim(), state: f.state.trim(), zip: f.zip.trim() || undefined });
  if (f.area === "zip") q.zip = f.zip.trim();
  if (f.area === "near") Object.assign(q, { address: f.address.trim(), radius: num(f.radius) });
  for (const k of Object.keys(q) as (keyof FindQuery)[]) if (q[k] === undefined) delete q[k];
  return q;
}

/** A short name for a search: "Riverside, CA · 3+ bd · up to $2,000". */
export function searchName(f: FindForm) {
  const where = f.area === "zip" ? `ZIP ${f.zip}` : f.area === "near" ? `${f.radius || "?"} mi of ${f.address.split(",")[0]}` : [f.city, f.state.toUpperCase()].filter(Boolean).join(", ");
  const beds = f.minBeds ? `${f.minBeds}${f.maxBeds ? `-${f.maxBeds}` : "+"} bd` : "";
  const rent = num(f.maxRent) ? `up to $${num(f.maxRent)!.toLocaleString("en-US")}` : "";
  return [where || "Search", beds, f.minSqft ? `${Number(f.minSqft).toLocaleString("en-US")}+ sq ft` : "", rent, f.ownerListed ? "owners" : ""].filter(Boolean).join(" · ");
}

// ---------- One room pays the rent? ----------

export type RoomPrice = { price: number; from: "search" | "houses" | "deals" | "default" };

/**
 * What one room rents for: the number on the search if you typed one; else the average room in
 * your open houses (every bed's price added up); else your deals' numbers (people per room × price
 * per person); else $950.
 */
export function typicalRoom(s: AppState, typed?: string): RoomPrice {
  const t = typed ? num(typed) : undefined;
  if (t && t > 0) return { price: Math.round(t), from: "search" };
  const rooms = s.houses
    .filter((h) => h.status === "open" || h.status === "full")
    .flatMap((h) => h.rooms.map((r) => r.beds.reduce((a, b) => a + (b.price > 0 ? b.price : 0), 0)))
    .filter((x) => x > 0);
  if (rooms.length) return { price: Math.round(rooms.reduce((a, b) => a + b, 0) / rooms.length / 25) * 25, from: "houses" };
  const deals = s.deals.filter((d) => d.status !== "lost" && d.mode === "lease").map((d) => d.lease.peoplePerRoom * d.lease.pricePerPerson).filter((x) => x > 0);
  if (deals.length) return { price: Math.round(deals.reduce((a, b) => a + b, 0) / deals.length / 25) * 25, from: "deals" };
  return { price: DEFAULT_ROOM, from: "default" };
}

export type RoomCheck = { verdict: "pass" | "close" | "fail" | "unknown"; bills: boolean; room: number; rent?: number; gap: number; label: string; tone: string; text: string };

const $ = (n: number) => `$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;

/**
 * The course's test. Pass: one room's rent covers the house's rent (bills: and about $250 of
 * utilities too). Close: one room covers at least 85% of the rent. Fail: less than that.
 */
export function roomPays(rent: number | undefined, room: number): RoomCheck {
  if (!rent || rent <= 0) return { verdict: "unknown", bills: false, room, gap: 0, label: "Rent not listed", tone: "", text: "Ask the rent, then check it against one room." };
  const gap = room - rent;
  const bills = room >= rent + UTILITIES;
  if (gap >= 0) return { verdict: "pass", bills, room, rent, gap, tone: "g", label: bills ? "Pass: rent and bills" : "Pass", text: `One room at ${$(room)} covers ${$(rent)} rent${bills ? ` and about ${$(UTILITIES)} of bills` : gap > 0 ? `, with ${$(gap)} toward bills` : ""}.` };
  if (room >= rent * CLOSE_SHARE) return { verdict: "close", bills: false, room, rent, gap, tone: "y", label: `Close: ${$(gap)} short`, text: `One room at ${$(room)} is ${$(gap)} short of ${$(rent)} rent. Ask for ${$(room)}.` };
  return { verdict: "fail", bills: false, room, rent, gap, tone: "r", label: `Fail: ${$(gap)} short`, text: `One room at ${$(room)} is ${$(gap)} short of ${$(rent)} rent.` };
}

const RANK: Record<RoomCheck["verdict"], number> = { pass: 0, close: 1, unknown: 2, fail: 3 };

/**
 * Best fit first: one room pays the rent (pass, then close), then likely listed by the owner,
 * then more room to spare, then longer on the market (owners get more open the longer it sits).
 */
export function byFit(finds: RentalFind[], room: number): RentalFind[] {
  const ck = new Map(finds.map((f) => [f.id, roomPays(f.rent, room)]));
  return [...finds].sort((a, b) => {
    const x = ck.get(a.id)!, y = ck.get(b.id)!;
    return RANK[x.verdict] - RANK[y.verdict] || Number(!!b.byOwner) - Number(!!a.byOwner) || y.gap - x.gap || (b.daysOnMarket ?? 0) - (a.daysOnMarket ?? 0);
  });
}

// ---------- owner lookups the company already has ----------

const MAX_KEPT = 500;

/** "Street, City, State, Zip" for a find, as the owner lookup wants it. */
export const findAddress = (f: Pick<RentalFind, "address" | "city" | "state" | "zip">) => [f.address, f.city, f.state, f.zip].map((x) => x?.trim()).filter(Boolean).join(", ");

/** The owner lookup already done for this address, if any. */
export function keptOwner(s: AppState, address: string): OwnerLookup | undefined {
  return s.settings.ownerLookups?.[addressKey(address)];
}

/** Keeps an owner lookup for the company (null = no owner on record), so looking again is free. */
export function keepOwner(s: AppState, address: string, owner: OwnerRecord | null, now: string, sample = false): AppState {
  const rec: OwnerLookup = { ...(owner ?? { names: [] }), checkedOn: now.slice(0, 10), sample: sample || undefined };
  const entries = Object.entries({ ...s.settings.ownerLookups, [addressKey(address)]: rec });
  const kept = Object.fromEntries(entries.slice(Math.max(0, entries.length - MAX_KEPT)));
  return { ...s, settings: { ...s.settings, ownerLookups: kept } };
}

/** Back to the shape a lookup returns: null when there was no owner on record. */
export const asOwner = (k: OwnerLookup): OwnerRecord | null => (k.names.length ? { names: k.names, type: k.type, mailing: k.mailing, occupied: k.occupied } : null);

/** The shown houses still without an owner, as many as this month allows. */
export function ownersToLookUp(s: AppState, finds: RentalFind[], left: number): RentalFind[] {
  return finds.filter((f) => !keptOwner(s, findAddress(f))).slice(0, Math.max(0, left));
}

// ---------- saved searches ----------

export function saveRentSearch(s: AppState, form: FindForm, name = searchName(form)): AppState {
  const list = s.settings.rentSearches ?? [];
  const same = list.find((x) => JSON.stringify(x.form) === JSON.stringify(form));
  if (same) return s;
  const r: RentSearch = { id: uid("rs"), name, form: { ...form, types: [...form.types] } };
  return { ...s, settings: { ...s.settings, rentSearches: [...list, r].slice(-12) } };
}
export function removeRentSearch(s: AppState, id: string): AppState {
  return { ...s, settings: { ...s.settings, rentSearches: (s.settings.rentSearches ?? []).filter((x) => x.id !== id) } };
}
