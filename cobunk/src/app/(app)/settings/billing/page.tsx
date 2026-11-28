"use client";

import { useEffect, useState } from "react";
import { useBilling } from "@/lib/billing";
import { PLANS, planFor, planProblem, type Plan } from "../../../../../functions/src/plans";

/** "December 11, 2026" from a full date and time. */
const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "");
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

export default function BillingPage() {
  const { billing, mode, owner, beds, subscribe, switchPlan, manage, endTest, refresh, sampleTrial } = useBilling();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  // Back from Stripe Checkout (?billing=done|cancelled), or a test plan turned on (?billing=test).
  useEffect(() => {
    const back = new URLSearchParams(window.location.search).get("billing");
    if (!back) return;
    window.history.replaceState(null, "", window.location.pathname);
    const say = (text: string, bad?: boolean) => setNote({ text, bad });
    if (back === "cancelled") say("You left Stripe before finishing, so no plan was chosen and nothing was charged.");
    else if (back === "test") say("Test plan on. There's no Stripe key yet, so no card was charged.");
    else refresh().then(() => say("You're subscribed. Thank you! Stripe emails each receipt.")).catch((e) => say((e as Error).message, true));
  }, [refresh]);

  const run = async (key: string, fn: () => Promise<void>, done?: string) => {
    setBusy(key);
    setNote(null);
    try {
      await fn();
      if (done) setNote({ text: done });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(null);
    }
  };

  if (!billing) return <div className="card muted">Checking your plan…</div>;
  const sub = billing.sub;
  const subscribed = billing.kind === "subscribed" || billing.kind === "past_due";
  const fits = planFor(beds);

  const head = {
    trial: {
      t: billing.daysLeft === 1 ? "Free trial: last day" : `Free trial: ${days(billing.daysLeft ?? 0)} left`,
      d: `Everything is on until ${fmtDate(billing.trialEnds ?? undefined)}, with no card. Choose a plan any time: you won't be charged until the trial ends.`,
    },
    subscribed: {
      t: `You're on ${billing.plan?.name}: $${billing.plan?.price} a month`,
      d: sub?.test ? (mode === "local" ? "Sample plan: nothing is charged." : "Test plan: there's no Stripe key yet, so nothing is charged.")
        : sub?.cancelAtPeriodEnd ? `Your plan ends on ${fmtDate(sub.periodEnd)}. Changes stop then unless you renew in Stripe.`
        : sub?.status === "trialing" ? `Your first charge is on ${fmtDate(sub.periodEnd)}, when the free trial ends.`
        : sub?.periodEnd ? `Next charge on ${fmtDate(sub.periodEnd)}. Stripe emails each receipt.` : "Stripe emails each receipt.",
    },
    past_due: {
      t: "Stripe couldn't take the last payment",
      d: `You're still on ${billing.plan?.name}. Stripe will try the card again: update it in Stripe so nothing stops.`,
    },
    ended: {
      t: "Your free trial has ended",
      d: "Everything is still here to read, and members can still pay rent and send repair requests. Choose a plan to make changes again.",
    },
    legacy: {
      t: "No plan needed",
      d: "This company was set up before CoBunk had plans, so nothing is limited. You can still choose one.",
    },
  }[billing.kind];

  const action = (p: Plan) => {
    const problem = planProblem(p, beds);
    const current = subscribed && billing.plan?.key === p.key;
    if (current) return <span className="chip g self-start">Your plan</span>;
    if (!owner) return null;
    if (problem) return <p className="faint text-[12.5px]">{problem}</p>;
    if (subscribed) {
      return (
        <button className="btn self-start" disabled={!!busy} onClick={() => run(p.key, () => switchPlan(p.key), `Switched to ${p.name}. Stripe charges or credits the difference on your next bill.`)}>
          {busy === p.key ? "Switching…" : `Switch to ${p.name}`}
        </button>
      );
    }
    return (
      <button className={`btn self-start ${p.key === fits.key ? "pri" : ""}`} disabled={!!busy} onClick={() => run(p.key, () => subscribe(p.key), mode === "local" ? `${p.name} is on in sample mode. Nothing was charged.` : undefined)}>
        {busy === p.key ? "Opening Stripe…" : `Choose ${p.name}`}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <section className={`card flex flex-col gap-2 !border-0 ${billing.kind === "ended" || billing.kind === "past_due" ? "bg-[#fdf1ef]" : "dusk"}`}>
        <h2 className={`text-[22px] ${billing.kind === "ended" || billing.kind === "past_due" ? "text-[#8a2a1f]" : "text-white"}`}>{head.t}</h2>
        <p className={`max-w-[70ch] text-[14.5px] ${billing.kind === "ended" || billing.kind === "past_due" ? "text-[#8a2a1f]" : "text-[#bcd2cf]"}`}>{head.d}</p>
      </section>

      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[14px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0f6b4f]"}`}>{note.text}</p> : null}

      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => (
          <section key={p.key} className={`card flex flex-col gap-2 ${p.key === (billing.plan?.key ?? fits.key) ? "!border-[var(--acc)]" : ""}`}>
            <div className="flex items-center justify-between gap-2">
              <h3>{p.name}</h3>
              {!subscribed && p.key === fits.key ? <span className="chip y">Fits your {beds} beds</span> : null}
            </div>
            <p><span className="h text-[30px]">${p.price}</span> <span className="muted">a month</span></p>
            <p className="text-[14px] font-semibold">{p.blurb}</p>
            {action(p)}
          </section>
        ))}
      </div>

      <section className="card flex flex-col gap-2">
        <h3>Billing</h3>
        <p className="muted text-[13.5px]">Prices are in US dollars. Stripe keeps your card: CoBunk never sees it. Every plan has every part of CoBunk; plans differ by how many beds are in the houses you run or are launching (you have {beds}). Houses still a lead or in a deal don&apos;t count.</p>
        {!owner ? <p className="faint text-[13px]">Only an owner can choose or change the plan.</p>
          : sub?.test && subscribed ? (
            <button className="btn self-start" disabled={!!busy} onClick={() => run("end", endTest, "Test plan ended.")}>{busy === "end" ? "Ending…" : "End test plan"}</button>
          ) : sub?.customerId ? (
            <button className="btn self-start" disabled={!!busy} onClick={() => run("manage", manage)}>{busy === "manage" ? "Opening Stripe…" : "Card, invoices and cancelling, in Stripe"}</button>
          ) : null}
      </section>

      {mode === "local" ? (
        <section className="card flex flex-col gap-2">
          <h3>Sample company</h3>
          <p className="muted text-[13.5px]">Try what happens when the trial ends. Nothing here is charged.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => sampleTrial(true)}>Pretend the trial has ended</button>
            <button className="btn ghost" onClick={() => sampleTrial(false)}>Start the trial again</button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
