// One timeline for a person on the member record: everything CoBunk holds about them, newest first.
// Pure, tested in member-history.test.ts. It reads the records that already exist; nothing new is stored.

import type { AppState, ID, ISO } from "./types";
import { PLACEMENT_STEPS, SOURCE_APPLICANT } from "./placement-steps";

export type HistoryKind = "joined" | "screening" | "decision" | "skip" | "document" | "payment" | "deposit" | "message" | "repair" | "notice" | "automation" | "note" | "call" | "step";

export type HistoryItem = { id: string; at: ISO; kind: HistoryKind; text: string; detail?: string; href?: string };

export const HISTORY_FILTERS: { key: string; label: string; kinds: HistoryKind[] }[] = [
  { key: "all", label: "Everything", kinds: [] },
  { key: "steps", label: "Steps & decisions", kinds: ["joined", "screening", "decision", "skip", "step", "notice"] },
  { key: "messages", label: "Messages & calls", kinds: ["message", "call"] },
  { key: "money", label: "Money", kinds: ["payment", "deposit"] },
  { key: "docs", label: "Documents", kinds: ["document"] },
  { key: "home", label: "Repairs", kinds: ["repair"] },
  { key: "notes", label: "Notes & automations", kinds: ["note", "automation"] },
];

const noon = (d: string) => `${d}T12:00:00.000Z`;
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const clip = (t: string, n = 140) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export function historyOf(s: AppState, personId: ID): HistoryItem[] {
  const out: HistoryItem[] = [];
  const add = (x: HistoryItem) => out.push(x);
  const placements = s.placements.filter((p) => p.personId === personId);
  const plIds = new Set(placements.map((p) => p.id));

  for (const p of placements) {
    const cw = s.people.find((x) => x.id === p.caseworkerId);
    add({ id: `${p.id}:in`, at: p.createdAt, kind: "joined", text: p.source === "referral" && cw ? `Referred by ${cw.name}${cw.company ? ` (${cw.company})` : ""}` : `Came from ${SOURCE_APPLICANT[p.source]}` });
    if (p.application) add({ id: `${p.id}:app`, at: p.application.at, kind: "step", text: "Sent the Member Application", detail: p.application.caseworker ? "Filled in by their caseworker" : undefined });
    for (const [i, k] of (p.skips ?? []).entries()) add({ id: `${p.id}:skip${i}`, at: k.at, kind: "skip", text: `Skipped “${PLACEMENT_STEPS[k.step]?.title ?? "a step"}”`, detail: `${k.reason}${k.missing.length ? ` · Not done: ${k.missing.join(", ")}` : ""}` });
    if (p.screenedWith) {
      const sw = p.screenedWith;
      const met = sw.rules.filter((r) => r.result === "pass").length;
      add({ id: `${p.id}:screen`, at: sw.at, kind: "screening", text: `Screened on ${sw.rules.length} written rules: ${met} met`, detail: sw.rules.map((r) => `${r.result === "pass" ? "✓" : r.result === "fail" ? "✗" : "…"} ${r.text}: ${r.why}`).join("\n") });
    }
    if (p.decision === "approved") add({ id: `${p.id}:yes`, at: p.screenedWith?.at ?? p.savedAt, kind: "decision", text: "Approved" });
    if (p.status === "declined") add({ id: `${p.id}:no`, at: p.screenedWith?.at ?? p.savedAt, kind: "decision", text: "Not approved", detail: p.declineRule ? `Based on the written rule: ${p.declineRule}` : undefined });
    if (p.status === "withdrawn") add({ id: `${p.id}:wd`, at: p.savedAt, kind: "decision", text: "Withdrew from the waitlist" });
    if (p.movedInAt) add({ id: `${p.id}:mi`, at: p.movedInAt, kind: "step", text: "Moved in" });
  }

  const person = s.people.find((x) => x.id === personId);
  for (const n of person?.notices ?? []) {
    add({ id: `${n.id}:given`, at: n.createdAt, kind: "notice", text: `${n.by === "member" ? "Gave" : "Was given"} notice: moves out ${n.moveOutOn}`, detail: n.reason });
    if (n.movedOutAt) add({ id: `${n.id}:out`, at: n.movedOutAt, kind: "notice", text: "Moved out" });
  }

  for (const d of s.docs.filter((x) => x.personId === personId || (x.placementId && plIds.has(x.placementId)))) {
    if (d.sentOn) add({ id: `${d.id}:sent`, at: noon(d.sentOn), kind: "document", text: `Sent “${d.title}”`, href: "/documents" });
    if (d.signedAt || d.signedOn) add({ id: `${d.id}:signed`, at: d.signedAt ?? noon(d.signedOn!), kind: "document", text: `Signed “${d.title}”`, detail: d.signedName ? `Signed as ${d.signedName}` : undefined, href: "/documents" });
  }
  for (const p of s.payments.filter((x) => x.personId === personId)) {
    add({ id: p.id, at: noon(p.on), kind: "payment", text: `Paid ${money(p.amount)}`, detail: p.label, href: "/money" });
  }
  for (const d of s.deposits.filter((x) => x.personId === personId)) {
    add({ id: `${d.id}:held`, at: noon(d.heldOn), kind: "deposit", text: `Deposit of ${money(d.amount)} held` });
    if (d.closedOn) add({ id: `${d.id}:closed`, at: noon(d.closedOn), kind: "deposit", text: d.status === "returned" ? "Deposit returned" : "Deposit closed", detail: d.charges.length ? d.charges.map((c) => `${c.what} ${money(c.amount)}`).join(", ") : undefined });
  }
  for (const m of s.messages.filter((x) => x.personId === personId)) {
    const how = { email: "Email", text: "Text", call: "Call", voicemail: "Voicemail", app: "Member app message" }[m.channel];
    add({ id: m.id, at: m.at, kind: "message", text: m.dir === "in" ? `${how} from them` : `${how} to them`, detail: clip(m.subject ? `${m.subject}: ${m.body}` : m.body), href: `/inbox?p=${personId}` });
  }
  for (const r of s.repairs.filter((x) => x.memberId === personId)) {
    add({ id: r.id, at: r.createdAt, kind: "repair", text: `Asked for a repair: ${r.title}`, detail: r.doneOn ? `Fixed ${r.doneOn}` : undefined, href: "/upkeep" });
  }
  for (const w of s.workflowRuns.filter((x) => x.subject.personId === personId || (x.subject.placementId && plIds.has(x.subject.placementId)))) {
    const name = s.workflows.find((x) => x.id === w.workflowId)?.name ?? "An automation";
    add({ id: w.id, at: w.startedAt, kind: "automation", text: `${name} ran`, detail: w.log.at(-1)?.text });
  }
  for (const a of s.activities.filter((x) => x.personId === personId || (x.placementId && plIds.has(x.placementId)))) {
    add({ id: a.id, at: a.at, kind: a.kind === "call" ? "call" : a.kind === "note" ? "note" : a.kind === "text" || a.kind === "email" ? "message" : "step", text: a.text });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}
