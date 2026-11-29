"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString, toggleTask, totals } from "@/lib/ops";
import { DEAL_STEPS, stepTitle } from "@/lib/deal-steps";
import { LAUNCH_STEPS } from "@/lib/launch-steps";
import { PLACEMENT_STEPS } from "@/lib/placement-steps";
import { monthOf, monthSummary } from "@/lib/money";
import { safetyDue, unreadCount } from "@/lib/run-data";
import type { TaskOwner } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { StepTracker } from "@/components/steps/StepTracker";
import { ago, dueLabel, Empty, fmtDate, LeadChip, money, Stat, Windows } from "@/components/ui";
import { cleaningDue } from "@/lib/cleaning";

const OWNERS: ("Everyone" | TaskOwner)[] = ["Everyone", "Owner", "VA", "House manager", "Bookkeeper"];

export default function TodayPage() {
  const { state, act } = useStore();
  const [who, setWho] = useState<(typeof OWNERS)[number]>("Everyone");
  const [showDone, setShowDone] = useState(false);
  const today = dayString(new Date());
  const t = totals(state);
  const running = state.houses.filter((h) => h.status === "open" || h.status === "full");
  const beds = running.flatMap((h) => h.rooms.flatMap((r) => r.beds));

  const resume = state.deals.filter((d) => d.status === "active").sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  type Resume = { id: string; href: string; title: string; sub: string; done: number; total: number; next: string; savedAt: string; kind: string };
  const pickUp: Resume[] = [
    ...resume.map((d) => ({ id: d.id, href: `/deals/${d.id}`, title: state.houses.find((x) => x.id === d.houseId)?.address ?? "Deal", sub: `${state.people.find((x) => x.id === d.ownerId)?.name ?? "Owner"} · Step ${Math.min(d.step, DEAL_STEPS.length - 1) + 1} of ${DEAL_STEPS.length}`, done: d.completed.length, total: DEAL_STEPS.length, next: stepTitle(d.step, d), savedAt: d.savedAt, kind: "Deal" })),
    ...state.launches.filter((l) => l.status === "active").map((l) => ({ id: l.id, href: `/launch/${l.id}`, title: state.houses.find((x) => x.id === l.houseId)?.address ?? "Launch", sub: `Launch · Step ${Math.min(l.step, LAUNCH_STEPS.length - 1) + 1} of ${LAUNCH_STEPS.length}`, done: l.completed.length, total: LAUNCH_STEPS.length, next: LAUNCH_STEPS[Math.min(l.step, LAUNCH_STEPS.length - 1)].title, savedAt: l.savedAt, kind: "Launch" })),
    ...state.placements.filter((p) => p.status === "active").map((p) => ({ id: p.id, href: `/placements/${p.id}`, title: state.people.find((x) => x.id === p.personId)?.name ?? "Applicant", sub: `Placement · Step ${Math.min(p.step, PLACEMENT_STEPS.length - 1) + 1} of ${PLACEMENT_STEPS.length}`, done: p.completed.length, total: PLACEMENT_STEPS.length, next: PLACEMENT_STEPS[Math.min(p.step, PLACEMENT_STEPS.length - 1)].title, savedAt: p.savedAt, kind: "Placement" })),
  ].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const tasks = state.tasks
    .filter((x) => who === "Everyone" || x.owner === who)
    .filter((x) => showDone || !x.done)
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? "9").localeCompare(b.due ?? "9"));
  const dueNow = state.tasks.filter((x) => !x.done && x.due && x.due <= today).length;
  const calls = state.leads.filter((l) => l.status === "new" || l.status === "call_back" || l.status === "interested" || l.status === "voicemail");
  const ms = monthSummary(state, monthOf(today), today);
  const unread = unreadCount(state);
  const safety = safetyDue(state, today);
  const signing = state.docs.filter((d) => d.status === "sent" || d.status === "opened").length;
  const repairs = state.repairs.filter((r) => r.status === "new").length;
  const cleaning = cleaningDue(state, today);
  const needs = [
    { n: unread, href: "/inbox", text: `${unread} unread ${unread === 1 ? "message" : "messages"}`, tone: "y" },
    { n: ms.lateCount, href: "/money", text: `${ms.latePeople} late on rent · ${money(ms.lateAmount)}`, tone: "r" },
    { n: safety.length, href: "/upkeep/safety", text: `Safety checks due at ${safety.length} ${safety.length === 1 ? "house" : "houses"}`, tone: "y" },
    { n: repairs, href: "/upkeep", text: `${repairs} new repair ${repairs === 1 ? "request" : "requests"}`, tone: "y" },
    { n: cleaning.length, href: cleaning.length === 1 ? `/houses/${cleaning[0].h.id}` : "/houses", text: cleaning.length === 1 ? `Monthly cleaning ${cleaning[0].state === "overdue" ? "overdue" : `due ${fmtDate(cleaning[0].due)}`} at ${cleaning[0].h.address}` : `Monthly cleaning due at ${cleaning.length} houses`, tone: cleaning.some((x) => x.state === "overdue") ? "r" : "y" },
    { n: signing, href: "/documents", text: `${signing} ${signing === 1 ? "document" : "documents"} waiting on a signature`, tone: "b" },
  ].filter((x) => x.n);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk relative flex flex-wrap items-end gap-6 overflow-hidden !border-0 !p-5 sm:!p-7">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold text-[#8fb3b0]">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</div>
          <h2 className="mt-1 text-[26px] text-white sm:text-[30px]">{hello}, {state.org.ownerName}.</h2>
          <p className="mt-2 text-[15px] text-[#bcd2cf]">
            {dueNow ? <><b className="text-[#ffd45e]">{dueNow} {dueNow === 1 ? "task needs" : "tasks need"} you today</b>, </> : "Nothing is overdue. "}
            {resume.length} {resume.length === 1 ? "deal is" : "deals are"} in progress and {t.total - t.filled} {t.total - t.filled === 1 ? "bed is" : "beds are"} open.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Windows beds={beds} size={16} />
          <div className="text-[13px] font-bold text-[#d7e4e3]">{t.filled} of {t.total} windows lit</div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Beds filled" value={`${t.filled}/${t.total}`} sub={`${t.houses} houses running`} />
        <Stat label="Rent this month" value={money(ms.collected)} sub={`of ${money(ms.expected)} expected`} tone="g" />
        <Stat label="Late rent" value={<Link className="no-underline" href="/money">{ms.latePeople}</Link>} sub={ms.latePeople ? `${money(ms.lateAmount)} past the grace days` : "Everyone's paid"} tone={ms.latePeople ? "r" : undefined} />
        <Stat label="Deals in progress" value={resume.length} sub={`${state.leads.filter((l) => l.status === "new").length} new leads to call`} tone="y" />
      </div>

      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h3>Pick up where you left off</h3>
          <span className="faint text-[13px]">{pickUp.length > 6 ? `Showing 6 of ${pickUp.length}: ` : ""}deals, launches and placements</span>
        </div>
        {pickUp.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {pickUp.slice(0, 6).map((r) => (
              <Link key={r.id} href={r.href} className="flex flex-col gap-2 rounded-[16px] border border-[var(--line)] bg-white p-4 no-underline transition hover:-translate-y-0.5 hover:border-[var(--acc)]">
                <div className="flex items-center justify-between gap-2">
                  <b className="truncate">{r.title}</b>
                  <span className="faint flex-none text-[12px]">{ago(r.savedAt)}</span>
                </div>
                <div className="muted text-[13px]">{r.sub}</div>
                <div className="bar" aria-hidden="true"><span style={{ width: `${(r.done / r.total) * 100}%` }} /></div>
                <div className="text-[13px] font-bold text-[var(--acc-ink)]">Continue: {r.next} →</div>
              </Link>
            ))}
          </div>
        ) : (
          <Empty title="Nothing left half-done">When you stop in the middle of a deal, a launch or a placement, it waits here.</Empty>
        )}
      </section>

      <StepTracker today={today} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="card flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto">Tasks</h3>
            {OWNERS.map((o) => (
              <button key={o} className={`btn sm ${who === o ? "pri" : ""}`} aria-pressed={who === o} onClick={() => setWho(o)}>{o}</button>
            ))}
          </div>
          {tasks.length ? (
            <ul className="flex flex-col">
              {tasks.map((x) => {
                const due = dueLabel(x.due, today);
                const h = state.houses.find((y) => y.id === x.houseId);
                return (
                  <li key={x.id} className="flex items-start gap-3 border-b border-[#f0f2f1] py-3 last:border-0">
                    <input type="checkbox" className="mt-1 h-[18px] w-[18px] flex-none accent-[var(--acc)]" checked={x.done} onChange={() => act((s) => toggleTask(s, x.id))} aria-label={`Done: ${x.title}`} />
                    <div className="min-w-0 flex-1">
                      <div className={`text-[14.5px] font-semibold ${x.done ? "faint line-through" : ""}`}>{x.title}</div>
                      <div className="faint mt-0.5 flex flex-wrap gap-x-2 text-[12.5px]">
                        <span>{x.owner}</span>
                        {h ? <Link className="underline" href={x.dealId ? `/deals/${x.dealId}` : x.launchId ? `/launch/${x.launchId}` : x.placementId ? `/placements/${x.placementId}` : `/houses/${h.id}`}>{h.address}</Link> : x.placementId ? <Link className="underline" href={`/placements/${x.placementId}`}>Placement</Link> : null}
                        {x.fromWorkflow ? <span>· made by {x.fromWorkflow}</span> : null}
                      </div>
                    </div>
                    <span className={`chip ${x.done ? "" : due.tone}`}>{due.text}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty title="All clear">No open tasks for {who === "Everyone" ? "anyone" : who}.</Empty>
          )}
          <label className="check self-start text-[13px]">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
            <span>Show finished tasks</span>
          </label>
        </section>

        <div className="flex flex-col gap-5">
          {needs.length ? (
            <section className="card flex flex-col gap-2">
              <h3 className="mb-1">Needs you</h3>
              {needs.map((x) => (
                <Link key={x.href} href={x.href} className="flex items-center justify-between gap-2 rounded-[12px] px-2 py-2 text-[14px] font-semibold no-underline hover:bg-[#f4f8f6]">
                  <span className="flex items-center gap-2"><span className={`chip ${x.tone}`}>{x.n}</span>{x.text}</span><span aria-hidden="true">→</span>
                </Link>
              ))}
            </section>
          ) : null}
          <section className="card flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3>Calls to make</h3>
              <Link href="/leads" className="text-sm font-bold text-[var(--acc-ink)]">Leads →</Link>
            </div>
            <ul className="flex flex-col gap-2">
              {calls.slice(0, 5).map((l) => {
                const p = state.people.find((x) => x.id === l.personId);
                const h = state.houses.find((x) => x.id === l.houseId);
                return (
                  <li key={l.id} className="flex items-center gap-3">
                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[12px] bg-[var(--mint)] text-[var(--acc-ink)]"><Icon name="phone" size={16} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-semibold">{p?.name} <span className="faint font-normal">· {h?.address}</span></div>
                      <div className="faint text-[12.5px]">{p?.phone || p?.email}</div>
                    </div>
                    <LeadChip status={l.status} />
                  </li>
                );
              })}
              {!calls.length ? <li className="faint text-sm">No calls waiting.</li> : null}
            </ul>
          </section>

          <section className="card flex flex-col gap-3">
            <h3>What happened</h3>
            <ul className="flex flex-col gap-3">
              {state.activities.slice(0, 7).map((a) => (
                <li key={a.id} className="flex gap-3 text-[13.5px]">
                  <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${a.kind === "call" ? "bg-[#4fd1a1]" : a.kind === "system" ? "bg-[#ffd45e]" : "bg-[#9fb0b4]"}`} aria-hidden="true" />
                  <span><span className="faint">{ago(a.at)} ·</span> {a.text}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
