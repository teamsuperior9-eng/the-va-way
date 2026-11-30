// What a caseworker sees about their own clients in the partner portal: where each referral is on
// the way to a bed, what's still missing, hold and deposit pay links, documents out for signature,
// memberships that are ending, and their conversation with the team. Pure functions with tests.
//
// Like the rest of the partner page (partner.ts), the team's app builds this from the records and
// a caseworker only ever reads the result: never a member's rent, repairs or anyone else's client.

import type { AppState, Message, Person, Placement } from "./types";
import type { PayKind, PayLink } from "./pay-links";
import { uid } from "./ops";
import { placementLabel } from "./placement-steps";
import { caseworkerOf, openNotice } from "./membership-end";
import { toSignFor } from "./signing";
import { portalMessage, type PortalMessage } from "./portal";
import { released } from "./joining";
import { STAGE_STEP, placementStage } from "./stages";
import { stageOfPerson } from "./lifecycle";

/** The six placement steps, in a caseworker's words. Same order as PLACEMENT_STEPS. */
export const CLIENT_STEPS = [
  { key: "inquiry", label: "Referred", short: "Referred", what: "The team has your client on the waitlist." },
  { key: "application", label: "Application", short: "Applied", what: "The Member Application, filled in and signed." },
  { key: "documents", label: "Documents", short: "Docs", what: "Photo ID, proof of income and background check consent." },
  { key: "screening", label: "Screening", short: "Screened", what: "The team checks the written screening rules and picks a bed." },
  { key: "agreement", label: "Agreement & deposit", short: "Signing", what: "The membership agreement is signed and the deposit is paid." },
  { key: "movein", label: "Moved in", short: "Moved in", what: "Keys handed over and the room walked through together." },
] as const;

export type StepState = "done" | "now" | "next" | "stopped";
export type ClientStage = "active" | "housed" | "declined" | "withdrew";

export type PartnerPay = { token: string; kind: PayKind; amount: number; dueOn?: string; paidAt?: string; createdAt: string };
export type PartnerClientDoc = { title: string; sentOn: string; signed: boolean; signedOn?: string };

export type PartnerClient = {
  /** The placement. */
  id: string;
  name: string;
  sentOn: string;
  status: string;
  tone: string;
  stage: ClientStage;
  /** The step they're on, 0 to 5. */
  step: number;
  track: StepState[];
  /** What's still missing that you can help with. */
  needs: string[];
  /** Street without the house number, and city, once a house is chosen. */
  near?: string;
  houseId?: string;
  moveIn?: string;
  movedInOn?: string;
  pay: PartnerPay[];
  docs: PartnerClientDoc[];
  updatedAt: string;
};

export type PartnerNotice = { id: string; name: string; near: string; givenOn: string; moveOutOn: string; by: "member" | "company" };
export type PartnerSign = { token: string; title: string; sentOn: string };

/** "1420 Maple Ave" → "Maple Ave": no house numbers leave the team's app. */
export const streetOnly = (address: string) => address.replace(/^\d+[\w-]*\s*/, "");

export function clientStage(p: Pick<Placement, "status" | "decision">): ClientStage {
  if (p.status === "moved_in") return "housed";
  if (p.status === "withdrawn") return "withdrew";
  if (p.status === "declined" || p.decision === "declined") return "declined";
  return "active";
}

/** Each step's state: done, the one they're on, still to come, or where it stopped. */
export function clientTrack(p: Pick<Placement, "status" | "decision" | "step" | "completed">): StepState[] {
  const stage = clientStage(p);
  const last = CLIENT_STEPS.length - 1;
  // The step the team's stage works on (stages.ts), so an approved client is past Screening here too.
  const at = stage === "housed" ? last : Math.max(0, Math.min(last, STAGE_STEP[placementStage(p)] ?? p.step));
  return CLIENT_STEPS.map((_, i) => {
    if (stage === "housed") return "done";
    if (i < at || p.completed.includes(i)) return i === at && stage !== "active" ? "stopped" : "done";
    if (i === at) return stage === "active" ? "now" : "stopped";
    return "next";
  });
}

/** What's still missing on the way to a bed, in the order it's needed. Nothing once it's closed. */
export function clientNeeds(p: Placement): string[] {
  if (clientStage(p) !== "active") return [];
  const c = p.checks;
  const out: string[] = [];
  if (!c.applied) out.push("Member Application");
  if (p.step >= 1 && !p.fields.moveIn) out.push("A move-in date");
  if (p.step >= 1) {
    if (!c.id) out.push("Photo ID");
    if (!c.income) out.push("Proof of income");
    if (!c.consent) out.push("Background check consent");
  }
  if (p.step >= 4) {
    if (!c.agreement) out.push("Signed membership agreement");
    if (!c.deposit) out.push("Deposit");
  }
  return out;
}

/** How long a paid link stays on the page, as a receipt. */
export const PAID_DAYS = 60;

function paysFor(links: PayLink[], orgId: string, placementId: string, now: string): PartnerPay[] {
  const since = new Date(Date.parse(now) - PAID_DAYS * 86400000).toISOString();
  return links
    .filter((l) => l.orgId === orgId && l.placementId === placementId && !l.cancelledAt && (!l.paidAt || l.paidAt >= since))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6)
    .map((l) => ({ token: l.token, kind: l.kind, amount: l.amount, dueOn: l.dueOn, paidAt: l.paidAt, createdAt: l.createdAt }));
}

function docsFor(s: AppState, personId: string): PartnerClientDoc[] {
  return s.docs
    .filter((d) => d.personId === personId && (d.token || d.esign) && d.status !== "draft" && d.status !== "voided")
    .sort((a, b) => (b.sentOn ?? b.createdAt).localeCompare(a.sentOn ?? a.createdAt))
    .slice(0, 8)
    .map((d) => {
      const signed = d.status === "signed" || d.status === "signed_both";
      return { title: d.title, sentOn: d.sentOn ?? d.createdAt.slice(0, 10), signed, signedOn: signed ? d.signedOn : undefined };
    });
}

/** A caseworker's clients: every placement they referred, newest first. */
export function partnerClients(s: AppState, caseworkerId: string, links: PayLink[], now: string): PartnerClient[] {
  return s.placements
    .filter((pl) => pl.caseworkerId === caseworkerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((pl) => {
      const who = s.people.find((x) => x.id === pl.personId);
      const house = s.houses.find((h) => h.id === pl.houseId);
      const lab = placementLabel(pl);
      const stage = clientStage(pl);
      if (!released(pl)) {
        return {
          id: pl.id, name: who?.name ?? "Client", sentOn: pl.createdAt.slice(0, 10),
          status: "Waiting for their OK to share updates", tone: "", stage: "active" as const, step: 0,
          track: CLIENT_STEPS.map((_, i): StepState => (i === 0 ? "done" : "next")),
          needs: ["Your client's written OK to share updates with you"], pay: [], docs: [], updatedAt: pl.createdAt,
        };
      }
      return {
        id: pl.id,
        name: who?.name ?? "Client",
        sentOn: pl.createdAt.slice(0, 10),
        status: stage === "housed" ? housedStatus(s, pl.personId, now).text : lab.text,
        tone: stage === "housed" ? housedStatus(s, pl.personId, now).tone : lab.tone,
        stage,
        step: stage === "housed" ? CLIENT_STEPS.length - 1 : Math.min(CLIENT_STEPS.length - 1, STAGE_STEP[placementStage(pl)] ?? pl.step),
        track: clientTrack(pl),
        needs: clientNeeds(pl),
        near: house ? `${streetOnly(house.address)}, ${house.city}` : undefined,
        houseId: house?.id,
        moveIn: pl.fields.moveIn || undefined,
        movedInOn: pl.movedInAt?.slice(0, 10),
        pay: paysFor(links, s.org.id, pl.id, now),
        docs: who ? docsFor(s, who.id) : [],
        updatedAt: pl.savedAt,
      };
    });
}

/** A client who moved in, as Members has them now: still living there, leaving, or moved out. */
function housedStatus(s: AppState, personId: string, now: string): { text: string; tone: string } {
  const st = stageOfPerson(s, personId, now);
  if (st === "leaving") return { text: "Moving out", tone: "y" };
  if (st === "moved_out") return { text: "Moved out", tone: "" };
  return { text: "Housed", tone: "g" };
}

/** Members they placed whose membership is ending (written notice, not moved out yet). Soonest first. */
export function partnerNotices(s: AppState, caseworkerId: string): PartnerNotice[] {
  const out: PartnerNotice[] = [];
  for (const m of s.people) {
    const n = openNotice(m);
    if (!n || caseworkerOf(s, m.id)?.id !== caseworkerId) continue;
    const h = s.houses.find((x) => x.id === n.houseId);
    out.push({ id: n.id, name: m.name, near: h ? `${streetOnly(h.address)}, ${h.city}` : "", givenOn: n.givenOn, moveOutOn: n.moveOutOn, by: n.by });
  }
  return out.sort((a, b) => a.moveOutOn.localeCompare(b.moveOutOn));
}

/** Documents waiting for the caseworker's own signature. */
export const partnerToSign = (s: AppState, caseworkerId: string): PartnerSign[] => toSignFor(s, caseworkerId);

/** Their conversation with the team: texts, emails and portal messages, not calls. Oldest first. */
export function partnerThread(s: AppState, caseworkerId: string): PortalMessage[] {
  return s.messages
    .filter((m) => m.personId === caseworkerId && m.channel !== "call" && m.channel !== "voicemail" && m.body.trim())
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-40)
    .map((m) => portalMessage(m));
}

/** What to call someone: "Ms. Alvarez", not "Ms.", otherwise their first name. */
export function callName(name: string) {
  const word = name.trim().split(/\s+/)[0] ?? "";
  return word.endsWith(".") ? name.trim() : word;
}

/** "2026-12-01" → "Dec 1". */
export const shortDay = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : d);

export const PARTNER_MESSAGE_MAX = 2000;

/** A message a caseworker sends from the partner portal. It lands in the Message center, unread. */
export function partnerMessage(orgId: string, personId: string, body: string, now: string): Message {
  return { id: uid("msg"), orgId, personId, channel: "app", dir: "in", at: now, body: body.trim().slice(0, PARTNER_MESSAGE_MAX), read: false, via: "received" };
}

/** Sample mode and the team's preview: the message goes straight into the records. */
export function addPartnerMessage(s: AppState, personId: string, body: string, now: string): AppState {
  const p = s.people.find((x): x is Person => x.id === personId && x.roles.includes("caseworker"));
  if (!p || !body.trim()) return s;
  return { ...s, messages: [...s.messages, partnerMessage(s.org.id, personId, body, now)] };
}

// ---------- what needs you ----------

export type PartnerTodo = { key: string; kind: "sign" | "pay" | "notice" | "client"; title: string; sub: string; href: string; tone: "r" | "y" | "g" | "b"; due?: string };

/** Everything waiting on the caseworker, most urgent first: documents, pay links, notices, missing items. */
export function partnerTodos(page: { toSign?: PartnerSign[]; clients?: PartnerClient[]; notices?: PartnerNotice[] }, today: string): PartnerTodo[] {
  const out: PartnerTodo[] = [];
  for (const d of page.toSign ?? []) out.push({ key: `s-${d.token}`, kind: "sign", title: `Sign: ${d.title}`, sub: `Sent ${shortDay(d.sentOn)}`, href: `/sign/${d.token}`, tone: "y" });
  for (const c of page.clients ?? []) {
    for (const p of c.pay) {
      if (p.paidAt) continue;
      const late = !!p.dueOn && p.dueOn < today;
      out.push({ key: `p-${p.token}`, kind: "pay", title: `${p.kind === "deposit" ? "Deposit" : "Hold payment"} for ${c.name}`, sub: `$${p.amount.toLocaleString("en-US")}${p.dueOn ? ` · due ${shortDay(p.dueOn)}` : ""}`, href: `/pay/${p.token}`, tone: late ? "r" : "y", due: p.dueOn });
    }
  }
  for (const n of page.notices ?? []) out.push({ key: `n-${n.id}`, kind: "notice", title: `${n.name}'s membership is ending`, sub: `Moves out ${shortDay(n.moveOutOn)}`, href: "/partner/notices", tone: "r", due: n.moveOutOn });
  for (const c of page.clients ?? []) {
    if (c.stage !== "active" || !c.needs.length) continue;
    out.push({ key: `c-${c.id}`, kind: "client", title: `${c.name}: ${c.needs[0]}`, sub: c.needs.length > 1 ? `Still needed, and ${c.needs.length - 1} more` : "Still needed to move ahead", href: `/partner/clients/${c.id}`, tone: "b" });
  }
  const rank = { r: 0, y: 1, b: 2, g: 3 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone] || (a.due ?? "9").localeCompare(b.due ?? "9"));
}
