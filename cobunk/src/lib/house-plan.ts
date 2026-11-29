// Plan & fund a house: saved market research, the two-minute tour video, the furnishing budget,
// add-on income, where the money to open it comes from, and the quit-your-9-5 numbers.
// Pure functions. Everything for one house lives on house.plan; the quit numbers in settings.quit.
//
// The book: 2.4 (find your city's price), 3.4 (film your two-minute tour), 5.2 (furnish and stock
// the house), 6.6 (find hidden money in the house), 7.2 (know when to quit your 9-5), 7.3 to 7.8 (funding).

import type { AppState, House, ID, Loan, Person } from "./types";
import { uid, updateHouse } from "./ops";
import { loanBalance, loanMonthly, monthOf, profitByHouse } from "./money";
import { profileOf } from "./company-profile";

// ---------- the data ----------

export type CompRent = { id: ID; where: string; price: number; per: "month" | "week"; link?: string; on: string };
export type Research = {
  /** Rooms for rent nearby, one price per listing (2.4: search "room for rent" on Marketplace; PadSplit by the week). */
  comps: CompRent[];
  demand?: string;
  /** Programs and caseworkers in the area (2.1). */
  programs?: string;
  notes?: string;
  sources?: string;
  updatedOn?: string;
};
export type TourVideo = { url: string; savedOn: string };
export type FurnishArea = "bedroom" | "kitchen" | "bathroom" | "cleaning" | "touches" | "other";
export type FurnishItem = { id: ID; area: FurnishArea; item: string; why?: string; qty: number; cost: number; bought: boolean };
export type AddOnPer = "week" | "month";
export type AddOn = { id: ID; name: string; hint?: string; per: AddOnPer; price: number; takers: number; on: boolean };
export type FundingKind = "own" | "deposits" | "vendor_credit" | "bank_card" | "group" | "seller_finance" | "organization" | "loan" | "other";
export type FundingSource = { id: ID; kind: FundingKind; from: string; amount: number; owed?: number; loanId?: ID; note?: string };
export type HousePlan = {
  research?: Research;
  tour?: TourVideo;
  furnishBudget?: number;
  furnish?: FurnishItem[];
  addOns?: AddOn[];
  /** What it takes to open the house. Left empty, it's the first month's rent plus the furnishing list. */
  need?: number;
  funding?: FundingSource[];
};
export type QuitSign = { yes?: boolean; proof?: string };
export type QuitInputs = { budget?: number; savings?: number; sign2?: QuitSign; sign3?: QuitSign };

export const planOf = (h: House): HousePlan => h.plan ?? {};

export function updatePlan(s: AppState, houseId: ID, fn: (p: HousePlan) => HousePlan): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  if (!h) return s;
  return updateHouse(s, houseId, { plan: fn(planOf(h)) });
}

const round = (n: number) => Math.round(n * 100) / 100;
export const perMonth = (price: number, per: AddOnPer) => (per === "week" ? (price * 52) / 12 : price);

// ---------- market research (2.4) ----------

export type ResearchStats = { count: number; low: number; high: number; median: number; nicer: number };

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/** Monthly prices of the rooms nearby. `nicer`: the middle of the top half, the price the nicer rooms charge. */
export function researchStats(r?: Research): ResearchStats | null {
  const prices = (r?.comps ?? []).map((c) => Math.round(perMonth(c.price, c.per))).filter((n) => n > 0).sort((a, b) => a - b);
  if (!prices.length) return null;
  const top = prices.slice(Math.floor(prices.length / 2));
  return { count: prices.length, low: prices[0], high: prices[prices.length - 1], median: Math.round(median(prices)), nicer: Math.round(median(top)) };
}

/** Beds priced under the nicer rooms nearby (2.4: never undercut). */
export function undercutBeds(h: House, st: ResearchStats | null) {
  if (!st) return [];
  return h.rooms.flatMap((r) => r.beds.map((b) => ({ room: r.name, bed: b }))).filter((x) => x.bed.price > 0 && x.bed.price < st.nicer);
}

/** 2.4, the one-room rule: two people in one room at the nicer price is the most the house rent should be. */
export const oneRoomRent = (st: ResearchStats | null, perRoom = 2) => (st ? st.nicer * perRoom : 0);

export function addComp(s: AppState, houseId: ID, c: Omit<CompRent, "id">): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, research: { ...(p.research ?? { comps: [] }), comps: [...(p.research?.comps ?? []), { ...c, id: uid("cmp") }], updatedOn: c.on } }));
}
export function removeComp(s: AppState, houseId: ID, id: ID): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, research: { ...(p.research ?? { comps: [] }), comps: (p.research?.comps ?? []).filter((c) => c.id !== id) } }));
}
export function setResearch(s: AppState, houseId: ID, patch: Partial<Omit<Research, "comps">>, today: string): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, research: { ...(p.research ?? { comps: [] }), ...patch, updatedOn: today } }));
}

// ---------- the tour video (3.4) ----------

/** A link to the video (Google Drive, Dropbox or YouTube as Unlisted), or why it won't work. */
export function tourProblem(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "Paste the link to the video.";
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { return "That doesn't look like a link."; }
  if (!/\./.test(u.hostname)) return "That doesn't look like a link.";
  return null;
}
export const tourUrl = (raw: string) => { const v = raw.trim(); return /^https?:\/\//i.test(v) ? v : `https://${v}`; };

export function setTour(s: AppState, houseId: ID, raw: string | null, today: string): AppState {
  return updatePlan(s, houseId, (p) => {
    if (raw === null) { const { tour: _t, ...rest } = p; void _t; return rest; }
    return { ...p, tour: { url: tourUrl(raw), savedOn: today } };
  });
}

/** The house's own tour video, else the company's video tour link. */
export function tourLinkFor(s: AppState, houseId?: ID): string | undefined {
  const h = houseId ? s.houses.find((x) => x.id === houseId) : undefined;
  return h?.plan?.tour?.url || profileOf(s).tourLink || undefined;
}

/** Who to send the tour to: applicants for this house and their caseworkers first, then every caseworker. */
export function tourRecipients(s: AppState, houseId: ID): { person: Person; why: string }[] {
  const out = new Map<ID, { person: Person; why: string }>();
  const add = (id: ID | undefined, why: string) => {
    const p = id ? s.people.find((x) => x.id === id) : undefined;
    if (p && !out.has(p.id)) out.set(p.id, { person: p, why });
  };
  for (const pl of s.placements.filter((x) => x.houseId === houseId && x.status === "active")) {
    const a = s.people.find((x) => x.id === pl.personId);
    add(pl.personId, "Applying for this house");
    add(pl.caseworkerId, `Caseworker${a ? ` for ${a.name.split(" ")[0]}` : ""}`);
  }
  for (const p of s.people.filter((x) => x.roles.includes("caseworker"))) add(p.id, "Caseworker");
  return [...out.values()];
}

// ---------- furnishing (5.2) ----------

type BookItem = { area: FurnishArea; item: string; price?: number; why?: string; per: "room" | "room2" | "bath" | "house" | "none" };

/** The book's tested list (5.2), in its words. Bedroom items: one set per bedroom you are opening. */
export const BOOK_FURNISH: BookItem[] = [
  { area: "bedroom", item: "Onn 32-inch smart TV", why: "Goes in each bedroom. Smart TV, and often comes with offers.", per: "room" },
  { area: "bedroom", item: "Onn fixed TV mount", price: 9, why: "For smaller bedrooms: mount the TV on the wall so you don't need a dresser taking up floor space.", per: "none" },
  { area: "bedroom", item: "Metal twin bed frame (no tools, no screws)", price: 44, why: "Sets up by itself and twists on itself. You can put it together alone.", per: "room" },
  { area: "bedroom", item: "Zippered mattress protector", why: "Prolongs the life of the mattress.", per: "room" },
  { area: "bedroom", item: "Pillows", why: "Two per bed.", per: "room2" },
  { area: "bedroom", item: "White twin sheets", why: "Always white, so they wash with OxiClean (Step 6).", per: "room" },
  { area: "bedroom", item: "Mainstays comforter", why: "One on each bed.", per: "room" },
  { area: "kitchen", item: "Black Keurig", why: "Black blends in and keeps clutter off the counter. A regular coffee maker can grow mold if it isn't cleaned; a Keurig stays clean. Also good for anyone who just needs hot water.", per: "house" },
  { area: "kitchen", item: "Mainstays toaster with a removable crumb tray", why: "Without the removable tray, a toaster gets nasty.", per: "house" },
  { area: "kitchen", item: "Mainstays 7-piece cookware set", price: 17, why: "People burn things. At $17 you are not out much when it has to be replaced.", per: "house" },
  { area: "kitchen", item: "Glass drinking glasses", why: "Glass goes in the hot dishwasher. Plastic harbors bacteria.", per: "house" },
  { area: "kitchen", item: "Rubbermaid silverware organizer", price: 7, why: "It comes with the silverware. The whole thing is $7.", per: "house" },
  { area: "kitchen", item: "White dishes", why: "They look good in the cabinet.", per: "house" },
  { area: "kitchen", item: "Simple paper towel holder", price: 1.25, why: "$1.25 at Dollar Tree", per: "house" },
  { area: "kitchen", item: "Paper towels", why: "For the holder.", per: "house" },
  { area: "kitchen", item: "Blue Dawn", why: "You can't go wrong with blue Dawn.", per: "house" },
  { area: "bathroom", item: "Metal shower rings", why: "Plastic rings break.", per: "bath" },
  { area: "bathroom", item: "Metal shower rod", per: "bath" },
  { area: "bathroom", item: "Fabric shower curtain", why: "Throw it in the washer every so often.", per: "bath" },
  { area: "bathroom", item: "Clear shower liner", price: 3, why: "Change it when it gets nasty and keep the fabric curtain.", per: "bath" },
  { area: "bathroom", item: "White bath towels", price: 3, why: "White only.", per: "bath" },
  { area: "bathroom", item: "Bath mat", why: "One for every bathroom.", per: "bath" },
  { area: "cleaning", item: "Bagless vacuum for wood floors and carpet", why: "Use it in the kitchen and all over the house: rugs, carpet and bare floors.", per: "house" },
  { area: "cleaning", item: "Broom and dustpan combo", why: "Comes as a set.", per: "house" },
  { area: "cleaning", item: "Flat mop with two separate tanks", why: "Flat, and it brings out the water for you. No mop head to dry out. Better than a Swiffer.", per: "house" },
  { area: "touches", item: "The under-$50 touches that make it feel like home", per: "room" },
];
/** 5.2: "about $500 for the full list". */
export const BOOK_FURNISH_TOTAL = 500;

export const AREA_LABEL: Record<FurnishArea, string> = { bedroom: "Bedrooms", kitchen: "Kitchen", bathroom: "Bathrooms", cleaning: "Cleaning", touches: "Make it feel like home", other: "Other" };

/** The rooms being opened: the house's rooms, or its bedrooms before the rooms are made. */
export const roomsOpening = (h: House) => h.rooms.length || h.bedrooms || 1;

/** The book's list sized for this house. */
export function furnishStart(h: House): FurnishItem[] {
  const rooms = roomsOpening(h);
  const baths = Math.max(1, Math.round(h.bathrooms ?? 1));
  const qty = (b: BookItem) => (b.per === "room" ? rooms : b.per === "room2" ? rooms * 2 : b.per === "bath" ? baths : b.per === "house" ? 1 : 0);
  return BOOK_FURNISH.map((b, i) => ({ id: `fi-${i + 1}`, area: b.area, item: b.item, ...(b.why ? { why: b.why } : {}), qty: qty(b), cost: b.price ?? 0, bought: false }));
}

export function furnishTotals(p: HousePlan) {
  const items = (p.furnish ?? []).filter((x) => x.qty > 0);
  const planned = round(items.reduce((a, x) => a + x.cost * x.qty, 0));
  const spent = round(items.filter((x) => x.bought).reduce((a, x) => a + x.cost * x.qty, 0));
  const budget = p.furnishBudget ?? 0;
  return { budget, planned, spent, toBuy: round(planned - spent), left: round(budget - planned), over: budget > 0 && planned > budget, noPrice: items.filter((x) => !x.cost).length, bought: items.filter((x) => x.bought).length, count: items.length };
}

export function startFurnishing(s: AppState, houseId: ID): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  if (!h) return s;
  return updatePlan(s, houseId, (p) => (p.furnish?.length ? p : { ...p, furnish: furnishStart(h), furnishBudget: p.furnishBudget ?? BOOK_FURNISH_TOTAL }));
}
export function updateFurnishItem(s: AppState, houseId: ID, id: ID, patch: Partial<Omit<FurnishItem, "id">>): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, furnish: (p.furnish ?? []).map((x) => (x.id === id ? { ...x, ...patch, id: x.id } : x)) }));
}
export function addFurnishItem(s: AppState, houseId: ID, item: string, area: FurnishArea = "other"): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, furnish: [...(p.furnish ?? []), { id: uid("fi"), area, item: item.trim(), qty: 1, cost: 0, bought: false }] }));
}
export function removeFurnishItem(s: AppState, houseId: ID, id: ID): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, furnish: (p.furnish ?? []).filter((x) => x.id !== id) }));
}

// ---------- add-on income (6.6) ----------

/** The two ways to find hidden money (6.6), in her words, plus parking with the Parking Space Lease. */
export const BOOK_ADDONS: Omit<AddOn, "id" | "price" | "takers" | "on">[] = [
  { name: "Laundry service", hint: "Offer to wash/dry for a small weekly fee.", per: "week" },
  { name: "Snack or toiletry bundles", hint: "Stock low-cost items (toothpaste, detergent, etc.) and sell at a slight markup for convenience.", per: "month" },
  { name: "WiFi upgrade", hint: "Basic WiFi is included, but charge a little more for premium high-speed access if someone wants it. (Gamers love this option)", per: "month" },
  { name: "Storage space", hint: "A storage closet or garage? Rent it as storage space for a small monthly fee.", per: "month" },
  { name: "Micro-room", hint: "An extra nook or unused corner? Turn it into a micro-room with a bed + dresser and rent it at a lower rate.", per: "month" },
  { name: "Meeting space", hint: "Common areas that are underused? Offer them for caseworker meetings or small community gatherings for a small fee.", per: "month" },
  { name: "Parking space", hint: "Every member who rents a parking space signs the Parking Space Lease.", per: "month" },
];

export const addOnsOf = (p: HousePlan): AddOn[] => p.addOns ?? BOOK_ADDONS.map((a, i) => ({ ...a, id: `ao-${i + 1}`, price: 0, takers: 0, on: false }));

export const addOnMonthly = (a: AddOn) => (a.on ? Math.round(perMonth(a.price, a.per) * a.takers * 100) / 100 : 0);
export const addOnsTotal = (p: HousePlan) => Math.round(addOnsOf(p).reduce((t, a) => t + addOnMonthly(a), 0));

export function updateAddOn(s: AppState, houseId: ID, id: ID, patch: Partial<Omit<AddOn, "id">>): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, addOns: addOnsOf(p).map((a) => (a.id === id ? { ...a, ...patch, id: a.id } : a)) }));
}
export function addAddOn(s: AppState, houseId: ID, name: string, per: AddOnPer = "month"): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, addOns: [...addOnsOf(p), { id: uid("ao"), name: name.trim(), per, price: 0, takers: 0, on: true }] }));
}
export function removeAddOn(s: AppState, houseId: ID, id: ID): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, addOns: addOnsOf(p).filter((a) => a.id !== id) }));
}

// ---------- funding (5.1, 7.3 to 7.8) ----------

export const FUNDING_KINDS: Record<FundingKind, { label: string; ch?: string; owes: boolean }> = {
  own: { label: "Your own money", owes: false },
  deposits: { label: "Members' deposits", ch: "5.1", owes: false },
  vendor_credit: { label: "Vendor credit", ch: "7.3", owes: true },
  bank_card: { label: "Bank card", ch: "7.4", owes: true },
  group: { label: "The group's money", ch: "7.7", owes: true },
  seller_finance: { label: "Seller financing", ch: "7.7", owes: true },
  organization: { label: "Organization or grant", ch: "7.8", owes: false },
  loan: { label: "Loan", owes: true },
  other: { label: "Other", owes: false },
};

/** Money's loan kinds as funding kinds. */
const LOAN_KIND: Record<Loan["kind"], FundingKind> = { seller_note: "seller_finance", card: "bank_card", credit_line: "vendor_credit", private: "loan" };

/** First month's rent plus the furnishing list, unless a number was set. */
export function openingNeed(s: AppState, h: House): { need: number; set: boolean; rent: number; furnish: number } {
  const p = planOf(h);
  const deal = s.deals.find((d) => d.id === h.dealId) ?? s.deals.find((d) => d.houseId === h.id && d.status !== "lost");
  const rent = h.lease?.rent ?? deal?.offer?.monthlyRent ?? h.askingRent ?? 0;
  const furnish = furnishTotals(p).planned;
  if (p.need !== undefined) return { need: p.need, set: true, rent, furnish };
  return { need: Math.round(rent + furnish), set: false, rent, furnish };
}

export type FundingRow = FundingSource & { label: string; owedNow: number; monthly: number; loan?: Loan };

/** Each source with what's owed today; a source linked to a loan in Money reads that loan. */
export function fundingRows(s: AppState, h: House): FundingRow[] {
  return (planOf(h).funding ?? []).map((f) => {
    const loan = f.loanId ? s.loans.find((l) => l.id === f.loanId) : undefined;
    const owedNow = loan ? loanBalance(loan) : f.owed ?? 0;
    return { ...f, label: FUNDING_KINDS[f.kind].label, owedNow: Math.round(owedNow), monthly: loan ? Math.round(loanMonthly(loan)) : 0, ...(loan ? { loan } : {}) };
  });
}

export function fundingTotals(s: AppState, h: House) {
  const rows = fundingRows(s, h);
  const raised = rows.reduce((a, r) => a + r.amount, 0);
  const owed = rows.reduce((a, r) => a + r.owedNow, 0);
  const monthly = rows.reduce((a, r) => a + r.monthly, 0);
  const { need } = openingNeed(s, h);
  return { raised, owed, monthly, need, gap: Math.max(0, need - raised) };
}

/** Loans in Money for this house that aren't on its funding list yet. */
export function unlinkedLoans(s: AppState, h: House): Loan[] {
  const linked = new Set((planOf(h).funding ?? []).map((f) => f.loanId).filter(Boolean));
  return s.loans.filter((l) => l.houseId === h.id && !linked.has(l.id));
}

/** Deposits held for members at this house. */
export const depositsHeld = (s: AppState, houseId: ID) => s.deposits.filter((d) => d.houseId === houseId && d.status === "held").reduce((a, d) => a + d.amount, 0);

export function addFunding(s: AppState, houseId: ID, f: Omit<FundingSource, "id">): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, funding: [...(p.funding ?? []), { ...f, id: uid("fund") }] }));
}
export function addLoanFunding(s: AppState, houseId: ID, loanId: ID): AppState {
  const l = s.loans.find((x) => x.id === loanId);
  if (!l) return s;
  const amount = l.kind === "seller_note" ? l.principal : l.balance ?? l.principal;
  return addFunding(s, houseId, { kind: LOAN_KIND[l.kind], from: l.lender || l.name, amount: Math.round(amount), loanId: l.id });
}
export function updateFunding(s: AppState, houseId: ID, id: ID, patch: Partial<Omit<FundingSource, "id">>): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, funding: (p.funding ?? []).map((f) => (f.id === id ? { ...f, ...patch, id: f.id } : f)) }));
}
export function removeFunding(s: AppState, houseId: ID, id: ID): AppState {
  return updatePlan(s, houseId, (p) => ({ ...p, funding: (p.funding ?? []).filter((f) => f.id !== id) }));
}

// ---------- quit your 9-5 (7.2) ----------

/** Her four signs (Launch Pack lesson 27), headings in her words. */
export const QUIT_SIGNS = [
  "Your 3 Houses Are Covering Your Lifestyle Expenses",
  "Your Systems Run Smoothly Without You",
  "You're Turning Away Opportunities",
  "You Have Savings & a Safety Net",
] as const;
export const QUIT_HOUSES = 3;
export const QUIT_STEADY_MONTHS = 3;
export const QUIT_SAVED_MONTHS = 3;

const prevYm = (ym: string, n = 1) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export const quitOf = (s: AppState): QuitInputs => s.settings.quit ?? {};
export function setQuit(s: AppState, patch: Partial<QuitInputs>): AppState {
  return { ...s, settings: { ...s.settings, quit: { ...quitOf(s), ...patch } } };
}

/** Months in a row, back from last month, that rent came in from at least `houses` houses. */
export function steadyMonths(s: AppState, today: string, houses = QUIT_HOUSES, max = 24): number {
  let n = 0;
  let ym = prevYm(monthOf(today));
  for (let i = 0; i < max; i += 1) {
    const ids = new Set(s.payments.filter((p) => monthOf(p.on) === ym && p.amount > 0).map((p) => p.houseId));
    if (ids.size < houses) break;
    n += 1;
    ym = prevYm(ym);
  }
  return n;
}

export type QuitCheck = {
  houses: number;
  month: string;
  /** Last month's real profit by house: rent collected minus the house's rent and bills. */
  byHouse: { house: House; profit: number }[];
  income: number;
  budget: number;
  savings: number;
  steady: number;
  signs: { n: 1 | 2 | 3 | 4; title: string; yes: boolean | null; proof: string }[];
  ready: boolean;
};

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function quitCheck(s: AppState, today: string): QuitCheck {
  const q = quitOf(s);
  const month = prevYm(monthOf(today));
  const running = s.houses.filter((h) => h.status === "open" || h.status === "full");
  const byHouse = profitByHouse(s, month, today)
    .filter((x): x is typeof x & { house: House } => !!x.house)
    .map((x) => ({ house: x.house, profit: Math.round(x.collected - x.rent - x.other) }));
  const shared = profitByHouse(s, month, today).filter((x) => !x.house).reduce((a, x) => a + x.profit, 0);
  const income = Math.round(byHouse.reduce((a, x) => a + x.profit, 0) + shared);
  const budget = q.budget ?? 0;
  const savings = q.savings ?? 0;
  const steady = steadyMonths(s, today);
  const s1 = budget > 0 ? income >= budget : null;
  const s4 = budget > 0 ? steady >= QUIT_STEADY_MONTHS && savings >= budget * QUIT_SAVED_MONTHS : null;
  const signs: QuitCheck["signs"] = [
    { n: 1, title: QUIT_SIGNS[0], yes: s1, proof: budget > 0 ? `${usd(income)} profit last month from the houses, against a ${usd(budget)} personal budget` : "Add your personal budget for the month" },
    { n: 2, title: QUIT_SIGNS[1], yes: q.sign2?.yes ?? null, proof: q.sign2?.proof ?? "" },
    { n: 3, title: QUIT_SIGNS[2], yes: q.sign3?.yes ?? null, proof: q.sign3?.proof ?? "" },
    { n: 4, title: QUIT_SIGNS[3], yes: s4, proof: budget > 0 ? `${steady} ${steady === 1 ? "month" : "months"} in a row of rent from ${QUIT_HOUSES} houses · ${usd(savings)} saved, ${Math.floor((savings / budget) * 10) / 10} months of your budget` : "Add your personal budget and savings" },
  ];
  return { houses: running.length, month, byHouse, income, budget, savings, steady, signs, ready: running.length >= QUIT_HOUSES && signs.every((x) => x.yes === true) };
}
