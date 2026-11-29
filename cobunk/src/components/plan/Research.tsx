"use client";

// Saved market research for a house (book 2.4 and 2.1): rooms for rent nearby, demand, programs and
// caseworkers in the area, notes and sources. Shown on the house, and on its deal when deciding.

import { useState } from "react";
import Link from "next/link";
import type { House } from "@/lib/types";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { addComp, oneRoomRent, perMonth, planOf, removeComp, researchStats, setResearch, undercutBeds } from "@/lib/house-plan";
import { fmtDate, money } from "@/components/ui";

const NOTES: { key: "demand" | "programs" | "notes" | "sources"; label: string; hint: string }[] = [
  { key: "demand", label: "Demand", hint: "How many listings, how fast rooms go, who is asking" },
  { key: "programs", label: "Programs & caseworkers nearby", hint: "Agencies, VA and housing programs, hospitals" },
  { key: "notes", label: "Notes", hint: "" },
  { key: "sources", label: "Sources", hint: "Where the numbers came from" },
];

export function Research({ h }: { h: House }) {
  const { act } = useStore();
  const r = planOf(h).research;
  const st = researchStats(r);
  const under = undercutBeds(h, st);
  const today = dayString(new Date());
  const [where, setWhere] = useState("");
  const [price, setPrice] = useState("");
  const [per, setPer] = useState<"month" | "week">("month");
  const [link, setLink] = useState("");
  const n = Number(price);
  const city = encodeURIComponent(`room for rent ${h.city}`.trim());

  const save = () => {
    act((s) => addComp(s, h.id, { where: where.trim() || "Room", price: n, per, ...(link.trim() ? { link: link.trim() } : {}), on: today }));
    setWhere(""); setPrice(""); setLink("");
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="muted text-[13px]">
        Search &ldquo;room for rent&rdquo; on Facebook Marketplace in your area and write down every price. Price with the nicer rooms: never undercut.
        {" "}<a className="font-semibold text-[var(--acc-ink)]" href={`https://www.facebook.com/marketplace/search/?query=${city}`} target="_blank" rel="noreferrer">Search Marketplace</a>
        {" · "}<a className="font-semibold text-[var(--acc-ink)]" href="https://www.padsplit.com/" target="_blank" rel="noreferrer">PadSplit weekly prices</a>
      </p>

      {st ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <Box label="Rooms nearby" value={String(st.count)} sub={`${money(st.low)} to ${money(st.high)} a month`} />
          <Box label="Middle price" value={money(st.median)} sub="Half are more, half less" />
          <Box label="The nicer rooms" value={money(st.nicer)} sub="Your price per room" tone="g" />
          <Box label="Most house rent" value={money(oneRoomRent(st))} sub="One room pays the rent, two to a room" />
        </div>
      ) : null}
      {under.length ? (
        <p className="rounded-[12px] bg-[var(--gold-l)] p-3 text-[13px] font-semibold text-[var(--gold-ink)]">
          {under.length} {under.length === 1 ? "bed is" : "beds are"} priced under the nicer rooms ({money(st!.nicer)}): {under.slice(0, 4).map((x) => `${x.room} ${x.bed.label} at ${money(x.bed.price)}`).join(", ")}{under.length > 4 ? "…" : "."}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <b className="text-[14px]">Rooms for rent nearby</b>
        {r?.comps.length ? (
          <ul className="flex flex-col gap-1.5">
            {r.comps.map((c) => (
              <li key={c.id} className="flex items-center gap-3 text-[13.5px]">
                <span className="min-w-0 flex-1">
                  {c.link ? <a className="underline" href={c.link} target="_blank" rel="noreferrer">{c.where}</a> : c.where}
                  <span className="faint"> · {fmtDate(c.on)}</span>
                </span>
                <span className="num font-semibold">{money(c.price)}/{c.per === "week" ? "wk" : "mo"}{c.per === "week" ? <span className="faint font-normal"> ({money(perMonth(c.price, "week"))}/mo)</span> : null}</span>
                <button className="btn sm" aria-label={`Remove ${c.where}`} onClick={() => act((s) => removeComp(s, h.id, c.id))}>Remove</button>
              </li>
            ))}
          </ul>
        ) : <p className="faint text-sm">No prices written down yet.</p>}
        <div className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_auto_2fr_auto]">
          <label className="field">Listing<input className="input" value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Room with a nice bed made" /></label>
          <label className="field">Price<input className="input" type="number" inputMode="decimal" min={0} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="1100" /></label>
          <label className="field">Per<select className="select" value={per} onChange={(e) => setPer(e.target.value as "month" | "week")}><option value="month">Month</option><option value="week">Week</option></select></label>
          <label className="field">Link<input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Optional" /></label>
          <button className="btn pri" disabled={!(n > 0)} onClick={save}>Add</button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {NOTES.map((x) => (
          <label key={x.key} className="field">
            {x.label}
            <textarea className="input !min-h-[72px]" rows={3} value={r?.[x.key] ?? ""} placeholder={x.hint} onChange={(e) => act((s) => setResearch(s, h.id, { [x.key]: e.target.value }, today))} />
          </label>
        ))}
      </div>
      {r?.updatedOn ? <p className="faint text-[12.5px]">Updated {fmtDate(r.updatedOn, { month: "short", day: "numeric", year: "numeric" })}. Room prices are set in <Link className="underline" href="/money/plans">Money › Rent plans</Link> and on the deal.</p> : null}
    </div>
  );
}

function Box({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "g" }) {
  return (
    <div className={`rounded-[14px] border border-[var(--line)] p-3 ${tone === "g" ? "bg-[var(--mint)]" : ""}`}>
      <div className="faint text-[12px] font-semibold">{label}</div>
      <div className="num text-[20px] font-bold">{value}</div>
      <div className="muted text-[12px]">{sub}</div>
    </div>
  );
}

/** One line for the deal and lead: what the rooms nearby charge. */
export function ResearchLine({ h }: { h: House }) {
  const st = researchStats(planOf(h).research);
  return (
    <p className="muted text-[13px]">
      {st
        ? <>Market research: {st.count} rooms nearby, {money(st.low)} to {money(st.high)}; the nicer rooms charge {money(st.nicer)}, so one room pays a house rent up to {money(oneRoomRent(st))}. </>
        : <>No market research saved for this house yet. </>}
      <Link className="font-semibold text-[var(--acc-ink)]" href={`/houses/${h.id}#plan`}>{st ? "Open it" : "Add it"}</Link>
    </p>
  );
}
