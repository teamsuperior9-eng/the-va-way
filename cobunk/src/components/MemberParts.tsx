"use client";

import Link from "next/link";
import { useState } from "react";
import { useMember } from "@/lib/member";
import { memberRent, planText, REPAIR_STATUS, type MemberDue, type PortalRepair } from "@/lib/portal";
import type { RentStatus } from "@/lib/money";
import { fmtDate, money } from "./ui";
import { Icon } from "./Icon";
import { StoredImage } from "./Files";

export const DUE_STATUS: Record<RentStatus, { label: string; tone: string }> = {
  paid: { label: "Paid", tone: "g" },
  part: { label: "Part paid", tone: "y" },
  late: { label: "Late", tone: "r" },
  due: { label: "Due", tone: "y" },
  upcoming: { label: "Coming up", tone: "" },
};

const long = { weekday: "short", month: "short", day: "numeric" } as const;

export function DueRow({ d }: { d: MemberDue }) {
  const s = DUE_STATUS[d.status];
  return (
    <li className="flex items-center gap-3 border-b border-[#f0f2f1] py-2.5 last:border-0">
      <div className="min-w-0 flex-1">
        <b className="block text-[14.5px]">{fmtDate(d.due, long)}</b>
        {d.label ? <span className="faint text-[12.5px]">{d.label}</span> : null}
        {d.paid > 0 && d.paid < d.amount ? <span className="faint block text-[12.5px]">{money(d.paid)} paid, {money(d.amount - d.paid)} left</span> : null}
      </div>
      <span className="text-[15px] font-bold">{money(d.amount)}</span>
      <span className={`chip ${s.tone}`}>{s.label}</span>
    </li>
  );
}

/** What you owe now and what's next. */
export function RentCard({ more = true }: { more?: boolean }) {
  const { portal, today } = useMember();
  const rent = memberRent(portal, today);
  if (!rent || !portal.account) {
    return (
      <section className="card flex flex-col gap-1">
        <h3 className="text-[16px]">Rent</h3>
        <p className="muted text-[14px]">Your rent plan isn&apos;t set up here yet. Ask your house manager.</p>
      </section>
    );
  }
  const a = portal.account;
  const byAgency = a.payer === "agency";
  return (
    <section className={`card flex flex-col gap-3 ${rent.late.length ? "border-l-4 border-l-[var(--red)]" : ""}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px]">Rent</h3>
          <p className="muted text-[13px]">{planText(a)}{a.autopay ? " · autopay is on" : ""}</p>
        </div>
        {rent.late.length ? <span className="chip r">Late</span> : rent.owedTotal ? <span className="chip y">Due</span> : <span className="chip g">Paid up</span>}
      </div>
      {byAgency ? <p className="text-[14px]">Your agency pays your rent. You don&apos;t need to do anything unless your house manager asks.</p> : null}
      {rent.owedTotal > 0 ? (
        <div>
          <div className="h text-[34px] leading-none">{money(rent.owedTotal)}</div>
          <p className="mt-1 text-[14px]">
            {rent.late.length
              ? `Late since ${fmtDate(rent.late[0].due, long)}. Pay as soon as you can, or talk to your house manager.${portal.lateFee ? ` A ${money(portal.lateFee)} late fee can apply after ${portal.graceDays} days.` : ""}`
              : `Due ${fmtDate(rent.owed[0].due, long)}.`}
          </p>
        </div>
      ) : rent.next ? (
        <div>
          <p className="muted text-[13px]">Next payment</p>
          <div className="h text-[28px] leading-tight">{money(rent.next.amount - rent.next.paid)} <span className="text-[16px] text-[var(--muted)]">on {fmtDate(rent.next.due, long)}</span></div>
        </div>
      ) : (
        <p className="text-[14px]">Nothing due.</p>
      )}
      {!byAgency ? <PayButton /> : null}
      {more ? <Link className="btn sm self-start" href="/my/rent">Rent & payments</Link> : null}
    </section>
  );
}

/** Pay rent online: what's owed now, or the next rent early. Shows only when the house takes rent online. */
export function PayButton() {
  const { portal, today, online, payRent } = useMember();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const rent = memberRent(portal, today);
  if (!online.ready || !rent || portal.account?.payer !== "member") return null;
  if (!rent.pay.length) return note ? <p role="status" className="text-[13.5px] font-semibold text-[#0f6b4f]">{note.text}</p> : null;
  const early = !rent.owed.length;
  const pay = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await payRent();
      if (r.leaving) return; // off to Stripe Checkout
      setNote({ text: r.test ? `Paid ${money(r.amount)}. This was a test, so no money moved.` : `Paid ${money(r.amount)}. Thank you!` });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <button className="btn pri" disabled={busy} onClick={pay}>
        {busy ? "Opening…" : early ? `Pay ${money(rent.payTotal)} early` : `Pay ${money(rent.payTotal)} now`}
      </button>
      <p className="faint text-[12.5px]">
        {early ? `Your next rent, due ${fmtDate(rent.pay[0].due, long)}. ` : rent.pay.length > 1 ? `Covers ${rent.pay.length} payments. ` : ""}
        By card or bank, through Stripe. The money goes straight to {portal.orgName}.{online.test ? " Test mode: no money moves." : ""}{rent.late.length && portal.lateFee ? " Late fees aren't included; your house manager will tell you about any." : ""}
      </p>
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0f6b4f]"}`}>{note.text}</p> : null}
    </div>
  );
}

export function RepairItem({ r }: { r: PortalRepair }) {
  const { mode } = useMember();
  const s = REPAIR_STATUS[r.status];
  return (
    <li className="flex flex-col gap-1 border-b border-[#f0f2f1] py-3 last:border-0">
      <div className="flex items-start gap-2">
        <b className="min-w-0 flex-1 text-[14.5px]">{r.title}</b>
        <span className={`chip ${s.tone}`}>{r.status === "scheduled" && r.when ? `Coming ${fmtDate(r.when, long)}` : r.status === "done" && r.doneOn ? `Fixed ${fmtDate(r.doneOn)}` : s.label}</span>
      </div>
      <span className="faint text-[12.5px]">{r.where ? `${r.where} · ` : ""}sent {fmtDate(r.createdAt.slice(0, 10))}</span>
      {r.note ? <p className="muted text-[13px]">{r.note}</p> : null}
      {r.photos?.length ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {r.photos.map((p, i) => <StoredImage key={p} mode={mode === "cloud" ? "cloud" : "local"} path={p} alt={`Your photo ${i + 1}`} size={56} />)}
        </div>
      ) : null}
    </li>
  );
}

export function ManagerCard() {
  const { portal } = useMember();
  const m = portal.manager;
  const tel = m?.phone?.replace(/[^\d+]/g, "");
  return (
    <section className="card flex flex-col gap-2">
      <h3 className="text-[16px]">Your house manager</h3>
      {m ? (
        <>
          <p className="text-[15px] font-bold">{m.name}</p>
          {tel ? (
            <div className="flex flex-wrap gap-2">
              <a className="btn sm pri" href={`tel:${tel}`}><Icon name="phone" size={16} /> Call {m.phone}</a>
              <a className="btn sm" href={`sms:${tel}`}>Text</a>
            </div>
          ) : <p className="muted text-[13.5px]">No phone number on file yet.</p>}
        </>
      ) : <p className="muted text-[14px]">{portal.orgName} hasn&apos;t named a house manager for your house yet.</p>}
    </section>
  );
}
