"use client";

// Today, the command center (command-center.ts): one sentence on the day, what to do first across members,
// messages, money and houses, the book's seven daily moves ticked from what actually happened, the members
// and beds flow, the next 7 days, money and houses, and what happened. "Run by" keeps your role.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useStore } from "@/lib/store";
import { dayString, toggleTask, totals } from "@/lib/ops";
import { DEAL_STEPS, stepTitle } from "@/lib/deal-steps";
import { LAUNCH_STEPS } from "@/lib/launch-steps";
import { monthOf, monthSummary } from "@/lib/money";
import { alertsFor } from "@/lib/alerts";
import { useMyRole } from "@/lib/alerts-seen";
import { memberRows, stageCounts } from "@/lib/lifecycle";
import { bedRows } from "@/lib/bed-flow";
import { doFirst, markRoutine, pulseLine, routineToday, weekAhead, type Priority, type Role } from "@/lib/command-center";
import type { TaskOwner } from "@/lib/types";
import { StepTracker } from "@/components/steps/StepTracker";
import { FunnelBand } from "@/components/flow/FunnelBand";
import { BedBand } from "@/components/flow/BedBand";
import { PulseRing } from "@/components/flow/PulseRing";
import { WeekStrip } from "@/components/flow/WeekStrip";
import { ago, dueLabel, Empty, money, Windows } from "@/components/ui";

const OWNERS: Role[] = ["all", "Owner", "VA", "House manager", "Bookkeeper"];
const ROLE_KEY = "cobunk.todayRole";
const AREA_TONE: Record<Priority["area"], string> = { Members: "#1f9e6e", Messages: "#4a63c8", Money: "#d9a520", Houses: "#d1493a", Tasks: "#7a888c" };
const FIRST = 8;
const noSubscribe = () => () => {};

export default function TodayPage() {
  const { state, act } = useStore();
  const router = useRouter();
  const myRole = useMyRole();
  const [picked, setPicked] = useState<Role | null>(null);
  const [all, setAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  // The last role you chose here, or your role when signed in.
  const saved = useSyncExternalStore(noSubscribe, () => localStorage.getItem(ROLE_KEY), () => null) as Role | null;
  const who: Role = picked ?? (saved && OWNERS.includes(saved) ? saved : myRole);
  const pickRole = (r: Role) => { setPicked(r); try { localStorage.setItem(ROLE_KEY, r); } catch { /* private window */ } };

  const now = useMemo(() => new Date().toISOString(), []);
  const today = dayString(new Date());
  const items = useMemo(() => doFirst(state, now, who), [state, now, who]);
  const routine = useMemo(() => routineToday(state, now), [state, now]);
  const week = useMemo(() => weekAhead(state, now), [state, now]);
  const rows = useMemo(() => memberRows(state, now), [state, now]);
  const beds = useMemo(() => bedRows(state, now, rows), [state, now, rows]);
  const done = routine.filter((r) => r.done).length;
  const t = totals(state);
  const running = state.houses.filter((h) => h.status === "open" || h.status === "full");
  const ms = monthSummary(state, monthOf(today), today);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  type Resume = { id: string; href: string; title: string; sub: string; done: number; total: number; next: string; savedAt: string };
  const pickUp: Resume[] = [
    ...state.deals.filter((d) => d.status === "active").map((d) => ({ id: d.id, href: `/deals/${d.id}`, title: state.houses.find((x) => x.id === d.houseId)?.address ?? "Deal", sub: `Deal · Step ${Math.min(d.step, DEAL_STEPS.length - 1) + 1} of ${DEAL_STEPS.length}`, done: d.completed.length, total: DEAL_STEPS.length, next: stepTitle(d.step, d), savedAt: d.savedAt })),
    ...state.launches.filter((l) => l.status === "active").map((l) => ({ id: l.id, href: `/launch/${l.id}`, title: state.houses.find((x) => x.id === l.houseId)?.address ?? "Launch", sub: `Launch · Step ${Math.min(l.step, LAUNCH_STEPS.length - 1) + 1} of ${LAUNCH_STEPS.length}`, done: l.completed.length, total: LAUNCH_STEPS.length, next: LAUNCH_STEPS[Math.min(l.step, LAUNCH_STEPS.length - 1)].title, savedAt: l.savedAt })),
  ].sort((a, b) => b.savedAt.localeCompare(a.savedAt));

  const tasks = state.tasks
    .filter((x) => who === "all" || x.owner === who)
    .filter((x) => showDone || !x.done)
    .filter((x) => showDone || !x.due || x.due > today) // due today and overdue are in Do these first
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? "9").localeCompare(b.due ?? "9"));
  const feed = [
    ...alertsFor(state, who).map((a) => ({ id: a.id, at: a.at, text: a.title, href: a.url, dot: a.urgent ? "#d1493a" : "#ffd45e" })),
    ...state.activities.map((a) => ({ id: a.id, at: a.at, text: a.text, href: a.personId ? `/members/${a.personId}` : a.houseId ? `/houses/${a.houseId}` : undefined, dot: a.kind === "call" ? "#4fd1a1" : a.routine ? "#4a63c8" : "#9fb0b4" })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 9);

  return (
    <div className="flex flex-col gap-6">
      {/* 1. The pulse */}
      <section className="card dusk relative flex flex-wrap items-center gap-6 overflow-hidden !border-0 !p-5 sm:!p-7">
        <div className="min-w-0 flex-1 basis-[340px]">
          <div className="text-[13px] font-bold text-[#8fb3b0]">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</div>
          <h2 className="mt-1 text-[26px] text-white sm:text-[30px]">{hello}, {state.org.ownerName}.</h2>
          <p className="mt-2 max-w-[60ch] text-[15px] text-[#d7e4e3]">{pulseLine(items, routine)}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-[12.5px] font-bold text-[#8fb3b0]">Run by</span>
            {OWNERS.map((o) => (
              <button key={o} className={`rounded-full px-3 py-1 text-[12.5px] font-bold ${who === o ? "bg-white text-[#0e2a30]" : "bg-white/10 text-[#d7e4e3] hover:bg-white/20"}`} aria-pressed={who === o} onClick={() => pickRole(o)}>{o === "all" ? "Everyone" : o}</button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-6">
          <PulseRing done={done} total={routine.length} label="Daily routine" dark />
          <div className="hidden flex-col items-end gap-2 sm:flex">
            <Windows beds={running.flatMap((h) => h.rooms.flatMap((r) => r.beds))} size={14} />
            <div className="text-[13px] font-bold text-[#d7e4e3]">{t.filled} of {t.total} windows lit</div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* 2. Do these first */}
        <section className="flex flex-col gap-3" aria-labelledby="first">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="first" className="text-[20px]">Do these first <span className="faint text-[15px] font-semibold">· {items.length}</span></h2>
            <span className="faint text-[12.5px]">Urgent, decisions, move-ins and move-outs, replies, rent, tasks, houses, then anyone stuck</span>
          </div>
          {items.length ? (
            <ol className="flex flex-col">
              {(all ? items : items.slice(0, FIRST)).map((p) => <PriorityRow key={p.key} p={p} onDone={() => p.taskId && act((s) => toggleTask(s, p.taskId!))} />)}
            </ol>
          ) : <Empty title="Nothing is waiting on you">{who === "all" ? "Everyone's work is done for now." : `Nothing for ${who} right now.`} The daily routine is on the right.</Empty>}
          {items.length > FIRST ? <button className="btn sm ghost self-start" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${items.length}`}</button> : null}
        </section>

        <div className="flex flex-col gap-6">
          {/* 4. The book's daily routine */}
          <section className="card flex flex-col gap-2" aria-labelledby="routine">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="routine">7 Daily Action Prompts</h3>
              <span className="chip g">{done} of 7</span>
            </div>
            <p className="faint -mt-1 text-[12.5px]">They tick themselves from what you did in CoBunk today. Tick one by hand if you did it elsewhere.</p>
            <ul className="flex flex-col">
              {routine.map((r, i) => (
                <li key={r.key} className="flex items-start gap-3 border-t border-[#eef2f0] py-2.5 first:border-t-0">
                  <button
                    className={`mt-0.5 flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full border-2 text-[12px] font-extrabold ${r.done ? "border-[#1f9e6e] bg-[#1f9e6e] text-white" : "border-[#c9d6d2] text-[#7a888c]"}`}
                    disabled={r.done && !r.byHand}
                    aria-pressed={r.done}
                    aria-label={r.done ? (r.byHand ? `Take back: ${r.title}` : `Done: ${r.title}`) : `I did it: ${r.title}`}
                    onClick={() => act((s, n) => markRoutine(s, r.key, !r.done, n))}
                  >{r.done ? "✓" : i + 1}</button>
                  <div className="min-w-0 flex-1">
                    <Link href={r.href} className={`text-[14px] font-bold no-underline hover:underline ${r.done ? "text-[#5b6b70]" : "text-[#0e2a30]"}`}>{r.title}</Link>
                    <p className="faint text-[12.5px] leading-snug">{r.done ? r.detail : r.what}</p>
                    {!r.done ? <p className="text-[11.5px] font-semibold text-[#0b8a5c]">{r.detail}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* 6. Money and houses */}
          <section className="card flex flex-col gap-3" aria-labelledby="money">
            <div className="flex items-baseline justify-between">
              <h3 id="money">Money and houses</h3>
              <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/money">Rent &amp; bills →</Link>
            </div>
            <div>
              <div className="flex items-baseline justify-between text-[13.5px]"><span className="muted">Rent this month</span><b>{money(ms.collected)} <span className="faint font-semibold">of {money(ms.expected)}</span></b></div>
              <div className="bar mt-1.5" aria-hidden="true"><span style={{ width: `${ms.expected ? Math.min(100, (ms.collected / ms.expected) * 100) : 0}%` }} /></div>
            </div>
            <dl className="grid grid-cols-3 gap-2 text-[13px]">
              <div><dt className="faint text-[11.5px] font-bold uppercase tracking-[.06em]">Owed, late</dt><dd className={`text-[16px] font-bold ${ms.latePeople ? "text-[#b42318]" : ""}`}>{money(ms.lateAmount)}</dd><dd className="faint text-[12px]">{ms.latePeople ? `${ms.latePeople} ${ms.latePeople === 1 ? "person" : "people"}` : "Everyone's paid"}</dd></div>
              <div><dt className="faint text-[11.5px] font-bold uppercase tracking-[.06em]">Still due</dt><dd className="text-[16px] font-bold">{money(Math.max(0, ms.expected - ms.collected - ms.lateAmount))}</dd><dd className="faint text-[12px]">this month</dd></div>
              <div><dt className="faint text-[11.5px] font-bold uppercase tracking-[.06em]">Beds lit</dt><dd className="text-[16px] font-bold">{t.filled}/{t.total}</dd><dd className="faint text-[12px]">{t.houses} {t.houses === 1 ? "house" : "houses"}</dd></div>
            </dl>
          </section>
        </div>
      </div>

      {/* 3. The members and beds flow, small */}
      <section className="flex flex-col gap-2 border-t border-[var(--line)] pt-5" aria-labelledby="flow">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="flow" className="text-[20px]">Members and beds</h2>
          <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/members">Members →</Link>
        </div>
        <FunnelBand counts={stageCounts(rows)} onPick={(k) => router.push(`/members?stage=${k}`)} small />
        <BedBand beds={beds} />
      </section>

      {/* 5. The next 7 days */}
      <section className="flex flex-col gap-3 border-t border-[var(--line)] pt-5" aria-labelledby="week">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="week" className="text-[20px]">The next 7 days</h2>
          <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/calendar">Calendar →</Link>
        </div>
        <WeekStrip days={week} today={today} />
      </section>

      {pickUp.length ? (
        <section className="flex flex-col gap-3 border-t border-[var(--line)] pt-5">
          <h2 className="text-[20px]">Pick up where you left off <span className="faint text-[15px] font-semibold">· deals and launches</span></h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {pickUp.slice(0, 6).map((r) => (
              <Link key={r.id} href={r.href} className="flex flex-col gap-2 rounded-[16px] border border-[var(--line)] bg-white p-4 no-underline transition hover:-translate-y-0.5 hover:border-[var(--acc)]">
                <div className="flex items-center justify-between gap-2"><b className="truncate">{r.title}</b><span className="faint flex-none text-[12px]">{ago(r.savedAt)}</span></div>
                <div className="muted text-[13px]">{r.sub}</div>
                <div className="bar" aria-hidden="true"><span style={{ width: `${(r.done / r.total) * 100}%` }} /></div>
                <div className="text-[13px] font-bold text-[var(--acc-ink)]">Continue: {r.next} →</div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Every step left unfinished, skipped or overdue. What's due now is already in Do these first. */}
      <details className="card !p-0">
        <summary className="cursor-pointer list-none px-5 py-4 text-[15px] font-bold">Every step left unfinished <span className="faint text-[13px] font-semibold">· deals, launches, members and each house&apos;s month</span></summary>
        <div className="border-t border-[var(--line)] p-5"><StepTracker today={today} /></div>
      </details>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <section className="card flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3>Coming up for {who === "all" ? "everyone" : who}</h3>
            <label className="check text-[13px]"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /><span>Show all, finished too</span></label>
          </div>
          {tasks.length ? (
            <ul className="flex flex-col">
              {tasks.slice(0, 12).map((x) => {
                const due = dueLabel(x.due, today);
                return (
                  <li key={x.id} className="flex items-start gap-3 border-b border-[#f0f2f1] py-2.5 last:border-0">
                    <input type="checkbox" className="mt-1 h-[18px] w-[18px] flex-none accent-[var(--acc)]" checked={x.done} onChange={() => act((s) => toggleTask(s, x.id))} aria-label={`Done: ${x.title}`} />
                    <div className="min-w-0 flex-1">
                      <div className={`text-[14px] font-semibold ${x.done ? "faint line-through" : ""}`}>{x.title}</div>
                      <div className="faint text-[12px]">{x.owner as TaskOwner}{x.fromWorkflow ? ` · made by ${x.fromWorkflow}` : ""}</div>
                    </div>
                    <span className={`chip ${x.done ? "" : due.tone}`}>{due.text}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="faint text-sm">Nothing else coming up. Due today and overdue tasks are in Do these first.</p>}
          {tasks.length > 12 ? <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/calendar">All {tasks.length} on the calendar →</Link> : null}
        </section>

        {/* 7. What happened */}
        <section className="card flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h3>What happened</h3>
            <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/today/alerts">Alerts →</Link>
          </div>
          <ul className="flex flex-col gap-3">
            {feed.map((a) => (
              <li key={a.id} className="flex gap-3 text-[13.5px]">
                <span className="mt-1.5 h-2 w-2 flex-none rounded-full" style={{ background: a.dot }} aria-hidden="true" />
                <span><span className="faint">{ago(a.at)} ·</span> {a.href ? <Link className="text-inherit no-underline hover:underline" href={a.href}>{a.text}</Link> : a.text}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function PriorityRow({ p, onDone }: { p: Priority; onDone: () => void }) {
  const tone = p.tone === "r" ? "#d1493a" : p.tone === "y" ? "#e0a92a" : p.tone === "g" ? "#1f9e6e" : "#4a63c8";
  return (
    <li className="flex items-center gap-3 border-t border-[#eef2f0] py-3 first:border-t-0">
      <span className="h-9 w-1.5 flex-none rounded-full" style={{ background: tone }} aria-hidden />
      <Link href={p.href} className="min-w-0 flex-1 no-underline">
        <b className="block truncate text-[14.5px] text-[#0e2a30]">{p.title}</b>
        <span className="muted block truncate text-[12.5px]">{p.why}</span>
      </Link>
      <span className="hidden flex-none text-[11.5px] font-bold uppercase tracking-[.06em] sm:block" style={{ color: AREA_TONE[p.area] }}>{p.area}</span>
      {p.taskId ? <button className="btn sm flex-none" onClick={onDone}>Done</button> : <Link className="btn sm flex-none" href={p.href}>{p.action}</Link>}
    </li>
  );
}
