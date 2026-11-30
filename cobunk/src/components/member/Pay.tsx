"use client";

// Paying from the member app: pay links (hold payment, deposit), the saved card and autopay.

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useMember } from "@/lib/member";
import { memberRent } from "@/lib/portal";
import { PAY_KIND_LABEL } from "@/lib/pay-links";
import { brandName, cardEnding, expiry } from "@/lib/member-pay";
import { linkState } from "@/lib/member-home";
import { MIcon, SectionTitle } from "./kit";
import { payLinkHref } from "@/lib/native-app";
import { fmtDate, money } from "@/components/ui";

const long = { weekday: "short", month: "long", day: "numeric" } as const;

/** Hold payments and deposits the team asked for: pay open ones here, see paid ones as receipts. */
export function PayLinks({ id, openOnly }: { id?: string; openOnly?: boolean }) {
  const { portal, today } = useMember();
  const links = (portal.payLinks ?? []).filter((l) => !openOnly || !l.paidAt);
  if (!links.length) return null;
  const open = links.filter((l) => !l.paidAt);
  return (
    <section className="flex scroll-mt-24 flex-col gap-2.5" id={id} aria-label="Payments to make">
      <SectionTitle>{open.length ? "Payments to make" : "Paid"}</SectionTitle>
      <ul className="mp-card mp-rise flex flex-col divide-y divide-[var(--line)] overflow-hidden">
        {links.map((l, i) => {
          const st = linkState(l, today);
          return (
            <li key={l.token} className="mp-slide flex items-center gap-3 px-4 py-3" style={{ ["--i" as string]: i }}>
              <span className={`mp-ico ${st === "paid" ? "g" : st === "late" ? "r" : "y"} h-10 w-10`}><MIcon name={st === "paid" ? "checkCircle" : l.kind === "deposit" ? "shield" : "key"} size={18} /></span>
              <div className="min-w-0 flex-1">
                <b className="block text-[14.5px]">{PAY_KIND_LABEL[l.kind]}</b>
                <span className="text-[12.5px] text-[var(--faint)]">
                  {st === "paid" ? `Paid ${fmtDate(l.paidAt!.slice(0, 10), { month: "short", day: "numeric" })}` : l.dueOn ? `${st === "late" ? "Was due" : "Due"} ${fmtDate(l.dueOn, { month: "short", day: "numeric" })}` : "Pay when you can"}
                </span>
              </div>
              <span className={`mp-num text-[15px] font-extrabold ${st === "paid" ? "text-[var(--acc-ink)]" : ""}`}>{money(l.amount)}</span>
              {st !== "paid" ? (
                <Link href={payLinkHref(l.token)} className="mp-paybtn mp-tap no-underline">Pay</Link>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Back from saving a card with Stripe: ?card=<session>, ?card=test or ?card=cancelled. */
// Read with useSearchParams so it also shows when the phone app comes back to an open Rent page.
export function useCardNote() {
  const card = useSearchParams().get("card");
  if (!card) return null;
  if (card === "cancelled") return { text: "No card was saved.", tone: "" };
  if (card === "test") return { text: "Card saved. It's a test card, so no money will move.", tone: "g" };
  return { text: "Thanks! Your card is being saved. It shows here in a moment.", tone: "g" };
}

/** A drawing of the saved card. */
function CardArt({ brand, last4, exp, test }: { brand: string; last4: string; exp: string; test?: boolean }) {
  return (
    <div className="mp-cardart mp-pop" aria-hidden="true">
      <div className="glow-a mp-drift-a" />
      <div className="glow-b mp-drift-b" />
      <div className="shine" />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-start justify-between">
          <span className="mp-chip" />
          <span className="text-[15px] font-extrabold italic tracking-wide">{brandName(brand)}</span>
        </div>
        <div>
          <p className="mp-num mp-cardnum">•••• {last4}</p>
          <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-white/70">
            <span>Expires {exp}</span>
            {test ? <span className="rounded-full bg-white/15 px-2 py-0.5">Test card</span> : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function Switch({ on, onChange, busy, label }: { on: boolean; onChange: (v: boolean) => void; busy?: boolean; label: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy}
      onClick={() => onChange(!on)}
      className="mp-switch mp-tap"
    />
  );
}

/** The member's saved card and autopay. Shows when the house takes cards online and the member pays their own rent. */
export function CardOnFile() {
  const { portal, today, online, pay, saveCard, setAutopay, removeCard } = useMember();
  const [busy, setBusy] = useState(false);
  const [withAutopay, setWithAutopay] = useState(true);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const a = portal.account;
  if (!online.ready || !a || a.payer === "agency") return null;
  const rent = memberRent(portal, today);
  const next = rent?.next;
  const owedNow = rent?.owedTotal ?? 0;
  const c = pay.card;
  const ending = c ? cardEnding(c, today) : null;

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setNote(null);
    try {
      const r = (await fn()) as { leaving?: boolean; test?: boolean } | undefined;
      if (r?.leaving) return;
      if (done) setNote({ text: done });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mp-card pad mp-rise flex flex-col gap-4 scroll-mt-24" id="card" aria-label="Your card and autopay">
      <div className="flex items-center gap-3">
        <span className="mp-ico g h-10 w-10"><MIcon name="card" size={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px]">Your card and autopay</h3>
          <p className="text-[12.5px] text-[var(--faint)]">Kept safe by Stripe. {portal.orgName} never sees the full number.</p>
        </div>
      </div>

      {c ? (
        <>
          <div className="flex justify-center"><CardArt brand={c.brand} last4={c.last4} exp={expiry(c)} test={c.test} /></div>
          {ending ? (
            <p className="rounded-[14px] bg-[var(--gold-l)] px-3 py-2 text-[13.5px] text-[var(--gold-ink)]">
              {ending === "expired" ? "This card has expired, so autopay can't use it. Save a new card." : "This card expires this month. Save a new one so autopay keeps working."}
            </p>
          ) : null}
          <div className="flex items-center gap-3 rounded-[16px] bg-[#f6faf8] px-4 py-3">
            <div className="min-w-0 flex-1">
              <b className="block text-[14.5px]">Autopay</b>
              <span className="block text-[12.5px] text-[var(--muted)]">
                {pay.autopay
                  ? owedNow ? `The ${money(owedNow)} due now is paid by tomorrow morning.` : next ? `Next: ${money(next.amount - next.paid)} on ${fmtDate(next.due, long)}.` : "Rent is paid on its due day."
                  : owedNow ? `Pay rent on its due day. Turning it on pays the ${money(owedNow)} due now too.` : "Pay rent automatically on the day it's due."}
              </span>
            </div>
            <Switch on={pay.autopay} busy={busy} label="Autopay" onChange={(v) => run(() => setAutopay(v), v ? "Autopay is on. Your rent is paid on its due day." : "Autopay is off. Pay each rent yourself.")} />
          </div>
          {pay.lastCharge ? <LastCharge /> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn mp-tap" disabled={busy} onClick={() => run(() => saveCard(false), "New card saved.")}><MIcon name="card" size={16} /> Use a different card</button>
            {confirmRemove ? (
              <span className="mp-pop flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-semibold">Remove it?{pay.autopay ? " Autopay turns off." : ""}</span>
                <button type="button" className="btn sm mp-tap" disabled={busy} onClick={() => { setConfirmRemove(false); void run(removeCard, "Card removed."); }}>Remove</button>
                <button type="button" className="btn sm ghost mp-tap" onClick={() => setConfirmRemove(false)}>Keep</button>
              </span>
            ) : (
              <button type="button" className="btn ghost mp-tap" disabled={busy} onClick={() => setConfirmRemove(true)}>Remove card</button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="mp-cardpitch flex items-center gap-4 p-4">
            <div className="mp-minicards" aria-hidden="true"><span className="back" /><span className="front" /></div>
            <div className="min-w-0">
              <b className="block text-[15px]">Save a card, skip the reminders</b>
              <span className="block text-[13px] text-[var(--muted)]">Pay in one tap, or let autopay pay your rent on its due day.</span>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-[14px] px-1 text-[14px]">
            <input type="checkbox" className="mp-check" checked={withAutopay} onChange={(e) => setWithAutopay(e.target.checked)} />
            <span><b>Turn on autopay</b><span className="block text-[12.5px] text-[var(--muted)]">{a.amount ? `${money(a.amount)} ` : "Your rent "}is charged on each due day, and any fee on your account on its due day.{owedNow ? ` The ${money(owedNow)} due now is paid too.` : ""} Turn it off anytime.</span></span>
          </label>
          <button type="button" className="mp-big mp-tap" disabled={busy} onClick={() => run(() => saveCard(withAutopay), withAutopay ? "Card saved and autopay is on." : "Card saved.")}>
            <MIcon name="lock" size={18} /> {busy ? "Opening…" : "Save a card"}
          </button>
        </>
      )}
      {online.test ? <p className="text-[12px] text-[var(--faint)]">Test mode: cards are pretend and no money moves.</p> : null}
      {note ? <p role={note.bad ? "alert" : "status"} className={`mp-pop text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0f6b4f]"}`}>{note.text}</p> : null}
    </section>
  );
}

/** How the last autopay charge went. */
function LastCharge() {
  const { pay } = useMember();
  const l = pay.lastCharge;
  if (!l) return null;
  const on = fmtDate(l.at.slice(0, 10), { month: "short", day: "numeric" });
  if (l.status === "failed") {
    return (
      <p role="alert" className="flex items-start gap-2 rounded-[14px] bg-[var(--red-l)] px-3 py-2 text-[13.5px] text-[#7a1717]">
        <MIcon name="alert" size={17} /> <span><b>Autopay didn&apos;t go through on {on}.</b> {l.note}</span>
      </p>
    );
  }
  if (l.status === "processing") return <p className="flex items-center gap-2 text-[13px] text-[var(--muted)]"><MIcon name="clock" size={15} /> Autopay is paying {money(l.amount)} now.</p>;
  return <p className="flex items-center gap-2 text-[13px] text-[var(--acc-ink)]"><MIcon name="checkCircle" size={15} /> Autopay paid {money(l.amount)} on {on}.</p>;
}
