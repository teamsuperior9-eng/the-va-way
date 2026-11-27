"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import { uid } from "@/lib/ops";
import { RULE_ICON, RULE_ICON_FALLBACK } from "@/lib/settings-data";
import type { HouseRule } from "@/lib/types";

const THEMES = [
  { name: "Dusk", head: "linear-gradient(180deg,#0E2830 0%,#1B4146 60%,#3E6A63 100%)", headInk: "#fff", sub: "#cfe3df", icoBg: "#FFE37A", icoInk: "#14252E", band: "#14252E", bandInk: "#E7EFEE", sw: "linear-gradient(135deg,#0E2830,#3E6A63)" },
  { name: "Sunrise", head: "linear-gradient(180deg,#FFE9B0 0%,#FBC97E 70%,#F3A66A 100%)", headInk: "#3A2A12", sub: "#6b4e2a", icoBg: "#FFFFFF", icoInk: "#B4471F", band: "#3A2A12", bandInk: "#FFF4DC", sw: "linear-gradient(135deg,#FFE7A8,#F6B56B)" },
  { name: "Clean", head: "linear-gradient(180deg,#F2FBF7,#DCF3E8)", headInk: "#14252E", sub: "#3e4f54", icoBg: "#DDF1E8", icoInk: "#0B5D43", band: "#0B5D43", bandInk: "#fff", sw: "linear-gradient(135deg,#FFFFFF,#DCF3E8)" },
];
const SIZES = ["11 × 17 in", "18 × 24 in", "24 × 36 in"];

export default function RulesPage() {
  return (
    <Suspense fallback={null}>
      <Rules />
    </Suspense>
  );
}

function Rules() {
  const { state, act } = useStore();
  const params = useSearchParams();
  const houses = state.houses.filter((h) => h.status !== "lead" && h.status !== "deal");
  const [houseId, setHouseId] = useState(params.get("house") ?? houses.find((h) => h.status === "launching")?.id ?? houses[0]?.id ?? "");
  const [theme, setTheme] = useState(0);
  const [size, setSize] = useState(1);
  const h = state.houses.find((x) => x.id === houseId);
  const launch = state.launches.find((l) => l.houseId === houseId);
  const manager = state.people.find((p) => p.id === h?.managerId);
  const rules = state.settings.houseRules;
  const on = rules.filter((r) => r.on);
  const th = THEMES[theme];

  const setRules = (fn: (r: HouseRule[]) => HouseRule[]) => act((s) => updateSettings(s, (x) => ({ ...x, houseRules: fn(x.houseRules) })));
  const edit = (id: string, patch: Partial<HouseRule>) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) => setRules((rs) => {
    const j = i + d;
    if (j < 0 || j >= rs.length) return rs;
    const next = [...rs];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <section className="card flex flex-col gap-5 print:hidden">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            House
            <select className="select" value={houseId} onChange={(e) => setHouseId(e.target.value)}>
              {houses.map((x) => <option key={x.id} value={x.id}>{x.address}</option>)}
            </select>
          </label>
          <div className="field">
            Print size
            <div className="flex flex-wrap gap-2" role="group" aria-label="Print size">
              {SIZES.map((z, i) => <button key={z} className={`btn sm ${size === i ? "pri" : ""}`} aria-pressed={size === i} onClick={() => setSize(i)}>{z}</button>)}
            </div>
          </div>
        </div>
        <div className="field">
          Style
          <div className="flex flex-wrap gap-2" role="group" aria-label="Poster style">
            {THEMES.map((t, i) => (
              <button key={t.name} className={`btn sm ${theme === i ? "pri" : ""}`} aria-pressed={theme === i} onClick={() => setTheme(i)}>
                <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: t.sw }} aria-hidden="true" />{t.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3>Rules on the poster</h3>
            <span className="faint text-[13px]">{on.length} showing</span>
          </div>
          <ul className="flex flex-col gap-2">
            {rules.map((r, i) => (
              <li key={r.id} className={`flex items-start gap-3 rounded-[14px] border p-3 ${r.on ? "border-[var(--line)] bg-white" : "border-dashed border-[#d5dfdb] bg-[#fafbfb]"}`}>
                <input type="checkbox" className="mt-2 h-[18px] w-[18px] flex-none accent-[var(--acc)]" checked={r.on} onChange={(e) => edit(r.id, { on: e.target.checked })} aria-label={`Show ${r.t} on the poster`} />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <input className="input !min-h-[34px] font-bold" value={r.t} onChange={(e) => edit(r.id, { t: e.target.value })} aria-label="Rule name" />
                  <input className="input !min-h-[34px] text-[13.5px]" value={r.d} onChange={(e) => edit(r.id, { d: e.target.value })} aria-label={`${r.t}: what it says`} />
                </div>
                <div className="flex flex-col gap-1">
                  <button className="btn sm ghost !px-2" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${r.t} up`}>↑</button>
                  <button className="btn sm ghost !px-2" onClick={() => move(i, 1)} disabled={i === rules.length - 1} aria-label={`Move ${r.t} down`}>↓</button>
                </div>
              </li>
            ))}
          </ul>
          <button className="btn self-start" onClick={() => setRules((rs) => [...rs, { id: uid("hr"), t: "New rule", d: "What it asks of everyone.", on: true }])}>+ Add a rule</button>
        </div>
        <p className="faint text-[13px]">These are the same rules members sign in their agreement. Change them here and every copy updates. Rules must apply to everyone, and the poster always says assistance animals are welcome.</p>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span className="faint text-[13px]">Preview · {SIZES[size]} · {th.name}</span>
          <button className="btn pri" onClick={() => window.print()}>Print the poster</button>
        </div>
        <article className="poster overflow-hidden rounded-[22px] border border-[var(--line)] bg-[#FBFAF6] shadow-[0_20px_50px_-30px_rgba(14,40,48,.5)]">
          <header className="px-8 pb-7 pt-8" style={{ background: th.head, color: th.headInk }}>
            <div className="text-[12px] font-bold uppercase tracking-[.14em]" style={{ color: th.sub }}>{h?.address ?? "Your house"} · {state.org.name}</div>
            <h2 className="mt-2 text-[40px] leading-none" style={{ color: th.headInk }}>Welcome home.</h2>
            <p className="mt-2 max-w-[44ch] text-[15px]" style={{ color: th.sub }}>We share this house. These rules keep it calm, clean and safe for everyone.</p>
          </header>
          <ol className="grid gap-x-6 gap-y-4 px-8 py-7 sm:grid-cols-2">
            {on.slice(0, 12).map((r) => (
              <li key={r.id} className="flex gap-3">
                <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[12px]" style={{ background: th.icoBg, color: th.icoInk }} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={RULE_ICON[r.t] ?? RULE_ICON_FALLBACK} /></svg>
                </span>
                <span>
                  <b className="block text-[15px] text-[#14252e]">{r.t}</b>
                  <span className="text-[13.5px] text-[#3e4f54]">{r.d}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="px-8 pb-5 text-[13px] text-[#3e4f54]">Assistance animals are always welcome. Something broken? Report it in your member app.</div>
          <footer className="grid gap-3 px-8 py-5 text-[13.5px] sm:grid-cols-3" style={{ background: th.band, color: th.bandInk }}>
            <span><b className="block">Wi-Fi</b>{launch?.fields.wifi || "Add the Wi-Fi name in the launch"} · password in your app</span>
            <span><b className="block">House manager</b>{manager ? `${manager.name}${manager.phone ? " · " + manager.phone : ""}` : "Not set"}</span>
            <span><b className="block">Emergency: 911</b>Veterans Crisis Line: 988, press 1</span>
          </footer>
        </article>
      </section>
    </div>
  );
}
