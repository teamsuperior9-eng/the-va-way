// Listing templates per platform: Facebook Marketplace, Facebook groups, Craigslist, Zillow and other sites.
// Listing copy, not messages: each is filled from the house's real data (rooms, prices, move-in dates,
// house rules) and checked with the same fair housing check as every post (draftFlags).
//
// Saved templates live in settings.listingTemplates. Fill rooms › Post on Facebook (fb-posting.ts writePost)
// reads the saved Marketplace and groups templates: a saved one is what its drafts start from.
//
// The wording starts from the book's listing chapter (4.1): the room-fill power words in the headline and
// first two lines (Launch Pack lesson 28), her description lines, and the no-pets lines from Tip 4 (lesson 18).

import type { AppState, House, ID } from "./types";
import { profileOf } from "./company-profile";
import { automationSettings, draftFlags } from "./workflows";
import { uid } from "./ops";

export type ListingPlatform = "marketplace" | "fb_group" | "craigslist" | "zillow";
/** `heads`: first lines to choose from, one per line; each post uses the next one, so no two groups get the same post. */
export type ListingTemplate = { title: string; heads: string; body: string };
/** The templates CoBunk keeps: one per platform, plus the book's coming-soon Marketplace listing (Chapter 4.1). */
export type TemplateKey = ListingPlatform | "coming_soon";

export const PLATFORMS: { key: ListingPlatform; label: string; site: string; post?: string; links: boolean }[] = [
  { key: "marketplace", label: "Facebook Marketplace", site: "Marketplace › Property for rent", links: false },
  { key: "fb_group", label: "Facebook groups", site: "Local housing and rooms-for-rent groups", links: true },
  { key: "craigslist", label: "Craigslist", site: "Housing › Rooms & shares", post: "https://post.craigslist.org/", links: true },
  { key: "zillow", label: "Zillow & other sites", site: "Zillow Rental Manager, Furnished Finder, other room sites", post: "https://www.zillow.com/rental-manager/", links: true },
];
export const PLATFORM_LABEL = Object.fromEntries(PLATFORMS.map((p) => [p.key, p.label])) as Record<ListingPlatform, string>;

/** The fields a template can use. */
export const LISTING_FIELDS: Record<string, string> = {
  room_price: "The lowest open room's price a month (\"$1,100\")",
  rooms_open: "How many rooms are open (\"2 rooms\")",
  move_in_date: "When the first room is ready (\"now\" or a date)",
  city: "The house's city",
  house_area: "The street, without the house number",
  bedrooms: "Bedrooms in the house",
  bathrooms: "Bathrooms in the house",
  house_rules: "The house rules everyone signs",
  contact: "\"Call or text\" your company phone",
  tour_link: "The house's two-minute tour video",
  company: "Your company's name",
};

const NO_PETS = "✅ Move-in Ready\n✅ Fully Furnished\n🚫 No Pets Allowed (Allergy-Safe Home)";

export const DEFAULT_TEMPLATES: Record<TemplateKey, ListingTemplate> = {
  // Chapter 4.1, the listing you post before you have the house. The title is her power-words example
  // (lesson 28); the description is her "Dummy listing description", word for word, disclaimer last.
  coming_soon: {
    title: "Quiet, Private Room – Furnished + All Bills Included",
    heads: "Private, furnished room in {city}: coming soon\nQuiet, private room in {city}: all bills and Wi-Fi included\nFurnished private room in {city}: safe, quiet home",
    body: `Large room available
Room fully furnished
Coming soon
Contact me now
Please no pets
Photos are of a similar property`,
  },
  marketplace: {
    title: "Quiet, Private Room – Furnished + All Bills Included",
    heads: "Private, furnished room in {city}: move-in ready\nQuiet, private room near {house_area}: Wi-Fi included\nFurnished room for rent in {city}: all bills included",
    body: `{room_price} a month · move in {move_in_date}
Large room available
Room fully furnished
All bills included · Wi-Fi included
Shared {bedrooms}-bedroom home near {house_area}
{house_rules}
Contact me now
${NO_PETS}`,
  },
  fb_group: {
    title: "Furnished room for rent · {room_price}/mo · {city}",
    heads: "{rooms_open} open in {city} ({house_area} area)\nRoom for rent in {city}: {room_price} a month, move in {move_in_date}\nNow open: furnished private room near {house_area}, {city}",
    body: `{room_price} a month · move in {move_in_date}
Private, furnished and move-in ready
All bills included · Wi-Fi included
Shared {bedrooms}-bedroom home, {bathrooms} bathrooms
{house_rules}
{contact} to set up a tour.
${NO_PETS}`,
  },
  craigslist: {
    title: "Furnished room, all bills included – {room_price}/mo ({house_area})",
    heads: "Quiet, private room in {city}: furnished and move-in ready\nFurnished private room near {house_area}: all bills included",
    body: `{rooms_open} open · {room_price} a month · move in {move_in_date}
Room fully furnished
All bills included · Wi-Fi included
Shared {bedrooms}-bedroom home, {bathrooms} bathrooms
{house_rules}
Two-minute video tour: {tour_link}
{contact} to set up a tour.
${NO_PETS}`,
  },
  zillow: {
    title: "Private furnished room for rent in {city}",
    heads: "Private, furnished room in a shared {bedrooms}-bedroom home near {house_area}, {city}.",
    body: `{room_price} a month, all bills included: utilities and Wi-Fi.
{rooms_open} open, move in {move_in_date}.
Room fully furnished and move-in ready.
Shared kitchen and living room, {bathrooms} bathrooms, and a house manager.
{house_rules}
Two-minute video tour: {tour_link}
{contact} to set up a tour.
${NO_PETS}`,
  },
};

export const templateOf = (s: AppState, p: TemplateKey): ListingTemplate => s.settings.listingTemplates?.[p] ?? DEFAULT_TEMPLATES[p];
export const savedTemplate = (s: AppState, p: TemplateKey): ListingTemplate | undefined => s.settings.listingTemplates?.[p];

export function saveTemplate(s: AppState, p: TemplateKey, t: ListingTemplate | null): AppState {
  const cur = { ...(s.settings.listingTemplates ?? {}) };
  if (t) cur[p] = { title: t.title.trim(), heads: t.heads.trim(), body: t.body.trim() };
  else delete cur[p];
  return { ...s, settings: { ...s.settings, listingTemplates: cur } };
}

// ---------- the house's facts ----------

export type ListingFacts = { fields: Partial<Record<string, string>>; price?: number };

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export function niceMoveIn(d: string | undefined, today: string): string | undefined {
  if (!d) return undefined;
  if (d <= today) return "now";
  return new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

/** "Birch Ln": the street without the house number. Public listings never show a member's front door. */
export function streetOf(address: string): string {
  const s = address.replace(/^\s*\d+[a-z]?\s+/i, "").replace(/,.*$/, "").trim();
  return s || address;
}

/**
 * The facts a listing is filled from. `beds`: the beds to fill (open now or soon), each with its move-in day.
 * With none given, every bed with a price, ready on the house's opening day.
 */
export function listingFacts(s: AppState, h: House, today: string, beds?: { price: number; moveIn: string }[], tourLink?: string): ListingFacts {
  const p = profileOf(s);
  const opening = s.launches.find((l) => l.houseId === h.id && l.status === "active")?.fields.openDate;
  const list = (beds ?? h.rooms.flatMap((r) => r.beds).filter((b) => b.price > 0).map((b) => ({ price: b.price, moveIn: opening || today })))
    .slice().sort((a, b) => a.price - b.price);
  const rules = s.settings.houseRules.filter((r) => r.on).slice(0, 3).map((r) => r.t.replace(/\.$/, ""));
  const first = list.map((b) => b.moveIn).sort()[0];
  const tour = tourLink ?? (h.plan?.tour?.url || p.tourLink || undefined);
  const fields: Partial<Record<string, string>> = {
    ...(list.length ? { room_price: usd(list[0].price), rooms_open: `${list.length} ${list.length === 1 ? "room" : "rooms"}` } : {}),
    ...(first ? { move_in_date: niceMoveIn(first, today) } : {}),
    city: h.city || p.city || undefined,
    house_area: streetOf(h.address),
    bedrooms: h.bedrooms ? String(h.bedrooms) : undefined,
    bathrooms: h.bathrooms ? String(h.bathrooms) : undefined,
    house_rules: rules.length ? `House rules everyone signs: ${rules.join(", ").toLowerCase()}.` : "Every member signs the same house rules.",
    contact: p.phone ? `Call or text ${p.phone}` : "Send me a message",
    tour_link: tour,
    company: p.displayName || s.org.name,
  };
  return { fields, ...(list.length ? { price: list[0].price } : {}) };
}

// ---------- filling a template ----------

const FIELD = /\{([a-z_]+)\}/g;

/** Fields the template uses that have no value for this house. */
export function missingFields(t: ListingTemplate, f: ListingFacts): string[] {
  const all = `${t.title}\n${t.heads}\n${t.body}`;
  return [...new Set([...all.matchAll(FIELD)].map((m) => m[1]).filter((k) => k in LISTING_FIELDS && !f.fields[k]))];
}

/** Fields the template uses that CoBunk doesn't know. */
export const unknownFields = (t: ListingTemplate) => [...new Set([...`${t.title}\n${t.heads}\n${t.body}`.matchAll(FIELD)].map((m) => m[1]).filter((k) => !(k in LISTING_FIELDS)))];

const fillLine = (line: string, f: ListingFacts) => line.replace(FIELD, (all, k: string) => f.fields[k] ?? all);
const hasHole = (line: string) => [...line.matchAll(FIELD)].some((m) => m[1] in LISTING_FIELDS);

/**
 * The template filled in. A line with a field this house has no value for is left out (no tour video yet:
 * no tour line); in the title the empty field and its separator go. `variant` picks the first line.
 */
export function fillListing(t: ListingTemplate, f: ListingFacts, variant = 0): { title: string; text: string } {
  const heads = t.heads.split("\n").map((x) => x.trim()).filter(Boolean).map((x) => fillLine(x, f)).filter((x) => !hasHole(x));
  const head = heads.length ? heads[Math.abs(variant) % heads.length] : "";
  const body = t.body.split("\n").map((x) => fillLine(x.trimEnd(), f)).filter((x) => !hasHole(x));
  const title = fillLine(t.title, f)
    .replace(/\s*[·\-–(]?\s*\{[a-z_]+\}[^\s·–]*/g, "")
    .replace(/\s*[·\-–]\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return { title, text: [head, ...body].filter((x, i) => i > 0 || x).join("\n").trim() };
}

export type ListingDraft = { platform: ListingPlatform; title: string; text: string; price?: number; houseId: ID; missing: string[] };

/** A listing for this house on this platform, from the saved (or the starting) template. */
export function listingFor(s: AppState, h: House, p: ListingPlatform, today: string, beds?: { price: number; moveIn: string }[], variant = 0): ListingDraft {
  const t = templateOf(s, p);
  const f = listingFacts(s, h, today, beds);
  const { title, text } = fillListing(t, f, variant);
  return { platform: p, title, text, ...(f.price ? { price: f.price } : {}), houseId: h.id, missing: missingFields(t, f) };
}

export type ListingFlag = { text: string; why: string; fix: string };

/** The fair housing and claims check every post gets, plus what the platform takes. */
export function listingFlags(s: AppState, d: Pick<ListingDraft, "title" | "text">, p: ListingPlatform): ListingFlag[] {
  const out: ListingFlag[] = draftFlags(`${d.title}\n${d.text}`, automationSettings(s));
  if (!d.text.trim()) out.push({ text: "Empty", why: "There's nothing to post yet.", fix: "Write the listing." });
  const link = /\bhttps?:\/\/\S+|\bwww\.\S+/i.exec(d.text);
  if (p === "marketplace" && link) out.push({ text: link[0], why: "Marketplace takes down listings that send people to other sites.", fix: "Take the link out." });
  if (p === "marketplace" && d.title.length > 100) out.push({ text: "Long title", why: "Marketplace titles stop at 100 characters.", fix: "Make the title shorter." });
  if (p === "craigslist" && d.title.length > 70) out.push({ text: "Long title", why: "Craigslist titles stop at 70 characters.", fix: "Make the title shorter." });
  return out;
}

// ---------- the book's Marketplace form (Chapter 4.1) ----------
//
// Field by field, as the book lists them: For rent · Rental type: House · Private room in a shared property: on ·
// How many people live here · Price per month (never under $1,000) · Furnished: yes · Rental address: the nearest
// post office or Kroger, never the house · Keep rental address private: on. The fixed ones are the book's; the
// address for each city, and the coming-soon listing's price and people, are the company's.

export type PublicAddress = { id: ID; city: string; address: string };
export type MarketplaceForm = {
  /** The address Marketplace shows for each city: the nearest post office or Kroger. */
  addresses: PublicAddress[];
  /** The coming-soon listing's price a month. */
  soonPrice?: number;
  /** "How many people live here" on the coming-soon listing. */
  soonPeople?: number;
};
export const SOON_PRICE = 1100;
export const MIN_PRICE = 1000;
export const BOOK_FORM = { saleOrRent: "For rent", rentalType: "House", privateRoom: true, furnished: true, addressPrivate: true } as const;

export const formOf = (s: AppState): MarketplaceForm => s.settings.marketplaceForm ?? { addresses: [] };
const putForm = (s: AppState, f: MarketplaceForm): AppState => ({ ...s, settings: { ...s.settings, marketplaceForm: f } });

/** The coming-soon price: $1,100 unless you set another, and never under $1,000. */
export const soonPriceOf = (s: AppState) => Math.max(MIN_PRICE, Math.round(formOf(s).soonPrice ?? SOON_PRICE));
export const soonPeopleOf = (s: AppState) => Math.min(20, Math.max(1, Math.round(formOf(s).soonPeople ?? 1)));

export function setSoon(s: AppState, patch: { price?: number; people?: number }): AppState {
  const f = formOf(s);
  return putForm(s, {
    ...f,
    ...(patch.price !== undefined ? { soonPrice: Math.max(MIN_PRICE, Math.round(patch.price) || SOON_PRICE) } : {}),
    ...(patch.people !== undefined ? { soonPeople: Math.min(20, Math.max(1, Math.round(patch.people) || 1)) } : {}),
  });
}

export function publicAddressProblem(a: { city: string; address: string }): string | null {
  if (!a.city.trim()) return "Add the city this address is for.";
  if (a.address.trim().length < 6) return "Add the address of the nearest post office or Kroger.";
  return null;
}
/** Saves the address for a city (one per city: a new one replaces the old). */
export function addPublicAddress(s: AppState, a: { city: string; address: string }): AppState {
  const f = formOf(s);
  const city = a.city.trim().slice(0, 80);
  const rest = f.addresses.filter((x) => x.city.trim().toLowerCase() !== city.toLowerCase());
  return putForm(s, { ...f, addresses: [...rest, { id: uid("pad"), city, address: a.address.trim().slice(0, 200) }] });
}
export const removePublicAddress = (s: AppState, id: ID): AppState => putForm(s, { ...formOf(s), addresses: formOf(s).addresses.filter((x) => x.id !== id) });

/** The address to put on a listing in this city: that city's, or the first one saved. */
export function publicAddressFor(s: AppState, city?: string): string | undefined {
  const all = formOf(s).addresses;
  const c = (city ?? "").trim().toLowerCase();
  return (all.find((x) => x.city.trim().toLowerCase() === c) ?? all[0])?.address;
}

/** "How many people live here": the members living in the house now (at least 1). */
export const peopleLivingIn = (h: House) => Math.max(1, h.rooms.flatMap((r) => r.beds).filter((b) => !!b.memberId).length);

/** The city a coming-soon listing is for: your company's, or the first city you set an address for. */
export const soonCity = (s: AppState) => profileOf(s).city || formOf(s).addresses[0]?.city || undefined;

/** What the helper puts in Facebook's form besides the title, description and price. */
export type MarketplaceFields = { rentalType: "House"; privateRoom: true; furnished: true; addressPrivate: true; people: number; address?: string; bedrooms?: number };
export function marketplaceFields(s: AppState, houseId?: ID): MarketplaceFields {
  const h = houseId ? s.houses.find((x) => x.id === houseId) : undefined;
  const address = publicAddressFor(s, h ? h.city : soonCity(s));
  return {
    rentalType: BOOK_FORM.rentalType, privateRoom: true, furnished: true, addressPrivate: true,
    people: h ? peopleLivingIn(h) : soonPeopleOf(s),
    ...(address ? { address } : {}),
    ...(h?.bedrooms ? { bedrooms: h.bedrooms } : {}),
  };
}

/** The coming-soon Marketplace listing, from the saved (or the book's) template. */
export function comingSoonListing(s: AppState, variant = 0): { title: string; text: string; price: number; missing: string[] } {
  const p = profileOf(s);
  const t = templateOf(s, "coming_soon");
  const price = soonPriceOf(s);
  const f: ListingFacts = {
    fields: {
      city: soonCity(s),
      room_price: usd(price),
      contact: p.phone ? `Call or text ${p.phone}` : "Send me a message",
      company: p.displayName || s.org.name,
    },
    price,
  };
  return { ...fillListing(t, f, variant), price, missing: missingFields(t, f) };
}
