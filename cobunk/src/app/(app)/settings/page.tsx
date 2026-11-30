"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import { BUSINESS_STEPS, SETUP_STEPS, setupDone } from "@/lib/settings-data";
import { Icon } from "@/components/Icon";

export default function SetupGuide() {
  const { state, act } = useStore();
  const done = SETUP_STEPS.filter((s) => setupDone(state, s.key)).length;
  const next = SETUP_STEPS.find((s) => !setupDone(state, s.key));
  const biz = BUSINESS_STEPS.filter((s) => state.settings.business[s.key]).length;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="card flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3>Set up your first house</h3>
          <span className="chip g">{done} of {SETUP_STEPS.length} done</span>
        </div>
        <div className="bar" aria-hidden="true"><span style={{ width: `${(done / SETUP_STEPS.length) * 100}%` }} /></div>
        <ol className="flex flex-col gap-2">
          {SETUP_STEPS.map((s, i) => {
            const ok = setupDone(state, s.key);
            const auto = !!s.auto?.(state);
            const isNext = next?.key === s.key;
            return (
              <li key={s.key} className={`flex flex-wrap items-center gap-3 rounded-[16px] border p-4 ${isNext ? "border-[var(--acc)] bg-white shadow-[0_8px_20px_-14px_rgba(11,122,85,.6)]" : "border-[var(--line)] bg-white/70"}`}>
                <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-[11px] text-[14px] font-extrabold ${ok ? "bg-[var(--acc)] text-white" : isNext ? "bg-[var(--gold)] text-[#4a3300]" : "bg-[#eef2f0] text-[#7a888c]"}`}>
                  {ok ? <Icon name="check" size={17} strokeWidth={3} /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <b className="block text-[15px]">{s.t}</b>
                  <span className="muted block text-[13.5px]">{s.what}</span>
                  {auto ? <span className="faint block text-[12px]">Ticked because CoBunk sees it in your data.</span> : null}
                </div>
                <div className="flex items-center gap-2">
                  <Link className={`btn sm ${isNext ? "pri" : ""}`} href={s.href}>{s.cta}</Link>
                  {!auto ? (
                    <label className="check text-[13px]">
                      <input type="checkbox" checked={!!state.settings.setup[s.key]} onChange={(e) => act((st) => updateSettings(st, (x) => ({ ...x, setup: { ...x.setup, [s.key]: e.target.checked } })))} />
                      <span>Done</span>
                    </label>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <aside className="flex flex-col gap-4">
        <section className="card flex flex-col gap-2">
          <h3>Business setup</h3>
          <p className="muted text-[14px]">{biz} of {BUSINESS_STEPS.length} steps done for {state.org.name}.</p>
          <div className="bar" aria-hidden="true"><span style={{ width: `${(biz / BUSINESS_STEPS.length) * 100}%` }} /></div>
          <Link className="btn self-start" href="/settings/business">Open the checklist</Link>
        </section>
        <section className="card flex flex-col gap-2">
          <h3>Ready-made templates</h3>
          <ul className="flex flex-col gap-2 text-[14px]">
            <li className="flex justify-between gap-2"><Link className="underline" href="/deals">Landlord call script</Link><span className="chip">In every deal</span></li>
            <li className="flex justify-between gap-2"><Link className="underline" href="/partners/calls">Agency call script</Link><span className="chip">Script</span></li>
            <li className="flex justify-between gap-2"><Link className="underline" href="/members/listings">Room listing</Link><span className="chip">Listing</span></li>
            <li className="flex justify-between gap-2"><Link className="underline" href="/launch/rules">House rules poster</Link><span className="chip">Poster</span></li>
            <li className="flex justify-between gap-2"><Link className="underline" href="/settings/member-rules">Member rules</Link><span className="chip">Rules</span></li>
          </ul>
          <p className="faint text-[12.5px]">The membership agreement template is in <Link className="underline" href="/documents">Documents</Link>, for your lawyer to review.</p>
        </section>
      </aside>
    </div>
  );
}
