"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import { BUSINESS_STEPS } from "@/lib/settings-data";
import { Icon } from "@/components/Icon";
import { CompanyProfileCard } from "@/components/CompanyProfileCard";

export default function BusinessSetup() {
  const { state, act } = useStore();
  const biz = state.settings.business;
  const done = BUSINESS_STEPS.filter((s) => biz[s.key]).length;
  const [open, setOpen] = useState(() => Math.max(0, BUSINESS_STEPS.findIndex((s) => !biz[s.key])));
  const cur = BUSINESS_STEPS[open];
  const firstOpen = BUSINESS_STEPS.findIndex((s) => !biz[s.key]);

  return (
    <div className="flex flex-col gap-5">
      <CompanyProfileCard />
      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="mr-auto">{done} of {BUSINESS_STEPS.length} steps done</h3>
          <span className="faint text-[13px]">About 2 to 4 weeks start to finish</span>
        </div>
        <div className="flex flex-wrap gap-1.5" aria-hidden="true">
          {BUSINESS_STEPS.map((s, i) => <span key={s.key} className={`win ${biz[s.key] ? "lit" : i === firstOpen ? "open" : ""}`} style={{ width: 22 }} />)}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="card flex flex-col gap-1 !p-3">
          <ol className="flex flex-col gap-1">
            {BUSINESS_STEPS.map((s, i) => {
              const ok = !!biz[s.key];
              return (
                <li key={s.key}>
                  <button className={`flex w-full items-center gap-3 rounded-[12px] p-2.5 text-left ${open === i ? "bg-[#f2fbf7] ring-1 ring-[var(--acc)]" : "hover:bg-[#f4f8f6]"}`} onClick={() => setOpen(i)} aria-current={open === i ? "step" : undefined}>
                    <span className={`flex h-7 w-7 flex-none items-center justify-center rounded-[9px] text-[12px] font-extrabold ${ok ? "bg-[var(--acc)] text-white" : i === firstOpen ? "bg-[var(--gold)] text-[#4a3300]" : "bg-[#eef2f0] text-[#7a888c]"}`}>
                      {ok ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
                    </span>
                    <span className="flex-1 text-[14px] font-semibold">{s.t}</span>
                    <span className={`chip !text-[11px] ${ok ? "g" : i === firstOpen ? "y" : ""}`}>{ok ? "Done" : i === firstOpen ? "Next" : "To do"}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="flex flex-col gap-4">
          <div className="card flex flex-col gap-3">
            <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">Step {open + 1}</div>
            <h2 className="text-[22px]">{cur.t}</h2>
            <p className="text-[15px]">{cur.why}</p>
            <p className="muted text-[14px]"><b>Where:</b> {cur.where}</p>
            {cur.href ? <Link className="text-[14px] font-bold text-[var(--acc-ink)]" href={cur.href}>{cur.linkLabel} →</Link> : null}
            <label className="check">
              <input type="checkbox" checked={!!biz[cur.key]} onChange={(e) => {
                const v = e.target.checked;
                act((s) => updateSettings(s, (x) => ({ ...x, business: { ...x.business, [cur.key]: v } })));
                if (v && open < BUSINESS_STEPS.length - 1) setOpen(open + 1);
              }} />
              <span>Done</span>
            </label>
          </div>
          <div className="card flex flex-col gap-2 text-[14px]">
            <h3>{state.org.name}</h3>
            <p className="muted">Upload the articles of organization, EIN letter, operating agreement and insurance certificate in Documents › Add a file. Pick &ldquo;Owners only&rdquo; and no one else on your team can open them.</p>
          </div>
          <p className="faint text-[12.5px]">This checklist is general information, not legal or tax advice. Fees and rules differ by state. Ask a local attorney or CPA before you file.</p>
        </section>
      </div>
    </div>
  );
}
