"use client";

// Cards the partner portal's screens share: what needs you, getting started, an open-beds card.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePartner } from "@/lib/partner-app";
import { partnerTodos, type PartnerTodo } from "@/lib/partner-clients";
import type { PartnerBeds } from "@/lib/partner";
import { MIcon, Ring, SectionTitle, usd, type MIconName } from "@/components/member/kit";
import { OpenBedsHouse, TourArt } from "./art";

// ---------- getting started (saved on this device) ----------

const START = "cobunk:partner-start";
const START_EVENT = "cobunk:partner-start";
type StartKey = "beds" | "tour" | "hidden";

/** Ticks a getting-started step that only this device knows about (looked at beds, watched a tour). */
export function markStart(personId: string, key: StartKey) {
  try {
    const all = JSON.parse(localStorage.getItem(START) ?? "{}") as Record<string, Partial<Record<StartKey, boolean>>>;
    if (all[personId]?.[key]) return;
    all[personId] = { ...all[personId], [key]: true };
    localStorage.setItem(START, JSON.stringify(all));
    window.dispatchEvent(new Event(START_EVENT));
  } catch {
    // Private browsing: the step just stays unticked.
  }
}

function useStart(personId: string) {
  const [flags, setFlags] = useState<Partial<Record<StartKey, boolean>> | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        setFlags((JSON.parse(localStorage.getItem(START) ?? "{}") as Record<string, Partial<Record<StartKey, boolean>>>)[personId] ?? {});
      } catch {
        setFlags({});
      }
    };
    read();
    window.addEventListener(START_EVENT, read);
    return () => window.removeEventListener(START_EVENT, read);
  }, [personId]);
  return flags;
}

export function GettingStarted() {
  const p = usePartner();
  const flags = useStart(p.page.personId);
  if (!flags || flags.hidden) return null;
  const steps: { done: boolean; title: string; text: string; href: string; icon: MIconName }[] = [
    { done: !!flags.beds, title: "Look at the open beds", text: "Rooms open now and soon, with the price.", href: "/partner/beds", icon: "house" },
    { done: !!flags.tour, title: "Watch a house tour", text: "A two-minute video of the house, to share with your client.", href: "/partner/beds", icon: "sparkle" },
    { done: p.clients.length > 0 || p.pending.length > 0, title: "Refer your first client", text: "A short form, or the full Member Application.", href: "/partner/refer", icon: "plus" },
    { done: p.messages.some((m) => m.dir === "in"), title: "Say hello to the team", text: "Ask anything. They answer here.", href: "/partner/messages", icon: "chat" },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <section className="mp-card mp-rise overflow-hidden" aria-label="Getting started">
      <div className="flex items-center gap-4 bg-gradient-to-br from-[#f2fbf7] to-white p-4">
        <Ring value={done / steps.length} size={58} stroke={6} label={`${done} of ${steps.length} done`}>
          <b className="mp-num text-[15px]">{done}/{steps.length}</b>
        </Ring>
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px]">Getting started</h3>
          <p className="text-[13px] text-[var(--muted)]">Four quick steps to your first placement.</p>
        </div>
        <button type="button" className="text-[12.5px] font-bold text-[var(--faint)] underline" onClick={() => markStart(p.page.personId, "hidden")}>Hide</button>
      </div>
      <ul>
        {steps.map((s, i) => (
          <li key={s.title} className="border-t border-[#eef2f0]">
            <Link href={s.href} className="mp-tap flex items-center gap-3 px-4 py-3 no-underline">
              <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-full ${s.done ? "bg-[var(--acc)] text-white" : "border-2 border-dashed border-[#cbd6d2] text-[var(--faint)]"}`}>
                {s.done ? <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path className="mp-check" style={{ ["--i" as string]: i }} d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg> : <MIcon name={s.icon} size={15} />}
              </span>
              <span className="min-w-0 flex-1">
                <b className={`block text-[14px] ${s.done ? "text-[var(--muted)] line-through decoration-[#b8c6c2]" : ""}`}>{s.title}</b>
                {!s.done ? <span className="block text-[12.5px] text-[var(--muted)]">{s.text}</span> : null}
              </span>
              {!s.done ? <MIcon name="right" size={16} className="text-[var(--faint)]" /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- what needs you ----------

const TODO_ICON: Record<PartnerTodo["kind"], MIconName> = { sign: "pen", pay: "card", notice: "calendar", client: "info" };

export function NeedsYou({ limit = 5 }: { limit?: number }) {
  const p = usePartner();
  const todos = partnerTodos({ toSign: p.page.toSign, clients: p.clients, notices: p.page.notices }, p.today);
  return (
    <section className="flex flex-col gap-2" aria-label="Needs you">
      <SectionTitle action={todos.length ? <span className="mp-num rounded-full bg-[var(--red)] px-2 text-[11.5px] font-extrabold leading-5 text-white">{todos.length}</span> : undefined}>Needs you</SectionTitle>
      {todos.length ? (
        <ul className="flex flex-col gap-2">
          {todos.slice(0, limit).map((t, i) => {
            const outside = t.kind === "sign" || t.kind === "pay";
            const body = (
              <>
                <span className={`mp-ico ${t.tone} h-10 w-10`}><MIcon name={TODO_ICON[t.kind]} size={18} /></span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[14px]">{t.title}</b>
                  <span className="block truncate text-[12.5px] text-[var(--muted)]">{t.sub}</span>
                </span>
                <span className="text-[12.5px] font-extrabold" style={{ color: "var(--acc-ink)" }}>{t.kind === "sign" ? "Sign" : t.kind === "pay" ? "Pay" : "Open"}</span>
              </>
            );
            const cls = "mp-card mp-lift mp-slide flex items-center gap-3 p-3 no-underline";
            return (
              <li key={t.key} style={{ ["--i" as string]: i }}>
                {outside ? <a href={t.href} target="_blank" rel="noopener" className={cls}>{body}</a> : <Link href={t.href} className={cls}>{body}</Link>}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mp-card mp-rise flex items-center gap-3 p-4">
          <span className="mp-ico g h-10 w-10"><MIcon name="checkCircle" size={20} /></span>
          <div>
            <b className="block text-[14px]">You&apos;re all caught up</b>
            <span className="text-[12.5px] text-[var(--muted)]">Nothing to sign or pay, and no client is waiting on you.</span>
          </div>
        </div>
      )}
      {todos.length > limit ? <Link href="/partner/clients" className="mp-link self-end">See all {todos.length}<MIcon name="right" size={14} /></Link> : null}
    </section>
  );
}

// ---------- open beds ----------

export function BedCard({ b, i = 0 }: { b: PartnerBeds; i?: number }) {
  const p = usePartner();
  const now = b.when === "Open now";
  const watched = useCallback(() => markStart(p.page.personId, "tour"), [p.page.personId]);
  return (
    <li className="mp-card mp-rise flex flex-col overflow-hidden" style={{ ["--i" as string]: i }}>
      <div className={`relative flex items-end gap-3 px-4 pt-3 ${now ? "bg-gradient-to-br from-[#e8f8f1] to-[#f7fbf9]" : "bg-gradient-to-br from-[#fdf6dc] to-[#fbfaf3]"}`}>
        <OpenBedsHouse open={b.count} size={96} soon={!now} />
        <div className="min-w-0 flex-1 pb-4">
          <span className={`chip ${now ? "g" : "y"}`}>{b.when}</span>
          <div className="mp-title mt-1.5 truncate text-[19px]">{b.city}</div>
          <div className="truncate text-[13px] text-[var(--muted)]">near {b.near}</div>
        </div>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[13.5px] font-bold"><span className="mp-num text-[var(--acc-ink)]">{b.count}</span> {b.count === 1 ? "bed" : "beds"}</span>
          <span className="mp-title mp-num text-[22px]">{usd(b.price)}<span className="text-[13px] font-semibold text-[var(--muted)]"> / month</span></span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {b.tour ? (
            <a href={b.tour} target="_blank" rel="noopener" onClick={watched} className="btn mp-tap justify-center !gap-1.5"><MIcon name="sparkle" size={16} /> House tour</a>
          ) : <span className="btn justify-center opacity-50" aria-disabled="true">No tour yet</span>}
          <Link href={b.houseId ? `/partner/refer?h=${encodeURIComponent(b.houseId)}` : "/partner/refer"} className="btn pri mp-tap justify-center !gap-1.5"><MIcon name="plus" size={16} /> Refer</Link>
        </div>
      </div>
    </li>
  );
}

/** The tour videos, one per house with a link. */
export function Tours() {
  const p = usePartner();
  const seen = new Set<string>();
  const tours = p.page.beds.filter((b) => b.tour && !seen.has(b.tour) && seen.add(b.tour));
  if (!tours.length) return null;
  return (
    <section className="flex flex-col gap-2" aria-label="House tours">
      <SectionTitle>House tours</SectionTitle>
      <div className="mp-scroll -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:grid-cols-3 lg:px-0">
        {tours.map((b, i) => (
          <a key={b.key} href={b.tour} target="_blank" rel="noopener" onClick={() => markStart(p.page.personId, "tour")}
            className="mp-card mp-lift mp-pop flex w-[230px] flex-none snap-start items-center gap-3 p-3 no-underline lg:w-auto" style={{ ["--i" as string]: i }}>
            <TourArt size={52} />
            <span className="min-w-0">
              <b className="block truncate text-[14px]">{b.city}</b>
              <span className="block truncate text-[12.5px] text-[var(--muted)]">near {b.near} · video tour</span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
