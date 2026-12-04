"use client";

import Link from "next/link";
import { useState } from "react";
import { useMember } from "@/lib/member";
import { applicationStatus, earliestMoveOutFor, MOVE_IN_STEPS, moveOutProblem, noticeCountdown, noticeWords, stepDone } from "@/lib/member-home";
import { GettingStarted } from "@/components/member/Cards";
import { SpotArt } from "@/components/member/art";
import { MIcon, PageHeader, Ring } from "@/components/member/kit";
import { fmtDate } from "@/components/ui";

const long = { weekday: "short", month: "long", day: "numeric" } as const;

export default function MemberMoving() {
  return (
    <>
      <PageHeader title="Moving in & out" subtitle="Your steps in, and what happens when you leave." />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <Application />
          <GettingStarted always />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <MoveOut />
        </div>
      </div>
    </>
  );
}

/** Where their Member Application and placement stand, as a timeline. */
function Application() {
  const { portal } = useMember();
  const m = portal.moveIn;
  const st = applicationStatus(m);
  if (!m || !st) return null;
  const current = MOVE_IN_STEPS.findIndex((s) => !stepDone(m, s.key));
  return (
    <section className="mp-card pad mp-rise flex flex-col gap-4" aria-label="Your Member Application">
      <div className="flex items-center gap-4">
        <SpotArt kind="key" size={76} />
        <div className="min-w-0 flex-1">
          <p className="mp-section">Your Member Application</p>
          <p className="mp-title text-[20px]">{st.label}</p>
          {m.appliedOn ? <p className="text-[12.5px] text-[var(--faint)]">Sent {fmtDate(m.appliedOn, { month: "short", day: "numeric", year: "numeric" })}</p> : null}
        </div>
        <span className={`chip ${st.tone}`}>{st.done} of {st.total}</span>
      </div>
      <ol className="relative flex flex-col gap-0.5">
        {MOVE_IN_STEPS.map((s, i) => {
          const done = stepDone(m, s.key);
          const now = i === current && st.tone !== "r";
          return (
            <li key={s.key} className="mp-slide relative flex items-center gap-3 py-1.5" style={{ ["--i" as string]: i }}>
              {i < MOVE_IN_STEPS.length - 1 ? <span className={`absolute left-[13px] top-[30px] h-[calc(100%-18px)] w-0.5 ${done ? "bg-[var(--acc)]" : "bg-[#e1e7e4]"}`} aria-hidden="true" /> : null}
              <span className={`relative z-[1] flex h-7 w-7 flex-none items-center justify-center rounded-full text-[11px] font-extrabold ${done ? "bg-[var(--acc)] text-white" : now ? "bg-white text-[var(--acc-ink)] ring-2 ring-[var(--acc)]" : "bg-[#eef2f0] text-[var(--faint)]"}`}>
                {done ? <MIcon name="check" size={14} stroke={3} /> : i + 1}
                {now ? <span className="absolute inset-0 animate-ping rounded-full ring-2 ring-[var(--acc)] opacity-40" aria-hidden="true" /> : null}
              </span>
              <span className={`flex-1 text-[14px] ${done ? "font-bold" : now ? "font-extrabold" : "text-[var(--muted)]"}`}>{s.title}</span>
              {now ? <span className="chip g">Now</span> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Written notice, from here: the move-out date, a reason if they like, and a second tap to send it. */
function GiveNotice() {
  const { portal, today, sendMessage, mode } = useMember();
  const first = earliestMoveOutFor(portal, today);
  const [day, setDay] = useState("");
  const [reason, setReason] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const problem = day ? moveOutProblem(portal, today, day) : null;
  const send = async () => {
    const p = moveOutProblem(portal, today, day);
    if (p) { setError(p); setSure(false); return; }
    setBusy(true);
    setError("");
    try {
      await sendMessage(noticeWords(day, reason), { moveOutOn: day, reason });
    } catch (e) {
      setError(e instanceof Error ? e.message : "It didn't send. Try again.");
      setSure(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="flex flex-col gap-3 border-t border-[var(--line)] pt-4" onSubmit={(e) => { e.preventDefault(); if (sure) void send(); else if (!moveOutProblem(portal, today, day)) setSure(true); else setError(moveOutProblem(portal, today, day)!); }} noValidate>
      <h3 className="mp-title text-[16px]">Give your written notice</h3>
      <label className="field">
        Your move-out date
        <input className="input !min-h-[48px] !rounded-[14px]" type="date" min={first} value={day} onChange={(e) => { setDay(e.target.value); setSure(false); setError(""); }} aria-describedby="notice-first" />
        <span id="notice-first" className="text-[12.5px] font-semibold text-[var(--faint)]">The earliest is {fmtDate(first, long)}.</span>
      </label>
      <label className="field">
        <span>Why you&apos;re leaving <span className="font-semibold text-[var(--faint)]">(optional)</span></span>
        <input className="input !min-h-[48px] !rounded-[14px]" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Like: moving closer to work" />
      </label>
      {error || problem ? <p role="alert" className="rounded-[12px] bg-[var(--red-l)] px-3 py-2 text-[13.5px] font-semibold text-[#9b1c1c]">{error || problem}</p> : null}
      {sure ? <p className="mp-pop rounded-[12px] bg-[var(--blue-l)] px-3 py-2 text-[13.5px] font-semibold text-[var(--blue-ink)]">This is your written notice to {portal.orgName}: you move out on {fmtDate(day, long)}. Send it?</p> : null}
      <button className="mp-big mp-tap" type="submit" disabled={busy || !day || !!problem || mode === "preview"}>
        <MIcon name="send" size={17} /> {busy ? "Sending…" : sure ? "Yes, send my notice" : "Send my notice"}
      </button>
      {sure ? <button type="button" className="btn mp-tap" onClick={() => setSure(false)}>Not yet</button> : null}
      <Link href="/my/messages" className="text-center text-[13px] font-semibold text-[var(--acc-ink)] underline">Rather talk it over first? Message the team</Link>
    </form>
  );
}

/** Sent from here, and waiting for the team to confirm it. */
function NoticeSent() {
  const { portal } = useMember();
  const s = portal.noticeSent!;
  return (
    <div className="mp-pop flex flex-col gap-2 rounded-[14px] bg-[var(--mint)] p-4 text-[13.5px] text-[var(--acc-ink)]" role="status">
      <b className="flex items-center gap-2 text-[14.5px]"><MIcon name="checkCircle" size={18} /> Your notice is sent</b>
      <span>Move-out on {fmtDate(s.moveOutOn, long)}. Sent {fmtDate(s.at.slice(0, 10), { month: "short", day: "numeric" })}.</span>
      <span className="text-[var(--muted)]">{s.held ? `${portal.orgName} will write to you about the date.` : "Your countdown shows here once the team has it."}</span>
      <Link href="/my/messages" className="font-semibold underline">Message the team</Link>
    </div>
  );
}

/** The move-out countdown once notice is given; otherwise how to give notice. */
function MoveOut() {
  const { portal, today } = useMember();
  const c = noticeCountdown(portal, today);
  const n = portal.notice;
  if (!n || !c) {
    const days = portal.noticeDays;
    return (
      <section className="mp-card mp-rise flex flex-col overflow-hidden" aria-label="Moving out">
        <div className="flex items-center gap-4 bg-[linear-gradient(120deg,#eef3fd,#f8faff)] px-5 py-4">
          <SpotArt kind="truck" size={76} />
          <div>
            <h2 className="mp-title text-[19px]">Planning to move out?</h2>
            <p className="text-[13px] text-[var(--muted)]">{days ? `Your Member Agreement asks for ${days} days of written notice.` : "Your Member Agreement says how much written notice to give."}</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 p-5">
          <ol className="flex flex-col gap-2 text-[13.5px]">
            {[
              "Tell the team in writing, with the day you'll move out.",
              "Your house manager confirms the date and the room check.",
              "Clean your room, take your things and hand back your keys.",
              "Your deposit is settled after you move out.",
            ].map((t, i) => (
              <li key={i} className="mp-slide flex items-start gap-3" style={{ ["--i" as string]: i }}>
                <span className="mp-num flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[var(--blue-l)] text-[11.5px] font-extrabold text-[var(--blue-ink)]">{i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
          {portal.noticeSent ? <NoticeSent /> : <GiveNotice />}
        </div>
      </section>
    );
  }
  const past = c.left < 0;
  const steps = [
    { t: `Notice given${n.by === "company" ? ` by ${portal.orgName}` : ""}`, d: fmtDate(n.givenOn, long), done: true },
    { t: "Clean your room and pack your things", d: "Before move-out day", done: c.left <= 0 },
    { t: "Move-out day: hand back your keys", d: fmtDate(n.moveOutOn, long), done: past },
    ...(portal.deposit ? [{ t: "Your deposit is settled", d: portal.deposit.returnBy ? `By ${fmtDate(portal.deposit.returnBy, long)}` : "After you move out", done: portal.deposit.status !== "held" }] : []),
  ];
  return (
    <section className="mp-card mp-rise overflow-hidden" aria-label="Your move-out">
      <div className="mp-hero !rounded-none !shadow-none px-5 py-5">
        <div className="mp-drift-a absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="relative flex items-center gap-4">
          <Ring value={c.progress} size={96} stroke={8} color="#ffd45e" track="rgba(255,255,255,.18)" glow label={past ? "Move-out day has passed" : `${c.left} days to move-out`}>
            <span className="mp-num mp-title text-[28px] text-white">{Math.max(0, c.left)}</span>
            <span className="text-[10px] font-semibold text-white/75">{c.left === 1 ? "day left" : "days left"}</span>
          </Ring>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-bold uppercase tracking-[.08em] text-white/60">Your move-out</p>
            <p className="mp-title mt-1 text-[21px] text-white">{fmtDate(n.moveOutOn, long)}</p>
            <p className="mt-1 text-[12.5px] text-white/75">{n.days} days of notice, given {fmtDate(n.givenOn, { month: "short", day: "numeric" })}.</p>
          </div>
        </div>
      </div>
      <ol className="flex flex-col gap-1 p-4">
        {steps.map((s, i) => (
          <li key={i} className="mp-slide flex items-center gap-3 rounded-[14px] px-2 py-2" style={{ ["--i" as string]: i }}>
            <span className={`flex h-7 w-7 flex-none items-center justify-center rounded-full ${s.done ? "bg-[var(--acc)] text-white" : "bg-[#eef2f0] text-[var(--faint)]"}`}>{s.done ? <MIcon name="check" size={14} stroke={3} /> : <MIcon name="clock" size={14} />}</span>
            <span className="min-w-0 flex-1">
              <b className={`block text-[14px] ${s.done ? "" : "text-[var(--ink)]"}`}>{s.t}</b>
              <span className="text-[12.5px] text-[var(--faint)]">{s.d}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="px-4 pb-4">
        <Link href="/my/messages" className="btn mp-tap w-full"><MIcon name="chat" size={16} /> Questions? Message the team</Link>
      </div>
    </section>
  );
}
