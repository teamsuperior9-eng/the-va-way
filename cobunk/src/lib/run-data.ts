// Upkeep, documents and inbox: read helpers and fixed lists. Changes live in ops-run.ts.

import type { AppState, Channel, House, Message, Person, SafetyItem, TurnoverCheck } from "./types";
import { addDays } from "./ops";
import { addMonthsToDay, daysBetween } from "./money";
import { bedsOf } from "./ops";

// ---------- safety ----------

function short(iso: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Date(iso.slice(0, 10) + "T12:00:00").toLocaleDateString("en-US", opts);
}

export const SAFETY_ITEMS: { key: SafetyItem; label: string }[] = [
  { key: "smoke", label: "Smoke alarms" },
  { key: "co", label: "CO alarms" },
  { key: "extinguisher", label: "Fire extinguisher" },
  { key: "exits", label: "Exits clear" },
];

export type SafetyCell = { text: string; tone: "g" | "y" | "r"; next?: string };

/** Monthly checks: OK until a week before the next one is due. Extinguishers also expire. */
export function safetyCell(s: AppState, houseId: string, item: SafetyItem, today: string): SafetyCell {
  const log = s.safety.find((x) => x.houseId === houseId);
  const last = log?.checked[item];
  if (item === "extinguisher" && log?.extinguisherExpires && log.extinguisherExpires < today) {
    return { text: `Expired ${short(log.extinguisherExpires, { month: "short" })}`, tone: "r" };
  }
  if (!last) return { text: "Never checked", tone: "r" };
  const next = addMonthsToDay(last, 1);
  if (next < today) return { text: `Overdue since ${short(next)}`, tone: "r", next };
  if (daysBetween(today, next) <= 7) return { text: `Due ${short(next)}`, tone: "y", next };
  return { text: "OK", tone: "g", next };
}

export function lastSafety(s: AppState, houseId: string) {
  const log = s.safety.find((x) => x.houseId === houseId);
  const dates = Object.values(log?.checked ?? {}).filter(Boolean) as string[];
  return dates.sort().at(-1);
}

export function safetyHouses(s: AppState) {
  return s.houses.filter((h) => h.status === "open" || h.status === "full" || h.status === "launching");
}

/** Houses where any check is due within a week, overdue or expired. */
export function safetyDue(s: AppState, today: string) {
  return safetyHouses(s).filter((h) => SAFETY_ITEMS.some((i) => safetyCell(s, h.id, i.key, today).tone !== "g"));
}

// ---------- renewals ----------

export function renewals(s: AppState, today: string) {
  return s.houses
    .filter((h) => h.lease)
    .map((h) => ({ house: h, end: h.lease!.end, days: daysBetween(today, h.lease!.end), lease: h.lease! }))
    .sort((a, b) => a.days - b.days);
}

export function renewalNote(days: number, increase?: string) {
  if (days < 0) return "Ended: renew or plan the move-out";
  if (days <= 60) return "Ask the landlord about renewing now";
  if (increase) return `Rent ${increase} in the lease`;
  return "Nothing to do yet";
}

// ---------- turnovers ----------

export const TURNOVER_CHECKS: { key: TurnoverCheck; label: string; hint?: string }[] = [
  { key: "inspection", label: "Move-out inspection with photos", hint: "Same angles as the move-in photos." },
  { key: "keys", label: "Keys returned" },
  { key: "deposit", label: "Deposit returned, or charges itemized", hint: "Settle it in Money › Deposits. Check your state's deadline." },
  { key: "clean", label: "Deep clean the room" },
  { key: "linens", label: "Fresh white linens and pillow" },
  { key: "reopen", label: "Reopen the bed and offer it to the waitlist" },
];

// ---------- documents ----------

export type DocTemplate = { key: string; group: "members" | "landlords"; title: string; what: string; status: "ready" | "lawyer" | "tool"; href?: string; linkLabel?: string; signs: "one" | "both" | "none" };

export const DOC_TEMPLATES: DocTemplate[] = [
  { key: "membership", group: "members", title: "Membership agreement · month-to-month", what: "Fills in the address, start date, fee, due date, deposit and member name. Sets the late fee and returned-payment fee from Money.", status: "lawyer", signs: "one" },
  { key: "rules", group: "members", title: "House rules", what: "Quiet hours, guests, chores, cleaning, smoking. Signed at move-in.", status: "tool", href: "/launch/rules", linkLabel: "Edit rules", signs: "one" },
  { key: "poster", group: "members", title: "House rules poster", what: "Built from your rules in 3 styles and 3 print sizes, with emergency numbers.", status: "tool", href: "/launch/rules", linkLabel: "Make a poster", signs: "none" },
  { key: "inspection", group: "members", title: "Move-in / move-out inspection", what: "Room condition with photos, signed by the member.", status: "ready", signs: "one" },
  { key: "consent", group: "members", title: "Background check consent", what: "Signed before any check. Keeps the decision to your written rules.", status: "ready", signs: "one" },
  { key: "application", group: "landlords", title: "Business rental application", what: "Filled with your company info for the landlord to approve after the tour.", status: "ready", signs: "one" },
  { key: "lease", group: "landlords", title: "Company lease", what: "The landlord's lease or yours. 12 or 24 months, room rental allowed.", status: "lawyer", signs: "both" },
  { key: "permission", group: "landlords", title: "Permission to rent by the room", what: "One page the landlord signs before the lease.", status: "lawyer", signs: "one" },
  { key: "loi", group: "landlords", title: "Letter of intent · lease or purchase", what: "Made from the offer step of a deal.", status: "tool", href: "/deals", linkLabel: "Open deals", signs: "none" },
  { key: "onepager", group: "landlords", title: "Company one-pager for landlords", what: "Who you are, how the lease works, insurance.", status: "ready", signs: "none" },
];

export const DOC_STATUS: Record<string, { text: string; tone: string }> = {
  draft: { text: "Not sent", tone: "" },
  sent: { text: "Sent", tone: "b" },
  opened: { text: "Opened, not signed", tone: "y" },
  signed: { text: "Signed", tone: "g" },
  signed_both: { text: "Signed by both", tone: "g" },
  declined: { text: "Declined", tone: "r" },
  voided: { text: "Voided", tone: "" },
};

export function docSignMessage(s: AppState, title: string, person?: Person, house?: House) {
  const first = person?.name.split(" ")[0] ?? "there";
  return `Hi ${first}, this is ${s.org.name}. Here is the ${title.toLowerCase()}${house ? ` for ${house.address}` : ""}. Please read it, sign where marked and send it back. Call or text me with any questions.`;
}

// ---------- inbox ----------

export type InboxGroup = "all" | "landlords" | "caseworkers" | "members" | "applicants";

export function groupOf(p?: Person): Exclude<InboxGroup, "all"> | "team" {
  if (!p) return "team";
  if (p.roles.includes("landlord") || p.roles.includes("owner_lead")) return "landlords";
  if (p.roles.includes("caseworker")) return "caseworkers";
  if (p.roles.includes("member")) return "members";
  if (p.roles.includes("applicant")) return "applicants";
  return "team";
}

export const GROUP_LABEL: Record<InboxGroup | "team", string> = { all: "All", landlords: "Landlords", caseworkers: "Caseworkers", members: "Members", applicants: "Applicants", team: "Team" };

export const CHANNEL_LABEL: Record<Channel, string> = { email: "Email", text: "Text", call: "Call", voicemail: "Voicemail", app: "App" }; // app: sent from the member app or the partner portal

/** The house a person is about: where they live, the house they own, or the bed they're matched to. */
export function houseFor(s: AppState, p: Person): House | undefined {
  return (
    s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === p.id))) ??
    s.houses.find((h) => h.ownerId === p.id) ??
    s.houses.find((h) => h.id === s.placements.find((x) => x.personId === p.id && x.status === "active")?.houseId)
  );
}

export type Thread = { person: Person; last: Message; unread: number; house?: House; group: ReturnType<typeof groupOf> };

export function threads(s: AppState): Thread[] {
  const by = new Map<string, Message[]>();
  for (const m of s.messages) by.set(m.personId, [...(by.get(m.personId) ?? []), m]);
  const out: Thread[] = [];
  for (const [pid, list] of by) {
    const person = s.people.find((p) => p.id === pid);
    if (!person) continue;
    const sorted = [...list].sort((a, b) => a.at.localeCompare(b.at));
    out.push({ person, last: sorted.at(-1)!, unread: list.filter((m) => m.dir === "in" && !m.read).length, house: houseFor(s, person), group: groupOf(person) });
  }
  return out.sort((a, b) => b.last.at.localeCompare(a.last.at));
}

export function unreadCount(s: AppState) {
  return s.messages.filter((m) => m.dir === "in" && !m.read).length;
}

/** Ready-made replies for the person's role. Templates, not AI: you review every word. */
export function suggestedReplies(s: AppState, p: Person): { label: string; body: string }[] {
  const first = p.name.split(" ")[0];
  const g = groupOf(p);
  const h = houseFor(s, p);
  const sign = `\n\n${s.org.ownerName}, ${s.org.name}`;
  const open = s.houses.filter((x) => x.status === "open" || x.status === "full").flatMap((x) => x.rooms.flatMap((r) => r.beds.filter((b) => b.status === "open").map((b) => ({ x, b }))));
  const prices = open.map((o) => o.b.price);
  const range = prices.length ? `$${Math.min(...prices).toLocaleString()} to $${Math.max(...prices).toLocaleString()}` : "";
  if (g === "landlords") {
    return [
      { label: "Send insurance and book a walk-through", body: `Hi ${first}, thanks for getting back to me. I've attached our liability insurance certificate, and we'll name you as additional insured once we sign. We'd have up to ${h ? bedsOf(h).total || h.bedrooms : "one person per bedroom"} working adults, within the city's limit. Does Thursday at 10am or Saturday at 11am work for a walk-through?${sign}` },
      { label: "Explain the company lease", body: `Hi ${first}, here's how it works: our company signs a 12- or 24-month lease and pays the full rent on time every month, even when a room is empty. We furnish the house, manage it and handle small repairs. Happy to answer anything.${sign}` },
      { label: "Follow up", body: `Hi ${first}, just following up on ${h?.address ?? "your house"}. Is it still available? We'd love to set up a time to see it.${sign}` },
    ];
  }
  if (g === "caseworkers") {
    return [
      { label: "Share open beds", body: `Hi ${first}, we have ${open.length} bed${open.length === 1 ? "" : "s"} open now${range ? ` at ${range} a month` : ""}, furnished with utilities and Wi-Fi included. Send me anyone who's ready and I'll get them on the waitlist today.${sign}` },
      { label: "Client update", body: `Hi ${first}, a quick update on your client: they're moving through our steps and I'll let you know as soon as anything changes.${sign}` },
    ];
  }
  if (g === "members") {
    return [
      { label: "Rent reminder", body: `Hi ${first}, a friendly reminder that rent is due. You can pay the usual way, or reply if you need to talk about a payment plan. Thanks!` },
      { label: "Repair on the way", body: `Hi ${first}, thanks for letting us know. We've scheduled the repair and will text you before anyone comes by.` },
      { label: "House meeting", body: `Hi ${first}, we're having a short house meeting this week. Please come if you can: we'll go over chores and any questions.` },
    ];
  }
  if (g === "applicants") {
    return [
      { label: "Yes, a room is open", body: `Hi ${first}, yes, we have ${open.length ? `${open.length} room${open.length === 1 ? "" : "s"} open${range ? ` at ${range} a month` : ""}` : "rooms opening soon"}, furnished with utilities and Wi-Fi. The next step is a short application. When could you talk for 10 minutes?${sign}` },
      { label: "Next steps", body: `Hi ${first}, thanks for applying. Next we need a photo ID and proof of income (pay stubs, a benefits letter or an award letter all count the same). Reply here when you have them.${sign}` },
    ];
  }
  return [{ label: "Quick reply", body: `Hi ${first}, thanks for your message. I'll get back to you shortly.${sign}` }];
}

export function deadlineFrom(start: string, days: number) {
  return addDays(start, days);
}
