"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { growPlan, growStart } from "@/lib/grow";
import { saveGrow } from "@/lib/ops-grow";
import type { GrowInputs } from "@/lib/types";
import { Windows, fmtDate, money, useToast } from "@/components/ui";

function Stepper({ label, hint, value, show, step, min, max, onChange }: { label: string; hint?: React.ReactNode; value: number; show?: string; step: number; min: number; max: number; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  return (
    <div className="flex items-center gap-3 border-b border-[#f0f2f1] py-3 last:border-0">
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-bold">{label}</div>
        {hint ? <div className="muted text-[12.5px]">{hint}</div> : null}
      </div>
      <button className="btn sm !w-9 !px-0" aria-label={`Less: ${label}`} onClick={() => set(value - step)} disabled={value <= min}>−</button>
      <input className="input !w-[110px] text-center font-bold" inputMode="numeric" aria-label={label} value={show ?? value} onChange={(e) => { const n = Number(e.target.value.replace(/[^\d]/g, "")); if (Number.isFinite(n)) set(n); }} />
      <button className="btn sm !w-9 !px-0" aria-label={`More: ${label}`} onClick={() => set(value + step)} disabled={value >= max}>+</button>
    </div>
  );
}

export default function GrowPage() {
  const { state, act } = useStore();
  const toast = useToast();
  const today = dayString(new Date());
  const start = growStart(state, today);
  const saved = state.settings.grow;
  const [g, setG] = useState<GrowInputs>(saved);
  const r = growPlan(g, start, today);
  const set = (patch: Partial<GrowInputs>) => setG({ ...g, ...patch });
  const changed = JSON.stringify({ ...g, savedOn: undefined }) !== JSON.stringify({ ...saved, savedOn: undefined });
  const houses = state.houses.filter((h) => h.status === "open" || h.status === "full" || h.status === "launching");
  const launching = houses.filter((h) => h.status === "launching");
  const planned = r.schedule.flatMap((q) => Array.from({ length: q.houses }, () => q.quarter));
  const shown = planned.slice(0, 12);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="muted mr-auto text-[14px]">How many houses it takes to reach your income goal, and when, starting from your real numbers.</p>
        <Link className="btn sm" href="/leads">Start house hunt</Link>
        <button className="btn sm pri" disabled={!changed} onClick={() => { act((s, now) => saveGrow(s, g, now)); toast.show("Plan saved."); }}>{changed ? "Save plan" : saved.savedOn ? `Saved ${fmtDate(saved.savedOn)}` : "Saved"}</button>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[440px_minmax(0,1fr)]">
        <section className="card flex flex-col">
          <h3>Your goal</h3>
          <p className="muted mb-1 text-[13.5px]">Starts from this month: {money(start.profit)} profit from {start.filled} filled beds, about {money(start.perBed)} a bed.</p>
          <Stepper label="Monthly profit goal" value={g.goal} show={money(g.goal)} step={1000} min={1000} max={500000} onChange={(n) => set({ goal: n })} />
          <Stepper label="Profit per filled bed" hint={<>Yours today: {money(start.perBed)}{g.perBed !== undefined && g.perBed !== start.perBed ? <> · <button className="underline" onClick={() => set({ perBed: undefined })}>use yours</button></> : null}</>} value={r.perBed} show={money(r.perBed)} step={10} min={100} max={2000} onChange={(n) => set({ perBed: n })} />
          <Stepper label="Beds per new house" value={g.bedsPerHouse} step={1} min={2} max={20} onChange={(n) => set({ bedsPerHouse: n })} />
          <Stepper label="New houses per quarter" hint="How fast you can find and fill them" value={g.perQuarter} step={1} min={1} max={10} onChange={(n) => set({ perQuarter: n })} />
          <Stepper label="Cash to launch a house" hint="Deposit, first month, furniture, setup" value={g.cashPerHouse} show={money(g.cashPerHouse)} step={500} min={1000} max={100000} onChange={(n) => set({ cashPerHouse: n })} />
        </section>

        <div className="flex flex-col gap-5">
          <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
            <Result label="Filled beds needed" value={String(r.bedsNeeded)} sub={`You'll have ${start.beds} beds${launching.length ? ` when ${launching.map((h) => h.address.replace(/^\d+\s+/, "")).join(" and ")} ${launching.length === 1 ? "opens" : "open"}` : ""}`} />
            <Result label="New houses" value={String(r.newHouses)} sub={`${r.totalHouses} houses in all`} />
            <Result label="You get there" value={r.when} sub={r.newHouses === 0 ? "Your goal is already in reach" : `${r.quarters} ${r.quarters === 1 ? "quarter" : "quarters"} at ${g.perQuarter} a quarter`} tone="g" />
            <Result label="Cash to launch them" value={money(r.cash)} sub={`About ${money(g.cashPerHouse)} a house`} tone="y" />
          </div>

          <section className="card dusk flex flex-col gap-4 !border-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-white">Your street, at the goal</h3>
              <span className="text-[13px] text-[#c9dada]">Lit: filled · dashed: open or planned</span>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              {houses.map((h) => (
                <div key={h.id} className="flex w-[104px] flex-col items-center gap-1.5">
                  <div className="flex min-h-[64px] w-full items-end justify-center rounded-[6px] bg-white/[.06] p-2"><Windows beds={h.rooms.flatMap((x) => x.beds)} size={11} /></div>
                  <span className="truncate text-center text-[12px] font-bold text-[#e7efee]">{h.address.replace(/^\d+\s+/, "")}</span>
                </div>
              ))}
              {shown.map((q, i) => (
                <div key={i} className="flex w-[104px] flex-col items-center gap-1.5">
                  <div className="flex min-h-[64px] w-full flex-wrap content-end items-end justify-center gap-[5px] rounded-[6px] p-2" style={{ outline: "2px dashed rgba(255,212,94,.6)", outlineOffset: -2 }}>
                    {Array.from({ length: Math.min(g.bedsPerHouse, 12) }, (_, k) => <span key={k} className="win open" style={{ width: 11 }} aria-hidden="true" />)}
                  </div>
                  <span className="text-[12px] font-bold text-[#ffd45e]">{q}</span>
                </div>
              ))}
              {planned.length > shown.length ? <span className="pb-6 text-[13px] font-bold text-[#ffd45e]">+{planned.length - shown.length} more</span> : null}
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="card flex flex-col gap-1">
              <h3 className="mb-2">Houses by quarter</h3>
              {r.schedule.map((q) => (
                <div key={q.quarter} className="flex flex-wrap items-center justify-between gap-x-3 border-b border-[#f0f2f1] py-2 text-[14px] last:border-0">
                  <b>{q.quarter}</b><span className="muted">{q.houses} new {q.houses === 1 ? "house" : "houses"} · {money(q.houses * g.cashPerHouse)} to launch</span>
                </div>
              ))}
              {!r.schedule.length ? <p className="muted text-[14px]">No new houses needed for this goal.</p> : null}
            </section>
            <section className="card flex flex-col gap-1">
              <h3 className="mb-2">Team as you grow</h3>
              {r.team.map((t) => (
                <div key={t.at} className="flex items-center justify-between border-b border-[#f0f2f1] py-2 text-[14px] last:border-0">
                  <span><b>{t.who}</b> <span className="muted">· at {t.at} houses</span></span>
                  <span className={`chip ${t.inPlan ? "g" : ""}`}>{t.inPlan ? "In your plan" : "Later"}</span>
                </div>
              ))}
            </section>
          </div>
          <p className="faint text-[12.5px]">A plan, not a promise. Real profit per bed changes with rent, bills and empty days. Profit here is this month&apos;s expected rent minus bills, before taxes.</p>
        </div>
      </div>
      {toast.node}
    </div>
  );
}

function Result({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "g" | "y" }) {
  return (
    <div className="card flex flex-col gap-1 !p-4">
      <div className="text-[11.5px] font-bold uppercase tracking-[.08em] text-[#7a888c]">{label}</div>
      <div className="h text-[28px]" style={{ color: tone === "g" ? "var(--acc-ink)" : tone === "y" ? "var(--gold-ink)" : "var(--ink)" }}>{value}</div>
      <div className="muted text-[13px]">{sub}</div>
    </div>
  );
}
