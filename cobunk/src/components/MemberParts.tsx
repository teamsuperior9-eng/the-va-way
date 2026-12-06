"use client";

// Pieces several member app screens share: rent, paying online, repair requests, documents to
// sign, and the house manager.

import Link from "next/link";
import { useState } from "react";
import { useMember } from "@/lib/member";
import { brandName } from "@/lib/member-pay";
import { memberRent, planText, type MemberDue, type PortalRepair } from "@/lib/portal";
import { rentRing } from "@/lib/member-home";
import { isNativeApp, openExternal } from "@/lib/native-app";
import { rentLinkUrl } from "@/lib/rent-link";
import type { RentStatus } from "@/lib/money";
import { fmtDate, money } from "./ui";
import { StoredImage } from "./Files";
import { SignDocument } from "./SignDocument";
import { DateTile, MIcon, Pill, Ring } from "./member/kit";

export const DUE_STATUS: Record<RentStatus, { label: string; tone: string }> = {
  paid: { label: "Paid", tone: "g" },
  part: { label: "Part paid", tone: "y" },
  late: { label: "Late", tone: "r" },
  due: { label: "Due", tone: "y" },
  upcoming: { label: "Coming up", tone: "" },
};

const long = { weekday: "short", month: "short", day: "numeric" } as const;

export function DueRow({ d, i = 0 }: { d: MemberDue; i?: number }) {
  const s = DUE_STATUS[d.status];
  return (
    <li className="mp-slide flex items-center gap-3 px-4 py-3" style={{ ["--i" as string]: i }}>
      <DateTile day={d.due} tone={d.status === "late" ? "r" : d.status === "due" ? "y" : undefined} />
      <div className="min-w-0 flex-1">
        <b className="block text-[14.5px]">{fmtDate(d.due, long)}</b>
        {d.label ? <span className="block text-[12.5px] text-[var(--faint)]">{d.label}</span> : null}
        {d.paid > 0 && d.paid < d.amount ? <span className="block text-[12.5px] text-[var(--faint)]">{money(d.paid)} paid, {money(d.amount - d.paid)} left</span> : null}
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="mp-num text-[15px] font-extrabold">{money(d.amount)}</span>
        <span className={`chip ${s.tone}`}>{s.label}</span>
      </div>
    </li>
  );
}

const RING_COLOR = { late: "#e5484d", due: "#e9be3c", ok: "#119a6c", agency: "#119a6c", none: "#c3cfca" } as const;

/** What you owe now and what's next, around a ring that fills as rent day comes closer. */
export function RentCard({ more = true }: { more?: boolean }) {
  const { portal, today, pay } = useMember();
  const rent = memberRent(portal, today);
  if (!rent || !portal.account) {
    return (
      <section className="mp-card pad mp-rise flex flex-col gap-4" aria-label="Rent">
        <div className="flex items-center gap-4">
          <span className="mp-ico n h-12 w-12"><MIcon name="wallet" size={22} /></span>
          <div>
            <h3 className="text-[16px]">Rent</h3>
            <p className="text-[13.5px] text-[var(--muted)]">{portal.rentLink ? "Pay your rent here. Your payments show on this page once your house records them." : "Your rent plan isn't set up here yet. Ask your house manager."}</p>
          </div>
        </div>
        <RentLinkButton always />
      </section>
    );
  }
  const a = portal.account;
  const byAgency = a.payer === "agency";
  const ring = rentRing(portal, today);
  return (
    <section className={`mp-card pad mp-rise flex flex-col gap-4 ${rent.late.length ? "!border-[#f3b9b6]" : ""}`} aria-label="Rent" style={{ ["--i" as string]: 1 }}>
      <div className="flex items-center gap-4">
        <Ring value={ring.progress} size={86} stroke={8} color={RING_COLOR[ring.tone]} label={`${ring.big} ${ring.small}`}>
          <span className="mp-num mp-title text-[22px]">{ring.big}</span>
          <span className="mt-0.5 max-w-[62px] text-[9.5px] font-bold leading-tight text-[var(--muted)]">{ring.small}</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 text-[16px]">Rent</h3>
            {rent.late.length ? <Pill tone="r" live>Late</Pill> : rent.owedTotal ? <Pill tone="y" live>Due</Pill> : <Pill tone="g">Paid up</Pill>}
          </div>
          <p className="text-[12.5px] text-[var(--muted)]">{planText(a)}{pay.autopay && pay.card ? ` · autopay with ${brandName(pay.card.brand)} ${pay.card.last4}` : a.autopay ? " · autopay is on" : ""}</p>
          {rent.owedTotal > 0 ? (
            <div className="mp-num mp-title mt-1 text-[30px] leading-none">{money(rent.owedTotal)}</div>
          ) : rent.next ? (
            <div className="mt-1">
              <span className="mp-num mp-title text-[26px] leading-none">{money(rent.next.amount - rent.next.paid)}</span>
              <span className="ml-1.5 text-[13px] font-semibold text-[var(--muted)]">on {fmtDate(rent.next.due, long)}</span>
            </div>
          ) : <p className="mt-1 text-[14px] font-semibold">Nothing due.</p>}
        </div>
      </div>
      {rent.owedTotal > 0 ? (
        <p className={`rounded-[14px] px-3 py-2 text-[13.5px] ${rent.late.length ? "bg-[var(--red-l)] text-[#7a1717]" : "bg-[var(--gold-l)] text-[var(--gold-ink)]"}`}>
          {rent.late.length
            ? `Late since ${fmtDate(rent.late[0].due, long)}. Pay as soon as you can, or talk to your house manager.${portal.lateFee && !rent.rows.some((r) => r.charge) ? ` A ${money(portal.lateFee)} late fee can apply after ${portal.graceDays} days.` : ""}`
            : `Due ${fmtDate(rent.owed[0].due, long)}.${pay.autopay && pay.card && pay.lastCharge?.status !== "failed" ? " Autopay pays it with your card." : ""}`}
        </p>
      ) : null}
      {byAgency ? <p className="rounded-[14px] bg-[var(--mint)] px-3 py-2 text-[13.5px] text-[var(--acc-ink)]">Your agency pays your rent. You don&apos;t need to do anything unless your house manager asks.</p> : null}
      {!byAgency ? <PayButton /> : null}
      {!byAgency ? <RentLinkButton owed={rent.owedTotal} /> : null}
      {more ? <Link className="mp-link self-start" href="/my/rent">Rent and payments <MIcon name="right" size={15} /></Link> : null}
    </section>
  );
}

/** Pay rent online: what's owed now, or the next rent early. Shows only when the house takes rent online. */
export function PayButton({ light }: { light?: boolean }) {
  const { portal, today, online, payRent } = useMember();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const rent = memberRent(portal, today);
  if (!online.ready || !rent || portal.account?.payer !== "member") return null;
  const tone = (bad?: boolean) => (light ? (bad ? "text-[#ffd0cc]" : "text-[#bff3dc]") : bad ? "text-[#b42318]" : "text-[#0f6b4f]");
  if (!rent.pay.length) return note ? <p role="status" className={`text-[13.5px] font-semibold ${tone()}`}>{note.text}</p> : null;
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
      <button className={`mp-big mp-tap ${light ? "light" : ""}`} disabled={busy} onClick={pay}>
        <MIcon name="card" size={18} />
        {busy ? "Opening…" : early ? `Pay ${money(rent.payTotal)} early` : `Pay ${money(rent.payTotal)} now`}
      </button>
      <p className={`text-[12px] ${light ? "text-white/70" : "text-[var(--faint)]"}`}>
        {early ? `Your next rent, due ${fmtDate(rent.pay[0].due, long)}. ` : rent.pay.length > 1 ? `Covers ${rent.pay.length} payments. ` : ""}
        By card or bank, through Stripe. The money goes straight to {portal.orgName}.{online.test ? " Test mode: no money moves." : ""}{rent.pay.some((p) => p.charge) ? " Includes fees on your account." : ""}
      </p>
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${tone(note.bad)}`}>{note.text}</p> : null}
    </div>
  );
}

/**
 * Pay rent with the company's own pay link (Settings › Business setup › Link to pay), such as a
 * Stripe Payment Link where the member types the amount. Shows when the house has that link and
 * doesn't take rent through CoBunk's own online payments (PayButton), unless `always`. The link
 * carries the member's email and id when Stripe allows it (rent-link.ts), so the payment matches up.
 * Opens in a new tab on the website, and in the phone's browser sheet in the app.
 */
export function RentLinkButton({ owed = 0, always }: { owed?: number; always?: boolean }) {
  const { portal, online, account } = useMember();
  const url = rentLinkUrl(portal.rentLink, { email: account?.email, memberId: portal.personId });
  if (!url || (online.ready && !always)) return null;
  const open = (e: React.MouseEvent) => {
    if (!isNativeApp()) return; // a normal link: a new tab
    e.preventDefault();
    void openExternal(url);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <a className="mp-big mp-tap no-underline" href={url} target="_blank" rel="noopener noreferrer" onClick={open}>
        <MIcon name="card" size={18} />
        Pay rent
      </a>
      <p className="text-[12px] text-[var(--faint)]">
        Opens {portal.orgName}&apos;s secure payment page. Type in the amount you owe{owed > 0 ? ` (${money(owed)})` : ""}. The money goes straight to {portal.orgName}.
      </p>
    </div>
  );
}

const STAGES = ["Sent", "Scheduled", "Fixed"] as const;

/** One repair request, with a tracker: sent, scheduled, fixed. */
export function RepairItem({ r, i = 0 }: { r: PortalRepair; i?: number }) {
  const { mode } = useMember();
  const at = r.status === "done" ? 2 : r.status === "scheduled" ? 1 : 0;
  const sub = [`sent ${fmtDate(r.createdAt.slice(0, 10))}`, r.when ? `coming ${fmtDate(r.when, long)}` : "", r.doneOn ? `fixed ${fmtDate(r.doneOn)}` : ""];
  return (
    <li className="mp-slide flex flex-col gap-2.5 px-4 py-3.5" style={{ ["--i" as string]: i }}>
      <div className="flex items-start gap-3">
        <span className={`mp-ico ${at === 2 ? "g" : at === 1 ? "b" : "y"} h-10 w-10`}><MIcon name={at === 2 ? "checkCircle" : "wrench"} size={18} /></span>
        <div className="min-w-0 flex-1">
          <b className="block text-[14.5px]">{r.title}</b>
          <span className="text-[12.5px] text-[var(--faint)]">{r.where ? `${r.where} · ` : ""}{sub.filter(Boolean).join(" · ")}</span>
        </div>
      </div>
      <ol className="flex items-center gap-1.5" aria-label={`Status: ${STAGES[at]}`}>
        {STAGES.map((s, k) => (
          <li key={s} className="flex flex-1 flex-col gap-1">
            <span className="h-1.5 overflow-hidden rounded-full bg-[#e8eeeb]">
              {k <= at ? <span className={`mp-fill block h-full rounded-full ${at === 2 ? "bg-[var(--acc)]" : k === at ? "bg-[#4fd1a1]" : "bg-[var(--acc)]"}`} style={{ animationDelay: `${150 + k * 180}ms` }} /> : null}
            </span>
            <span className={`text-[11px] font-bold ${k <= at ? "text-[var(--acc-ink)]" : "text-[var(--faint)]"}`}>{s}</span>
          </li>
        ))}
      </ol>
      {r.note ? <p className="text-[13px] text-[var(--muted)]">{r.note}</p> : null}
      {r.photos?.length ? (
        <div className="flex flex-wrap gap-2">
          {r.photos.map((p, k) => <StoredImage key={p} mode={mode === "sample" ? "local" : "cloud"} path={p} alt={`Your photo ${k + 1}`} size={56} />)}
        </div>
      ) : null}
    </li>
  );
}

/** Documents the company sent for this member's signature. */
export function ToSign() {
  const { portal } = useMember();
  type Item = NonNullable<typeof portal.toSign>[number];
  const [open, setOpen] = useState<Item | null>(null);
  const waiting = portal.toSign ?? [];
  // The one you're reading stays open after you sign it, so you can see and print the signed copy.
  const docs = open && !waiting.some((d) => d.token === open.token) ? [open, ...waiting] : waiting;
  if (!docs.length) return null;
  return (
    <section className="mp-card mp-rise overflow-hidden !border-[#f0d878]" aria-label="Documents to sign">
      <div className="flex items-center gap-3 bg-[linear-gradient(90deg,#fff6cf,#fffbea)] px-4 py-3">
        <span className="mp-ico y h-10 w-10"><MIcon name="pen" size={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15.5px]">{waiting.length ? "Waiting for your signature" : "Signed. Thank you."}</h3>
          <p className="text-[12.5px] text-[var(--gold-ink)]">{waiting.length ? `${waiting.length} document${waiting.length === 1 ? "" : "s"} to read and sign` : "You can print your signed copy below."}</p>
        </div>
      </div>
      <ul className="flex flex-col divide-y divide-[var(--line)]">
        {docs.map((d) => (
          <li key={d.token} className="flex flex-col gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1"><b className="block text-[14.5px]">{d.title}</b><span className="block text-[12.5px] text-[var(--faint)]">Sent {fmtDate(d.sentOn)}</span></span>
              <button className={`btn sm mp-tap ${open?.token === d.token ? "" : "pri"}`} aria-expanded={open?.token === d.token} onClick={() => setOpen(open?.token === d.token ? null : d)}>{open?.token === d.token ? "Close" : "Read and sign"}</button>
            </div>
            {open?.token === d.token ? <SignDocument token={d.token} compact /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The house manager, with call and text buttons. */
export function ManagerCard() {
  const { portal } = useMember();
  const m = portal.manager;
  const tel = m?.phone?.replace(/[^\d+]/g, "");
  const initials = m?.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <section className="mp-card pad mp-rise flex flex-col gap-3" aria-label="Your house manager">
      <div className="flex items-center gap-3">
        <span className="relative flex h-12 w-12 flex-none items-center justify-center rounded-full bg-[linear-gradient(160deg,#14353b,#1d4a4c)] text-[15px] font-extrabold text-[var(--gold)]">
          {initials ?? <MIcon name="user" size={20} />}
          {m ? <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-[#4fd1a1]" aria-hidden="true" /> : null}
        </span>
        <div className="min-w-0 flex-1">
          <p className="mp-section">Your house manager</p>
          <p className="truncate text-[16px] font-extrabold">{m ? m.name : "Not named yet"}</p>
        </div>
      </div>
      {m ? (
        tel ? (
          <div className="grid grid-cols-3 gap-2">
            <a className="btn sm pri mp-tap" href={`tel:${tel}`}><MIcon name="phone" size={15} /> Call</a>
            <a className="btn sm mp-tap" href={`sms:${tel}`}><MIcon name="chat" size={15} /> Text</a>
            <Link className="btn sm mp-tap" href="/my/messages"><MIcon name="send" size={15} /> Message</Link>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-[13px] text-[var(--muted)]">No phone number on file yet.</p>
            <Link className="btn sm mp-tap" href="/my/messages"><MIcon name="send" size={15} /> Message</Link>
          </div>
        )
      ) : <p className="text-[13.5px] text-[var(--muted)]">{portal.orgName} hasn&apos;t named a house manager for your house yet. You can still send them a message.</p>}
    </section>
  );
}
