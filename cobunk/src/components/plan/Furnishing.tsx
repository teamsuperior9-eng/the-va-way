"use client";

// The furnishing budget (book 5.2): the tested list sized for this house, what each costs, what's bought,
// against the budget.

import { useState } from "react";
import type { House } from "@/lib/types";
import { useStore } from "@/lib/store";
import {
  AREA_LABEL, BOOK_FURNISH_TOTAL, addFurnishItem, furnishTotals, planOf, removeFurnishItem, roomsOpening, startFurnishing, updatePlan, updateFurnishItem,
  type FurnishArea,
} from "@/lib/house-plan";
import { money, NumberField } from "@/components/ui";

const AREAS = Object.keys(AREA_LABEL) as FurnishArea[];

export function Furnishing({ h }: { h: House }) {
  const { act } = useStore();
  const p = planOf(h);
  const t = furnishTotals(p);
  const [item, setItem] = useState("");
  const items = p.furnish ?? [];

  if (!items.length) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="muted text-[13px]">
          Every item on the tested list, sized for {roomsOpening(h)} {roomsOpening(h) === 1 ? "room" : "rooms"} and {Math.max(1, Math.round(h.bathrooms ?? 1))} {Math.round(h.bathrooms ?? 1) === 1 ? "bathroom" : "bathrooms"}: one bedroom set per room you are opening, the bathroom items for every bathroom, and the kitchen and cleaning items once. About {money(BOOK_FURNISH_TOTAL)} for the full list.
        </p>
        <button className="btn pri" onClick={() => act((s) => startFurnishing(s, h.id))}>Start the furnishing list</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid items-end gap-3 sm:grid-cols-4">
        <NumberField label="Budget" prefix="$" step={50} value={t.budget} onChange={(n) => act((s) => updatePlan(s, h.id, (x) => ({ ...x, furnishBudget: n })))} />
        <Sum label="On the list" value={money(t.planned)} sub={t.noPrice ? `${t.noPrice} ${t.noPrice === 1 ? "item needs" : "items need"} a price` : `${t.count} items`} tone={t.over ? "r" : undefined} />
        <Sum label="Bought" value={money(t.spent)} sub={`${t.bought} of ${t.count} items`} tone="g" />
        <Sum label={t.over ? "Over budget" : "Left in the budget"} value={money(Math.abs(t.left))} sub={`${money(t.toBuy)} still to buy`} tone={t.over ? "r" : undefined} />
      </div>

      {AREAS.map((a) => {
        const rows = items.filter((x) => x.area === a);
        if (!rows.length) return null;
        return (
          <div key={a} className="flex flex-col gap-1.5">
            <b className="text-[14px]">{AREA_LABEL[a]}</b>
            <ul className="flex flex-col gap-1.5">
              {rows.map((x) => (
                <li key={x.id} className="grid items-center gap-2 text-[13.5px] sm:grid-cols-[auto_1fr_72px_96px_80px_auto]">
                  <input type="checkbox" aria-label={`${x.item} bought`} checked={x.bought} onChange={() => act((s) => updateFurnishItem(s, h.id, x.id, { bought: !x.bought }))} />
                  <span className={`min-w-0 ${x.bought ? "faint line-through" : ""}`}>{x.item}{x.why ? <span className="faint block text-[12px] no-underline">{x.why}</span> : null}</span>
                  <input className="input !py-1" type="number" min={0} aria-label={`${x.item} how many`} value={x.qty} onChange={(e) => act((s) => updateFurnishItem(s, h.id, x.id, { qty: Math.max(0, Math.round(Number(e.target.value) || 0)) }))} />
                  <span className="relative flex items-center">
                    <span className="pointer-events-none absolute left-2 text-[12px] font-semibold text-[#7a888c]">$</span>
                    <input className="input !py-1 !pl-5" type="number" min={0} step={0.01} aria-label={`${x.item} cost each`} value={x.cost} onChange={(e) => act((s) => updateFurnishItem(s, h.id, x.id, { cost: Math.max(0, Number(e.target.value) || 0) }))} />
                  </span>
                  <span className="num text-right font-semibold">{x.qty ? money(x.qty * x.cost) : <span className="faint font-normal">Not needed</span>}</span>
                  <button className="btn sm" aria-label={`Remove ${x.item}`} onClick={() => act((s) => removeFurnishItem(s, h.id, x.id))}>×</button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <div className="flex gap-2">
        <input className="input" value={item} onChange={(e) => setItem(e.target.value)} placeholder="Add something else" aria-label="New item" />
        <button className="btn" disabled={!item.trim()} onClick={() => { act((s) => addFurnishItem(s, h.id, item)); setItem(""); }}>Add</button>
      </div>
    </div>
  );
}

export function Sum({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "g" | "r" }) {
  return (
    <div className={`rounded-[14px] border border-[var(--line)] p-3 ${tone === "g" ? "bg-[var(--mint)]" : tone === "r" ? "bg-[var(--red-l)]" : ""}`}>
      <div className="faint text-[12px] font-semibold">{label}</div>
      <div className="num text-[20px] font-bold">{value}</div>
      {sub ? <div className="muted text-[12px]">{sub}</div> : null}
    </div>
  );
}
