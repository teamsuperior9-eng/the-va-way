"use client";

// Where the money to open this house comes from, and what's owed. A source linked to a loan in
// Money › Seller-finance loans reads that loan's balance and payment.

import { useState } from "react";
import Link from "next/link";
import type { House } from "@/lib/types";
import { useStore } from "@/lib/store";
import {
  FUNDING_KINDS, addFunding, addLoanFunding, depositsHeld, fundingRows, fundingTotals, openingNeed, removeFunding, unlinkedLoans, updateFunding, updatePlan,
  type FundingKind,
} from "@/lib/house-plan";
import { money } from "@/components/ui";
import { Sum } from "./Furnishing";

const KINDS = Object.keys(FUNDING_KINDS) as FundingKind[];

export function Funding({ h }: { h: House }) {
  const { state, act } = useStore();
  const rows = fundingRows(state, h);
  const t = fundingTotals(state, h);
  const need = openingNeed(state, h);
  const loans = unlinkedLoans(state, h);
  const held = depositsHeld(state, h.id);
  const [kind, setKind] = useState<FundingKind>("own");
  const [from, setFrom] = useState("");
  const [amount, setAmount] = useState("");
  const [owed, setOwed] = useState("");
  const n = Number(amount);
  const owes = FUNDING_KINDS[kind].owes;

  const add = () => {
    act((s) => addFunding(s, h.id, { kind, from: from.trim() || FUNDING_KINDS[kind].label, amount: Math.round(n), ...(owes ? { owed: Math.round(Number(owed) || n) } : {}) }));
    setFrom(""); setAmount(""); setOwed("");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid items-end gap-3 sm:grid-cols-4">
        <label className="field">
          Needed to open
          <span className="relative flex items-center">
            <span className="pointer-events-none absolute left-3 text-sm font-semibold text-[#7a888c]">$</span>
            <input className="input" style={{ paddingLeft: 24 }} type="number" min={0} step={100} value={need.need} onChange={(e) => act((s) => updatePlan(s, h.id, (x) => ({ ...x, need: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0) })))} />
          </span>
          <span className="text-[12px] font-medium text-[#7a888c]">
            {need.set ? <button className="underline" onClick={() => act((s) => updatePlan(s, h.id, (x) => { const { need: _n, ...rest } = x; void _n; return rest; }))}>Work it out again</button> : `First month's rent ${money(need.rent)} + furnishing ${money(need.furnish)}`}
          </span>
        </label>
        <Sum label="Raised" value={money(t.raised)} sub={`${rows.length} ${rows.length === 1 ? "source" : "sources"}`} tone="g" />
        <Sum label={t.gap ? "Still to find" : "Covered"} value={money(t.gap)} tone={t.gap ? "r" : "g"} />
        <Sum label="Owed" value={money(t.owed)} sub={t.monthly ? `${money(t.monthly)} a month on loans` : undefined} />
      </div>

      {rows.length ? (
        <ul className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <li key={r.id} className="grid items-center gap-2 text-[13.5px] sm:grid-cols-[1fr_110px_150px_auto]">
              <span className="min-w-0">
                <b>{r.from}</b>
                <span className="faint block text-[12px]">{r.label}{FUNDING_KINDS[r.kind].ch ? ` · chapter ${FUNDING_KINDS[r.kind].ch}` : ""}{r.loan ? <> · <Link className="underline" href="/money/loans">{r.loan.name} in Money</Link></> : null}</span>
              </span>
              <span className="relative flex items-center">
                <span className="pointer-events-none absolute left-2 text-[12px] font-semibold text-[#7a888c]">$</span>
                <input className="input !py-1 !pl-5" type="number" min={0} aria-label={`${r.from} amount`} value={r.amount} onChange={(e) => act((s) => updateFunding(s, h.id, r.id, { amount: Math.max(0, Math.round(Number(e.target.value) || 0)) }))} />
              </span>
              {r.loan ? (
                <span className="num text-[13px]">{money(r.owedNow)} owed{r.monthly ? <span className="faint"> · {money(r.monthly)}/mo</span> : null}</span>
              ) : FUNDING_KINDS[r.kind].owes || r.owed ? (
                <label className="flex items-center gap-1"><span className="relative flex flex-1 items-center"><span className="pointer-events-none absolute left-2 text-[12px] font-semibold text-[#7a888c]">$</span><input className="input !py-1 !pl-5" type="number" min={0} aria-label={`${r.from} owed`} value={r.owed ?? 0} onChange={(e) => act((s) => updateFunding(s, h.id, r.id, { owed: Math.max(0, Math.round(Number(e.target.value) || 0)) }))} /></span><span className="faint text-[12px]">owed</span></label>
              ) : <span className="faint text-[12.5px]">Nothing owed</span>}
              <button className="btn sm" aria-label={`Remove ${r.from}`} onClick={() => act((s) => removeFunding(s, h.id, r.id))}>×</button>
            </li>
          ))}
        </ul>
      ) : <p className="faint text-sm">No funding written down yet.</p>}

      {loans.length || held ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="muted">Add from Money:</span>
          {loans.map((l) => <button key={l.id} className="btn sm" onClick={() => act((s) => addLoanFunding(s, h.id, l.id))}>{l.name} · {l.lender}</button>)}
          {held && !rows.some((r) => r.kind === "deposits") ? <button className="btn sm" onClick={() => act((s) => addFunding(s, h.id, { kind: "deposits", from: "Members' deposits", amount: held }))}>Deposits held · {money(held)}</button> : null}
        </div>
      ) : null}

      <div className="grid items-end gap-2 sm:grid-cols-[1.4fr_1.6fr_1fr_1fr_auto]">
        <label className="field">Where it comes from
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value as FundingKind)}>
            {KINDS.map((k) => <option key={k} value={k}>{FUNDING_KINDS[k].label}</option>)}
          </select>
        </label>
        <label className="field">Who<input className="input" value={from} onChange={(e) => setFrom(e.target.value)} placeholder={kind === "organization" ? "Agency, church or bank" : kind === "vendor_credit" ? "Vendor" : "Name"} /></label>
        <label className="field">Amount<input className="input" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field">{owes ? "Owed" : "Owed (none)"}<input className="input" type="number" min={0} value={owes ? owed : ""} disabled={!owes} onChange={(e) => setOwed(e.target.value)} placeholder={owes ? "Same as amount" : ""} /></label>
        <button className="btn pri" disabled={!(n > 0)} onClick={add}>Add</button>
      </div>
      <p className="faint text-[12.5px]">Every house&apos;s funding and the quit-your-9-5 numbers: <Link className="underline" href="/money/funding">Money › Funding &amp; goals</Link>.</p>
    </div>
  );
}
