"use client";

// Home screen cards: what needs you, getting started, the payments chart and shortcuts.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useMember } from "@/lib/member";
import { attention, gettingStarted, payMonths, payTotals, showGettingStarted } from "@/lib/member-home";
import { METHOD_LABEL } from "@/lib/money";
import { fmtDate } from "@/components/ui";
import { MIcon, Ring, usd, type MIconName } from "./kit";

// ---------- "I've read the house rules" ----------

const RULES = "cobunk:rules-read";
const RULES_EVENT = "cobunk:rules-read";

/** Whether this member said they've read the house rules, on this device. */
export function useRulesRead(personId: string): [boolean, () => void] {
  const [read, setRead] = useState(false);
  useEffect(() => {
    const load = () => {
      try {
        setRead(!!(JSON.parse(localStorage.getItem(RULES) ?? "{}") as Record<string, string>)[personId]);
      } catch {
        setRead(false);
      }
    };
    load();
    window.addEventListener(RULES_EVENT, load);
    return () => window.removeEventListener(RULES_EVENT, load);
  }, [personId]);
  const mark = useCallback(() => {
    try {
      const all = JSON.parse(localStorage.getItem(RULES) ?? "{}") as Record<string, string>;
      all[personId] = new Date().toISOString();
      localStorage.setItem(RULES, JSON.stringify(all));
    } catch {
      // Private browsing: it shows as read until the page reloads.
    }
    setRead(true);
    window.dispatchEvent(new Event(RULES_EVENT));
  }, [personId]);
  return [read, mark];
}

// ---------- what needs you now ----------

export function AttentionBanner() {
  const { portal, today, pay } = useMember();
  const items = attention(portal, today, pay);
  if (!items.length) {
    return (
      <div className="mp-rise flex items-center gap-3 rounded-[20px] border border-[#cdeedd] bg-[linear-gradient(90deg,#e8f7ef,#f4fbf7)] px-4 py-3" style={{ ["--i" as string]: 1 }}>
        <span className="mp-ico g mp-pop h-10 w-10 !rounded-full"><MIcon name="checkCircle" size={20} /></span>
        <div>
          <b className="block text-[14.5px] text-[var(--acc-ink)]">All caught up</b>
          <span className="text-[13px] text-[var(--acc-ink)]/80">Nothing needs you right now.</span>
        </div>
      </div>
    );
  }
  return (
    <section className="mp-rise rounded-[20px] border border-[#f0d878] bg-[linear-gradient(90deg,#fff6cf,#fffbea)] p-4" aria-label="Needs you" style={{ ["--i" as string]: 1 }}>
      <h3 className="mb-2 flex items-center gap-2 text-[15px] text-[var(--gold-ink)]"><MIcon name="alert" size={17} /> Needs you</h3>
      <ul className="flex flex-col gap-1.5">
        {items.map((a, i) => (
          <li key={a.key} className="mp-slide" style={{ ["--i" as string]: i }}>
            <Link href={a.href} className="mp-tap flex items-center gap-3 rounded-[14px] bg-white/70 px-3 py-2.5 text-[13.5px] font-semibold text-[var(--ink)] no-underline">
              <span className={`h-2 w-2 flex-none rounded-full ${a.tone === "r" ? "bg-[var(--red)]" : a.tone === "y" ? "bg-[#e9be3c]" : "bg-[var(--blue-ink)]"}`} aria-hidden="true" />
              <span className="flex-1">{a.text}</span>
              <MIcon name="right" size={16} className="text-[var(--muted)]" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- getting started ----------

const STEP_ICON: Record<string, MIconName> = { application: "list", sign: "pen", deposit: "shield", rent: "wallet", movein: "key", rules: "house" };
const STEP_TONE: Record<string, string> = { application: "b", sign: "y", deposit: "n", rent: "g", movein: "g", rules: "b" };

/** A new member's steps, with a ring and a bar. `always`: show it even once everything is done. */
export function GettingStarted({ always }: { always?: boolean }) {
  const { portal, today } = useMember();
  const [rulesRead] = useRulesRead(portal.personId);
  const steps = gettingStarted(portal, today, rulesRead);
  if (!steps.length || (!always && !showGettingStarted(portal, steps, today))) return null;
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  const pct = Math.round((done / steps.length) * 100);
  return (
    <section className="mp-card mp-rise overflow-hidden" aria-label="Getting started" style={{ ["--i" as string]: 2 }}>
      <div className="mp-hero !rounded-none !shadow-none px-5 pb-4 pt-5">
        <div className="mp-drift-a absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="relative flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold"><MIcon name="sparkle" size={13} /> {done === steps.length ? "All set" : "Welcome"}</span>
            <h2 className="mp-title mt-2 text-[22px] text-white">Getting started</h2>
            <p className="mt-1 text-[13px] text-white/75">{done === steps.length ? "You've done every step. Welcome home." : `Finish these steps to settle into ${portal.house?.address ?? "your new home"}.`}</p>
          </div>
          <Ring value={done / steps.length} size={68} stroke={6} color="#ffffff" track="rgba(255,255,255,.2)" glow label={`${done} of ${steps.length} done`}>
            <span className="mp-num text-[15px] font-extrabold text-white">{done}/{steps.length}</span>
            <span className="text-[9px] text-white/70">done</span>
          </Ring>
        </div>
        <div className="mp-glass relative mt-4 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[12px]"><span className="text-white/75">Your steps</span><span className="mp-num font-bold">{pct}%</span></div>
          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-white/20"><span className="mp-fill block h-full rounded-full bg-white" style={{ width: `${pct}%` }} /></span>
        </div>
      </div>
      <ol className="flex flex-col gap-2 p-3">
        {steps.map((s, i) => {
          const isNext = s === next;
          return (
            <li key={s.key} className={`mp-slide rounded-[18px] border p-3 ${s.done ? "border-[#cdeedd] bg-[#f3fbf7]" : isNext ? "border-[rgba(17,154,108,.35)] bg-white shadow-[0_0_0_3px_rgba(17,154,108,.08)]" : "border-[var(--line)] bg-white"}`} style={{ ["--i" as string]: i }}>
              <div className="flex items-start gap-3">
                <span className="relative flex-none">
                  <span className={`mp-ico ${s.done ? "g" : STEP_TONE[s.key] ?? "n"} h-10 w-10`}><MIcon name={STEP_ICON[s.key] ?? "check"} size={18} /></span>
                  <span className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white text-[10px] font-extrabold ${s.done ? "bg-[var(--acc)] text-white" : "bg-[#e8eeeb] text-[var(--muted)]"}`}>
                    {s.done ? <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path className="mp-check" style={{ ["--i" as string]: i }} d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg> : i + 1}
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <b className="flex-1 text-[14.5px] leading-snug">{s.title}</b>
                    <span className={`chip ${s.done ? "g" : isNext ? "g" : ""}`}>{s.done ? "Done" : isNext ? "Next step" : "To do"}</span>
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">{s.text}</p>
                </div>
              </div>
              {isNext ? (
                <Link href={s.href} className="mp-big mp-tap mt-3 !min-h-[44px] !text-[14px] no-underline">{s.action} <MIcon name="right" size={16} /></Link>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---------- the payments chart ----------

/** Six months of rent as bars: what you paid, against what came due (the dashed outline). */
export function PayChart() {
  const { portal, today } = useMember();
  const months = payMonths(portal, today);
  const totals = payTotals(portal, today);
  const top = Math.max(1, ...months.map((m) => Math.max(m.paid, m.expected)));
  const H = 120;
  const any = months.some((m) => m.paid || m.expected);
  return (
    <section className="mp-card pad mp-rise flex flex-col gap-4" aria-label="Your payments" style={{ ["--i" as string]: 2 }}>
      <div className="flex items-start gap-3">
        <span className="mp-ico g h-10 w-10"><MIcon name="wallet" size={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px]">Your payments</h3>
          <p className="text-[12.5px] text-[var(--faint)]">The last six months</p>
        </div>
        <div className="text-right">
          <div className="mp-num mp-title text-[20px]">{usd(totals.year)}</div>
          <div className="text-[11.5px] font-semibold text-[var(--faint)]">paid this year</div>
        </div>
      </div>
      {any ? (
        <>
          <div className="flex h-[150px] items-end gap-2 sm:gap-3" role="img" aria-label={months.map((m) => `${m.label}: paid ${usd(m.paid)}${m.expected ? ` of ${usd(m.expected)}` : ""}`).join("; ")}>
            {months.map((m, i) => {
              const paidH = (m.paid / top) * H;
              const expH = (m.expected / top) * H;
              const short = m.expected > 0 && m.paid + 0.01 < m.expected && m.ym < today.slice(0, 7);
              const current = m.ym === today.slice(0, 7);
              return (
                <div key={m.ym} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className={`mp-num mp-pop text-[10.5px] font-bold ${m.paid ? "text-[var(--ink)]" : "text-transparent"}`} style={{ ["--i" as string]: i + 4 }}>{m.paid >= 1000 ? `$${(m.paid / 1000).toFixed(1)}k` : usd(Math.round(m.paid))}</span>
                  <svg width="100%" height={H} viewBox={`0 0 40 ${H}`} preserveAspectRatio="none" aria-hidden="true" className="overflow-visible">
                    {expH ? <rect x="3" y={H - expH} width="34" height={expH} rx="8" fill="none" stroke={short ? "#f3b9b6" : "#cfe0d8"} strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" /> : null}
                    {paidH ? <rect className="mp-bar" style={{ ["--i" as string]: i }} x="3" y={H - paidH} width="34" height={paidH} rx="8" fill={current ? "url(#mpGold)" : "#119a6c"} /> : null}
                  </svg>
                  <span className={`text-[11.5px] font-bold ${current ? "text-[var(--acc-ink)]" : "text-[var(--faint)]"}`}>{m.label}</span>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] font-semibold text-[var(--muted)]">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--acc)]" aria-hidden="true" /> Paid</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--gold)]" aria-hidden="true" /> This month</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-[#9fb8b0]" aria-hidden="true" /> Rent due</span>
            {totals.last ? <span className="ml-auto">Last: {usd(totals.last.amount)} on {fmtDate(totals.last.on)} · {METHOD_LABEL[totals.last.method]}</span> : null}
          </div>
        </>
      ) : <p className="text-[13.5px] text-[var(--muted)]">Your payments show here once your house records them.</p>}
    </section>
  );
}

// ---------- shortcuts ----------

const SHORTCUTS: { href: string; label: string; icon: MIconName; tone: string }[] = [
  { href: "/my/rent", label: "Pay rent", icon: "wallet", tone: "g" },
  { href: "/my/repairs", label: "Fix something", icon: "wrench", tone: "y" },
  { href: "/my/messages", label: "Message us", icon: "chat", tone: "b" },
  { href: "/my/documents", label: "Documents", icon: "file", tone: "n" },
];

export function Shortcuts() {
  return (
    <nav aria-label="Shortcuts" className="grid grid-cols-4 gap-2">
      {SHORTCUTS.map((s, i) => (
        <Link key={s.href} href={s.href} className="mp-card mp-lift mp-pop flex flex-col items-center gap-1.5 !rounded-[20px] px-1 py-3 text-center no-underline" style={{ ["--i" as string]: i + 3 }}>
          <span className={`mp-ico ${s.tone} h-10 w-10`}><MIcon name={s.icon} size={19} /></span>
          <span className="text-[11.5px] font-bold leading-tight text-[var(--ink)]">{s.label}</span>
        </Link>
      ))}
    </nav>
  );
}
