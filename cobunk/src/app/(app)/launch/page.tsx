"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { startLaunch } from "@/lib/ops-launch";
import { LAUNCH_STEPS, bedsIn } from "@/lib/launch-steps";
import { dayString } from "@/lib/ops";
import { ago, Empty, fmtDate, Windows } from "@/components/ui";

export default function LaunchesPage() {
  const { state, act } = useStore();
  const N = LAUNCH_STEPS.length;
  const active = state.launches.filter((l) => l.status === "active").sort((a, b) => (a.fields.openDate ?? "").localeCompare(b.fields.openDate ?? ""));
  const opened = state.launches.filter((l) => l.status === "open").sort((a, b) => (b.openedAt ?? "").localeCompare(a.openedAt ?? ""));
  const waiting = state.houses.filter((h) => h.status === "launching" && !state.launches.some((l) => l.houseId === h.id));

  return (
    <div className="flex flex-col gap-5">
      {active.length ? (
        <Link href="/listings" className="group flex flex-wrap items-center gap-4 rounded-[18px] border-2 border-dotted border-[var(--acc)] bg-[var(--mint)] p-4 no-underline">
          <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[var(--acc)] text-[20px] font-extrabold text-white" aria-hidden="true">+</span>
          <span className="min-w-0 flex-1">
            <b className="block text-[16px] text-[var(--ink)]">While you launch, fill the waitlist (step 2)</b>
            <span className="block text-[13.5px] text-[var(--acc-ink)]">The lease is signed, so start now: a coming-soon listing on Facebook Marketplace, your caseworkers and agencies, PadSplit and Furnished Finder.</span>
          </span>
          <span className="btn pri transition group-hover:translate-x-1">Open step 2 →</span>
        </Link>
      ) : null}
      <section className="card flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3>Launching now</h3>
          <span className="faint text-[13px]">Every signed lease starts a launch on its own.</span>
        </div>
        {active.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {active.map((l) => {
              const h = state.houses.find((x) => x.id === l.houseId);
              const step = LAUNCH_STEPS[Math.min(l.step, N - 1)];
              const late = l.fields.openDate && l.fields.openDate < dayString(new Date());
              return (
                <Link key={l.id} href={`/launch/${l.id}`} className="flex flex-col gap-3 rounded-[18px] border border-[var(--line)] bg-white p-5 no-underline transition hover:-translate-y-0.5 hover:border-[var(--acc)]">
                  <div className="flex items-center justify-between gap-2">
                    <b className="text-[17px]">{h?.address}</b>
                    <span className={`chip ${late ? "r" : "y"}`}>{late ? "Open date passed" : `Opens ${fmtDate(l.fields.openDate)}`}</span>
                  </div>
                  <div className="flex h-2 gap-1" aria-hidden="true">
                    {LAUNCH_STEPS.map((s, i) => <span key={s.key} className="flex-1 rounded-full" style={{ background: l.completed.includes(i) ? "var(--gold)" : i === l.step ? "#4fd1a1" : "var(--line)" }} />)}
                  </div>
                  <div className="muted text-[13.5px]">{l.completed.length} of {N} steps done · saved {ago(l.savedAt)}</div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-[var(--acc-ink)]">Continue: {step.title} →</span>
                    <span className="chip">{step.owner}</span>
                  </div>
                  {h ? <Windows beds={bedsIn(h)} size={13} /> : null}
                </Link>
              );
            })}
          </div>
        ) : (
          <Empty title="No houses launching">When a deal&apos;s lease is signed, its launch shows up here with the lease step already done.</Empty>
        )}
      </section>

      {waiting.length ? (
        <section className="card flex flex-col gap-3">
          <h3>Signed before launch steps existed</h3>
          <ul className="flex flex-col gap-2">
            {waiting.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-3 rounded-[14px] border border-[var(--line)] p-3">
                <b className="flex-1">{h.address}</b>
                <button className="btn sm pri" onClick={() => act((s, now) => startLaunch(s, h.id, h.dealId, dayString(new Date(now)), now).state)}>Start launch steps</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card flex flex-col gap-3">
        <h3>Opened</h3>
        {opened.length ? (
          <ul className="flex flex-col">
            {opened.map((l) => {
              const h = state.houses.find((x) => x.id === l.houseId);
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-3 border-b border-[#f0f2f1] py-3 last:border-0">
                  <Link className="flex-1 font-semibold underline decoration-[#cfe0d8] underline-offset-4" href={`/launch/${l.id}`}>{h?.address}</Link>
                  {h ? <Windows beds={bedsIn(h)} size={12} /> : null}
                  <span className="faint text-[13px]">Opened {ago(l.openedAt)}</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="faint text-sm">Finished launches land here.</p>}
      </section>
    </div>
  );
}
