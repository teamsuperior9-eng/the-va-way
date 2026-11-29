"use client";

// Add-on income (book 6.6): services members already need, and space nobody is using.

import { useState } from "react";
import Link from "next/link";
import type { House } from "@/lib/types";
import { useStore } from "@/lib/store";
import { addAddOn, addOnMonthly, addOnsOf, addOnsTotal, planOf, removeAddOn, updateAddOn, type AddOnPer } from "@/lib/house-plan";
import { money } from "@/components/ui";

export function AddOns({ h }: { h: House }) {
  const { act } = useStore();
  const p = planOf(h);
  const list = addOnsOf(p);
  const total = addOnsTotal(p);
  const [name, setName] = useState("");

  return (
    <div className="flex flex-col gap-3">
      <p className="muted text-[13px]">
        Once the house is full and stable: pick the add-ons that fit your members, set a small price for each, and tell your members what you offer and what it costs.
        {" "}Each member who rents a parking space signs the Parking Space Lease (<Link className="font-semibold text-[var(--acc-ink)]" href="/documents">Documents</Link>).
      </p>
      <div className="flex items-baseline gap-2"><span className="num text-[22px] font-bold">{money(total)}</span><span className="muted text-[13px]">a month from add-ons</span></div>
      <ul className="flex flex-col gap-2">
        {list.map((a) => (
          <li key={a.id} className="grid items-center gap-2 text-[13.5px] sm:grid-cols-[auto_1fr_96px_92px_84px_84px_auto]">
            <input type="checkbox" aria-label={`Offer ${a.name}`} checked={a.on} onChange={() => act((s) => updateAddOn(s, h.id, a.id, { on: !a.on }))} />
            <span className={`min-w-0 ${a.on ? "" : "muted"}`}><b>{a.name}</b>{a.hint ? <span className="faint block text-[12px]">{a.hint}</span> : null}</span>
            <span className="relative flex items-center">
              <span className="pointer-events-none absolute left-2 text-[12px] font-semibold text-[#7a888c]">$</span>
              <input className="input !py-1 !pl-5" type="number" min={0} aria-label={`${a.name} price`} value={a.price} onChange={(e) => act((s) => updateAddOn(s, h.id, a.id, { price: Math.max(0, Number(e.target.value) || 0) }))} />
            </span>
            <select className="select !py-1" aria-label={`${a.name} per`} value={a.per} onChange={(e) => act((s) => updateAddOn(s, h.id, a.id, { per: e.target.value as AddOnPer }))}>
              <option value="week">a week</option>
              <option value="month">a month</option>
            </select>
            <label className="flex items-center gap-1"><input className="input !py-1" type="number" min={0} aria-label={`${a.name} members`} value={a.takers} onChange={(e) => act((s) => updateAddOn(s, h.id, a.id, { takers: Math.max(0, Math.round(Number(e.target.value) || 0)) }))} /><span className="faint text-[12px]">taking</span></label>
            <span className="num text-right font-semibold">{a.on ? `${money(addOnMonthly(a))}/mo` : <span className="faint font-normal">Off</span>}</span>
            <button className="btn sm" aria-label={`Remove ${a.name}`} onClick={() => act((s) => removeAddOn(s, h.id, a.id))}>×</button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Another add-on" aria-label="New add-on" />
        <button className="btn" disabled={!name.trim()} onClick={() => { act((s) => addAddOn(s, h.id, name)); setName(""); }}>Add</button>
      </div>
    </div>
  );
}
