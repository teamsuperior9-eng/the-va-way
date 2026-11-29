"use client";

// On a member's page: ending their membership. Record the written notice (who gave it and why),
// count down to the move-out date, send the notice and the caseworker's copy, and on the day start
// the move-out the Room board runs. The notice period is the one in the company's Member Agreement.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import { dayString } from "@/lib/ops";
import {
  NOTICE_TEMPLATES, cancelNotice, caseworkerOf, countdownLabel, daysLeft, earliestMoveOut, giveNotice, noticeDays, noticeMessage, noticeProblem, openNotice, startMoveOut, stayOf, type NoticeTo,
} from "@/lib/membership-end";
import { SendTemplate } from "@/components/SendTemplate";
import { HouseLink, TextField, fmtDate, useToast } from "@/components/ui";
import type { EndNotice, Person } from "@/lib/types";

const SEND_LABEL: Record<string, string> = { queued: "Going out by itself", waiting: "Draft in To send", sent: "Sent", skipped: "Not sent", failed: "Didn't send" };

/** The Member Agreement's days of notice: asked for once, never assumed. */
export function NoticeDaysSetting({ compact }: { compact?: boolean }) {
  const { state, act } = useStore();
  const saved = noticeDays(state);
  const [v, setV] = useState(saved ? String(saved) : "");
  const n = Number(v);
  const ok = Number.isInteger(n) && n > 0 && n <= 365;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="field max-w-[260px]">Days of written notice in your Member Agreement
          <input className="input" type="number" min={1} max={365} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} placeholder="The number you wrote in" />
        </label>
        <button className="btn sm" disabled={!ok || n === saved} onClick={() => act((s) => updateSettings(s, (x) => ({ ...x, notice: { ...x.notice, days: n } })))}>Save</button>
      </div>
      {!compact ? <p className="faint text-[12.5px]">Your Member Agreement says either side can end it with “[X days] written notice”. Put in the number you filled in there. A move-out date can&apos;t be sooner.</p> : null}
    </div>
  );
}

function NoticeStatus({ member, n }: { member: Person; n: EndNotice }) {
  const { state, act } = useStore();
  const toast = useToast();
  const [sending, setSending] = useState<NoticeTo | null>(null);
  const [now] = useState(() => new Date().toISOString());
  const today = dayString(new Date(now));
  const house = state.houses.find((h) => h.id === n.houseId);
  const cw = caseworkerOf(state, member.id);
  const left = daysLeft(n, today);
  const sends = state.toSend.filter((t) => t.id.startsWith(`ts-notice-${n.id}-`));
  const sentByHand = (key: string, personId: string) => state.messages.some((m) => m.personId === personId && m.template === key && m.dir === "out" && m.at >= n.createdAt);
  const recipients = n.by === "company" ? ([["member", member], ...(cw ? [["caseworker", cw] as const] : [])] as const) : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`chip ${left <= 0 ? "r" : left <= 7 ? "y" : "b"}`}>{countdownLabel(n, today)}</span>
        <span className="chip">Notice from {n.by === "member" ? member.name.split(" ")[0] : "the company"}</span>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13.5px]">
        <dt className="muted">Given</dt><dd>{fmtDate(n.givenOn)} · {n.days} days&apos; notice</dd>
        <dt className="muted">Why</dt><dd>{n.reason}</dd>
        <dt className="muted">Moves out</dt><dd className="font-semibold">{fmtDate(n.moveOutOn)}{house ? <> from <HouseLink h={house} /></> : null}</dd>
        {cw ? <><dt className="muted">Caseworker</dt><dd><Link className="underline" href={`/people/${cw.id}`}>{cw.name}</Link>{cw.company ? ` · ${cw.company}` : ""} · a call is on Today</dd></> : null}
      </dl>

      {recipients.length ? (
        <ul className="flex flex-col gap-2">
          {recipients.map(([to, who]) => {
            const key = NOTICE_TEMPLATES[to];
            const t = sends.find((x) => x.template === key);
            const hand = sentByHand(key, who.id);
            const status = hand ? "Sent by hand" : t ? SEND_LABEL[t.status] : "Not sent yet";
            return (
              <li key={to} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
                  <span className="mr-auto">{to === "member" ? "The notice to" : "The copy for"} {who.name}{who.email ? "" : " (no email saved)"}</span>
                  <span className={`chip ${hand || t?.status === "sent" ? "g" : ""}`}>{status}</span>
                  {t?.status === "waiting" ? <Link className="btn sm" href={`/inbox?p=${who.id}`}>Open the draft</Link> : null}
                  {!hand && t?.status !== "sent" && t?.status !== "queued" && who.email ? <button className="btn sm" onClick={() => setSending((v) => (v === to ? null : to))}>{sending === to ? "Close" : "Send it now"}</button> : null}
                </div>
                {sending === to ? (
                  <SendTemplate person={who} template={key} houseId={n.houseId}
                    words={() => { const m = noticeMessage(state, member, n, to, now); return { subject: m.subject, body: m.body }; }}
                    onDone={(m) => { setSending(null); toast.show(m); }} onCancel={() => setSending(null)} />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : n.by === "member" ? (
        <p className="faint text-[12.5px]">They gave notice themselves, so no notice email goes out. {cw ? `Call ${cw.name} so they can help find the next place.` : ""}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button className="btn pri sm" disabled={left > 0} title={left > 0 ? "On the move-out date" : undefined}
          onClick={() => { if (confirm(`Start the move-out for ${member.name}? The bed turns over, their rent ends and the deposit's return date is set.`)) { act((s, t) => startMoveOut(s, member.id, n.id, t)); toast.show("Move-out started. The house manager has the turnover task."); } }}>
          Start the move-out
        </button>
        <button className="btn sm ghost" onClick={() => { if (confirm(`Take back the notice? ${member.name} stays, and unsent notice emails are dropped.`)) { act((s, t) => cancelNotice(s, member.id, n.id, t)); toast.show("Notice taken back."); } }}>Take the notice back</button>
      </div>
    </div>
  );
}

function NoticeForm({ member }: { member: Person }) {
  const { state, act } = useStore();
  const toast = useToast();
  const today = dayString(new Date());
  const days = noticeDays(state);
  const [by, setBy] = useState<EndNotice["by"]>("company");
  const [reason, setReason] = useState("");
  const [givenOn, setGivenOn] = useState(today);
  const [moveOutOn, setMoveOutOn] = useState("");
  const [error, setError] = useState("");
  const earliest = earliestMoveOut(state, givenOn);
  const out = moveOutOn || earliest;
  const input = { personId: member.id, by, reason, givenOn, moveOutOn: out };

  if (!days) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-[13.5px]">First, how many days of written notice does your Member Agreement give? CoBunk uses it for every notice.</p>
        <NoticeDaysSetting />
      </div>
    );
  }

  const save = () => {
    const problem = noticeProblem(state, input);
    if (problem) { setError(problem); return; }
    act((s, now) => giveNotice(s, input, now).state);
    toast.show(by === "company" ? "Notice saved. The notice email and the caseworker's copy are in To send or on their way." : "Notice saved, with the countdown to move-out.");
  };

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-1 text-[13.5px] font-bold">Who gave notice</legend>
        <label className="check"><input type="radio" name={`by-${member.id}`} checked={by === "member"} onChange={() => setBy("member")} /><span>{member.name.split(" ")[0]} did</span></label>
        <label className="check"><input type="radio" name={`by-${member.id}`} checked={by === "company"} onChange={() => setBy("company")} /><span>The company</span></label>
      </fieldset>
      <TextField label="Why, in one short line" value={reason} onChange={(v) => { setReason(v); setError(""); }} placeholder={by === "company" ? "ongoing late payments / multiple complaints / no longer a fit" : "moving closer to family"} />
      <div className="grid gap-3 md:grid-cols-2">
        <TextField label="Notice given on" type="date" value={givenOn} onChange={(v) => { setGivenOn(v); setMoveOutOn(""); setError(""); }} />
        <TextField label={`Move-out date (${days} days or more)`} type="date" value={out} onChange={(v) => { setMoveOutOn(v); setError(""); }} />
      </div>
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn pri sm" onClick={save}>Save the notice</button>
        <span className="faint text-[12.5px]">{days} days&apos; notice, from your Member Agreement. <button className="underline" onClick={() => act((s) => updateSettings(s, (x) => ({ ...x, notice: {} })))}>Change</button></span>
      </div>
    </div>
  );
}

export function EndMembership({ p }: { p: Person }) {
  const { state } = useStore();
  const stay = stayOf(state, p.id);
  const n = openNotice(p);
  const past = (p.notices ?? []).filter((x) => x.movedOutAt || x.cancelledAt);
  const [open, setOpen] = useState(false);
  if (!stay && !n && !past.length) return null;

  return (
    <section className="card flex flex-col gap-3" aria-label="Ending the membership">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Ending the membership</h3>
        {!n && stay ? <button className="btn sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Close" : "Record notice"}</button> : null}
      </div>
      {n ? <NoticeStatus member={p} n={n} /> : open && stay ? <NoticeForm member={p} /> : stay ? <p className="faint text-[13px]">When {p.name.split(" ")[0]} or the company gives written notice, record it here: CoBunk counts down to the move-out date and starts the move-out on the day.</p> : null}
      {past.length ? (
        <ul className="faint flex flex-col gap-1 text-[12.5px]">
          {past.map((x) => <li key={x.id}>{x.cancelledAt ? "Notice taken back" : "Moved out"} · notice {fmtDate(x.givenOn)} from {x.by === "member" ? "them" : "the company"}: {x.reason}</li>)}
        </ul>
      ) : null}
    </section>
  );
}
