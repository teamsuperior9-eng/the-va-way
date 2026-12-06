// The member app: what a member (resident) sees about their own room, rent and repairs.
// Pure functions with tests.
//
// A member never reads the company's records. With accounts on, the team's app writes one
// "portal" document per member who has access (orgs/{orgId}/portal/{personId}) holding only
// what that member may see, and keeps it current as records change. Sample mode builds the
// same thing straight from the sample company.

import type { AppState, Channel, DepositStatus, Message, PayMethod, PlacementStatus, RentAccount, RentPlanKind, Repair, RepairStatus } from "./types";
import { bedLabel, WEEKDAY } from "./money";
import { dayString, uid } from "./ops";
import { placementStage, type StageKey } from "./stages";
import { portalCleaning, type PortalCleaning } from "./cleaning";
import { toSignFor } from "./signing";
import type { PayKind, PayLink } from "./pay-links";
import { profileOf } from "./company-profile";
import { rentLinkOk } from "./rent-link";
import { currentAccount as current, dueRows, liveCharges, toPay, total, type DueRow } from "../../functions/src/rent";

export type PortalRepair = { id: string; title: string; where?: string; note?: string; photos?: string[]; status: RepairStatus; when?: string; doneOn?: string; createdAt: string };
export type PortalPayment = { id: string; amount: number; on: string; forDue: string; charge?: string; method: PayMethod; label?: string };
export type PortalAccount = Pick<RentAccount, "id" | "plan" | "amount" | "dueDay" | "startOn" | "first" | "endOn" | "payer" | "autopay" | "charges">;

export type Portal = {
  personId: string;
  name: string;
  orgName: string;
  house?: { id: string; address: string; city: string; bed: string };
  manager?: { name: string; phone?: string };
  rules: { t: string; d: string }[];
  payHow: string;
  /** The company's own pay-rent link (Settings › Business setup › Link to pay), opened by Pay rent (rent-link.ts). */
  rentLink?: string;
  graceDays: number;
  lateFee: number;
  account?: PortalAccount;
  payments: PortalPayment[];
  deposit?: { amount: number; status: DepositStatus; returnBy?: string };
  repairs: PortalRepair[];
  /** Documents waiting for their signature (signing.ts). */
  toSign?: { token: string; title: string; sentOn: string }[];
  /** Their house's chore chart this week, the house lead, the cleaning fee and the monthly list (cleaning.ts). */
  cleaning?: PortalCleaning;
  /** Written notice running now (membership-end.ts), and the days of notice the Member Agreement asks for. */
  notice?: PortalNotice;
  noticeDays?: number;
  /** Notice they sent from the member app that the team hasn't saved yet. `held`: the team will write to them about it. */
  noticeSent?: { moveOutOn: string; at: string; held: boolean };
  /** Their way in: the Member Application and the placement steps to a bed (placement-steps.ts). */
  moveIn?: PortalMoveIn;
  /** Documents they've signed, newest first. */
  signed?: { title: string; signedOn: string; token?: string }[];
  /** Their conversation with the team: texts, emails and member app messages (not calls). */
  messages?: PortalMessage[];
  /** Hold payments and deposits sent to them as pay links (pay-links.ts): open ones, and ones paid lately. */
  payLinks?: PortalPayLink[];
};

export type PortalPayLink = { token: string; kind: PayKind; amount: number; dueOn?: string; paidAt?: string; payerName: string; createdAt: string };

/** How long a paid pay link stays on the member's page, as a receipt. */
export const PAID_LINK_DAYS = 60;

/** A member's pay links: not taken back, and either open or paid in the last PAID_LINK_DAYS days. Newest first. */
export function portalPayLinks(links: PayLink[], orgId: string, personId: string, now: string): PortalPayLink[] {
  const since = new Date(Date.parse(now) - PAID_LINK_DAYS * 86400000).toISOString();
  return links
    .filter((l) => l.orgId === orgId && l.personId === personId && !l.cancelledAt && (!l.paidAt || l.paidAt >= since))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10)
    .map((l) => ({ token: l.token, kind: l.kind, amount: l.amount, dueOn: l.dueOn, paidAt: l.paidAt, payerName: l.payerName, createdAt: l.createdAt }));
}

export type PortalNotice = { by: "member" | "company"; givenOn: string; moveOutOn: string; days: number };
/** `stage` is the team's own stage for them (stages.ts › placementStage), so the member app and Members agree. */
export type PortalMoveIn = { status: PlacementStatus; step: number; completed: number[]; appliedOn?: string; movedInOn?: string; decision?: "approved" | "declined"; stage?: StageKey };
export type PortalMessage = { id: string; dir: "in" | "out"; channel: Channel; at: string; body: string; subject?: string };

/** The rent account a member pays on now: the newest one, preferring one they haven't moved out of. */
function currentAccount(s: AppState, personId: string) {
  return current(s.accounts, personId);
}

/** Removes undefined fields, the same way Firestore stores them, so documents compare equal. */
function clean<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/**
 * Everything a member may see. Undefined if they aren't in the records.
 * `links`: the company's pay links, which live outside the records (pay-link-store.ts).
 */
export function buildPortal(s: AppState, personId: string, links: PayLink[] = []): Portal | undefined {
  const p = s.people.find((x) => x.id === personId);
  if (!p) return undefined;
  const a = currentAccount(s, personId);
  const bedHouse = s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === personId)));
  const h = s.houses.find((x) => x.id === a?.houseId) ?? bedHouse;
  const bedId = a?.bedId ?? h?.rooms.flatMap((r) => r.beds).find((b) => b.memberId === personId)?.id;
  const mgr = s.people.find((x) => x.id === h?.managerId);
  const payments = s.payments
    .filter((x) => x.personId === personId || (a && x.accountId === a.id))
    .sort((x, y) => y.on.localeCompare(x.on) || y.createdAt.localeCompare(x.createdAt))
    .slice(0, 24)
    .map((x) => ({ id: x.id, amount: x.amount, on: x.on, forDue: x.forDue, charge: x.charge, method: x.method, label: x.label }));
  const dep = s.deposits.filter((d) => d.personId === personId).sort((x, y) => y.heldOn.localeCompare(x.heldOn))[0];
  const repairs = s.repairs
    .filter((r) => r.memberId === personId)
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    .slice(0, 20)
    .map((r) => ({ id: r.id, title: r.title, where: r.where, note: r.note, photos: r.photos?.length ? r.photos : undefined, status: r.status, when: r.when, doneOn: r.doneOn, createdAt: r.createdAt }));
  const toSign = toSignFor(s, personId);
  const cleaning = portalCleaning(s, personId, dayString(new Date()));
  const n = p.notices?.filter((x) => !x.movedOutAt && !x.cancelledAt).at(-1);
  const noticeDays = s.settings.notice?.days;
  const sent = n ? undefined : s.messages.filter((m) => m.personId === personId && m.dir === "in" && m.notice && !m.notice.noticeId).sort((x, y) => x.at.localeCompare(y.at)).at(-1);
  const pl = s.placements.filter((x) => x.personId === personId && x.status !== "withdrawn").sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
  const signed = s.docs
    .filter((d) => d.personId === personId && (d.status === "signed" || d.status === "signed_both") && d.signedOn)
    .sort((x, y) => y.signedOn!.localeCompare(x.signedOn!))
    .slice(0, 20)
    .map((d) => ({ title: d.title, signedOn: d.signedOn!, token: d.token }));
  const messages = s.messages
    .filter((m) => m.personId === personId && m.channel !== "call" && m.channel !== "voicemail" && m.body.trim())
    .sort((x, y) => x.at.localeCompare(y.at))
    .slice(-30)
    .map((m) => portalMessage(m));
  const payLinks = portalPayLinks(links, s.org.id, personId, new Date().toISOString());
  const rentLink = profileOf(s).payLink;
  return clean({
    personId,
    name: p.name,
    orgName: s.org.name,
    house: h ? { id: h.id, address: h.address, city: h.city, bed: bedLabel(h, bedId) } : undefined,
    manager: mgr ? { name: mgr.name, phone: mgr.phone } : undefined,
    rules: s.settings.houseRules.filter((r) => r.on).map((r) => ({ t: r.t, d: r.d })),
    payHow: s.settings.memberApp.payHow,
    rentLink: rentLinkOk(rentLink) ? rentLink.trim() : undefined,
    graceDays: s.settings.money.graceDays,
    lateFee: s.settings.money.lateFee,
    account: a ? { id: a.id, plan: a.plan, amount: a.amount, dueDay: a.dueDay, startOn: a.startOn, first: a.first, endOn: a.endOn, payer: a.payer, autopay: a.autopay, charges: liveCharges(a).length ? liveCharges(a).map(({ id, kind, label, amount, due, forDue, addedAt }) => ({ id, kind, label, amount, due, forDue, addedAt })) : undefined } : undefined,
    payments,
    deposit: dep ? { amount: dep.amount, status: dep.status, returnBy: dep.returnBy } : undefined,
    repairs,
    toSign: toSign.length ? toSign : undefined,
    cleaning,
    notice: n ? { by: n.by, givenOn: n.givenOn, moveOutOn: n.moveOutOn, days: n.days } : undefined,
    noticeDays: typeof noticeDays === "number" && noticeDays > 0 ? noticeDays : undefined,
    noticeSent: sent?.notice ? { moveOutOn: sent.notice.moveOutOn, at: sent.at, held: !!sent.notice.problem } : undefined,
    moveIn: pl ? { status: pl.status, step: pl.step, completed: pl.completed, appliedOn: pl.application?.at.slice(0, 10), movedInOn: pl.movedInAt?.slice(0, 10), decision: pl.decision, stage: placementStage(pl) } : undefined,
    signed: signed.length ? signed : undefined,
    messages: messages.length ? messages : undefined,
    payLinks: payLinks.length ? payLinks : undefined,
  });
}

/** What a member sees of one message: no internal fields, long emails cut short. */
export function portalMessage(m: Pick<Message, "id" | "dir" | "channel" | "at" | "body" | "subject">): PortalMessage {
  return { id: m.id, dir: m.dir, channel: m.channel, at: m.at, body: m.body.slice(0, 2000), subject: m.subject };
}

/** Sorts object keys so two documents with the same content give the same text. */
export function canon(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canon).join(",")}]`;
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(x);
}

export type PortalWrite = { kind: "set"; path: string[]; data: Record<string, unknown> } | { kind: "delete"; path: string[] };

/**
 * What the team's app writes so each member's portal document matches the records:
 * one for each member with access (or an invite), and none for anyone else.
 */
export function portalWrites(s: AppState, personIds: Iterable<string>, saved: Map<string, unknown>, links: PayLink[] = []): PortalWrite[] {
  const out: PortalWrite[] = [];
  const want = new Set<string>();
  for (const id of personIds) {
    const doc = buildPortal(s, id, links);
    if (!doc) continue;
    want.add(id);
    if (canon(doc) !== canon(saved.get(id))) out.push({ kind: "set", path: ["portal", id], data: doc as unknown as Record<string, unknown> });
  }
  for (const id of saved.keys()) if (!want.has(id)) out.push({ kind: "delete", path: ["portal", id] });
  return out;
}

// ---------- rent, as the member sees it ----------

export type MemberDue = DueRow;

export function planText(a: Pick<PortalAccount, "plan" | "amount" | "dueDay">) {
  const amt = `$${a.amount.toLocaleString()}`;
  if (a.plan === "monthly") return `${amt} a month, due on day ${a.dueDay}`;
  return `${amt} ${a.plan === "weekly" ? "every week" : "every two weeks"}, due ${WEEKDAY[a.dueDay]}`;
}

export const PLAN_LABEL: Record<RentPlanKind, string> = { weekly: "Weekly", biweekly: "Every two weeks", monthly: "Monthly" };

/** Rent from 90 days back to 60 days ahead: what's owed now, what's next, and what paying online covers. */
export function memberRent(p: Portal, today: string) {
  const a = p.account;
  if (!a) return null;
  const rows: MemberDue[] = dueRows(a, p.payments, today, p.graceDays);
  const owed = rows.filter((r) => r.due <= today && r.paid < r.amount);
  const owedTotal = owed.reduce((n, r) => n + (r.amount - r.paid), 0);
  const next = rows.find((r) => r.due > today && r.paid < r.amount);
  const late = owed.filter((r) => r.status === "late");
  const pay = toPay(rows, today);
  return { rows, owed, owedTotal, late, next, upcoming: rows.filter((r) => r.due > today).slice(0, 4), pay, payTotal: total(pay) };
}

// ---------- repair requests from the member app ----------

export const REPAIR_PLACES = ["My room", "Kitchen", "Bathroom", "Living room", "Laundry", "Outside", "Somewhere else"];

/** `photos`: stored paths of photos the member already uploaded (at most 3). */
export type RepairInput = { title: string; where?: string; note?: string; photos?: string[] };

/** A repair request from a member. The team decides later whose job it is. */
export function memberRepair(p: Portal, orgId: string, input: RepairInput, now: string, reportedBy?: string): Repair {
  return clean({
    id: uid("rep"),
    orgId,
    houseId: p.house?.id ?? "",
    title: input.title.trim().slice(0, 200),
    where: input.where?.trim() || undefined,
    note: input.note?.trim().slice(0, 2000) || undefined,
    photos: input.photos?.length ? input.photos.slice(0, 3) : undefined,
    from: "member" as const,
    whose: "ours" as const,
    status: "new" as const,
    memberId: p.personId,
    reportedBy,
    createdAt: now,
  });
}

/** Sample mode: the request goes straight into the sample company's repairs. */
export function addMemberRepair(s: AppState, personId: string, input: RepairInput, now: string): AppState {
  const p = buildPortal(s, personId);
  if (!p?.house || !input.title.trim()) return s;
  return { ...s, repairs: [memberRepair(p, s.org.id, input, now), ...s.repairs] };
}

// ---------- messages from the member app ----------

export const MESSAGE_MAX = 2000;

/** A message a member sends the team from the member app. It lands in the Message center, unread. */
/** `notice`: their written notice (the move-out date and why), sent with the message that says it. */
export function memberMessage(p: Portal, orgId: string, body: string, now: string, notice?: { moveOutOn: string; reason: string }): Message {
  return clean({
    id: uid("msg"),
    orgId,
    personId: p.personId,
    channel: "app" as const,
    dir: "in" as const,
    at: now,
    body: body.trim().slice(0, MESSAGE_MAX),
    houseId: p.house?.id || undefined,
    read: false,
    via: "received" as const,
    notice: notice ? { moveOutOn: notice.moveOutOn, reason: notice.reason.trim().slice(0, 200) } : undefined,
  });
}

/** Sample mode: the message goes straight into the sample company's messages. */
export function addMemberMessage(s: AppState, personId: string, body: string, now: string, notice?: { moveOutOn: string; reason: string }): AppState {
  const p = buildPortal(s, personId);
  if (!p || !body.trim()) return s;
  return { ...s, messages: [...s.messages, memberMessage(p, s.org.id, body, now, notice)] };
}

export const REPAIR_STATUS: Record<RepairStatus, { label: string; tone: string }> = {
  new: { label: "Sent", tone: "y" },
  scheduled: { label: "Scheduled", tone: "b" },
  done: { label: "Fixed", tone: "g" },
};

// ---------- who can use the member app ----------

/** People who live in a house now or pay rent on an account: the ones who can get the app. */
export function appMembers(s: AppState) {
  const ids = new Set<string>();
  for (const a of s.accounts) if (a.personId && !a.endOn) ids.add(a.personId);
  for (const h of s.houses) for (const r of h.rooms) for (const b of r.beds) if (b.memberId) ids.add(b.memberId);
  return s.people.filter((p) => ids.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
}

export function memberInviteMessage(i: { name: string; orgName: string; from: string; link: string; email: string }) {
  const first = i.name.split(" ")[0];
  return `Hi ${first}, ${i.orgName} uses CoBunk for your room. In the member app you can see your rent, the house rules and who to call, and send repair requests.\n\nSign up at ${i.link} with this email address: ${i.email}\n\nCoBunk will ask you to confirm your email first. - ${i.from}`;
}
