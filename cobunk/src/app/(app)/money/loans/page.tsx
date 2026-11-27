"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { addMonthsToDay, balloonAmount, daysBetween, download, incomeCsv, incomeSummary, loanBalance, loanMonthly, loanPayment, monthLabel, monthOf, nextLoanDue, paymentsBeforeBalloon, schedule } from "@/lib/money";
import { addLoan, recordLoanPayment, updateLoan } from "@/lib/ops-run";
import type { Loan } from "@/lib/types";
import { Empty, NumberField, Stat, TextField, fmtDate, money, useToast } from "@/components/ui";

const KIND_LABEL: Record<Loan["kind"], string> = { seller_note: "Seller-finance note", card: "Business card", credit_line: "Credit line", private: "Private loan" };
const cents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

function yearsLeft(from: string, to: string) {
  const months = Math.max(0, Math.round(daysBetween(from, to) / 30.44));
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} yr${y === 1 ? "" : "s"}` : "", m ? `${m} mo` : ""].filter(Boolean).join(" ") || "under a month";
}

export default function LoansPage() {
  const { state } = useStore();
  const today = dayString(new Date());
  const toast = useToast();
  const [adding, setAdding] = useState<"" | "note" | "credit">("");
  const notes = state.loans.filter((l) => l.kind === "seller_note");
  const credit = state.loans.filter((l) => l.kind !== "seller_note");
  const owed = state.loans.reduce((a, l) => a + loanBalance(l), 0);
  const monthly = state.loans.reduce((a, l) => a + (l.kind === "seller_note" ? loanPayment(l) : l.monthly ?? 0), 0);
  const balloon = notes.filter((l) => l.balloonOn).sort((a, b) => a.balloonOn!.localeCompare(b.balloonOn!))[0];
  const promo = credit.filter((l) => l.promoEnds && l.promoEnds >= today).sort((a, b) => a.promoEnds!.localeCompare(b.promoEnds!))[0];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap justify-end gap-2">
        <button className="btn sm" onClick={() => setAdding(adding === "credit" ? "" : "credit")}>Add card or credit line</button>
        <button className="btn sm pri" onClick={() => setAdding(adding === "note" ? "" : "note")}>Add seller-finance note</button>
      </div>
      {adding ? <AddLoan kind={adding} onDone={(m) => { setAdding(""); if (m) toast.show(m); }} /> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total owed" value={money(owed)} />
        <Stat label="Monthly payments" value={money(monthly)} sub="Before taxes & insurance escrow" />
        <Stat label="Next balloon" value={balloon ? fmtDate(balloon.balloonOn, { month: "short", year: "numeric" }) : "None"} sub={balloon ? `About ${money(balloonAmount(balloon))}` : undefined} tone="y" />
        <Stat label="0% promo ending" value={promo ? money(promo.balance ?? 0) : "None"} sub={promo ? `${fmtDate(promo.promoEnds)} · then ${promo.promoRatePct ?? "?"}%` : undefined} tone={promo && daysBetween(today, promo.promoEnds!) <= 90 ? "r" : undefined} />
      </div>

      {notes.map((l) => <NoteCard key={l.id} l={l} onPaid={toast.show} />)}
      {!notes.length ? <Empty title="No seller-finance notes yet">Signing a buy deal with seller financing adds its note here, with the payment in Bills.</Empty> : null}

      <section className="card !p-0">
        <div className="p-4 pb-2"><h3>Cards, credit lines &amp; private loans</h3></div>
        {credit.length ? (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>What</th><th>Terms</th><th>Owed</th><th>Watch</th></tr></thead>
              <tbody>{credit.map((l) => <CreditRow key={l.id} l={l} />)}</tbody>
            </table>
          </div>
        ) : <div className="p-5"><Empty title="Nothing here" /></div>}
        <p className="faint px-4 py-3 text-[12.5px]">CoBunk puts reminders on the calendar 60 and 30 days before a 0% rate ends, and shows what you&apos;d owe at the new rate.</p>
      </section>

      <IncomeCard onSaved={toast.show} />
      {toast.node}
    </div>
  );
}

function NoteCard({ l, onPaid }: { l: Loan; onPaid: (m: string) => void }) {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const [all, setAll] = useState(false);
  const h = state.houses.find((x) => x.id === l.houseId);
  const pmt = loanPayment(l);
  const total = paymentsBeforeBalloon(l) || Math.round(l.years * 12);
  const from = Math.max(1, l.paidCount);
  const rows = schedule(l, from, all ? from + 23 : from + 2);
  const next = nextLoanDue(l);
  const bill = state.bills.find((b) => b.loanId === l.id);
  const lateNow = next && next < today;
  return (
    <section className="card flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">{KIND_LABEL[l.kind]}</div>
          <h2 className="text-[22px]">{h ? <Link className="underline-offset-2 hover:underline" href={`/houses/${h.id}`}>{h.address}</Link> : l.name} · owed to {l.lender}</h2>
          {l.notes ? <p className="muted text-[13.5px]">{l.notes}</p> : null}
        </div>
        <span className={`chip ${lateNow ? "r" : "g"}`} title={`${total} payments ${l.balloonOn ? "before the balloon" : "in all"}`}>{lateNow ? `Payment ${l.paidCount + 1} was due ${fmtDate(next)}` : `Paid on time · ${l.paidCount} so far`}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact k="Price · down" v={l.price ? `${money(l.price)} · ${money(l.down ?? 0)}` : money(l.principal)} />
        <Fact k="Rate · amortized" v={`${l.ratePct}% · ${l.interestOnly ? "interest only" : `${l.years} yrs`}`} />
        <Fact k="Payment (principal & interest)" v={cents(pmt)} />
        <Fact k="Balance today" v={money(loanBalance(l))} />
      </div>
      {l.balloonOn ? (
        <div className="rounded-[16px] bg-[#fff6d6] p-4 text-[14px]">
          <b>Balloon due {fmtDate(l.balloonOn, { month: "short", day: "numeric", year: "numeric" })}</b> · about {money(balloonAmount(l))} · {yearsLeft(today, l.balloonOn)} left. Reminders go on the calendar 24, 12 and 6 months before.
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Payment</th><th>Due</th><th>Interest</th><th>Principal</th><th>Balance after</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.n}>
                <td className="font-semibold">{r.n}</td>
                <td>{fmtDate(r.due, { month: "short", day: "numeric", year: "numeric" })}</td>
                <td>{cents(r.interest)}</td>
                <td>{cents(r.principal)}</td>
                <td>{money(r.balance)}</td>
                <td>{r.n <= l.paidCount ? <span className="chip g">Paid</span> : r.n === l.paidCount + 1 ? <span className={`chip ${r.due < today ? "r" : "y"}`}>{r.due < today ? "Past due" : "Next"}</span> : <span className="chip">Upcoming</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn pri" onClick={() => { act((s, now) => recordLoanPayment(s, l.id, now)); onPaid(`Payment ${l.paidCount + 1} recorded${bill ? " and ticked in Bills" : ""}.`); }}>Record payment {l.paidCount + 1}{next ? ` (due ${fmtDate(next)})` : ""}</button>
        <button className="btn" onClick={() => setAll(!all)}>{all ? "Show less" : "Next 2 years"}</button>
        <span className="faint ml-auto text-[12.5px]">The note, deed of trust and year-end interest statement belong in <Link className="underline" href="/documents">Documents</Link>.</span>
      </div>
      {l.escrowMonthly ? (
        <p className="rounded-[14px] bg-[#f4f8f6] p-3 text-[13.5px]"><b>Escrow:</b> you set aside {cents(l.escrowMonthly)} a month for taxes and insurance, so Money shows {money(loanMonthly(l))} a month for this house.</p>
      ) : null}
    </section>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-[14px] border border-[var(--line)] p-3">
      <div className="text-[11.5px] font-bold uppercase tracking-[.08em] text-[#7a888c]">{k}</div>
      <div className="h mt-1 text-[18px]">{v}</div>
    </div>
  );
}

function CreditRow({ l }: { l: Loan }) {
  const { act } = useStore();
  const today = dayString(new Date());
  const watch = l.promoEnds
    ? daysBetween(today, l.promoEnds) < 0
      ? <span className="chip r">0% ended {fmtDate(l.promoEnds)}</span>
      : <span className={`chip ${daysBetween(today, l.promoEnds) <= 90 ? "r" : "y"}`}>0% ends {fmtDate(l.promoEnds)} · then about {money(((l.balance ?? 0) * (l.promoRatePct ?? 0)) / 1200)}/mo interest</span>
    : l.dueOn
      ? <span className={`chip ${l.dueOn < today ? "r" : "y"}`}>Pay by {fmtDate(l.dueOn)}</span>
      : <span className="chip">{money(l.monthly ?? 0)} / mo</span>;
  return (
    <tr>
      <td><b className="block">{l.name}</b><span className="faint text-[12.5px]">{l.purpose ?? KIND_LABEL[l.kind]}</span></td>
      <td className="text-[13.5px]">{l.ratePct ? `${l.ratePct}%` : "0%"}{l.interestOnly ? " · interest only" : ""}{l.monthly ? ` · ${money(l.monthly)}/mo` : ""}</td>
      <td className="w-[150px]"><NumberField label="" prefix="$" value={l.balance ?? 0} onChange={(n) => act((s) => updateLoan(s, l.id, { balance: Math.max(0, n) }))} /></td>
      <td>{watch}</td>
    </tr>
  );
}

function IncomeCard({ onSaved }: { onSaved: (m: string) => void }) {
  const { state } = useStore();
  const today = dayString(new Date());
  const end = monthOf(today);
  const sum = incomeSummary(state, end);
  const max = Math.max(1, ...sum.map((m) => m.collected));
  const months = sum.filter((m) => m.collected > 0).length;
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="card flex flex-col gap-3">
        <h3>When you apply for credit</h3>
        <p className="text-[14px]">Report only income you actually have. This summary uses rent you&apos;ve recorded as collected, never projected house income.</p>
        <ol className="flex h-[120px] items-end gap-1.5" aria-label="Rent collected, last 12 months">
          {sum.map((m) => (
            <li key={m.ym} className="flex flex-1 flex-col items-center gap-1" title={`${monthLabel(m.ym)}: ${money(m.collected)}`}>
              <span className="w-full rounded-t-[6px] bg-[var(--acc)]" style={{ height: `${Math.max(2, (m.collected / max) * 96)}px`, opacity: m.collected ? 1 : 0.25 }} />
              <span className="faint text-[10.5px]">{monthLabel(m.ym, false).slice(0, 3)}</span>
            </li>
          ))}
        </ol>
        <button className="btn self-start" onClick={() => { download(`rent-collected-${end}.csv`, incomeCsv(state, end)); onSaved("Saved the 12-month income summary."); }}>Download 12-month income summary</button>
      </section>
      <section className="card flex flex-col gap-2">
        <h3>Balloon readiness</h3>
        {state.loans.filter((l) => l.kind === "seller_note" && l.balloonOn).map((l) => {
          const refi = addMonthsToDay(l.balloonOn!, -24);
          return (
            <p key={l.id} className="text-[14px]">
              To refinance about <b>{money(balloonAmount(l))}</b> before {fmtDate(l.balloonOn, { month: "short", year: "numeric" })}, lenders usually want about 24 months of clean rent records. You have <b>{months} of the last 12 months</b> recorded in CoBunk. Plan to start the refinance by {fmtDate(refi, { month: "short", year: "numeric" })}.
            </p>
          );
        })}
        <p className="faint text-[12.5px]">General information, not financial advice. A lender or mortgage broker can tell you what they&apos;ll need.</p>
      </section>
    </div>
  );
}

function AddLoan({ kind, onDone }: { kind: "note" | "credit"; onDone: (m?: string) => void }) {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const [ck, setCk] = useState<Loan["kind"]>(kind === "note" ? "seller_note" : "card");
  const [name, setName] = useState("");
  const [lender, setLender] = useState("");
  const [houseId, setHouseId] = useState("");
  const [price, setPrice] = useState(0);
  const [down, setDown] = useState(0);
  const [rate, setRate] = useState(0);
  const [years, setYears] = useState(30);
  const [firstDue, setFirstDue] = useState(addMonthsToDay(today.slice(0, 8) + "01", 1));
  const [balloonOn, setBalloonOn] = useState("");
  const [escrow, setEscrow] = useState(0);
  const [balance, setBalance] = useState(0);
  const [monthly, setMonthly] = useState(0);
  const [promoEnds, setPromoEnds] = useState("");
  const [promoRate, setPromoRate] = useState(0);
  const note = kind === "note";
  const ok = note ? lender.trim() && price > down && years > 0 : name.trim() && balance >= 0;
  return (
    <section className="card flex flex-col gap-4 border-[var(--acc)]" aria-label={note ? "Add a seller-finance note" : "Add a card or credit line"}>
      <h3>{note ? "Add a seller-finance note" : "Add a card, credit line or private loan"}</h3>
      {note ? (
        <div className="grid gap-3 md:grid-cols-3">
          <TextField label="Seller (who you pay)" value={lender} onChange={setLender} required />
          <label className="field">House<select className="input" value={houseId} onChange={(e) => setHouseId(e.target.value)}><option value="">Choose…</option>{state.houses.filter((h) => h.status !== "lead").map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select></label>
          <TextField label="First payment due" type="date" value={firstDue} onChange={setFirstDue} />
          <NumberField label="Price" prefix="$" step={1000} value={price} onChange={setPrice} />
          <NumberField label="Down payment" prefix="$" step={500} value={down} onChange={setDown} />
          <NumberField label="Interest rate" suffix="%" step={0.25} value={rate} onChange={setRate} />
          <NumberField label="Paid off over" suffix="years" value={years} onChange={setYears} />
          <TextField label="Balloon due (if any)" type="date" value={balloonOn} onChange={setBalloonOn} />
          <NumberField label="Taxes & insurance escrow" prefix="$" suffix="/mo" value={escrow} onChange={setEscrow} />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          <label className="field">Kind<select className="input" value={ck} onChange={(e) => setCk(e.target.value as Loan["kind"])}><option value="card">Business card</option><option value="credit_line">Credit line</option><option value="private">Private loan</option></select></label>
          <TextField label="Name" value={name} onChange={setName} placeholder="Business card · 0%" required />
          <TextField label="Lender" value={lender} onChange={setLender} />
          <NumberField label="Owed now" prefix="$" value={balance} onChange={setBalance} />
          <NumberField label="Monthly payment" prefix="$" value={monthly} onChange={setMonthly} />
          <NumberField label="Rate now" suffix="%" step={0.25} value={rate} onChange={setRate} />
          <TextField label="0% promo ends (if any)" type="date" value={promoEnds} onChange={setPromoEnds} />
          <NumberField label="Rate after the promo" suffix="%" step={0.25} value={promoRate} onChange={setPromoRate} />
        </div>
      )}
      <div className="flex gap-2">
        <button className="btn pri" disabled={!ok} onClick={() => {
          act((s, now) => addLoan(s, note
            ? { kind: "seller_note", name: "Seller-finance note", lender: lender.trim(), houseId: houseId || undefined, principal: price - down, price, down, ratePct: rate, years, interestOnly: false, firstDue, balloonOn: balloonOn || undefined, escrowMonthly: escrow || undefined }
            : { kind: ck, name: name.trim(), lender: lender.trim() || name.trim(), principal: balance, balance, monthly: monthly || undefined, ratePct: rate, years: 0, interestOnly: ck === "private", promoEnds: promoEnds || undefined, promoRatePct: promoRate || undefined }, now).state);
          onDone(note ? "Note added, with its payment in Bills and balloon reminders on the calendar." : `${name.trim()} added.`);
        }}>Add</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </section>
  );
}
