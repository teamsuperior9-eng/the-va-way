"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { updateDeal } from "@/lib/ops";
import { BILLS, marketPrice, marketRoomsOf, setMarketRooms } from "@/lib/market";
import type { MarketRoom } from "@/lib/types";
import { money, useToast } from "@/components/ui";
import "@/components/leads/hunt/hunt.css";

const newId = () => `mr-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Leads › Market check: rooms for rent nearby, saved. Their middle price runs the deal check on Find leads and Leads. */
export default function MarketPage() {
  const { state, act } = useStore();
  const toast = useToast();
  const saved = marketRoomsOf(state);
  const [rooms, setRooms] = useState<MarketRoom[]>(saved);
  const [was, setWas] = useState(saved);
  if (saved !== was) { setWas(saved); setRooms(saved); }
  const commit = (next: MarketRoom[]) => { setRooms(next); act((s) => setMarketRooms(s, next)); };
  const edit = (id: string, patch: Partial<MarketRoom>) => setRooms((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const m = marketPrice(rooms);
  const ownBeds = state.houses.filter((h) => h.status === "open" || h.status === "full").flatMap((h) => h.rooms.flatMap((r) => r.beds)).map((b) => b.price).filter((x) => x > 0);
  const own = ownBeds.length ? Math.round(ownBeds.reduce((a, b) => a + b, 0) / ownBeds.length / 25) * 25 : 0;
  const active = useMemo(() => state.deals.filter((d) => d.status === "active"), [state.deals]);
  const [dealId, setDealId] = useState("");

  function apply() {
    const d = active.find((x) => x.id === dealId);
    if (!d || !m) return;
    act((s, now) => updateDeal(s, d.id, (x) => (x.mode === "buy" ? { ...x, buy: { ...x.buy, pricePerPerson: m.price } } : { ...x, lease: { ...x.lease, pricePerPerson: m.price } }), now));
    toast.show(`${money(m.price)} a room is now in the numbers for ${state.houses.find((x) => x.id === d.houseId)?.address}.`);
  }

  return (
    <div className="hn hn-first">
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="hn-sec" aria-labelledby="hn-market">
          <div className="hn-sec-h">
            <div>
              <p className="hn-eyebrow">Market check</p>
              <h2 id="hn-market">What a room rents for nearby</h2>
              <p>Add rooms for rent you see near your houses, on Facebook, Craigslist or anywhere. If a room&apos;s price doesn&apos;t include the bills, CoBunk adds ${BILLS} so you compare like with like. CoBunk keeps them.</p>
            </div>
          </div>
          <ul className="border-t border-[var(--line)]">
            {rooms.map((r) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_120px_auto_auto] items-end gap-4 border-b border-[var(--line)] py-3">
                <label className="hn-field">Where<input value={r.where} placeholder="Room in a 4-bed house, east side" onChange={(e) => edit(r.id, { where: e.target.value })} onBlur={() => commit(rooms)} /></label>
                <label className="hn-field">A month<input inputMode="numeric" value={r.price || ""} placeholder="850" onChange={(e) => edit(r.id, { price: Number(e.target.value.replace(/[^\d]/g, "")) })} onBlur={() => commit(rooms)} /></label>
                <div className="hn-radio pb-1" role="radiogroup" aria-label="Bills">
                  <button type="button" role="radio" aria-checked={r.utilities} onClick={() => commit(rooms.map((x) => (x.id === r.id ? { ...x, utilities: true } : x)))}>Bills included</button>
                  <button type="button" role="radio" aria-checked={!r.utilities} onClick={() => commit(rooms.map((x) => (x.id === r.id ? { ...x, utilities: false } : x)))}>Plus bills</button>
                </div>
                <button type="button" className="hn-txt mute pb-2" aria-label={`Remove ${r.where || "this room"}`} onClick={() => commit(rooms.filter((x) => x.id !== r.id))}>Remove</button>
              </li>
            ))}
          </ul>
          {!rooms.length ? <p className="hn-note py-4">No rooms yet. Search Facebook Marketplace or Craigslist for &quot;room for rent&quot; near your area, and add 3 to 5 of them.</p> : null}
          <button type="button" className="btn mt-4" onClick={() => setRooms([...rooms, { id: newId(), where: "", price: 0, utilities: true }])}>+ Add a room</button>
        </section>

        <aside className="hn-hunt mt-6 flex flex-col gap-4 p-7 lg:sticky lg:top-5" aria-label="Price a room at">
          <p className="hn-eyebrow" style={{ color: "#4fd1a1" }}>Price a room at</p>
          <div className="h text-[48px] text-[#ffd45e]">{m ? money(m.price) : "—"}<span className="text-[18px] text-[#bcd2cf]"> /month</span></div>
          <p className="text-[13.5px] text-[#bcd2cf]">{m ? `Middle of ${m.count} ${m.count === 1 ? "room" : "rooms"}, bills included. Range ${money(m.low)} to ${money(m.high)}.` : "Add rooms to see the middle price."}</p>
          <p className="border-t border-white/10 pt-4 text-[13.5px] text-[#e6f3f0]">
            {own ? <>Your deal check uses your own houses&apos; beds: <b>{money(own)}</b> a bed. This price is for checking a new area.</>
              : m ? <>The deal check on Find leads and Leads prices each bed at <b>{money(m.price)}</b> from these rooms.</>
              : <>Until you add rooms, the deal check guesses $800 a bed.</>}
          </p>
          <Link className="btn gold" href="/leads?works=1">See the leads that work</Link>
          <label className="field mt-2 !text-[#d7e4e3]">
            Use it in a deal
            <select className="select" value={dealId} onChange={(e) => setDealId(e.target.value)}>
              <option value="">Pick a deal…</option>
              {active.map((d) => <option key={d.id} value={d.id}>{state.houses.find((h) => h.id === d.houseId)?.address}</option>)}
            </select>
          </label>
          <button type="button" className="btn" disabled={!dealId || !m} onClick={apply}>Set as price per person</button>
        </aside>
      </div>
      {toast.node}
    </div>
  );
}
