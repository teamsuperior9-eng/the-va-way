// Stage 3 changes: money, upkeep & safety, documents and the inbox.
// Pure functions like the rest of ops: take the state, return a new one.

import type { AppState, Bed, Bill, Deposit, Doc, FileRecord, House, Incident, Loan, Message, MoveInFee, Payment, PayMethod, Policy, RentAccount, RentCharge, RentPlanKind, Repair, SafetyItem, Turnover, TurnoverCheck, Vendor } from "./types";
import { activity, addDays, dayString, task, uid, updateHouse } from "./ops";
import { addEvent, bedReady } from "./ops-launch";
import { DEFAULT_DUE, dueDayFor, firstPayment, planAmount } from "./placement-steps";
import { isLate, loanMonthly, monthOf, nextLoanDue } from "./money";
import { DOC_TEMPLATES, deadlineFrom } from "./run-data";
import { setUnsubscribed, stopOnReply } from "./ops-grow";

const today = (now: string) => dayString(new Date(now));
const bedsMap = (h: House, fn: (b: Bed) => Bed): House => ({ ...h, rooms: h.rooms.map((r) => ({ ...r, beds: r.beds.map(fn) })) });
const findBed = (h: House | undefined, bedId?: string) => h?.rooms.flatMap((r) => r.beds).find((b) => b.id === bedId);

// ---------- rent accounts ----------

export function addAccount(s: AppState, a: Omit<RentAccount, "id" | "orgId" | "createdAt">, now: string): { state: AppState; accountId: string } {
  const acct: RentAccount = { ...a, id: uid("ra"), orgId: s.org.id, createdAt: now };
  return { state: { ...s, accounts: [...s.accounts, acct] }, accountId: acct.id };
}

export function updateAccount(s: AppState, id: string, patch: Partial<RentAccount>): AppState {
  return { ...s, accounts: s.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)) };
}

/** Move a member to another plan. The amount follows the bed price; the new schedule starts after today. */
export function changePlan(s: AppState, id: string, plan: RentPlanKind, dueDay: number | undefined, now: string): AppState {
  const a = s.accounts.find((x) => x.id === id);
  if (!a) return s;
  const h = s.houses.find((x) => x.id === a.houseId);
  const price = findBed(h, a.bedId)?.price ?? a.amount;
  const who = s.people.find((p) => p.id === a.personId);
  const day = dueDay ?? (plan === a.plan ? a.dueDay : DEFAULT_DUE[plan]);
  let state = updateAccount(s, id, { plan, dueDay: day, amount: planAmount(price, plan), startOn: addDays(now, 1) });
  state = activity(state, { at: now, kind: "note", text: `${who?.name ?? "Rent"} moved to ${plan === "weekly" ? "weekly" : plan === "biweekly" ? "every-two-weeks" : "monthly"} rent: $${planAmount(price, plan).toLocaleString()} each payment.`, personId: who?.id, houseId: a.houseId });
  return state;
}

/** The Beds page's late light follows Money. Reminder tasks close once they're caught up. */
export function syncLate(s: AppState, accountId: string, now: string): AppState {
  const a = s.accounts.find((x) => x.id === accountId);
  if (!a?.bedId) return s;
  const late = isLate(s, accountId, today(now));
  let state: AppState = { ...s, houses: s.houses.map((h) => (h.id === a.houseId ? bedsMap(h, (b) => (b.id === a.bedId ? { ...b, late } : b)) : h)) };
  if (!late && a.personId) state = { ...state, tasks: state.tasks.map((t) => (!t.done && t.personId === a.personId && /^Remind .* about rent/.test(t.title) ? { ...t, done: true } : t)) };
  return state;
}

/** `charge`: it pays that late fee or one-time fee (RentAccount.charges), not the rent due that day. */
export type NewPayment = { accountId: string; amount: number; on: string; forDue: string; method: PayMethod; label?: string; charge?: string };

export function recordPayment(s: AppState, input: NewPayment, now: string): AppState {
  const a = s.accounts.find((x) => x.id === input.accountId);
  if (!a || !(input.amount > 0)) return s;
  const charge = input.charge && a.charges?.some((c) => c.id === input.charge) ? input.charge : undefined;
  const p: Payment = { id: uid("pay"), orgId: s.org.id, accountId: a.id, personId: a.personId, houseId: a.houseId, amount: Math.round(input.amount * 100) / 100, on: input.on, forDue: input.forDue, ...(charge ? { charge } : {}), method: input.method, label: input.label, createdAt: now };
  let state: AppState = { ...s, payments: [...s.payments, p] };
  const who = s.people.find((x) => x.id === a.personId);
  const h = s.houses.find((x) => x.id === a.houseId);
  state = activity(state, { at: now, kind: "note", text: `Payment recorded: $${p.amount.toLocaleString()} from ${who?.name ?? (h?.channel === "padsplit" ? "PadSplit" : "a member")} for ${h?.address ?? "rent"}.`, personId: who?.id, houseId: a.houseId });
  return syncLate(state, a.id, now);
}

export function removePayment(s: AppState, id: string, now: string): AppState {
  const p = s.payments.find((x) => x.id === id);
  if (!p) return s;
  const state = { ...s, payments: s.payments.filter((x) => x.id !== id) };
  return p.accountId ? syncLate(state, p.accountId, now) : state;
}

export function logReminder(s: AppState, personId: string | undefined, houseId: string, now: string): AppState {
  const who = s.people.find((p) => p.id === personId);
  return activity(s, { at: now, kind: "note", text: `Rent reminder copied for ${who?.name ?? "a member"}. You send it.`, personId, houseId });
}

// ---------- bills ----------

export function addBill(s: AppState, b: Omit<Bill, "id" | "orgId" | "createdAt" | "paid">, now: string): { state: AppState; billId: string } {
  const bill: Bill = { ...b, id: uid("bill"), orgId: s.org.id, paid: {}, createdAt: now };
  return { state: { ...s, bills: [...s.bills, bill] }, billId: bill.id };
}

export function setBillPaid(s: AppState, id: string, ym: string, on: string | null): AppState {
  return {
    ...s,
    bills: s.bills.map((b) => {
      if (b.id !== id) return b;
      const paid = { ...b.paid };
      if (on) paid[ym] = on;
      else delete paid[ym];
      return { ...b, paid };
    }),
  };
}

export function updateBill(s: AppState, id: string, patch: Partial<Bill>): AppState {
  return { ...s, bills: s.bills.map((b) => (b.id === id ? { ...b, ...patch } : b)) };
}

export function removeBill(s: AppState, id: string): AppState {
  return { ...s, bills: s.bills.filter((b) => b.id !== id) };
}

// ---------- deposits ----------

export function holdDeposit(s: AppState, d: Omit<Deposit, "id" | "orgId" | "createdAt" | "status" | "charges">, now: string): AppState {
  const dep: Deposit = { ...d, id: uid("dep"), orgId: s.org.id, status: "held", charges: [], createdAt: now };
  return { ...s, deposits: [...s.deposits, dep] };
}

/** Return the deposit, minus itemized charges. Finishes the turnover's deposit check. */
export function settleDeposit(s: AppState, id: string, charges: { what: string; amount: number }[], now: string): AppState {
  const d = s.deposits.find((x) => x.id === id);
  if (!d || d.status !== "held") return s;
  const kept = Math.min(d.amount, charges.reduce((a, c) => a + c.amount, 0));
  const status: Deposit["status"] = kept <= 0 ? "returned" : kept >= d.amount ? "kept_all" : "kept_part";
  let state: AppState = { ...s, deposits: s.deposits.map((x) => (x.id === id ? { ...x, charges: charges.filter((c) => c.amount > 0 && c.what.trim()), status, closedOn: today(now) } : x)) };
  const who = s.people.find((p) => p.id === d.personId);
  state = activity(state, { at: now, kind: "note", text: kept <= 0 ? `Deposit of $${d.amount.toLocaleString()} returned to ${who?.name ?? "the member"} in full.` : `Deposit settled for ${who?.name ?? "the member"}: $${(d.amount - kept).toLocaleString()} returned, $${kept.toLocaleString()} kept for itemized charges.`, personId: d.personId, houseId: d.houseId });
  state = { ...state, turnovers: state.turnovers.map((t) => (t.status === "active" && t.fromPersonId === d.personId ? { ...t, checks: { ...t.checks, deposit: true } } : t)) };
  return state;
}

// ---------- loans ----------

export function addLoan(s: AppState, l: Omit<Loan, "id" | "orgId" | "createdAt" | "paidCount"> & { paidCount?: number }, now: string): { state: AppState; loanId: string } {
  const loan: Loan = { paidCount: 0, ...l, id: uid("loan"), orgId: s.org.id, createdAt: now };
  let state: AppState = { ...s, loans: [...s.loans, loan] };
  if (loan.kind === "seller_note" && loan.firstDue) {
    state = addBill(state, { houseId: loan.houseId, payee: `${loan.lender} · seller note${loan.escrowMonthly ? " + taxes & insurance" : ""}`, kind: "mortgage", amount: Math.round(loanMonthly(loan) * 100) / 100, dueDay: Number(loan.firstDue.slice(8)), repeat: "monthly", from: monthOf(loan.firstDue), estimated: false, loanId: loan.id }, now).state;
  }
  if (loan.promoEnds) {
    for (const before of [60, 30]) {
      const due = addDays(loan.promoEnds, -before);
      if (due >= today(now)) state = task(state, { title: `${loan.name}: 0% ends in ${before} days ($${(loan.balance ?? 0).toLocaleString()} owed)`, owner: "Bookkeeper", due, houseId: loan.houseId, fromWorkflow: "Money · Loans", cal: "money" }, now);
    }
  }
  if (loan.balloonOn) {
    for (const months of [24, 12, 6]) {
      const due = addDays(loan.balloonOn, -Math.round(months * 30.4));
      if (due >= today(now)) state = task(state, { title: `${loan.name}: balloon due in ${months} months · plan the refinance`, owner: "Owner", due, houseId: loan.houseId, fromWorkflow: "Money · Loans", cal: "money" }, now);
    }
  }
  return { state, loanId: loan.id };
}

export function updateLoan(s: AppState, id: string, patch: Partial<Loan>): AppState {
  return { ...s, loans: s.loans.map((l) => (l.id === id ? { ...l, ...patch } : l)) };
}

/** Record the next seller-note payment and tick that month's bill. */
export function recordLoanPayment(s: AppState, id: string, now: string): AppState {
  const l = s.loans.find((x) => x.id === id);
  if (!l || l.kind !== "seller_note") return s;
  const due = nextLoanDue(l);
  let state = updateLoan(s, id, { paidCount: l.paidCount + 1 });
  const bill = s.bills.find((b) => b.loanId === id);
  if (bill && due) state = setBillPaid(state, bill.id, monthOf(due), today(now));
  return activity(state, { at: now, kind: "note", text: `${l.name} payment ${l.paidCount + 1} recorded${due ? ` (due ${due})` : ""}.`, houseId: l.houseId });
}

// ---------- repairs and vendors ----------

export function addRepair(s: AppState, r: Pick<Repair, "houseId" | "title" | "where" | "from" | "whose">, now: string): { state: AppState; repairId: string } {
  const rep: Repair = { ...r, id: uid("rep"), orgId: s.org.id, status: "new", createdAt: now };
  let state: AppState = { ...s, repairs: [rep, ...s.repairs] };
  const h = s.houses.find((x) => x.id === r.houseId);
  state = activity(state, { at: now, kind: "note", text: `Repair request: ${r.title}${r.where ? ` (${r.where})` : ""} at ${h?.address ?? "a house"}. ${r.whose === "landlord" ? "Landlord's job." : "Your job."}`, houseId: r.houseId });
  return { state, repairId: rep.id };
}

export function scheduleRepair(s: AppState, id: string, input: { vendorId?: string; when: string; quote?: number }, now: string): AppState {
  const r = s.repairs.find((x) => x.id === id);
  if (!r || !input.when) return s;
  const h = s.houses.find((x) => x.id === r.houseId);
  const v = s.vendors.find((x) => x.id === input.vendorId);
  let state: AppState = { ...s, repairs: s.repairs.map((x) => (x.id === id ? { ...x, status: "scheduled", vendorId: input.vendorId, when: input.when, quote: input.quote } : x)) };
  state = task(state, { title: `${r.title}${v ? ` · ${v.name}` : ""} · ${h?.address ?? ""}`, owner: "House manager", due: input.when, houseId: r.houseId, fromWorkflow: "Upkeep · Repairs", cal: "care" }, now);
  return state;
}

/** Done. Your own repairs with a cost go into Money as a one-time bill, already paid. */
export function finishRepair(s: AppState, id: string, cost: number, now: string): AppState {
  const r = s.repairs.find((x) => x.id === id);
  if (!r) return s;
  const on = today(now);
  let state: AppState = s;
  let billId: string | undefined;
  if (r.whose === "ours" && cost > 0) {
    const v = s.vendors.find((x) => x.id === r.vendorId);
    const res = addBill(state, { houseId: r.houseId, payee: `${v?.name ?? "Repair"} · ${r.title}`, kind: "repairs", amount: cost, dueDay: Number(on.slice(8)), repeat: "once", month: monthOf(on), estimated: false }, now);
    state = setBillPaid(res.state, res.billId, monthOf(on), on);
    billId = res.billId;
  }
  state = { ...state, repairs: state.repairs.map((x) => (x.id === id ? { ...x, status: "done", cost: cost || undefined, doneOn: on, billId } : x)) };
  const h = s.houses.find((x) => x.id === r.houseId);
  state = { ...state, tasks: state.tasks.map((t) => (!t.done && t.fromWorkflow === "Upkeep · Repairs" && t.houseId === r.houseId && t.title.startsWith(r.title) ? { ...t, done: true } : t)) };
  return activity(state, { at: now, kind: "note", text: `Repair done: ${r.title} at ${h?.address ?? "a house"}${cost ? ` ($${cost.toLocaleString()})` : ""}.`, houseId: r.houseId });
}

export function reopenRepair(s: AppState, id: string): AppState {
  return { ...s, repairs: s.repairs.map((x) => (x.id === id ? { ...x, status: "new", doneOn: undefined } : x)) };
}

/** Requests from the member app come in as yours to fix; under a company lease some are the landlord's. */
export function setRepairWhose(s: AppState, id: string, whose: Repair["whose"]): AppState {
  return { ...s, repairs: s.repairs.map((x) => (x.id === id && x.status === "new" ? { ...x, whose } : x)) };
}

export function addVendor(s: AppState, v: Pick<Vendor, "name" | "trade" | "phone">, now: string): { state: AppState; vendorId: string } {
  const vendor: Vendor = { ...v, id: uid("ven"), orgId: s.org.id, createdAt: now };
  return { state: { ...s, vendors: [...s.vendors, vendor] }, vendorId: vendor.id };
}

// ---------- turnovers ----------

/** Called when a member moves out: the turnover checklist, the end of their rent, and the deposit deadline. */
export function openTurnover(s: AppState, houseId: string, bedId: string, personId: string | undefined, readyOn: string, now: string): AppState {
  const on = today(now);
  const t: Turnover = { id: uid("to"), orgId: s.org.id, houseId, bedId, fromPersonId: personId, startedOn: on, readyOn, checks: {}, photos: 0, status: "active", createdAt: now };
  let state: AppState = { ...s, turnovers: [t, ...s.turnovers] };
  if (personId) {
    state = { ...state, accounts: state.accounts.map((a) => (a.personId === personId && a.bedId === bedId && !a.endOn ? { ...a, endOn: on } : a)) };
    // Many states give 14 to 30 days to return a deposit. CoBunk uses 14 as the safe default.
    state = { ...state, deposits: state.deposits.map((d) => (d.personId === personId && d.status === "held" ? { ...d, returnBy: deadlineFrom(on, 14) } : d)) };
  }
  return state;
}

export function tickTurnover(s: AppState, id: string, check: TurnoverCheck, value: boolean, now: string): AppState {
  const t = s.turnovers.find((x) => x.id === id);
  if (!t || t.status !== "active") return s;
  let state: AppState = { ...s, turnovers: s.turnovers.map((x) => (x.id === id ? { ...x, checks: { ...x.checks, [check]: value } } : x)) };
  if (check === "reopen" && value) {
    state = bedReady(state, t.houseId, t.bedId, now);
    state = { ...state, turnovers: state.turnovers.map((x) => (x.id === id ? { ...x, status: "done", doneOn: today(now) } : x)) };
  }
  return state;
}

export function setTurnoverPhotos(s: AppState, id: string, photos: number): AppState {
  return { ...s, turnovers: s.turnovers.map((x) => (x.id === id ? { ...x, photos: Math.max(0, photos), checks: { ...x.checks, inspection: photos > 0 ? x.checks.inspection : false } } : x)) };
}

// ---------- safety, insurance, incidents ----------

export function logSafety(s: AppState, houseId: string, items: SafetyItem[], on: string, now: string, extinguisherExpires?: string): AppState {
  if (!items.length && !extinguisherExpires) return s;
  const cur = s.safety.find((x) => x.houseId === houseId) ?? { houseId, checked: {} };
  const next = { ...cur, checked: { ...cur.checked, ...Object.fromEntries(items.map((i) => [i, on])) }, extinguisherExpires: extinguisherExpires ?? cur.extinguisherExpires };
  let state: AppState = { ...s, safety: [...s.safety.filter((x) => x.houseId !== houseId), next] };
  const h = s.houses.find((x) => x.id === houseId);
  if (items.length) {
    state = activity(state, { at: now, kind: "note", text: `Safety check at ${h?.address ?? "a house"}: ${items.length === 4 ? "everything" : items.join(", ")} OK.`, houseId });
    state = { ...state, tasks: state.tasks.map((t) => (!t.done && t.houseId === houseId && t.title.startsWith("Monthly safety check") ? { ...t, done: true } : t)) };
  }
  return state;
}

/** A task for the house manager at every house with a check due, unless one is already waiting. */
export function assignSafetyChecks(s: AppState, houseIds: string[], due: string, now: string): { state: AppState; made: number } {
  let state = s;
  let made = 0;
  for (const id of houseIds) {
    const h = s.houses.find((x) => x.id === id);
    if (!h || s.tasks.some((t) => !t.done && t.houseId === id && t.title.startsWith("Monthly safety check"))) continue;
    state = task(state, { title: `Monthly safety check · ${h.address} (with a photo of each)`, owner: "House manager", due, houseId: id, fromWorkflow: "Upkeep · Safety", cal: "safe" }, now);
    made += 1;
  }
  return { state, made };
}

export function addPolicy(s: AppState, p: Omit<Policy, "id" | "orgId">): AppState {
  return { ...s, policies: [...s.policies, { ...p, id: uid("pol"), orgId: s.org.id }] };
}

export function updatePolicy(s: AppState, id: string, patch: Partial<Policy>): AppState {
  return { ...s, policies: s.policies.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

export function addIncident(s: AppState, i: Pick<Incident, "houseId" | "on" | "kind" | "summary">, now: string): AppState {
  const inc: Incident = { ...i, id: uid("inc"), orgId: s.org.id, status: "open", createdAt: now };
  return { ...s, incidents: [inc, ...s.incidents] };
}

export function setIncident(s: AppState, id: string, status: Incident["status"]): AppState {
  return { ...s, incidents: s.incidents.map((i) => (i.id === id ? { ...i, status } : i)) };
}

// ---------- documents and files ----------

export function addDoc(s: AppState, d: Pick<Doc, "template" | "personId" | "houseId" | "dealId" | "placementId"> & { status?: Doc["status"]; title?: string; sentOn?: string; signedOn?: string }, now: string): { state: AppState; docId: string } {
  const t = DOC_TEMPLATES.find((x) => x.key === d.template);
  const doc: Doc = { status: "draft", ...d, title: d.title ?? t?.title ?? "Document", id: uid("doc"), orgId: s.org.id, createdAt: now };
  return { state: { ...s, docs: [doc, ...s.docs] }, docId: doc.id };
}

export function setDocStatus(s: AppState, id: string, status: Doc["status"], now: string): AppState {
  const on = today(now);
  const d = s.docs.find((x) => x.id === id);
  if (!d) return s;
  let state: AppState = {
    ...s,
    docs: s.docs.map((x) =>
      x.id === id
        ? { ...x, status, sentOn: status === "draft" ? undefined : x.sentOn ?? on, signedOn: status === "signed" || status === "signed_both" ? x.signedOn ?? on : undefined }
        : x,
    ),
  };
  if (status === "signed" || status === "signed_both") {
    const who = s.people.find((p) => p.id === d.personId);
    state = activity(state, { at: now, kind: "note", text: `${d.title} signed${who ? ` by ${who.name}` : ""}.`, personId: d.personId, houseId: d.houseId, dealId: d.dealId, placementId: d.placementId });
  }
  return state;
}

export function remindDoc(s: AppState, id: string, now: string): AppState {
  return { ...s, docs: s.docs.map((x) => (x.id === id ? { ...x, remindedOn: today(now) } : x)) };
}

export function addFile(s: AppState, f: Pick<FileRecord, "houseId" | "personId" | "name" | "kind" | "link">, now: string): AppState {
  const rec: FileRecord = { ...f, id: uid("file"), orgId: s.org.id, addedOn: today(now), createdAt: now };
  return { ...s, files: [rec, ...s.files] };
}

export function removeFile(s: AppState, id: string): AppState {
  return { ...s, files: s.files.filter((f) => f.id !== id) };
}

// ---------- inbox ----------

export function logMessage(s: AppState, m: Omit<Message, "id" | "orgId" | "read"> & { read?: boolean; id?: string }): AppState {
  const msg: Message = { read: m.dir === "out", ...m, id: m.id ?? uid("msg"), orgId: s.org.id };
  let state: AppState = { ...s, messages: [...s.messages, msg] };
  if (m.dir === "out") {
    // Texts and emails get their own kinds, so the day's outreach counts them.
    const kind = m.channel === "text" || m.channel === "email" ? m.channel : "call";
    const how = m.simulated ? "(sample mode: nothing sent)" : m.via === "sent" ? "(sent from CoBunk)" : "(you sent it)";
    state = activity(state, { at: m.at, kind, text: `${m.channel === "text" ? "Text" : m.channel === "email" ? "Email" : "Call"} to ${s.people.find((p) => p.id === m.personId)?.name ?? "contact"} ${how}: ${m.body.slice(0, 80)}${m.body.length > 80 ? "…" : ""}`, personId: m.personId, houseId: m.houseId });
  }
  if (m.dir === "in") {
    // A reply stops their campaign sequences; "stop" or "unsubscribe" also keeps them out of new ones.
    state = stopOnReply(state, m.personId);
    if (/^\s*(stop|unsubscribe)\b/i.test(m.body)) state = setUnsubscribed(state, m.personId, true, m.at);
    // A text that is only an opt-out word (STOP, END, QUIT...) also stops texts to them.
    if (m.channel === "text" && /^\s*(stop|stop ?all|unsubscribe|cancel|end|quit|opt ?out|revoke)[\s.!]*$/i.test(m.body)) {
      state = { ...state, people: state.people.map((p) => (p.id === m.personId ? { ...p, textOptOut: true } : p)) };
    }
  }
  return state;
}

export function markThreadRead(s: AppState, personId: string): AppState {
  if (!s.messages.some((m) => m.personId === personId && !m.read)) return s;
  return { ...s, messages: s.messages.map((m) => (m.personId === personId ? { ...m, read: true } : m)) };
}

/** An owner replied: move their lead to Interested so it shows up in Leads. */
export function leadReplied(s: AppState, personId: string, now: string): AppState {
  const lead = s.leads.find((l) => l.personId === personId && ["new", "no_answer", "voicemail", "call_back"].includes(l.status));
  if (!lead) return s;
  const who = s.people.find((p) => p.id === personId);
  const state: AppState = { ...s, leads: s.leads.map((l) => (l.id === lead.id ? { ...l, status: "interested" } : l)) };
  return activity(state, { at: now, kind: "note", text: `${who?.name ?? "The owner"} replied. Lead moved to Interested.`, personId, houseId: lead.houseId });
}

// ---------- hooks used by stage 1 and 2 flows ----------

/** The one-time fees a new member owes with their first payment (Money › Plans › One-time fees), as charges. */
export function moveInCharges(fees: MoveInFee[] | undefined, due: string, now: string): RentCharge[] {
  return (fees ?? [])
    .filter((f) => f.label.trim() && f.amount > 0)
    .slice(0, 5)
    .map((f, i) => ({ id: `movein-${i + 1}`, kind: "fee" as const, label: f.label.trim().slice(0, 60), amount: Math.round(Math.min(f.amount, 10000) * 100) / 100, due, addedAt: now }));
}

/** A member moves in: start their rent schedule with a pro-rated first payment, hold the deposit, and add the one-time fees. */
export function startMembership(s: AppState, input: { personId: string; houseId: string; bedId: string; plan: RentPlanKind; moveIn: string; deposit: number; agencyId?: string }, now: string): AppState {
  const h = s.houses.find((x) => x.id === input.houseId);
  const bed = findBed(h, input.bedId);
  if (!h || !bed) return s;
  const plan = input.plan;
  const dueDay = dueDayFor(h, plan);
  const f = firstPayment(bed.price, plan, input.moveIn, dueDay);
  // Moving rooms isn't moving in: the fees are for a member's first rent account here.
  const charges = s.accounts.some((a) => a.personId === input.personId) ? [] : moveInCharges(s.settings.money.fees, input.moveIn, now);
  const res = addAccount(s, { personId: input.personId, houseId: h.id, bedId: bed.id, plan, amount: planAmount(bed.price, plan), dueDay, startOn: addDays(input.moveIn, 1), first: f && f.amount > 0 ? { due: input.moveIn, amount: f.amount } : undefined, payer: "member", agencyId: input.agencyId, autopay: false, ...(charges.length ? { charges } : {}) }, now);
  let state = res.state;
  if (input.deposit > 0 && !state.deposits.some((d) => d.personId === input.personId && d.status === "held")) {
    state = holdDeposit(state, { personId: input.personId, houseId: h.id, amount: input.deposit, heldOn: today(now) }, now);
  }
  return state;
}

/** A lease is signed: the documents, the lease dates for renewals, and the rent bill in Money. */
export function recordSignedLease(s: AppState, input: { houseId: string; dealId: string; ownerId: string; start: string; termMonths: number; rent: number }, now: string): AppState {
  const on = today(now);
  let state = addDoc(s, { template: "lease", personId: input.ownerId, houseId: input.houseId, dealId: input.dealId, status: "signed_both", sentOn: on, signedOn: on }, now).state;
  state = addDoc(state, { template: "permission", personId: input.ownerId, houseId: input.houseId, dealId: input.dealId, status: "signed", sentOn: on, signedOn: on }, now).state;
  const end = addDays(input.start, Math.round(input.termMonths * 30.44) - 1);
  state = updateHouse(state, input.houseId, { lease: { start: input.start, end, rent: input.rent } });
  if (input.rent > 0) {
    const owner = s.people.find((p) => p.id === input.ownerId);
    state = addBill(state, { houseId: input.houseId, payee: `Rent · ${owner?.name ?? "landlord"}`, kind: "rent", amount: input.rent, dueDay: Number(input.start.slice(8)) || 1, repeat: "monthly", from: monthOf(input.start), estimated: false }, now).state;
  }
  return addEvent(state, { date: addDays(end, -60), title: `Lease renewal talk · ${s.houses.find((h) => h.id === input.houseId)?.address ?? ""}`, kind: "tour", houseId: input.houseId });
}

/** A seller-financed purchase closes: the note, its payment bill and balloon reminders. */
export function recordSellerNote(s: AppState, input: { houseId: string; dealId: string; ownerId: string; closing: string; price: number; down: number; ratePct: number; years: number; balloonYears: number; taxesInsurance: number }, now: string): AppState {
  const owner = s.people.find((p) => p.id === input.ownerId);
  const firstDue = addDays(input.closing, 31).slice(0, 8) + "01";
  const balloonOn = input.balloonYears > 0 ? `${Number(input.closing.slice(0, 4)) + input.balloonYears}${input.closing.slice(4, 8)}01` : undefined;
  let state = addLoan(s, { kind: "seller_note", name: "Seller-finance note", lender: owner?.name ?? "Seller", houseId: input.houseId, principal: Math.max(0, input.price - input.down), ratePct: input.ratePct, years: input.years, interestOnly: false, firstDue, balloonOn, price: input.price, down: input.down, escrowMonthly: input.taxesInsurance || undefined }, now).state;
  state = addDoc(state, { template: "loi", title: "Purchase agreement & promissory note", personId: input.ownerId, houseId: input.houseId, dealId: input.dealId, status: "signed_both", sentOn: today(now), signedOn: today(now) }, now).state;
  return state;
}
