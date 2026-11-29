"use client";

// Hold payments and deposits for one placement: make a pay link, send it to the applicant or their
// caseworker, and see when it's paid. Paid links tick the hold or deposit on their own.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { newToken } from "@/lib/signing";
import { addDays } from "@/lib/ops";
import { MEMBER_METHODS, METHOD_LABEL } from "@/lib/money";
import { useStripeAccount } from "@/lib/stripe";
import { cancelPayLink, markPaidByHand, savePayLink, useOrgPayLinks } from "@/lib/pay-link-store";
import { PAY_KIND_LABEL, STATUS_LABEL, newPayLink, payLinkMessage, payLinkProblem, payLinkStatus, payLinkUrl, type PayKind, type PayLink } from "@/lib/pay-links";
import { EmailButton } from "@/components/Email";
import { NumberField, TextField } from "@/components/ui";
import type { PlacementCtx } from "@/lib/placement-steps";
import type { PayMethod } from "@/lib/types";

const TONE: Record<ReturnType<typeof payLinkStatus>, string> = { paid: "g", open: "", late: "r", cancelled: "" };
const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

export function PayLinks({ c, onSaid }: { c: PlacementCtx; onSaid: (m: string) => void }) {
  const { state } = useStore();
  const stripe = useStripeAccount();
  const links = useOrgPayLinks(state.org.id).filter((l) => l.placementId === c.p.id && !l.cancelledAt);
  const [making, setMaking] = useState(false);
  const today = new Date().toLocaleDateString("en-CA");
  const card = !!stripe.account?.ready;

  if (!c.house) return <p className="faint text-[13px]">Choose a bed in screening first, then you can ask for the hold payment or deposit here.</p>;

  return (
    <section className="flex flex-col gap-3 rounded-[16px] border border-[var(--line)] p-4" aria-label="Hold payment and deposit">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-[16px]">Hold payment &amp; deposit</h3>
        {!making ? <button className="btn sm pri" onClick={() => setMaking(true)}>Ask for a payment</button> : null}
      </div>
      <p className="faint text-[12.5px]">
        {card
          ? `Send a link: ${c.person.name.split(" ")[0]} or their caseworker pays by card, no account needed, straight into your Stripe. It ticks here by itself once it's paid.`
          : <>Card payments need Stripe: connect it in <Link className="underline" href="/settings/integrations">Integrations</Link>. Until then, send the link for the details and mark it paid when the money comes in another way.</>}
      </p>
      {making ? <NewLink c={c} onDone={(m) => { setMaking(false); if (m) onSaid(m); }} /> : null}
      {links.length ? (
        <ul className="flex flex-col gap-2">
          {links.map((l) => <LinkRow key={l.token} l={l} c={c} today={today} onSaid={onSaid} />)}
        </ul>
      ) : !making ? <p className="faint text-[13px]">No payment asked for yet.</p> : null}
    </section>
  );
}

function NewLink({ c, onDone }: { c: PlacementCtx; onDone: (m?: string) => void }) {
  const { state } = useStore();
  const [kind, setKind] = useState<PayKind>(c.p.checks.hold ? "deposit" : "hold");
  const [amount, setAmount] = useState(state.settings.deposit);
  // Deposits are due about 5 days before members arrive (Chapter 5.1 of the playbook timeline).
  const moveIn = c.p.fields.moveIn;
  const [dueOn, setDueOn] = useState(kind === "deposit" && moveIn ? addDays(moveIn, -5) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = payLinkProblem({ amount, dueOn: dueOn || undefined });

  const save = async () => {
    const l = newPayLink(state, { kind, placementId: c.p.id, amount, dueOn: dueOn || undefined }, newToken(), new Date().toISOString());
    if (!l) return setError("Choose a bed in screening first.");
    setBusy(true); setError(null);
    try {
      await savePayLink(l);
      onDone(`${PAY_KIND_LABEL[kind]} link made. Copy it or email it below.`);
    } catch (e) {
      setError((e as Error).message || "That didn't save. Try again.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-[14px] bg-[#f4f8f6] p-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What for">
        {(Object.keys(PAY_KIND_LABEL) as PayKind[]).map((k) => (
          <button key={k} role="radio" aria-checked={kind === k} className={`btn sm ${kind === k ? "pri" : ""}`} onClick={() => { setKind(k); if (k === "deposit" && moveIn && !dueOn) setDueOn(addDays(moveIn, -5)); }}>{PAY_KIND_LABEL[k]}</button>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <NumberField label="Amount" prefix="$" value={amount} onChange={setAmount} hint={kind === "hold" ? "What you take to hold the room: the deposit or the first week's dues." : "Held apart in the deposit account."} />
        <TextField label="Due" type="date" value={dueOn} onChange={setDueOn} hint={kind === "deposit" && moveIn ? `They move in ${shortDay(moveIn)}.` : undefined} />
      </div>
      {error ?? problem ? <p role="alert" className="text-[12.5px] font-semibold text-[#9a5b00]">{error ?? problem}</p> : null}
      <div className="flex gap-2">
        <button className="btn sm pri" disabled={busy || !!problem} onClick={save}>{busy ? "Making it…" : "Make the link"}</button>
        <button className="btn sm ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </div>
  );
}

function LinkRow({ l, c, today, onSaid }: { l: PayLink; c: PlacementCtx; today: string; onSaid: (m: string) => void }) {
  const [method, setMethod] = useState<PayMethod>("cash");
  const [marking, setMarking] = useState(false);
  const status = payLinkStatus(l, today);
  const url = payLinkUrl(typeof window === "undefined" ? "" : window.location.origin, l.token);
  const to = [c.person, c.caseworker].filter((x): x is NonNullable<typeof x> => !!x);
  const run = (p: Promise<unknown>, done: string) => p.then(() => onSaid(done)).catch((e: Error) => onSaid(e.message || "That didn't save. Try again."));

  return (
    <li className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] bg-white p-3 text-[13.5px]">
      <div className="flex flex-wrap items-center gap-2">
        <b>{PAY_KIND_LABEL[l.kind]} · ${l.amount.toLocaleString("en-US")}</b>
        <span className={`chip ${TONE[status]}`}>{STATUS_LABEL[status]}</span>
        <span className="faint">
          {status === "paid"
            ? `${l.paidAt ? shortDay(l.paidAt.slice(0, 10)) : ""}${l.paidBy === "online" ? (l.test ? " · online, test" : " · online") : l.method ? ` · ${METHOD_LABEL[l.method]}` : ""}`
            : l.dueOn ? `Due ${shortDay(l.dueOn)}` : ""}
        </span>
      </div>
      {status !== "paid" ? (
        <div className="flex flex-wrap gap-2">
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(url); onSaid("Link copied. Paste it in a text or email."); }}>Copy link</button>
          {to.map((p) => (
            <EmailButton key={p.id} small person={p} label={`Email ${p.name.split(" ")[0]}`} {...(() => { const m = payLinkMessage(l, url, { name: p.name, isPayer: p.id === c.person.id }); return { subject: m.subject, text: m.body }; })()} about={{ placementId: c.p.id, houseId: l.houseId }} onSent={onSaid} />
          ))}
          <a className="btn sm ghost" href={url} target="_blank" rel="noreferrer">Open the pay page</a>
          {!marking ? <button className="btn sm ghost" onClick={() => setMarking(true)}>Paid another way</button> : null}
          <button className="btn sm ghost danger" onClick={() => { if (confirm("Take this link back? Anyone who has it won't be able to pay it.")) run(cancelPayLink(l.token), "Link taken back."); }}>Take back</button>
        </div>
      ) : null}
      {marking && status !== "paid" ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="field">How they paid
            <select className="select" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
              {[...MEMBER_METHODS, "agency" as const].map((k) => <option key={k} value={k}>{METHOD_LABEL[k]}</option>)}
            </select>
          </label>
          <button className="btn sm pri" onClick={() => { setMarking(false); run(markPaidByHand(l.token, method), `${PAY_KIND_LABEL[l.kind]} marked paid by ${METHOD_LABEL[method]}.`); }}>Mark paid</button>
          <button className="btn sm ghost" onClick={() => setMarking(false)}>Cancel</button>
        </div>
      ) : null}
    </li>
  );
}
