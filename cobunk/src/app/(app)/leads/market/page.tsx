"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { updateDeal } from "@/lib/ops";
import { median } from "@/lib/deal-math";
import { Icon } from "@/components/Icon";
import { money, useToast } from "@/components/ui";

type Comp = { id: number; where: string; price: number; utilities: boolean };

const START: Comp[] = [
  { id: 1, where: "Room near the hospital, shared bath", price: 900, utilities: true },
  { id: 2, where: "Furnished room, downtown", price: 1050, utilities: true },
  { id: 3, where: "Room in a 4-bed house, east side", price: 850, utilities: false },
];

export default function MarketPage() {
  const { state, act } = useStore();
  const toast = useToast();
  const [comps, setComps] = useState<Comp[]>(START);
  const [dealId, setDealId] = useState("");

  const prices = comps.map((c) => c.price + (c.utilities ? 0 : 150)).filter((p) => p > 0);
  const mid = median(prices);
  const suggested = Math.round(mid / 25) * 25;
  const low = prices.length ? Math.min(...prices) : 0;
  const high = prices.length ? Math.max(...prices) : 0;
  const active = useMemo(() => state.deals.filter((d) => d.status === "active"), [state.deals]);

  function set(id: number, patch: Partial<Comp>) {
    setComps((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function apply() {
    const d = active.find((x) => x.id === dealId);
    if (!d || !suggested) return;
    act((s, now) => updateDeal(s, d.id, (x) => (x.mode === "buy" ? { ...x, buy: { ...x.buy, pricePerPerson: suggested } } : { ...x, lease: { ...x.lease, pricePerPerson: suggested } }), now));
    const h = state.houses.find((x) => x.id === d.houseId);
    toast.show(`${money(suggested)} a room is now in the numbers for ${h?.address}.`);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="card flex flex-col gap-4">
        <div>
          <h2>What rooms rent for nearby</h2>
          <p className="muted mt-1 text-sm">Add rooms you see listed near the house. If a room doesn&apos;t include utilities, CoBunk adds $150 so you compare like with like.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Room you found</th><th>Monthly price</th><th>Bills included</th><th></th></tr></thead>
            <tbody>
              {comps.map((c) => (
                <tr key={c.id}>
                  <td><input className="input" aria-label="Where" value={c.where} onChange={(e) => set(c.id, { where: e.target.value })} /></td>
                  <td className="w-[150px]"><input className="input" aria-label="Monthly price" type="number" min={0} step={25} value={c.price} onChange={(e) => set(c.id, { price: Number(e.target.value) })} /></td>
                  <td><label className="check"><input type="checkbox" checked={c.utilities} onChange={(e) => set(c.id, { utilities: e.target.checked })} /> <span>Yes</span></label></td>
                  <td className="text-right"><button className="btn sm ghost" aria-label="Remove" onClick={() => setComps((cs) => cs.filter((x) => x.id !== c.id))}><Icon name="close" size={16} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="btn self-start" onClick={() => setComps((cs) => [...cs, { id: Date.now(), where: "", price: 0, utilities: true }])}>
          <Icon name="plus" size={16} /> Add a room
        </button>
      </section>

      <aside className="card dusk flex flex-col gap-4 self-start !border-0">
        <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#8fb3b0]">Price a room at</div>
        <div className="h text-[44px] text-[#ffd45e]">{suggested ? money(suggested) : "—"}<span className="text-[18px] text-[#bcd2cf]"> /month</span></div>
        <div className="text-[13.5px] text-[#bcd2cf]">
          Middle of {prices.length} rooms, bills included. Range {money(low)} to {money(high)}.
        </div>
        <div className="flex flex-col gap-2 rounded-[16px] border border-white/10 bg-white/[.04] p-3">
          <label className="field !text-[#d7e4e3]">
            Use it in a deal
            <select className="select" value={dealId} onChange={(e) => setDealId(e.target.value)}>
              <option value="">Pick a deal…</option>
              {active.map((d) => <option key={d.id} value={d.id}>{state.houses.find((h) => h.id === d.houseId)?.address}</option>)}
            </select>
          </label>
          <button className="btn gold" disabled={!dealId || !suggested} onClick={apply}>Set as price per person</button>
        </div>
      </aside>
      {toast.node}
    </div>
  );
}
