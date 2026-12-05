// Alerts: the news the team, and referral partners, need without opening CoBunk. Pure functions, tested in
// alerts.test.ts; the server (functions/src/alerts-send.ts) sends them by email and text every 5 minutes, and
// every open team app shows them under Alerts.
//
//   tickAlerts      what happened since the last look (most of it the same events Automations & AI starts
//                   from, workflows.ts eventsFor) becomes alert records, once each (the id comes from the
//                   event). Nothing from before alerts were first switched on, and nothing older than 3 days.
//   the rules       Settings › Alerts: for each alert, who gets it (by team role) and how: in the app, email,
//                   text. Urgent ones (an emergency at a house) text even in quiet hours.
//   partner alerts  beds opening, to every referral partner who wants them, by their own choice of email,
//                   text and their partner portal (Person.partnerAlerts). Partners who asked for the weekly
//                   list (`weekly`, from their portal or the website's referral form) also get one email
//                   every Monday with every open and soon-open bed, even when nothing is open.

import type { AppState, House, ID, ISO, Person, TaskOwner } from "./types";
import type { TriggerKind } from "./workflow-types";
import { eventsFor } from "./workflows";
import { postingOf } from "./fb-posting";
import { addDays, dayString } from "./ops";
import { anyRoom, bedsThatFit, dayLabel, wantsOf } from "./referral-fit";
import { bedChoices } from "./ops-fill";
import { nextForBed } from "./joining";

export type AlertKey =
  | "emergency"
  | "member_problem"
  | "new_application"
  | "partner_referral"
  | "owner_replied"
  | "rent_late"
  | "move_in_soon"
  | "move_out"
  | "bed_open"
  | "doc_signed"
  | "doc_declined"
  | "lease_ending"
  | "landlord_rent_due"
  | "facebook_stopped";
export type AlertKind = AlertKey | "partner_beds";
export type AlertChannel = "app" | "email" | "text";
export type AlertGroup = "Houses" | "Members" | "Leads" | "Money" | "System";

export type AlertDef = { key: AlertKey; label: string; when: string; group: AlertGroup; roles: TaskOwner[]; app: boolean; email: boolean; text: boolean; urgent?: boolean };

/** Every team alert, most urgent first, with who gets it and how until you change it. */
export const ALERT_DEFS: AlertDef[] = [
  { key: "emergency", label: "Emergency at a house", when: "Right away, even in quiet hours: a report of water, gas, smoke, fire, no heat or a break-in, or an incident", group: "Houses", roles: ["Owner", "House manager"], app: true, email: true, text: true, urgent: true },
  { key: "member_problem", label: "A member reported a problem", when: "Right away. It's in Repairs & safety", group: "Houses", roles: ["House manager", "Owner"], app: true, email: true, text: false },
  { key: "new_application", label: "New application", when: "Right away", group: "Members", roles: ["VA", "Owner"], app: true, email: true, text: false },
  { key: "partner_referral", label: "A partner referred someone", when: "Right away", group: "Members", roles: ["VA", "Owner"], app: true, email: true, text: false },
  { key: "move_in_soon", label: "Move-in coming up", when: "3 days before", group: "Members", roles: ["House manager"], app: true, email: false, text: true },
  { key: "move_out", label: "Move-out today", when: "The morning of", group: "Members", roles: ["House manager"], app: true, email: false, text: false },
  { key: "bed_open", label: "A bed is open", when: "When it opens", group: "Houses", roles: ["Owner", "VA"], app: true, email: false, text: false },
  { key: "owner_replied", label: "A landlord replied", when: "Right away", group: "Leads", roles: ["VA", "Owner"], app: true, email: true, text: false },
  { key: "rent_late", label: "Rent is late", when: "The day after the grace days", group: "Money", roles: ["Bookkeeper", "Owner"], app: true, email: true, text: false },
  { key: "landlord_rent_due", label: "Landlord rent coming due", when: "Before it's due", group: "Money", roles: ["Owner", "Bookkeeper"], app: true, email: true, text: false },
  { key: "doc_signed", label: "A document was signed", when: "Right away", group: "Members", roles: ["VA"], app: true, email: false, text: false },
  { key: "doc_declined", label: "A document was declined", when: "Right away", group: "Members", roles: ["VA", "Owner"], app: true, email: true, text: false },
  { key: "lease_ending", label: "A house lease is ending", when: "60 days before", group: "Houses", roles: ["Owner"], app: true, email: true, text: false },
  { key: "facebook_stopped", label: "Facebook posting stopped", when: "When Facebook shows a warning", group: "System", roles: ["Owner"], app: true, email: true, text: false },
];
export const DEF: Record<AlertKey, AlertDef> = Object.fromEntries(ALERT_DEFS.map((d) => [d.key, d])) as Record<AlertKey, AlertDef>;
export const TEAM_ROLES: TaskOwner[] = ["Owner", "VA", "House manager", "Bookkeeper"];

/** Settings › Alerts: your changes to one alert. */
export type AlertChoice = { app: boolean; email: boolean; text: boolean; roles: TaskOwner[] };
/**
 * A partner's own choice for bed alerts. The partner portal is "app". `weekly`: the Monday email with
 * every open bed; it goes by email, so it needs `email` on too.
 */
export type PartnerAlerts = { email: boolean; text: boolean; app: boolean; weekly: boolean };
export const PARTNER_DEFAULT: PartnerAlerts = { email: true, text: false, app: true, weekly: false };

export type Alert = {
  id: ID;
  orgId: ID;
  kind: AlertKind;
  title: string;
  body?: string;
  /** Where to look in CoBunk (or, for a partner alert, in the partner portal). */
  url: string;
  at: ISO;
  /** Team alerts: who gets it. */
  roles?: TaskOwner[];
  /** Partner alerts: the partners it's for. */
  personIds?: ID[];
  urgent?: boolean;
  /** Send it by email / by text (the server does, then fills `sent`). */
  email?: boolean;
  text?: boolean;
  sent?: { email?: ISO; text?: ISO; note?: string };
};

export const ruleOf = (s: AppState, key: AlertKey): AlertChoice => {
  const d = DEF[key];
  const c = s.settings.alertRules?.[key];
  return { app: c?.app ?? d.app, email: c?.email ?? d.email, text: c?.text ?? d.text, roles: c?.roles?.length ? c.roles : d.roles };
};

export function setAlertRule(s: AppState, key: AlertKey, patch: Partial<AlertChoice>): AppState {
  const cur = ruleOf(s, key);
  const next = { ...cur, ...patch };
  if (!next.roles.length) next.roles = cur.roles;
  return { ...s, settings: { ...s.settings, alertRules: { ...(s.settings.alertRules ?? {}), [key]: next } } };
}
export const resetAlertRule = (s: AppState, key: AlertKey): AppState => {
  const { [key]: _gone, ...rest } = s.settings.alertRules ?? {};
  void _gone;
  return { ...s, settings: { ...s.settings, alertRules: rest } };
};

export const partnerAlertsOf = (p: Pick<Person, "partnerAlerts">): PartnerAlerts => ({ ...PARTNER_DEFAULT, ...(p.partnerAlerts ?? {}) });
export function setPartnerAlerts(s: AppState, personId: ID, patch: Partial<PartnerAlerts>): AppState {
  return { ...s, people: s.people.map((p) => (p.id === personId ? { ...p, partnerAlerts: { ...partnerAlertsOf(p), ...patch } } : p)) };
}
/**
 * Referral partners (caseworkers) who asked for the Monday email of open beds and can get it: an email
 * address, and email on (alerts-send.ts checks that again when it sends).
 */
export const weeklyPartners = (s: AppState) => s.people.filter((p) => {
  if (!p.roles.includes("caseworker") || p.unsubscribed || !p.email) return false;
  const a = partnerAlertsOf(p);
  return a.weekly && a.email;
});
/** Referral partners (caseworkers) who get bed alerts somewhere. */
export const bedAlertPartners = (s: AppState) => s.people.filter((p) => p.roles.includes("caseworker") && !p.unsubscribed && (() => { const a = partnerAlertsOf(p); return a.app || a.email || a.text; })());

// ---------- what happened ----------

type Ev = { key: string; at: string; title: string; body?: string; url: string; urgent?: boolean };

/** Words in a member's report (or a repair) that mean someone should look now. */
export const EMERGENCY = /\b(flood(?:ing|ed)?|water (?:pouring|everywhere|leak(?:ing)?)|burst pipe|gas (?:smell|leak)|smell(?:s)? (?:of )?gas|smoke|fire|carbon monoxide|co alarm|no heat|sparks?|electrical fire|break[- ]?in|broken into|someone broke in)\b/i;

const street = (h?: House) => (h ? h.address.replace(/,.*$/, "") : "");
const houseOf = (s: AppState, id?: ID) => s.houses.find((h) => h.id === id);
const nameOf = (s: AppState, id?: ID) => s.people.find((p) => p.id === id)?.name ?? "";
const ev = (s: AppState, kind: TriggerKind, now: string) => eventsFor(s, { kind }, now);

function events(s: AppState, key: AlertKey, now: string): Ev[] {
  switch (key) {
    case "emergency": {
      const out: Ev[] = [];
      for (const r of s.repairs) {
        if (!EMERGENCY.test(`${r.title} ${r.note ?? ""}`)) continue;
        const h = houseOf(s, r.houseId);
        out.push({ key: `repair:${r.id}`, at: r.createdAt, urgent: true, title: `Emergency at ${street(h) || "a house"}: ${r.title}`, body: [r.where, r.note, r.memberId ? `Reported by ${nameOf(s, r.memberId)}` : ""].filter(Boolean).join(" · "), url: "/upkeep" });
      }
      for (const i of s.incidents) {
        if (i.status !== "open") continue;
        const h = houseOf(s, i.houseId);
        out.push({ key: `incident:${i.id}`, at: i.createdAt, urgent: true, title: `Incident at ${street(h) || "a house"}: ${i.kind}`, body: i.summary, url: "/upkeep/safety" });
      }
      return out;
    }
    case "member_problem":
      return s.repairs.filter((r) => r.from === "member" && !EMERGENCY.test(`${r.title} ${r.note ?? ""}`)).map((r) => ({
        key: `repair:${r.id}`, at: r.createdAt,
        title: `${nameOf(s, r.memberId) || "A member"} reported a problem at ${street(houseOf(s, r.houseId)) || "their house"}`,
        body: [r.title, r.where, r.note].filter(Boolean).join(" · "), url: "/upkeep",
      }));
    case "new_application":
    case "partner_referral":
      return s.placements.filter((p) => (key === "partner_referral") === !!p.caseworkerId).map((p) => ({
        key: `app:${p.id}`, at: p.createdAt,
        title: key === "partner_referral" ? `${nameOf(s, p.caseworkerId) || "A partner"} referred ${nameOf(s, p.personId) || "someone"}` : `New application: ${nameOf(s, p.personId) || "someone"}`,
        body: houseOf(s, p.houseId) ? `For ${street(houseOf(s, p.houseId))}` : referralBody(s, p), url: `/members/${p.personId}`,
      }));
    case "owner_replied":
      return ev(s, "owner_replied", now).map((e) => ({ key: e.key, at: e.at, title: `${nameOf(s, e.subject.personId) || "A landlord"} replied${e.label ? ` about ${e.label}` : ""}`, body: s.messages.find((m) => `reply:${m.id}` === e.key)?.body.slice(0, 200), url: "/inbox" }));
    case "rent_late":
      return ev(s, "rent_late", now).map((e) => ({ key: e.key, at: e.at, title: `Rent is late: ${e.label}`, url: "/money" }));
    case "move_in_soon":
      return ev(s, "move_in_soon", now).map((e) => ({ key: e.key, at: e.at, title: `${e.label || "A member"} moves in on ${e.key.split(":").pop()}`, body: street(houseOf(s, e.subject.houseId)) || undefined, url: e.subject.personId ? `/members/${e.subject.personId}` : "/members" }));
    case "move_out":
      return ev(s, "move_out", now).map((e) => ({ key: e.key, at: e.at, title: `Move-out today: ${e.label}`, url: e.subject.houseId ? `/houses/${e.subject.houseId}` : "/houses" }));
    case "bed_open":
      return ev(s, "room_opens", now).map((e) => ({ key: e.key, at: e.at, title: `A bed is open: ${e.label}`, body: nextInLine(s, now, e.at), url: "/members/beds" }));
    case "doc_signed":
      return ev(s, "doc_signed", now).map((e) => ({ key: e.key, at: e.at, title: `Signed: ${e.label}`, url: "/documents" }));
    case "doc_declined":
      return ev(s, "doc_declined", now).map((e) => ({ key: e.key, at: e.at, title: `Declined: ${e.label}`, url: "/documents" }));
    case "lease_ending":
      return ev(s, "lease_ending", now).map((e) => ({ key: e.key, at: e.at, title: `The lease at ${e.label} ends on ${e.key.split(":").pop()}`, body: "Talk to the landlord about renewing.", url: e.subject.houseId ? `/houses/${e.subject.houseId}` : "/houses" }));
    case "landlord_rent_due":
      return ev(s, "landlord_rent_due", now).map((e) => ({ key: e.key, at: e.at, title: `Landlord rent coming due: ${e.label}`, url: "/money" }));
    case "facebook_stopped": {
      const h = postingOf(s).halted;
      return h ? [{ key: `fb:${h.at}`, at: h.at, title: "Facebook posting stopped", body: `${h.reason}. Check the Facebook account, then press Resume in Post on Facebook.`, url: "/listings" }] : [];
    }
  }
}

/** A referral with no house yet: what they want and how many beds fit ("Wants a shared room, as soon as possible. 2 beds fit."). */
function referralBody(s: AppState, p: AppState["placements"][number]): string | undefined {
  const w = wantsOf(p);
  const room = anyRoom(p.fields.room) ? "any room" : p.fields.room?.toLowerCase();
  const by = p.fields.moveInDate ? `by ${dayLabel(p.fields.moveInDate)}` : "";
  const want = [room, p.fields.when?.toLowerCase(), by, p.fields.area && p.fields.area !== "Either" ? `in ${p.fields.area}` : ""].filter(Boolean).join(", ");
  if (!want) return undefined;
  const n = bedsThatFit(s, w).length;
  return `Wants: ${want}. ${n ? `${n} ${n === 1 ? "bed fits" : "beds fit"}.` : "No open bed fits yet: tell their caseworker today."}`;
}

/** Who's waiting and best fits a bed opening then, up to three ("Next in line: Ana R., Sam T."). */
function nextInLine(s: AppState, now: ISO, at: ISO): string | undefined {
  const up = nextForBed(s, now, at.slice(0, 10)).slice(0, 3).map((x) => x.person.name);
  return up.length ? `Next in line: ${up.join(", ")}.` : undefined;
}

/** Beds opening, one alert per house and day, for partners: city, street, price, when. Never who lives there. */
function partnerBedEvents(s: AppState, now: string): Ev[] {
  const byHouse = new Map<string, { h: House; at: string; n: number; price: number }>();
  for (const e of ev(s, "room_opens", now)) {
    const h = houseOf(s, e.subject.houseId);
    if (!h) continue;
    const bed = h.rooms.flatMap((r) => r.beds).find((b) => b.id === e.subject.bedId);
    const k = `${h.id}:${e.at.slice(0, 10)}`;
    const cur = byHouse.get(k);
    if (cur) { cur.n += 1; if (bed?.price) cur.price = cur.price ? Math.min(cur.price, bed.price) : bed.price; if (e.at > cur.at) cur.at = e.at; }
    else byHouse.set(k, { h, at: e.at, n: 1, price: bed?.price ?? 0 });
  }
  return [...byHouse.entries()].map(([k, x]) => ({
    key: `beds:${k}`, at: x.at,
    title: `${x.n} ${x.n === 1 ? "bed" : "beds"} open in ${x.h.city || "your area"}`,
    body: [`Near ${street(x.h).replace(/^\s*\d+[a-z]?\s+/i, "")}`, x.price ? `from $${x.price.toLocaleString("en-US")} a month` : "", "furnished, utilities and Wi-Fi included"].filter(Boolean).join(" · "),
    url: "/partner/beds",
  }));
}

/** The Monday (UTC) of the week `now` falls in, as YYYY-MM-DD. */
export function mondayOf(now: string): string {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7))).toISOString().slice(0, 10);
}
/** When the weekly list goes out: Monday at 13:00 UTC (8 or 9 in the morning on the East Coast). */
export const weeklyAt = (monday: string) => `${monday}T13:00:00.000Z`;
const WEEKLY_CITIES = 8;

/**
 * The Monday list for partners: every open and soon-open bed, one line per city with the lowest price
 * ("Rock Hill · 2 beds from $195 a month"). Sent even when nothing is open, so they know. Never who lives there.
 */
function weeklyBedsEvent(s: AppState, monday: string): Ev {
  const byCity = new Map<string, { city: string; n: number; soon: number; price: number }>();
  for (const c of bedChoices(s)) {
    const h = c.house;
    const city = h.city?.trim() || (street(h) ? `Near ${street(h).replace(/^\s*\d+[a-z]?\s+/i, "")}` : "Your area");
    const k = city.toLowerCase();
    const cur = byCity.get(k) ?? { city, n: 0, soon: 0, price: 0 };
    cur.n += 1;
    if (c.when !== "Open now") cur.soon += 1;
    if (c.bed.price > 0) cur.price = cur.price ? Math.min(cur.price, c.bed.price) : c.bed.price;
    byCity.set(k, cur);
  }
  const cities = [...byCity.values()].sort((a, b) => b.n - a.n || a.city.localeCompare(b.city));
  const total = cities.reduce((n, c) => n + c.n, 0);
  const soonWords = (c: { n: number; soon: number }) => (!c.soon ? "" : c.soon === c.n ? (c.n === 1 ? " (opens soon)" : " (opening soon)") : ` (${c.soon} opening soon)`);
  const lines = cities.slice(0, WEEKLY_CITIES).map((c) =>
    `${c.city} · ${c.n} ${c.n === 1 ? "bed" : "beds"}${c.price ? ` from $${c.price.toLocaleString("en-US")} a month` : ""}${soonWords(c)}`);
  const more = cities.length - WEEKLY_CITIES;
  if (more > 0) lines.push(`And ${more} more ${more === 1 ? "city" : "cities"} in your partner portal.`);
  return {
    key: `weekly:${monday}`, at: weeklyAt(monday), url: "/partner/beds",
    title: total ? `Open beds this week: ${total}` : "No open beds this week",
    body: total
      ? [...lines, "Furnished, utilities and Wi-Fi included."].join("\n")
      : "Nothing is open or opening soon right now. You'll get this list again next Monday.",
  };
}

// ---------- the tick ----------

const KEEP_DAYS = 30;
const MAX_KEEP = 400;
const LOOK_BACK_DAYS = 3;

/** A record id from the alert and the event: the same thing never makes two alerts. */
export const alertId = (kind: AlertKind, key: string) => `al-${kind}-${key}`.replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 300);

/**
 * New alerts for what happened since the last look. The first time it runs it only notes the time, so
 * a company's history never floods anyone. Returns the same state when nothing changed.
 */
export function tickAlerts(s: AppState, now: string): AppState {
  const since = s.settings.alertsSince;
  if (!since) return { ...s, settings: { ...s.settings, alertsSince: now } };
  const from = [since, new Date(Date.parse(now) - LOOK_BACK_DAYS * 86_400_000).toISOString()].sort().pop()!;
  const have = new Set(s.alerts.map((a) => a.id));
  const fresh: Alert[] = [];
  const add = (a: Alert) => { if (!have.has(a.id)) { have.add(a.id); fresh.push(a); } };
  const inWindow = (at: string) => at >= from && at <= now;

  for (const d of ALERT_DEFS) {
    const r = ruleOf(s, d.key);
    if (!r.app && !r.email && !r.text) continue;
    for (const e of events(s, d.key, now)) {
      if (!inWindow(e.at)) continue;
      // An emergency report is also a member's problem: one alert, the urgent one.
      if (d.key === "member_problem" && have.has(alertId("emergency", e.key))) continue;
      add(clean({ id: alertId(d.key, e.key), orgId: s.org.id, kind: d.key, title: e.title.slice(0, 200), body: e.body?.slice(0, 500), url: e.url, at: e.at, roles: r.roles, urgent: d.urgent || e.urgent || undefined, email: r.email || undefined, text: r.text || undefined }));
    }
  }
  const partners = bedAlertPartners(s);
  if (partners.length) {
    for (const e of partnerBedEvents(s, now)) {
      if (!inWindow(e.at)) continue;
      const ids = partners.map((p) => p.id);
      add(clean({ id: alertId("partner_beds", e.key), orgId: s.org.id, kind: "partner_beds", title: e.title, body: e.body, url: e.url, at: e.at, personIds: ids, email: partners.some((p) => partnerAlertsOf(p).email) || undefined, text: partners.some((p) => partnerAlertsOf(p).text) || undefined }));
    }
  }
  // The weekly list: once a week (its id has the Monday in it), only from Monday 13:00 UTC, and never for a
  // week from before alerts were on or older than the look-back. Email only; alerts-send.ts checks each
  // partner's email choice.
  const weekly = weeklyPartners(s);
  const monday = mondayOf(now);
  if (weekly.length && inWindow(weeklyAt(monday))) {
    const e = weeklyBedsEvent(s, monday);
    add(clean({ id: alertId("partner_beds", e.key), orgId: s.org.id, kind: "partner_beds", title: e.title, body: e.body, url: e.url, at: e.at, personIds: weekly.map((p) => p.id), email: true }));
  }

  const cutoff = addDays(dayString(new Date(now)), -KEEP_DAYS);
  const kept = s.alerts.filter((a) => a.at.slice(0, 10) >= cutoff);
  if (!fresh.length && kept.length === s.alerts.length) return s;
  const all = [...fresh.sort((a, b) => b.at.localeCompare(a.at)), ...kept].slice(0, MAX_KEEP);
  return { ...s, alerts: all };
}

/** Firestore drops undefined fields: drop them here too, so a saved alert compares equal. */
const clean = (a: Alert): Alert => JSON.parse(JSON.stringify(a)) as Alert;

// ---------- reading them ----------

/** The alerts for someone in this team role (everything for "all"), newest first. */
export function alertsFor(s: AppState, role: TaskOwner | "all"): Alert[] {
  return s.alerts.filter((a) => a.kind !== "partner_beds" && (role === "all" || (a.roles ?? []).includes(role)) && ruleOf(s, a.kind as AlertKey).app)
    .sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent) || b.at.localeCompare(a.at));
}

/** A partner's bed alerts for their portal, newest first. */
export function partnerAlertsFor(s: AppState, personId: ID, now: string): { title: string; body?: string; at: string }[] {
  const p = s.people.find((x) => x.id === personId);
  if (!p || !partnerAlertsOf(p).app) return [];
  const from = addDays(dayString(new Date(now)), -14);
  return s.alerts.filter((a) => a.kind === "partner_beds" && a.personIds?.includes(personId) && a.at.slice(0, 10) >= from)
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)
    .map((a) => clean({ title: a.title, body: a.body, at: a.at } as unknown as Alert) as unknown as { title: string; body?: string; at: string });
}

/** The team role CoBunk's account roles stand for. */
export const ROLE_OWNER: Record<"owner" | "va" | "manager" | "bookkeeper", TaskOwner> = { owner: "Owner", va: "VA", manager: "House manager", bookkeeper: "Bookkeeper" };

/** "8:15 PM" in the company's time zone is inside quiet hours (Settings › Alerts). */
export function inQuiet(s: Pick<AppState, "settings">, now: string): boolean {
  const tz = s.settings.alertsTimeZone || "America/New_York";
  const mins = (hhmm: string) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const from = mins(s.settings.quietFrom), to = mins(s.settings.quietTo);
  if (from === null || to === null || from === to) return false;
  let hm: number;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now));
    hm = Number(parts.find((p) => p.type === "hour")?.value ?? 0) * 60 + Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  } catch { return false; }
  return from < to ? hm >= from && hm < to : hm >= from || hm < to;
}

/** What a bed alert says to a referral partner, by email or text. */
export function partnerAlertText(a: Pick<Alert, "title" | "body">, origin: string, orgName: string): { subject: string; text: string; sms: string } {
  const link = `${origin.replace(/\/+$/, "")}/partner/beds`;
  return {
    subject: `${a.title} · ${orgName}`,
    text: [
      `${a.title}.`, a.body ?? "", "",
      `See the open beds and refer someone: ${link}`, "",
      `You get this because you're a referral partner of ${orgName}. To change how you hear about open beds, or to stop, open your partner portal (${link}) and choose Bed alerts, or reply to this email.`,
    ].filter((x, i, all) => x || (i > 0 && all[i - 1])).join("\n"),
    sms: `${orgName}: ${a.title}. ${a.body ? `${a.body}. ` : ""}Refer someone: ${link}`.slice(0, 320),
  };
}

/** What an alert says in an email or a text. */
export function alertText(a: Pick<Alert, "title" | "body" | "url">, origin: string, orgName: string): { subject: string; text: string; sms: string } {
  const link = `${origin.replace(/\/+$/, "")}${a.url}`;
  return {
    subject: a.title,
    text: [a.title, a.body ?? "", "", `Open it in CoBunk: ${link}`, "", `${orgName} · You get this because of your alert settings in CoBunk (Settings › Alerts).`].filter((x, i, all) => x || (i > 0 && all[i - 1])).join("\n"),
    sms: `${orgName}: ${a.title}${a.body ? `. ${a.body}` : ""} ${link}`.slice(0, 320),
  };
}

/**
 * A partner changes how they get bed alerts, in their portal. Turning texts on is them asking for texts,
 * so it's their consent; a mobile number they type is saved on their record.
 */
export function choosePartnerAlerts(s: AppState, personId: ID, patch: Partial<PartnerAlerts> & { phone?: string }): AppState {
  const { phone, ...choice } = patch;
  return {
    ...s,
    people: s.people.map((p) => {
      if (p.id !== personId) return p;
      const next: Person = { ...p, partnerAlerts: { ...partnerAlertsOf(p), ...choice } };
      if (phone) next.phone = phone;
      if (choice.text) next.textOk = true;
      return next;
    }),
  };
}

/** What's wrong with a partner's choice before it's saved, or null. */
export function partnerChoiceProblem(p: Pick<Person, "email" | "phone">, patch: Partial<PartnerAlerts> & { phone?: string }): string | null {
  if ((patch.email || patch.weekly) && !p.email) return "The team doesn't have an email address for you yet. Send them a message to add it.";
  const digits = (patch.phone ?? p.phone ?? "").replace(/\D/g, "");
  if (patch.text && (digits.length < 10 || digits.length > 11)) return "Add your mobile number for texts.";
  return null;
}
