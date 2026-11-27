// Stage 4 read helpers and math: campaigns, the Grow plan, the Facebook finder and the
// homeowner & ADU path. Changes live in ops-grow.ts.

import type { AppState, Audience, Campaign, CampaignStep, Enrollment, FbPost, GrowInputs, House, Person } from "./types";
import { bedsOf } from "./ops";
import { monthOf, monthSummary } from "./money";
import { leaseDeal, monthlyPayment } from "./deal-math";

// ---------- campaigns ----------

export const AUDIENCE_LABEL: Record<Audience, string> = { landlords: "Landlords", caseworkers: "Caseworkers", applicants: "Applicants", members: "Members" };

export function audienceOf(p: Person): Audience | undefined {
  if (p.roles.includes("owner_lead") || p.roles.includes("landlord")) return "landlords";
  if (p.roles.includes("caseworker")) return "caseworkers";
  if (p.roles.includes("member")) return "members";
  if (p.roles.includes("applicant")) return "applicants";
  return undefined;
}

export function audiencePeople(s: AppState, a: Audience) {
  return s.people.filter((p) => audienceOf(p) === a);
}

/** Why a person can't get an email or text right now, or null if they can. */
export function blockedFor(p: Person, kind: CampaignStep["kind"]): string | null {
  if (kind === "task") return null;
  if (p.unsubscribed) return "Unsubscribed";
  if (kind === "email" && !p.email) return "No email";
  if (kind === "text" && !p.textOk) return "No text consent";
  if (kind === "text" && !p.phone) return "No phone";
  return null;
}

export const PLACEHOLDERS = ["{first name}", "{street}", "{company}", "{my name}", "{open beds}"];

function houseOf(s: AppState, p: Person): House | undefined {
  return s.houses.find((h) => h.ownerId === p.id) ?? s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === p.id)));
}

/** "Paul" for Paul R., but the whole name for "Ms. Alvarez" or "P. Shah". */
export function greetName(name: string) {
  const first = name.split(" ")[0];
  return /^(mr|ms|mrs|dr)\.?$/i.test(first) || /^[A-Z]\.$/.test(first) ? name : first;
}

/** Fill in the placeholders for one person. */
export function render(s: AppState, text: string, p: Person) {
  const h = houseOf(s, p);
  const open = s.houses.filter((x) => x.status === "open" || x.status === "full").reduce((a, x) => a + bedsOf(x).open, 0);
  return text
    .replaceAll("{first name}", greetName(p.name))
    .replaceAll("{street}", h ? h.address.replace(/^\d+\s+/, "") : "your street")
    .replaceAll("{company}", s.org.name)
    .replaceAll("{my name}", s.org.ownerName)
    .replaceAll("{open beds}", String(open));
}

/** Every campaign email ends with how to stop getting them and the company's mailing address. */
export function emailFooter(s: AppState) {
  const addr = s.settings.outreach.mailingAddress.trim();
  return `\n\n—\n${s.org.ownerName}, ${s.org.name}${addr ? `\n${addr}` : ""}\nDon't want these emails? Reply "stop" and we won't send more.`;
}

export type DueSend = { e: Enrollment; c: Campaign; step: CampaignStep; p: Person; subject?: string; body: string; blocked: string | null };

/** Steps due today or earlier in running campaigns, oldest first. */
export function dueSends(s: AppState, today: string): DueSend[] {
  const out: DueSend[] = [];
  for (const e of s.enrollments) {
    if (e.status !== "active" || !e.nextOn || e.nextOn > today) continue;
    const c = s.campaigns.find((x) => x.id === e.campaignId);
    const p = s.people.find((x) => x.id === e.personId);
    const step = c?.steps[e.step];
    if (!c || c.status !== "running" || !p || !step) continue;
    out.push({ e, c, step, p, subject: step.subject ? render(s, step.subject, p) : undefined, body: render(s, step.body, p) + (step.kind === "email" ? emailFooter(s) : ""), blocked: blockedFor(p, step.kind) });
  }
  return out.sort((a, b) => (a.e.nextOn ?? "").localeCompare(b.e.nextOn ?? "") || a.p.name.localeCompare(b.p.name));
}

/** Campaign emails and texts already sent today, for the daily limit. */
export function sentToday(s: AppState, today: string) {
  return s.messages.filter((m) => m.campaignId && m.dir === "out" && m.at.slice(0, 10) === today).length;
}

export function campaignStats(s: AppState, c: Campaign) {
  const list = s.enrollments.filter((e) => e.campaignId === c.id);
  const reached = list.filter((e) => e.sent > 0);
  const replied = list.filter((e) => e.status === "replied").length;
  return {
    active: list.filter((e) => e.status === "active").length,
    total: list.length,
    sent: s.messages.filter((m) => m.campaignId === c.id && m.dir === "out").length,
    replied,
    replyRate: reached.length ? Math.round((replied / reached.length) * 100) : null,
  };
}

export function stepWhen(step: CampaignStep, i: number) {
  if (step.day === 0) return i === 0 ? "Right away" : "Same day";
  return `${step.day} ${step.day === 1 ? "day" : "days"} later, if no reply`;
}

// ---------- grow plan ----------

export const TEAM_STEPS: { at: number; who: string }[] = [
  { at: 6, who: "Second house manager" },
  { at: 8, who: "Second VA for calls and the inbox" },
  { at: 10, who: "Part-time bookkeeper" },
  { at: 15, who: "Operations lead" },
];

/** Today's real numbers: houses and beds running or launching, and profit per filled bed this month. */
export function growStart(s: AppState, today: string) {
  const houses = s.houses.filter((h) => h.status === "open" || h.status === "full" || h.status === "launching");
  const beds = houses.flatMap((h) => h.rooms.flatMap((r) => r.beds));
  const filled = beds.filter((b) => b.status === "filled").length;
  const m = monthSummary(s, monthOf(today), today);
  const perBed = filled ? Math.round(m.profit / filled) : 0;
  return { houses: houses.length, beds: beds.length, filled, profit: m.profit, perBed };
}

function quarterLabel(today: string, k: number) {
  const y = Number(today.slice(0, 4));
  const q = Math.floor((Number(today.slice(5, 7)) - 1) / 3); // 0..3, this quarter
  const idx = q + 1 + k; // k = 0 is next quarter
  return `Q${(idx % 4) + 1} ${y + Math.floor(idx / 4)}`;
}

export type GrowResult = {
  perBed: number;
  bedsNeeded: number;
  newHouses: number;
  totalHouses: number;
  quarters: number;
  when: string;
  cash: number;
  schedule: { quarter: string; houses: number }[];
  team: { at: number; who: string; inPlan: boolean }[];
};

export function growPlan(g: GrowInputs, start: ReturnType<typeof growStart>, today: string): GrowResult {
  const perBed = Math.max(1, g.perBed ?? start.perBed);
  const bedsNeeded = Math.ceil(g.goal / perBed);
  const newHouses = Math.max(0, Math.ceil((bedsNeeded - start.beds) / Math.max(1, g.bedsPerHouse)));
  const pace = Math.max(1, g.perQuarter);
  const quarters = Math.ceil(newHouses / pace);
  const schedule = Array.from({ length: quarters }, (_, k) => ({ quarter: quarterLabel(today, k), houses: Math.min(pace, newHouses - k * pace) }));
  const totalHouses = start.houses + newHouses;
  return {
    perBed,
    bedsNeeded,
    newHouses,
    totalHouses,
    quarters,
    when: newHouses === 0 ? "Now" : quarterLabel(today, quarters - 1),
    cash: newHouses * g.cashPerHouse,
    schedule,
    team: TEAM_STEPS.map((t) => ({ ...t, inPlan: totalHouses >= t.at })),
  };
}

// ---------- Facebook finder ----------

/** Reads beds, baths, rent and a phone number out of pasted post text. */
export function readPost(text: string) {
  const t = text.replace(/\s+/g, " ");
  const bed = t.match(/(\d+)\s*(?:-|\s)?(?:bed(?:room)?s?|bd|br)\b/i);
  const bath = t.match(/(\d+(?:\.5)?)\s*(?:-|\s)?(?:bath(?:room)?s?|ba)\b/i);
  const rent = t.match(/\$\s?(\d{1,2},?\d{3})/);
  const phone = t.match(/(?:\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]\d{4}/);
  const email = t.match(/[\w.+-]+@[\w-]+\.[\w.]+/);
  const agent = /\b(leasing office|property management|realtor|agent listing|our office|management company)\b/i.test(t) && !/\bno agents\b/i.test(t);
  const room = /\b(room for rent|renting (?:one|a) room|room in my house|roommate wanted)\b/i.test(t);
  return {
    bedrooms: bed ? Number(bed[1]) : undefined,
    bathrooms: bath ? Number(bath[1]) : undefined,
    rent: rent ? Number(rent[1].replace(",", "")) : undefined,
    phone: phone?.[0],
    email: email?.[0],
    who: (room ? "not_house" : agent ? "agent" : "owner") as FbPost["who"],
  };
}

export type PostCheck = { tone: "g" | "y" | "r" | ""; label: string; why: string; profit?: number };

/** A quick lease deal check from the post: rooms at your usual price, minus the asking rent and utilities. */
export function postCheck(s: AppState, p: Pick<FbPost, "who" | "bedrooms" | "rent">): PostCheck {
  if (p.who === "not_house") return { tone: "", label: "Not a house", why: "Rents a single room, not a whole house. Skip it." };
  if (!p.bedrooms || !p.rent) return { tone: "y", label: "Need details", why: "Ask for the bedrooms and the rent, then run the deal check." };
  // Your own houses say how many beds a bedroom holds and what a bed rents for.
  const running = s.houses.filter((h) => h.status === "open" || h.status === "full");
  const runBeds = running.flatMap((h) => h.rooms.flatMap((r) => r.beds));
  const bedrooms = running.reduce((a, h) => a + h.bedrooms, 0);
  const perBedroom = bedrooms ? Math.min(2, Math.max(1, runBeds.length / bedrooms)) : 1.5;
  const prices = runBeds.map((b) => b.price).filter((x) => x > 0);
  const price = prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length / 25) * 25 : 800;
  const beds = Math.max(1, Math.floor(p.bedrooms * perBedroom));
  const r = leaseDeal({ rooms: beds, peoplePerRoom: 1, pricePerPerson: price, vacancyPct: 8, rent: p.rent, utilities: 75 * beds + 150, deposit: 0, furnishing: 0, otherStartup: 0 });
  const why = `${beds} beds at $${price.toLocaleString()} (like your other houses), after rent, utilities and an empty-bed reserve.`;
  if (r.verdict === "loss") return { tone: "r", label: "Doesn't work", why, profit: r.profit };
  return { tone: r.profit >= 1500 ? "g" : "y", label: r.profit >= 1500 ? "Works" : "Tight", why, profit: r.profit };
}

/** First message to the owner. You read it, edit it and send it yourself on Facebook. */
export function postDraft(s: AppState, p: Pick<FbPost, "who" | "bedrooms" | "area" | "author">) {
  const first = p.author.split(" ")[0];
  const what = p.bedrooms ? `${p.bedrooms}-bedroom` : "house";
  const where = p.area ? ` in ${p.area}` : "";
  if (p.who === "agent") return `Hi, I saw the ${what}${where}. I run ${s.org.name}, a local housing company. Would the owner consider a 12-month company lease, with rent paid on time every month and upkeep handled?`;
  return `Hi ${first}, I saw your ${what}${where}. I'm not an agent. I run ${s.org.name}, a local housing company, and we'd lease the whole home on a 12-month company lease, with rent on time every month and upkeep handled. Is it still available? Could I see it this week?`;
}

export const POST_STATUS: Record<FbPost["status"], { text: string; tone: string }> = {
  new: { text: "New", tone: "b" },
  messaged: { text: "Messaged", tone: "y" },
  saved: { text: "In House hunt", tone: "g" },
  skipped: { text: "Skipped", tone: "" },
};

// ---------- homeowner & ADU ----------

export const ADU_TYPES: { key: string; label: string; cost: number }[] = [
  { key: "garage", label: "Garage conversion", cost: 65000 },
  { key: "basement", label: "Basement suite", cost: 48000 },
  { key: "cottage", label: "Backyard cottage", cost: 160000 },
];

/** Renting rooms in the home you live in: rough monthly costs are utilities share, supplies and an insurance rider. */
export function homeRooms(rooms: number, price: number) {
  const income = rooms * price;
  const costs = rooms * 140 + 120;
  return { income, costs, net: income - costs, year: (income - costs) * 12 };
}

/** An ADU or converted space, paid for in cash or with a 15-year home equity line at 8.5%. */
export function aduPlan(rooms: number, price: number, cost: number) {
  const net = rooms * price - rooms * 120;
  const loan = monthlyPayment(cost, 8.5, 15);
  return { net, paybackMonths: net > 0 ? Math.ceil(cost / net) : null, loan, afterLoan: net - loan };
}
