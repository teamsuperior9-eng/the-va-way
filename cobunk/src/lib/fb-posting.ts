// Posting on Facebook: the company's own Page, its Facebook groups and Marketplace room listings.
// Pure functions: what to post today, the drafts, the checks, the pace, and the records of what went up.
//
// The safety model (the same as the finder's): nothing goes up without a person's click.
//   Page         CoBunk posts through Meta's Graph API with the Page's own token, kept by a Cloud Function,
//                only when someone presses Post on the Page.
//   Groups       the CoBunk helper (the browser extension) opens the group in its own window and fills in the
//                post box. The person presses Post on Facebook.
//   Marketplace  the helper opens "Property for rent" and fills it in. The person presses Publish.
// The helper works slowly: one at a time, a gap between them, a daily cap, never in quiet hours, and it
// stops everything on any Facebook warning until someone presses Resume.
//
// Everything lives in settings.fbPosting (owners and VAs can change settings).

import type { AppState, Bed, House, ID, ISO } from "./types";
import { addDays, dayString, uid } from "./ops";
import { automationSettings, draftFlags } from "./workflows";
import { profileOf } from "./company-profile";
import { MIN_PRICE, comingSoonListing, fillListing, listingFacts, savedTemplate, soonCity } from "./listing-templates";

export type FbWhere = "page" | "group" | "marketplace";
export type FbPostKind = "rooms_open" | "house_opening" | "waitlist" | "coming_soon";

export type FbGroup = {
  id: ID;
  name: string;
  /** https://www.facebook.com/groups/… */
  url: string;
  area?: string;
  /** The group's own posting rules, as the admins wrote them. */
  rules?: string;
  /** Days to wait between posts in this group (most housing groups allow one post a week). */
  everyDays: number;
  /** The group allows photos. */
  photos: boolean;
  /** The group allows links in posts. */
  links: boolean;
  on: boolean;
  addedAt: ISO;
};

/**
 * One post that went up (or a listing that's live).
 *   posted   up on Facebook (a Marketplace listing: live)
 *   pending  the group holds posts for an admin to approve
 *   filled   a Marketplace listing the bed filled for, marked on Facebook
 *   removed  taken down
 */
export type FbPublishStatus = "posted" | "pending" | "filled" | "removed";
export type FbPublish = {
  id: ID;
  where: FbWhere;
  groupId?: ID;
  kind: FbPostKind;
  houseId?: ID;
  /** The beds a room post or listing is for: it's filled when none of them is open any more. */
  bedIds?: ID[];
  title?: string;
  text: string;
  price?: number;
  photos?: number;
  status: FbPublishStatus;
  postedAt: ISO;
  /** The post's or listing's link on Facebook, when known. */
  url?: string;
  renewedAt?: ISO;
  endedAt?: ISO;
  by?: string;
  /** Sample mode: recorded, but nothing went to Facebook. */
  simulated?: true;
};

export type FbCaps = {
  /** Group posts in one day. */
  groupsPerDay: number;
  /** New Marketplace listings in one day. */
  listingsPerDay: number;
  /** Minutes between two fills by the helper. */
  gapMinutes: number;
  /** Days before a Marketplace listing is due a renew. */
  renewDays: number;
  /** Days between posts on the Page. */
  pageEveryDays: number;
};

export type FbPosting = {
  groups: FbGroup[];
  log: FbPublish[];
  /** The helper saw a Facebook warning (or someone pressed Stop): nothing is filled in until Resume. */
  halted?: { at: ISO; reason: string };
  /** When the helper last filled something in (the gap counts from here). */
  lastFillAt?: ISO;
  caps?: Partial<FbCaps>;
};

export const DEFAULT_CAPS: FbCaps = { groupsPerDay: 5, listingsPerDay: 3, gapMinutes: 10, renewDays: 7, pageEveryDays: 3 };
export const CAP_LIMITS: Record<keyof FbCaps, [number, number]> = { groupsPerDay: [1, 10], listingsPerDay: [1, 5], gapMinutes: [3, 120], renewDays: [1, 30], pageEveryDays: [1, 30] };
export const GROUP_DAYS_DEFAULT = 7;
export const TITLE_MAX = 100;
export const TEXT_MAX = 2000;

export const KIND_LABEL: Record<FbPostKind, string> = { rooms_open: "Rooms open", house_opening: "New house opening", waitlist: "Waitlist open", coming_soon: "Coming soon" };
export const WHERE_LABEL: Record<FbWhere, string> = { page: "Your Page", group: "Group", marketplace: "Marketplace" };

export const emptyPosting = (): FbPosting => ({ groups: [], log: [] });
export const postingOf = (s: AppState): FbPosting => s.settings.fbPosting ?? emptyPosting();
export function capsOf(p: FbPosting): FbCaps {
  const out = { ...DEFAULT_CAPS };
  for (const k of Object.keys(DEFAULT_CAPS) as (keyof FbCaps)[]) {
    const v = p.caps?.[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.min(CAP_LIMITS[k][1], Math.max(CAP_LIMITS[k][0], Math.round(v)));
  }
  return out;
}

// ---------- the company's real data ----------

/** An open bed's move-in day: today when it's open, its ready day when it's turning over. */
function bedMoveIn(b: Bed, today: string): string | null {
  if (b.status === "open" && !b.matchedId && !b.memberId) return today;
  if (b.status === "turnover" && !b.matchedId && b.readyOn) return b.readyOn < today ? today : b.readyOn;
  return null;
}

/** "Birch Ln": the street without the house number. Public posts never show a member's front door. */
export function streetArea(address: string): string {
  const s = address.replace(/^\s*\d+[a-z]?\s+/i, "").replace(/,.*$/, "").trim();
  return s || address;
}

export type RoomFacts = {
  houseId: ID;
  area: string;
  city: string;
  /** Beds open now or within two weeks, cheapest first. */
  beds: { id: ID; price: number; moveIn: string }[];
  price: number;
  moveIn: string;
  bedrooms: number;
  bathrooms?: number;
};

/** Each house with beds to fill now or within two weeks. */
export function openRooms(s: AppState, today: string): RoomFacts[] {
  const soon = addDays(today, 14);
  const out: RoomFacts[] = [];
  for (const h of s.houses) {
    if (h.status !== "open" && h.status !== "full") continue;
    if ((h.channel ?? "direct") === "padsplit") continue;
    const beds = h.rooms.flatMap((r) => r.beds)
      .map((b) => ({ id: b.id, price: b.price, moveIn: bedMoveIn(b, today) }))
      .filter((b): b is { id: ID; price: number; moveIn: string } => !!b.moveIn && b.moveIn <= soon && b.price > 0)
      .sort((a, b) => a.price - b.price || a.moveIn.localeCompare(b.moveIn));
    if (!beds.length) continue;
    out.push({ houseId: h.id, area: streetArea(h.address), city: h.city, beds, price: beds[0].price, moveIn: beds.map((b) => b.moveIn).sort()[0], bedrooms: h.bedrooms, bathrooms: h.bathrooms });
  }
  return out.sort((a, b) => b.beds.length - a.beds.length || a.price - b.price);
}

export type Topic = { kind: FbPostKind; houseId?: ID; label: string };

/**
 * What there is to post about today: open rooms first, then houses about to open, then the waitlist. Before
 * any house is open or opening: the book's coming-soon listing (Chapter 4.1), to build the waitlist while
 * you talk to landlords.
 */
export function topics(s: AppState, today: string): Topic[] {
  const out: Topic[] = openRooms(s, today).map((r) => ({ kind: "rooms_open" as const, houseId: r.houseId, label: `${r.beds.length} ${r.beds.length === 1 ? "room" : "rooms"} open · ${r.area}` }));
  for (const h of s.houses.filter((x) => x.status === "launching")) out.push({ kind: "house_opening", houseId: h.id, label: `Opening soon · ${streetArea(h.address)}` });
  if (s.houses.some((h) => h.status === "open" || h.status === "full")) out.push({ kind: "waitlist", label: "Waitlist open" });
  if (!out.length) out.push({ kind: "coming_soon", label: "Coming soon · build your waitlist" });
  return out;
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
function niceDay(d: string, today: string): string {
  if (d <= today) return "now";
  const dt = new Date(`${d}T12:00:00`);
  return dt.toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

function openDateOf(s: AppState, h: House): string | undefined {
  const l = s.launches.find((x) => x.houseId === h.id && x.status === "active");
  return l?.fields.openDate || undefined;
}

// ---------- the drafts ----------

export type Draft = { title?: string; text: string; price?: number; bedIds?: ID[]; houseId?: ID };

/**
 * CoBunk's own writer, from the company's real data: used in sample mode, and whenever the AI isn't
 * available. `variant` changes the wording, so two groups never get the exact same post (Facebook
 * treats the same text in many groups as spam).
 */
export function writePost(s: AppState, t: Pick<Topic, "kind" | "houseId">, where: FbWhere, today: string, variant = 0): Draft {
  const p = profileOf(s);
  const contact = p.phone ? `Call or text ${p.phone}` : "Send me a message";
  const contactLine = where === "page" ? `${contact}${p.website ? ` or visit ${p.website}` : ""}.` : `${contact} to set up a tour.`;
  const included = "Utilities, Wi-Fi and laundry included.";
  const rules = s.settings.houseRules.filter((r) => r.on).slice(0, 3).map((r) => r.t.replace(/\.$/, ""));
  const ruleLine = rules.length ? `House rules everyone signs: ${rules.join(", ").toLowerCase()}.` : "Every member signs the same house rules.";
  const v = Math.abs(variant) % 3;

  if (t.kind === "coming_soon") {
    // Marketplace: the book's coming-soon listing. Groups and the Page: her Way 1 waitlist ad (lesson 48),
    // word for word with your city.
    if (where === "marketplace") { const l = comingSoonListing(s, variant); return { title: l.title.slice(0, TITLE_MAX), text: l.text, price: l.price }; }
    const city = soonCity(s) ?? "[City]";
    return { text: `Affordable furnished rooms available soon in ${city}. Utilities + WiFi included. Safe, quiet home. Reply here or DM me to join the waitlist for early access.` };
  }

  if (t.kind === "rooms_open") {
    const r = openRooms(s, today).find((x) => x.houseId === t.houseId) ?? openRooms(s, today)[0];
    if (!r) return writePost(s, { kind: "waitlist" }, where, today, variant);
    // A saved listing template (Plan & fund › Listings) is what Marketplace and group drafts start from.
    const saved = where === "page" ? undefined : savedTemplate(s, where === "group" ? "fb_group" : "marketplace");
    const sh = saved ? s.houses.find((x) => x.id === r.houseId) : undefined;
    if (saved && sh) {
      const f = fillListing(saved, listingFacts(s, sh, today, r.beds), variant);
      return { title: f.title.slice(0, TITLE_MAX), text: f.text, price: r.price, bedIds: r.beds.map((b) => b.id), houseId: r.houseId };
    }
    const n = r.beds.length;
    const rooms = `${n} furnished private ${n === 1 ? "room" : "rooms"}`;
    const when = niceDay(r.moveIn, today);
    const head = [
      `${rooms} open in ${r.city} (${r.area} area)`,
      `Room for rent in ${r.city}: ${usd(r.price)} a month, move in ${when}`,
      `Now open: ${rooms} near ${r.area}, ${r.city}`,
    ][v];
    const body = [
      v === 1 ? `${n} ${n === 1 ? "room" : "rooms"} open${n > 1 && r.beds[n - 1].price !== r.price ? `, up to ${usd(r.beds[n - 1].price)} a month` : ""}` : `${usd(r.price)} a month${n > 1 && r.beds[n - 1].price !== r.price ? ` and up` : ""} · move in ${when}`,
      `Shared ${r.bedrooms}-bedroom home${r.bathrooms ? `, ${r.bathrooms} bathrooms` : ""}. ${included} Shared kitchen and living room, and a house manager.`,
      ruleLine,
      contactLine,
    ];
    const title = `Furnished room for rent · ${usd(r.price)}/mo · ${r.city}`.slice(0, TITLE_MAX);
    return { title, text: [head, ...body].join("\n"), price: r.price, bedIds: r.beds.map((b) => b.id), houseId: r.houseId };
  }

  if (t.kind === "house_opening") {
    const h = s.houses.find((x) => x.id === t.houseId) ?? s.houses.find((x) => x.status === "launching");
    if (!h) return writePost(s, { kind: "waitlist" }, where, today, variant);
    const open = openDateOf(s, h);
    const price = Math.min(...h.rooms.flatMap((r) => r.beds).map((b) => b.price).filter((x) => x > 0));
    const head = [
      `New shared home opening in ${h.city} (${streetArea(h.address)} area)`,
      `Opening ${open ? niceDay(open, today) : "soon"}: furnished rooms in ${h.city}`,
      `A new home is opening near ${streetArea(h.address)}, ${h.city}`,
    ][v];
    const body = [
      `${h.bedrooms} furnished private rooms${Number.isFinite(price) ? `, from ${usd(price)} a month` : ""}${open ? ` · opens ${niceDay(open, today)}` : ""}.`,
      `${included} Shared kitchen and living room, and a house manager.`,
      ruleLine,
      `${contact} to get a tour before it opens.`,
    ];
    const title = `Furnished rooms opening${Number.isFinite(price) ? ` · from ${usd(price)}/mo` : ""} · ${h.city}`.slice(0, TITLE_MAX);
    return { title, text: [head, ...body].join("\n"), price: Number.isFinite(price) ? price : undefined, houseId: h.id };
  }

  const city = p.city || s.houses.find((h) => h.status === "open" || h.status === "full")?.city || "";
  const head = [
    `Our waitlist is open${city ? ` in ${city}` : ""}`,
    `Looking for a furnished room${city ? ` in ${city}` : ""}? Join the waitlist`,
    `Rooms fill fast here: get on the waitlist${city ? ` for ${city}` : ""}`,
  ][v];
  const body = [
    "Furnished private rooms in clean shared homes, with a house manager.",
    included,
    ruleLine,
    `When a room opens, the waitlist hears first. ${contactLine}`,
  ];
  return { title: `Furnished rooms · waitlist open${city ? ` · ${city}` : ""}`.slice(0, TITLE_MAX), text: [head, ...body].join("\n") };
}

// ---------- the checks ----------

export type PostFlag = { text: string; why: string; fix: string };

/**
 * The fair housing wording check and CoBunk's claims check (draftFlags), plus what this place allows.
 * Nothing can be posted or filled in while a flag is left.
 */
export function postFlags(s: AppState, d: Pick<Draft, "text" | "title" | "price">, where: FbWhere, group?: FbGroup, kind?: FbPostKind): PostFlag[] {
  const text = `${d.title ? `${d.title}\n` : ""}${d.text}`;
  const out: PostFlag[] = draftFlags(text, automationSettings(s));
  if (!d.text.trim()) out.push({ text: "Empty", why: "There's nothing to post yet.", fix: "Write the post." });
  if (d.text.length > TEXT_MAX) out.push({ text: `${d.text.length} characters`, why: `Keep it under ${TEXT_MAX} characters.`, fix: "Make it shorter." });
  if (where === "marketplace" && !(d.title ?? "").trim()) out.push({ text: "No title", why: "Marketplace needs a title.", fix: "Add a short title." });
  if ((d.title ?? "").length > TITLE_MAX) out.push({ text: "Long title", why: `Marketplace titles stop at ${TITLE_MAX} characters.`, fix: "Make the title shorter." });
  const link = /\bhttps?:\/\/\S+|\bwww\.\S+/i.exec(d.text);
  if (where === "group" && group && !group.links && link) out.push({ text: link[0], why: `${group.name} doesn't allow links in posts.`, fix: "Take the link out. People can message you instead." });
  if (where === "marketplace" && link) out.push({ text: link[0], why: "Marketplace takes down listings that send people to other sites.", fix: "Take the link out." });
  if (where === "marketplace" && kind === "coming_soon" && d.price !== undefined && d.price < MIN_PRICE) out.push({ text: `$${d.price} a month`, why: "The book: never put a coming-soon listing under $1,000.", fix: "Set the price under Marketplace form ($1,100 in the book)." });
  return out;
}

// ---------- the pace ----------

/** Minutes since midnight for "21:00". */
const minutesOf = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Inside the company's quiet hours (Settings › Alerts), in this computer's time. */
export function inQuietHours(s: AppState, now: Date): boolean {
  const from = minutesOf(s.settings.quietFrom);
  const to = minutesOf(s.settings.quietTo);
  if (from === null || to === null || from === to) return false;
  const m = now.getHours() * 60 + now.getMinutes();
  return from < to ? m >= from && m < to : m >= from || m < to;
}

const localDay = (iso: string) => dayString(new Date(iso));

export function postedToday(p: FbPosting, where: FbWhere, now: Date): number {
  const day = dayString(now);
  return p.log.filter((x) => x.where === where && localDay(x.postedAt) === day).length;
}

/**
 * Why the helper can't fill in a group post or a listing right now, or null when it can.
 * Halted, quiet hours, the daily cap, and the gap since the last fill, in that order.
 */
export function fillBlock(s: AppState, where: "group" | "marketplace", now: Date): { reason: string; until?: ISO } | null {
  const p = postingOf(s);
  const caps = capsOf(p);
  if (p.halted) return { reason: `Stopped: ${p.halted.reason}. Check Facebook, then press Resume.` };
  if (inQuietHours(s, now)) return { reason: `Quiet hours (${s.settings.quietFrom} to ${s.settings.quietTo}). Facebook posting waits until morning.` };
  const cap = where === "group" ? caps.groupsPerDay : caps.listingsPerDay;
  if (postedToday(p, where, now) >= cap) return { reason: `That's today's ${cap} ${where === "group" ? "group posts" : "new listings"}. More tomorrow.` };
  if (p.lastFillAt) {
    const next = new Date(new Date(p.lastFillAt).getTime() + caps.gapMinutes * 60_000);
    if (next > now) {
      const mins = Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 60_000));
      return { reason: `Next one in ${mins} ${mins === 1 ? "minute" : "minutes"}. Going slowly keeps the account safe.`, until: next.toISOString() };
    }
  }
  return null;
}

// ---------- what to post today ----------

export type TodayItem =
  | { key: string; where: "page"; topic: Topic; why: string }
  | { key: string; where: "group"; group: FbGroup; topic: Topic; why: string; last?: FbPublish }
  | { key: string; where: "marketplace"; action: "list"; topic: Topic; why: string }
  | { key: string; where: "marketplace"; action: "renew" | "mark_filled"; listing: FbPublish; why: string };

const lastIn = (p: FbPosting, where: FbWhere, groupId?: ID) =>
  p.log.filter((x) => x.where === where && (groupId === undefined || x.groupId === groupId) && x.status !== "removed").sort((a, b) => b.postedAt.localeCompare(a.postedAt))[0];

/** The day a group can have its next post. */
export function groupNextDay(p: FbPosting, g: FbGroup): string | null {
  const last = lastIn(p, "group", g.id);
  return last ? addDays(localDay(last.postedAt), Math.max(1, g.everyDays || GROUP_DAYS_DEFAULT)) : null;
}

/** A live listing's beds are all taken (filled, matched or gone). */
export function listingFilled(s: AppState, l: FbPublish, today: string): boolean {
  if (!l.bedIds?.length) return false;
  const open = new Set(openRooms(s, today).flatMap((r) => r.beds.map((b) => b.id)));
  return !l.bedIds.some((id) => open.has(id));
}

export const liveListings = (p: FbPosting) => p.log.filter((x) => x.where === "marketplace" && x.status === "posted");

/** The listing is due a renew on Facebook (it slides down the feed after about a week). */
export function renewDue(p: FbPosting, l: FbPublish, today: string): boolean {
  return addDays(localDay(l.renewedAt ?? l.postedAt), capsOf(p).renewDays) <= today;
}

/**
 * Everything worth doing on Facebook today, in the order to do it: listings to mark filled (a filled
 * bed still advertised wastes people's time), the Page, groups that are due, new listings, renewals.
 */
export function todayPlan(s: AppState, now: Date, opts: { page: boolean }): TodayItem[] {
  const today = dayString(now);
  const p = postingOf(s);
  const caps = capsOf(p);
  const all = topics(s, today);
  const main = all[0];
  const out: TodayItem[] = [];
  const live = liveListings(p);

  for (const l of live) if (listingFilled(s, l, today)) out.push({ key: `filled:${l.id}`, where: "marketplace", action: "mark_filled", listing: l, why: "The bed filled. Mark the listing as rented on Facebook so people stop asking." });

  if (opts.page && main) {
    const last = lastIn(p, "page");
    if (!last || addDays(localDay(last.postedAt), caps.pageEveryDays) <= today) out.push({ key: `page:${main.kind}:${main.houseId ?? ""}`, where: "page", topic: main, why: last ? `Last Page post ${localDay(last.postedAt)}.` : "Nothing on your Page yet." });
  }

  if (main) {
    const groups = p.groups.filter((g) => g.on)
      .map((g) => ({ g, next: groupNextDay(p, g), last: lastIn(p, "group", g.id) }))
      .filter((x) => !x.next || x.next <= today)
      .sort((a, b) => (a.next ?? "").localeCompare(b.next ?? ""));
    groups.forEach(({ g, next, last }) => {
      const topic = all.find((t) => t.kind === "rooms_open" && g.area && openRooms(s, today).find((r) => r.houseId === t.houseId)?.city.toLowerCase() === g.area.toLowerCase()) ?? main;
      out.push({ key: `group:${g.id}`, where: "group", group: g, topic, last, why: !next ? "No post here yet." : next < today ? `Due since ${next}.` : "Due today." });
    });
  }

  for (const t of all.filter((x) => x.kind === "rooms_open")) {
    if (live.some((l) => l.houseId === t.houseId && !listingFilled(s, l, today))) continue;
    out.push({ key: `list:${t.houseId}`, where: "marketplace", action: "list", topic: t, why: "No live Marketplace listing for these rooms." });
  }

  const soon = all.find((x) => x.kind === "coming_soon");
  if (soon && !live.some((l) => l.kind === "coming_soon")) out.push({ key: "list:coming_soon", where: "marketplace", action: "list", topic: soon, why: "The book's coming-soon listing builds your waitlist before you have the house." });

  for (const l of live) if (!listingFilled(s, l, today) && renewDue(p, l, today)) out.push({ key: `renew:${l.id}`, where: "marketplace", action: "renew", listing: l, why: `Up since ${localDay(l.renewedAt ?? l.postedAt)}. Renew it so it shows near the top again.` });

  return out;
}

// ---------- changes ----------

const put = (s: AppState, fn: (p: FbPosting) => FbPosting): AppState => ({ ...s, settings: { ...s.settings, fbPosting: fn(postingOf(s)) } });

export type GroupInput = Pick<FbGroup, "name" | "url"> & Partial<Pick<FbGroup, "area" | "rules" | "everyDays" | "photos" | "links" | "on">>;

/** A Facebook group's link: www.facebook.com/groups/<name or number>, without the tracking bits. */
export function groupUrl(raw: string): string | null {
  const m = /^(?:https?:\/\/)?(?:www\.|m\.|web\.)?facebook\.com\/groups\/([A-Za-z0-9._-]{2,100})\/?/i.exec(raw.trim());
  return m ? `https://www.facebook.com/groups/${m[1]}/` : null;
}

/** A Marketplace listing's link, without the tracking bits. */
export function listingUrl(raw: string): string | null {
  const m = /^(?:https?:\/\/)?(?:www\.|m\.|web\.)?facebook\.com\/marketplace\/item\/(\d{5,25})/i.exec(raw.trim());
  return m ? `https://www.facebook.com/marketplace/item/${m[1]}/` : null;
}

export function groupProblem(p: FbPosting, g: GroupInput, id?: ID): string | null {
  if (!g.name.trim()) return "Give the group its name.";
  const url = groupUrl(g.url);
  if (!url) return "Paste the group's link: it starts with facebook.com/groups/.";
  if (p.groups.some((x) => x.id !== id && x.url === url)) return "That group is on the list already.";
  return null;
}

export function addGroup(s: AppState, g: GroupInput, now: string): { state: AppState; id: ID } {
  const id = uid("fbg");
  const url = groupUrl(g.url) ?? g.url;
  const group: FbGroup = { id, name: g.name.trim().slice(0, 120), url, area: g.area?.trim() || undefined, rules: g.rules?.trim().slice(0, 2000) || undefined, everyDays: Math.min(60, Math.max(1, Math.round(g.everyDays ?? GROUP_DAYS_DEFAULT))), photos: g.photos ?? true, links: g.links ?? false, on: g.on ?? true, addedAt: now };
  return { state: put(s, (p) => ({ ...p, groups: [...p.groups, group] })), id };
}

export function updateGroup(s: AppState, id: ID, patch: Partial<GroupInput>): AppState {
  return put(s, (p) => ({
    ...p,
    groups: p.groups.map((g) => (g.id !== id ? g : {
      ...g,
      ...patch,
      url: patch.url !== undefined ? groupUrl(patch.url) ?? g.url : g.url,
      everyDays: patch.everyDays !== undefined ? Math.min(60, Math.max(1, Math.round(patch.everyDays))) : g.everyDays,
    })),
  }));
}

export const removeGroup = (s: AppState, id: ID): AppState => put(s, (p) => ({ ...p, groups: p.groups.filter((g) => g.id !== id) }));

/** The helper filled something in: the gap to the next one starts now. */
export const noteFill = (s: AppState, now: string): AppState => put(s, (p) => ({ ...p, lastFillAt: now }));

export type PublishInput = Omit<FbPublish, "id" | "status" | "postedAt"> & { status?: FbPublishStatus };

/** Records a post that went up (or a listing that's live). */
export function recordPublish(s: AppState, x: PublishInput, now: string): { state: AppState; id: ID } {
  const id = uid("fbp");
  const rec: FbPublish = Object.fromEntries(Object.entries({ ...x, id, status: x.status ?? "posted", postedAt: now })
    .filter(([, v]) => v !== undefined)) as FbPublish;
  if (rec.url) rec.url = (rec.where === "marketplace" ? listingUrl(rec.url) : null) ?? rec.url;
  return { state: put(s, (p) => ({ ...p, log: [rec, ...p.log].slice(0, 500) })), id };
}

export function updatePublish(s: AppState, id: ID, patch: Partial<Pick<FbPublish, "url" | "status" | "renewedAt" | "endedAt">>): AppState {
  return put(s, (p) => ({ ...p, log: p.log.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
}

export const markRenewed = (s: AppState, id: ID, now: string) => updatePublish(s, id, { renewedAt: now });
export const markListingFilled = (s: AppState, id: ID, now: string) => updatePublish(s, id, { status: "filled", endedAt: now });

/** Stops every fill until someone presses Resume (a Facebook warning, a sign-out, or Stop). */
export const haltPosting = (s: AppState, reason: string, now: string): AppState => put(s, (p) => ({ ...p, halted: { at: now, reason: reason.slice(0, 200) } }));
export const resumePosting = (s: AppState): AppState => put(s, (p) => { const { halted: _h, ...rest } = p; void _h; return rest; });

export function setCaps(s: AppState, caps: Partial<FbCaps>): AppState {
  return put(s, (p) => ({ ...p, caps: { ...p.caps, ...caps } }));
}

// ---------- for the AI and the photos ----------

/** The company's real data for the AI (functions/src/facebook-model.ts reads and checks it again). */
/** The AI writes every kind but the coming-soon listing, whose wording is the book's. */
export function postFactsFor(s: AppState, t: { kind: Exclude<FbPostKind, "coming_soon">; houseId?: ID }, where: FbWhere, today: string, draft: string, group?: FbGroup) {
  const p = profileOf(s);
  const r = t.kind === "rooms_open" ? openRooms(s, today).find((x) => x.houseId === t.houseId) : undefined;
  const h = s.houses.find((x) => x.id === t.houseId);
  const opens = h && t.kind === "house_opening" ? openDateOf(s, h) : undefined;
  return {
    company: p.displayName,
    where,
    kind: t.kind,
    city: r?.city ?? h?.city ?? p.city,
    area: r?.area ?? (h ? streetArea(h.address) : undefined),
    price: r?.price,
    moveIn: r ? niceDay(r.moveIn, today) : undefined,
    rooms: r?.beds.length,
    bedrooms: h?.bedrooms,
    bathrooms: h?.bathrooms,
    opens: opens ? niceDay(opens, today) : undefined,
    rules: s.settings.houseRules.filter((x) => x.on).map((x) => x.t).slice(0, 6),
    contact: p.phone ? `call or text ${p.phone}` : undefined,
    groupName: group?.name,
    groupRules: group?.rules,
    draft,
  };
}

/** Shots of the outside. The book: no photos of the outside on Marketplace, and a listing never shows a member's front door. */
export const OUTSIDE_SHOTS = new Set(["front", "parking", "patio", "nearby"]);

/** The photos for a post here: the house's listing photos, without the outside on Marketplace. */
export const photosFor = (s: AppState, houseId: ID | undefined, where: FbWhere) => housePhotos(s, houseId).filter((f) => where !== "marketplace" || !OUTSIDE_SHOTS.has(f.shot ?? ""));

/** The house's listing photos (Photos & listing shots), best first: the room, then the shared spaces. */
export function housePhotos(s: AppState, houseId?: ID) {
  if (!houseId) return [];
  const order = ["room", "bed", "kitchen", "living", "bath", "front", "window", "closet", "laundry", "patio", "shower", "parking", "food", "nearby"];
  const rank = (shot?: string) => { const i = order.indexOf(shot ?? ""); return i < 0 ? 99 : i; };
  // Listing shots only: never a repair, turnover or member photo.
  return s.files
    .filter((f) => f.houseId === houseId && !!f.path && !!f.shot && order.includes(f.shot) && (f.type ?? "").startsWith("image/") && !f.repairId && !f.turnoverId && !f.placementId)
    .sort((a, b) => rank(a.shot) - rank(b.shot));
}
