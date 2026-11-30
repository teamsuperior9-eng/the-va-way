"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { BILL_KIND, METHOD_LABEL, addMonths, billsFor, download, monthCsv, monthLabel, monthSummary, profitByHouse, rentReminder, type RentRow } from "@/lib/money";
import { addBill, logReminder, recordPayment, removeBill, setBillPaid, settleDeposit } from "@/lib/ops-run";
import { addCharge, addLateFee, chargeProblem, lateId, waiveCharge } from "@/lib/charges";
import type { Bill, Deposit, PayMethod } from "@/lib/types";
import { Empty, NumberField, Stat, TextField, fmtDate, money, useToast } from "@/components/ui";
import { CleaningFees } from "@/components/cleaning/CleaningFees";

type View = "rent" | "bills" | "profit" | "deposits";
type Filter = "all" | "late" | "unpaid";

const PAYER_LABEL = { member: "Member", agency: "Agency", payee: "Payee for member", padsplit: "PadSplit" } as const;

export default function MoneyPage() {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const [ym, setYm] = useState(today.slice(0, 7));
  const [view, setView] = useState<View>("rent");
  const [filter, setFilter] = useState<Filter>("all");
  const [paying, setPaying] = useState<RentRow | null>(null);
  const [charging, setCharging] = useState(false);
  const toast = useToast();
  const fee = state.settings.money.lateFee;
  const m = monthSummary(state, ym, today);
  const late = m.rows.filter((r) => r.status === "late");

  const rows = m.rows.filter((r) => (filter === "late" ? r.status === "late" : filter === "unpaid" ? r.status !== "paid" : true));

  const copyReminders = () => {
    const text = late.filter((r) => r.person).map((r) => `${r.person!.name} (${r.person!.phone ?? r.person!.email ?? "no contact"}):\n${rentReminder(state, r)}`).join("\n\n");
    if (!text) return toast.show("Nobody is late this month.");
    navigator.clipboard?.writeText(text);
    act((s, now) => late.reduce((x, r) => logReminder(x, r.person?.id, r.house.id, now), s));
    toast.show(`${late.length} reminder${late.length === 1 ? "" : "s"} copied. Send them from your phone or email.`);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-[14px] border border-[var(--line)] bg-white p-1">
          <button className="btn sm ghost" onClick={() => setYm(addMonths(ym, -1))} aria-label="Previous month">←</button>
          <b className="min-w-[130px] text-center text-[14px]">{monthLabel(ym)}</b>
          <button className="btn sm ghost" onClick={() => setYm(addMonths(ym, 1))} aria-label="Next month">→</button>
        </div>
        {ym !== today.slice(0, 7) ? <button className="btn sm" onClick={() => setYm(today.slice(0, 7))}>This month</button> : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn sm" onClick={() => { download(`cobunk-${ym}.csv`, monthCsv(state, ym)); toast.show("Saved a CSV of this month's payments and paid bills."); }}>Export for QuickBooks</button>
          <button className="btn sm" onClick={copyReminders} disabled={!late.length}>Copy rent reminders{late.length ? ` (${late.length})` : ""}</button>
          <button className="btn sm" onClick={() => { setView("rent"); setPaying(null); setCharging(true); }}>Add a fee</button>
          <button className="btn sm pri" onClick={() => { setView("rent"); setCharging(false); setPaying(m.rows.find((r) => r.status !== "paid") ?? null); }}>Record a payment</button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Rent collected" value={money(m.collected)} sub={`of ${money(m.expected)} expected`} tone="g" />
        <Stat label="Late" value={money(m.lateAmount)} sub={m.latePeople ? `${m.latePeople} ${m.latePeople === 1 ? "member" : "members"} · ${state.settings.money.graceDays}-day grace` : "Nobody late"} tone={m.lateAmount ? "r" : undefined} />
        <Stat label="Bills going out" value={money(m.billTotal)} sub="Rent, loans, utilities, insurance" />
        <Stat label="Profit this month" value={money(m.profit)} sub="If all rent comes in" tone={m.profit >= 0 ? "g" : "r"} />
        <Stat label="Deposits held" value={money(m.deposits)} sub="Kept apart from income" tone="y" />
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[var(--line)]" role="tablist" aria-label="Money views">
        {([["rent", "Rent in"], ["bills", "Bills out"], ["profit", "Profit by house"], ["deposits", "Deposits"]] as [View, string][]).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={view === k} className={`-mb-px border-b-2 px-4 py-2.5 text-[14px] font-bold ${view === k ? "border-[var(--acc)] text-[var(--ink)]" : "border-transparent text-[#6b7a7e] hover:text-[var(--ink)]"}`} onClick={() => setView(k)}>{label}</button>
        ))}
      </div>

      {view === "rent" ? (
        <div className="flex flex-col gap-4">
          {paying ? <PaymentForm key={paying.key} row={paying} rows={m.rows.filter((r) => r.status !== "paid")} onPick={setPaying} onDone={(msg) => { setPaying(null); toast.show(msg); }} /> : null}
          {charging ? <ChargeForm onDone={(msg) => { setCharging(false); toast.show(msg); }} /> : null}
          <section className="card !p-0">
            <div className="flex flex-wrap items-center gap-2 p-4 pb-2">
              <h3 className="mr-auto">Rent in · {monthLabel(ym)}</h3>
              {(["all", "late", "unpaid"] as Filter[]).map((f) => (
                <button key={f} className={`btn sm ${filter === f ? "pri" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? `All ${m.rows.length}` : f === "late" ? `Late ${late.length}` : `Not paid ${m.rows.filter((r) => r.status !== "paid").length}`}</button>
              ))}
            </div>
            {rows.length ? (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Member</th><th>House · bed</th><th>Amount</th><th>Due</th><th className="hidden lg:table-cell">Paid by</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {rows.map((r) => <RentLine key={r.key} r={r} fee={fee} onPay={() => setPaying(r)}
                      onWaive={() => { act((s, now) => waiveCharge(s, r.account!.id, r.charge!.id, now)); toast.show(`Waived: ${(r.label ?? "fee").replace(/^./, (x) => x.toLowerCase())}. ${r.person?.name ?? "The member"} no longer owes it.`); }}
                      onLateFee={() => { act((s, now) => addLateFee(s, r.account!.id, r.due, now)); toast.show(`${r.person?.name ?? "The member"} now owes a ${money(fee)} late fee. It shows in their member app.`); }}
                      onRemind={() => {
                      navigator.clipboard?.writeText(rentReminder(state, r));
                      act((s, now) => logReminder(s, r.person?.id, r.house.id, now));
                      toast.show(r.person?.textOk ? `Reminder for ${r.person.name} copied. Text it from your phone.` : `Copied. ${r.person?.name ?? "They"} haven't said yes to texts, so email or call instead.`);
                    }} />)}
                  </tbody>
                </table>
              </div>
            ) : <div className="p-5"><Empty title="Nothing here">No rent rows match this filter for {monthLabel(ym)}.</Empty></div>}
            <p className="faint px-4 py-3 text-[12.5px]">Record each payment as it arrives. Rent members pay online through your Stripe account records itself (<Link className="underline" href="/settings/integrations">Stripe</Link>). {fee > 0 ? <>Late fee: {money(fee)} after a {state.settings.money.graceDays}-day grace period, {state.settings.money.autoLateFrom ? "added by itself" : "added when you click Add late fee"}</> : <>No late fee set. Rent counts as late after a {state.settings.money.graceDays}-day grace period</>} (<Link className="underline" href="/money/plans">change</Link>). Fees are owed like rent and show in the member app.</p>
          </section>
          <CleaningFees ym={ym} />
        </div>
      ) : null}

      {view === "bills" ? <BillsView ym={ym} /> : null}
      {view === "profit" ? <ProfitView ym={ym} /> : null}
      {view === "deposits" ? <DepositsView /> : null}
      {toast.node}
    </div>
  );
}

function statusChip(r: RentRow) {
  if (r.status === "paid") {
    const last = r.payments.at(-1);
    return <span className="chip g">{r.payments.length > 1 ? `Paid in ${r.payments.length} parts` : `Paid ${fmtDate(last?.on)}`}</span>;
  }
  if (r.status === "late") return <span className="chip r">Late {r.daysLate} days{r.paid ? ` · ${money(r.amount - r.paid)} left` : ""}</span>;
  if (r.status === "due") return <span className="chip y">Due{r.paid ? ` · ${money(r.amount - r.paid)} left` : " now"}</span>;
  if (r.status === "part") return <span className="chip b">{money(r.paid)} paid early</span>;
  return <span className="chip">Upcoming</span>;
}

function RentLine({ r, fee, onPay, onRemind, onWaive, onLateFee }: { r: RentRow; fee: number; onPay: () => void; onRemind: () => void; onWaive: () => void; onLateFee: () => void }) {
  const a = r.account;
  const name = r.person?.name ?? (r.house.channel === "padsplit" ? "PadSplit payout" : "Rent");
  // Late rent the member pays themselves, with no late fee added (or waived) for it yet.
  const canFee = r.status === "late" && !r.charge && fee > 0 && a?.payer === "member" && !a.charges?.some((c) => c.id === lateId(r.due));
  const paidBy = r.payments.length ? r.payments.map((p) => (p.online ? `${METHOD_LABEL[p.method]}, online` : METHOD_LABEL[p.method])).filter((v, i, x) => x.indexOf(v) === i).join(" + ") : a ? (a.autopay ? "Autopay" : PAYER_LABEL[a.payer]) : "";
  return (
    <tr>
      <td>
        {r.person ? <Link className="font-semibold underline-offset-2 hover:underline" href={`/people/${r.person.id}`}>{name}</Link> : <b>{name}</b>}
        {r.label ? <span className="faint block text-[12px]">{r.label}</span> : a && a.plan !== "monthly" ? <span className="faint block text-[12px]">{a.plan === "weekly" ? "Weekly" : "Every 2 weeks"}</span> : null}
      </td>
      <td className="text-[13.5px]"><Link className="underline-offset-2 hover:underline" href={`/houses/${r.house.id}`}>{r.house.address}</Link> · {r.bed}</td>
      <td className="font-semibold">{money(r.amount)}</td>
      <td className="text-[13.5px]">{fmtDate(r.due)}</td>
      <td className="hidden text-[13px] lg:table-cell">{a?.payer === "agency" && !r.payments.length ? "Agency pays" : !r.payments.length && a?.payBy ? METHOD_LABEL[a.payBy] : paidBy}{a?.payNote ? <span className="faint block text-[12px]">{a.payNote}</span> : null}</td>
      <td>{statusChip(r)}</td>
      <td className="whitespace-nowrap text-right">
        {r.status !== "paid" ? (
          <span className="inline-flex gap-1.5">
            {r.status === "late" && r.person ? <button className="btn sm" onClick={onRemind}>Reminder</button> : null}
            {canFee ? <button className="btn sm" onClick={onLateFee}>Add late fee</button> : null}
            {r.charge ? <button className="btn sm ghost" onClick={onWaive}>Waive</button> : null}
            <button className="btn sm" onClick={onPay}>Record</button>
          </span>
        ) : null}
      </td>
    </tr>
  );
}

function PaymentForm({ row, rows, onPick, onDone }: { row: RentRow; rows: RentRow[]; onPick: (r: RentRow) => void; onDone: (msg: string) => void }) {
  const { act } = useStore();
  const [amount, setAmount] = useState(row.amount - row.paid);
  const [on, setOn] = useState(dayString(new Date()));
  const [method, setMethod] = useState<PayMethod>(row.account?.payer === "agency" ? "agency" : row.account?.payer === "padsplit" ? "padsplit" : row.account?.payBy ?? "cash");
  const who = row.person?.name ?? (row.house.channel === "padsplit" ? "PadSplit" : "Rent");
  return (
    <section className="card flex flex-col gap-4 border-[var(--acc)]" aria-label="Record a payment">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="mr-auto">Record a payment</h3>
        <button className="btn sm ghost" onClick={() => onDone("Nothing recorded.")}>Cancel</button>
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr]">
        <label className="field">
          For
          <select className="input" value={row.key} onChange={(e) => { const r = rows.find((x) => x.key === e.target.value); if (r) onPick(r); }}>
            {rows.map((r) => <option key={r.key} value={r.key}>{r.person?.name ?? (r.house.channel === "padsplit" ? "PadSplit" : "Rent")} · {r.house.address} {r.bed} · due {fmtDate(r.due)} · {money(r.amount - r.paid)}</option>)}
          </select>
        </label>
        <NumberField label="Amount" prefix="$" value={amount} onChange={setAmount} />
        <TextField label="Arrived" type="date" value={on} onChange={setOn} />
        <label className="field">
          How
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {(Object.keys(METHOD_LABEL) as PayMethod[]).map((k) => <option key={k} value={k}>{METHOD_LABEL[k]}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn pri" disabled={!(amount > 0) || !row.account || !on} onClick={() => {
          act((s, now) => recordPayment(s, { accountId: row.account!.id, amount, on, forDue: row.due, method, charge: row.charge?.id }, now));
          onDone(`${money(amount)} from ${who} recorded.${amount < row.amount - row.paid ? " The rest stays open." : ""}`);
        }}>Record {money(amount || 0)}</button>
        <span className="faint text-[12.5px]">{amount < row.amount - row.paid ? `Partial: ${money(row.amount - row.paid - amount)} will still be owed.` : "Pays this due date in full."}</span>
      </div>
    </section>
  );
}

/** A one-time fee on a member's rent, owed like rent. */
function ChargeForm({ onDone }: { onDone: (msg: string) => void }) {
  const { state, act } = useStore();
  const accounts = state.accounts.filter((a) => a.personId && !a.endOn && a.payer === "member");
  const nameOf = (id?: string) => state.people.find((p) => p.id === id)?.name ?? "Member";
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [label, setLabel] = useState("Admin fee");
  const [amount, setAmount] = useState(0);
  const [due, setDue] = useState(dayString(new Date()));
  const problem = chargeProblem({ label, amount, due });
  if (!accounts.length) {
    return (
      <section className="card flex flex-wrap items-center gap-3 border-[var(--acc)]" aria-label="Add a fee">
        <p className="mr-auto text-[14px]">No member pays rent here yet. Fees go on a member&apos;s rent, so set up their rent first.</p>
        <button className="btn sm ghost" onClick={() => onDone("Nothing added.")}>Close</button>
      </section>
    );
  }
  return (
    <section className="card flex flex-col gap-4 border-[var(--acc)]" aria-label="Add a fee">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="mr-auto">Add a fee</h3>
        <button className="btn sm ghost" onClick={() => onDone("Nothing added.")}>Cancel</button>
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_1fr_1fr]">
        <label className="field">
          Member
          <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{nameOf(a.personId)} · {state.houses.find((h) => h.id === a.houseId)?.address ?? ""}</option>)}
          </select>
        </label>
        <label className="field">
          For
          <input className="input" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <NumberField label="Amount" prefix="$" value={amount} onChange={setAmount} />
        <TextField label="Due" type="date" value={due} onChange={setDue} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn pri" disabled={!!problem || !accountId} onClick={() => {
          act((s, now) => addCharge(s, accountId, { label, amount, due }, now));
          onDone(`${nameOf(accounts.find((a) => a.id === accountId)?.personId)} now owes ${money(amount)}: ${label.trim()}. It shows in their member app.`);
        }}>Add {money(amount || 0)}</button>
        <span className="faint text-[12.5px]">{problem && amount > 0 ? problem : "They owe it on the due date, like rent. Paying online covers it."}</span>
      </div>
    </section>
  );
}

function BillsView({ ym }: { ym: string }) {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const rows = billsFor(state, ym);
  const [adding, setAdding] = useState(false);
  const total = rows.reduce((a, b) => a + b.bill.amount, 0);
  const paid = rows.filter((b) => b.paidOn).reduce((a, b) => a + b.bill.amount, 0);
  return (
    <div className="flex flex-col gap-4">
      {adding ? <AddBill ym={ym} onDone={() => setAdding(false)} /> : null}
      <section className="card !p-0">
        <div className="flex flex-wrap items-center gap-2 p-4 pb-2">
          <h3 className="mr-auto">Bills out · {monthLabel(ym)}</h3>
          <span className="faint text-[13px]">{money(paid)} of {money(total)} paid</span>
          {!adding ? <button className="btn sm" onClick={() => setAdding(true)}>Add a bill</button> : null}
        </div>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Bill</th><th>House</th><th>Due</th><th>Amount</th><th>Paid</th><th><span className="sr-only">Remove</span></th></tr></thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.bill.id}>
                    <td><b className="block text-[14px]">{b.bill.payee}</b><span className="faint text-[12px]">{BILL_KIND[b.bill.kind]}{b.bill.repeat === "monthly" ? " · every month" : " · one time"}</span></td>
                    <td className="text-[13.5px]">{b.house ? <Link className="underline-offset-2 hover:underline" href={`/houses/${b.house.id}`}>{b.house.address}</Link> : "All houses"}</td>
                    <td className="text-[13.5px]">{fmtDate(b.due)}{!b.paidOn && b.due < today ? <span className="chip r ml-2">Past due</span> : null}</td>
                    <td className="font-semibold">{money(b.bill.amount)}{b.bill.estimated ? <span className="faint block text-[11.5px] font-normal">Estimated</span> : null}</td>
                    <td>
                      <label className="check text-[13px]">
                        <input type="checkbox" checked={!!b.paidOn} onChange={(e) => act((s) => setBillPaid(s, b.bill.id, ym, e.target.checked ? (today.slice(0, 7) === ym ? today : b.due) : null))} />
                        <span>{b.paidOn ? fmtDate(b.paidOn) : "Not yet"}</span>
                      </label>
                    </td>
                    <td className="text-right">{!b.bill.loanId ? <button className="btn sm ghost danger" onClick={() => { if (confirm(`Remove "${b.bill.payee}" from every month?`)) act((s) => removeBill(s, b.bill.id)); }}>Remove</button> : <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/money/loans">Loan →</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="p-5"><Empty title="No bills this month" /></div>}
        <p className="faint px-4 py-3 text-[12.5px]">Tick a bill when you pay it. Repairs you finish in Upkeep show up here on their own.</p>
      </section>
    </div>
  );
}

function AddBill({ ym, onDone }: { ym: string; onDone: () => void }) {
  const { state, act } = useStore();
  const [payee, setPayee] = useState("");
  const [kind, setKind] = useState<Bill["kind"]>("utilities");
  const [houseId, setHouseId] = useState("");
  const [amount, setAmount] = useState(0);
  const [dueDay, setDueDay] = useState(1);
  const [repeat, setRepeat] = useState<Bill["repeat"]>("monthly");
  const [estimated, setEstimated] = useState(false);
  const houses = state.houses.filter((h) => ["open", "full", "launching"].includes(h.status));
  return (
    <section className="card flex flex-col gap-4" aria-label="Add a bill">
      <h3>Add a bill</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <TextField label="Who you pay" value={payee} onChange={setPayee} placeholder="Riverside Power & Water" required />
        <label className="field">What for<select className="input" value={kind} onChange={(e) => setKind(e.target.value as Bill["kind"])}>{(Object.keys(BILL_KIND) as Bill["kind"][]).map((k) => <option key={k} value={k}>{BILL_KIND[k]}</option>)}</select></label>
        <label className="field">House<select className="input" value={houseId} onChange={(e) => setHouseId(e.target.value)}><option value="">All houses</option>{houses.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select></label>
        <NumberField label="Amount" prefix="$" value={amount} onChange={setAmount} />
        <NumberField label="Due on day" value={dueDay} onChange={(n) => setDueDay(Math.min(28, Math.max(1, Math.round(n))))} min={1} hint="1 to 28" />
        <label className="field">How often<select className="input" value={repeat} onChange={(e) => setRepeat(e.target.value as Bill["repeat"])}><option value="monthly">Every month</option><option value="once">Just {monthLabel(ym)}</option></select></label>
      </div>
      <label className="check"><input type="checkbox" checked={estimated} onChange={(e) => setEstimated(e.target.checked)} /><span>The amount changes month to month (estimate)</span></label>
      <div className="flex gap-2">
        <button className="btn pri" disabled={!payee.trim() || !(amount > 0)} onClick={() => { act((s, now) => addBill(s, { payee: payee.trim(), kind, houseId: houseId || undefined, amount, dueDay, repeat, month: repeat === "once" ? ym : undefined, from: repeat === "monthly" ? ym : undefined, estimated }, now).state); onDone(); }}>Add bill</button>
        <button className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
    </section>
  );
}

function ProfitView({ ym }: { ym: string }) {
  const { state } = useStore();
  const rows = profitByHouse(state, ym, dayString(new Date()));
  const sum = (k: "income" | "collected" | "rent" | "other" | "profit") => rows.reduce((a, r) => a + r[k], 0);
  return (
    <section className="card !p-0">
      <div className="p-4 pb-2"><h3>Profit by house · {monthLabel(ym)}</h3><p className="muted text-[13.5px]">Expected rent minus this month&apos;s bills. Collected shows what has actually come in.</p></div>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>House</th><th>Expected rent</th><th>Collected</th><th>Rent or loan</th><th>Utilities &amp; other</th><th>Profit</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.house?.id ?? "shared"}>
                <td className="font-semibold">{r.house ? <Link className="underline-offset-2 hover:underline" href={`/houses/${r.house.id}`}>{r.house.address}</Link> : "Shared by all houses"}{r.house?.channel === "padsplit" ? <span className="chip ml-2">PadSplit</span> : null}</td>
                <td>{money(r.income)}</td>
                <td>{money(r.collected)}</td>
                <td>{money(r.rent)}</td>
                <td>{money(r.other)}</td>
                <td className={`font-bold ${r.profit >= 0 ? "text-[var(--acc-ink)]" : "text-[#9b1c1c]"}`}>{money(r.profit)}</td>
              </tr>
            ))}
            <tr className="bg-[#f4f8f6] font-bold"><td>Total</td><td>{money(sum("income"))}</td><td>{money(sum("collected"))}</td><td>{money(sum("rent"))}</td><td>{money(sum("other"))}</td><td>{money(sum("profit"))}</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DepositsView() {
  const { state } = useStore();
  const [settling, setSettling] = useState<string | null>(null);
  const today = dayString(new Date());
  const held = state.deposits.filter((d) => d.status === "held").sort((a, b) => (a.returnBy ? 0 : 1) - (b.returnBy ? 0 : 1) || (a.returnBy ?? "").localeCompare(b.returnBy ?? ""));
  const closed = state.deposits.filter((d) => d.status !== "held");
  const dep = state.deposits.find((d) => d.id === settling);
  return (
    <div className="flex flex-col gap-4">
      {dep ? <SettleDeposit key={dep.id} d={dep} onDone={() => setSettling(null)} /> : null}
      <section className="card !p-0">
        <div className="flex flex-wrap items-center gap-2 p-4 pb-2">
          <h3 className="mr-auto">Deposits held · {money(held.reduce((a, d) => a + d.amount, 0))}</h3>
          <span className="faint text-[13px]">Keep them in a separate bank account, never mixed with rent.</span>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Member</th><th>House</th><th>Amount</th><th>Held since</th><th>Return by</th><th><span className="sr-only">Settle</span></th></tr></thead>
            <tbody>
              {held.map((d) => {
                const p = state.people.find((x) => x.id === d.personId);
                const h = state.houses.find((x) => x.id === d.houseId);
                return (
                  <tr key={d.id}>
                    <td className="font-semibold">{p ? <Link className="underline-offset-2 hover:underline" href={`/people/${p.id}`}>{p.name}</Link> : "Member"}{p && !p.roles.includes("member") ? <span className="chip y ml-2">Moved out</span> : null}</td>
                    <td className="text-[13.5px]">{h?.address}</td>
                    <td>{money(d.amount)}</td>
                    <td className="text-[13.5px]">{fmtDate(d.heldOn, { month: "short", day: "numeric", year: "numeric" })}</td>
                    <td>{d.returnBy ? <span className={`chip ${d.returnBy < today ? "r" : "y"}`}>{fmtDate(d.returnBy)}</span> : <span className="faint text-[13px]">Still living there</span>}</td>
                    <td className="text-right">{d.returnBy ? <button className="btn sm" onClick={() => setSettling(d.id)}>Return or itemize</button> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {closed.length ? (
          <div className="border-t border-[var(--line)] p-4">
            <h4 className="mb-2 text-[14px] font-bold">Settled</h4>
            <ul className="flex flex-col gap-1 text-[13.5px]">
              {closed.map((d) => {
                const kept = d.charges.reduce((a, c) => a + c.amount, 0);
                return <li key={d.id}>{state.people.find((x) => x.id === d.personId)?.name} · {money(d.amount - Math.min(kept, d.amount))} returned{kept ? `, ${money(Math.min(kept, d.amount))} kept (${d.charges.map((c) => c.what).join(", ")})` : ""} · {fmtDate(d.closedOn)}</li>;
              })}
            </ul>
          </div>
        ) : null}
        <p className="faint px-4 py-3 text-[12.5px]">The return deadline is set 14 days after move-out, which is the shortest common rule. Check your state&apos;s deadline and whether charges need receipts.</p>
      </section>
    </div>
  );
}

function SettleDeposit({ d, onDone }: { d: Deposit; onDone: () => void }) {
  const { state, act } = useStore();
  const [lines, setLines] = useState<{ what: string; amount: number }[]>([{ what: "", amount: 0 }]);
  const p = state.people.find((x) => x.id === d.personId);
  const kept = Math.min(d.amount, lines.reduce((a, l) => a + (l.what.trim() ? l.amount : 0), 0));
  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label="Settle a deposit">
      <h3>Settle {p?.name ?? "the"}&apos;s deposit · {money(d.amount)}</h3>
      <p className="muted text-[13.5px]">List each charge with what it was for. Normal wear and tear can&apos;t be charged. Leave it blank to return the whole deposit.</p>
      {lines.map((l, i) => (
        <div key={i} className="grid gap-2 md:grid-cols-[minmax(0,1fr)_160px]">
          <TextField label={`Charge ${i + 1}`} value={l.what} placeholder="Broken blinds, with photo" onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, what: v } : x)))} />
          <NumberField label="Amount" prefix="$" value={l.amount} onChange={(n) => setLines(lines.map((x, j) => (j === i ? { ...x, amount: n } : x)))} />
        </div>
      ))}
      <button className="btn sm self-start" onClick={() => setLines([...lines, { what: "", amount: 0 }])}>Add a charge</button>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn pri" onClick={() => { act((s, now) => settleDeposit(s, d.id, lines, now)); onDone(); }}>{kept ? `Return ${money(d.amount - kept)}, keep ${money(kept)}` : `Return all ${money(d.amount)}`}</button>
        <button className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
      <p className="faint text-[12.5px]">Send {p?.name ?? "them"} the itemized list with the refund. CoBunk records it; you send the money.</p>
    </section>
  );
}
