"use client";

// Campaigns are plans now (Automations & AI › Plans, started by "You add contacts"). This page moves any
// campaigns not moved yet, keeping everyone's place, and otherwise sends you to Plans.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { AUDIENCE_LABEL } from "@/lib/grow";
import { campaignsToMove, moveCampaignsToPlans } from "@/lib/campaign-plans";
import type { Campaign, CampaignStep } from "@/lib/types";
import { useToast } from "@/components/ui";

const KIND: Record<CampaignStep["kind"], { icon: string; label: string }> = { email: { icon: "✉", label: "email" }, text: { icon: "💬", label: "text" }, task: { icon: "☎", label: "Call" } };

export default function CampaignsPage() {
  const { state, act } = useStore();
  const router = useRouter();
  const toast = useToast();
  const todo = campaignsToMove(state);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!todo.length && !busy) router.replace("/automations?s=plans");
  }, [todo.length, busy, router]);

  if (!todo.length) return <p className="muted text-[14px]">Campaigns are plans now. Opening Plans…</p>;

  const contacts = state.enrollments.filter((e) => e.status === "active" && todo.some((c) => c.id === e.campaignId)).length;
  const move = () => {
    setBusy(true);
    let r = { moved: 0, contacts: 0 };
    act((s, now) => { const out = moveCampaignsToPlans(s, now); r = out; return out.state; });
    toast.show(`Moved ${r.moved} ${r.moved === 1 ? "campaign" : "campaigns"} to Plans. ${r.contacts} ${r.contacts === 1 ? "contact keeps" : "contacts keep"} their place.`);
    router.replace("/automations?s=plans");
  };

  return (
    <div className="flex max-w-[980px] flex-col gap-5">
      <section className="card flex flex-col gap-4">
        <div>
          <h2 className="text-[22px] font-extrabold">Campaigns are plans now</h2>
          <p className="muted mt-1 text-[14px]">
            Everything that runs on a schedule lives in one place: <b>Automations &amp; AI › Plans</b>. A campaign becomes a plan that starts when you add contacts, with a wait between each day.
          </p>
        </div>
        <ol className="grid gap-2 sm:grid-cols-3">
          {[
            ["1", "Same messages", "Your wording stays. {first name} becomes {first_name}, the way every plan writes it."],
            ["2", "Same place", `${contacts} ${contacts === 1 ? "contact" : "contacts"} part-way through ${contacts === 1 ? "keeps its" : "keep their"} next step and the day it's due.`],
            ["3", "Nothing deleted", "Each campaign stays, paused, so nothing sends twice. Its history stays too."],
          ].map(([n, t, d]) => (
            <li key={n} className="rounded-[14px] border border-[var(--line)] bg-[var(--paper)] px-4 py-3">
              <div className="flex items-center gap-2"><span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--acc)] text-[12px] font-extrabold text-white">{n}</span><b className="text-[14px]">{t}</b></div>
              <p className="muted mt-1 text-[13px]">{d}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn pri" disabled={busy} onClick={move}>Move {todo.length} {todo.length === 1 ? "campaign" : "campaigns"} to Plans</button>
          <Link className="btn ghost" href="/automations?s=plans">Open Plans</Link>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        {todo.map((c) => <CampaignRow key={c.id} c={c} active={state.enrollments.filter((e) => e.campaignId === c.id && e.status === "active").length} />)}
      </section>
    </div>
  );
}

/** One campaign drawn as the plan it becomes: each day a stop on a line, the gap between them a wait. */
function CampaignRow({ c, active }: { c: Campaign; active: number }) {
  const steps = [...c.steps].sort((a, b) => a.day - b.day);
  const gaps = steps.map((x, i) => x.day - (i ? steps[i - 1].day : 0));
  const what = (x: CampaignStep) => (x.kind === "task" ? KIND.task.label : `${c.autoSend ? "Send" : "Draft"} ${KIND[x.kind].label}`);
  return (
    <div className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <b className="mr-auto text-[15px]">{c.name}</b>
        <span className="chip">{AUDIENCE_LABEL[c.audience]}</span>
        <span className={`chip ${c.status === "running" ? "g" : c.status === "paused" ? "y" : ""}`}>{c.status === "running" ? "Running → live plan" : c.status === "paused" ? "Paused → paused plan" : "Draft → draft plan"}</span>
        {active ? <span className="chip b">{active} in progress</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
        <span className="rounded-full bg-[var(--night)] px-3 py-1 font-bold text-white">You add contacts</span>
        {steps.map((x, i) => (
          <span key={i} className="flex items-center gap-1.5">
            <span className="text-[var(--faint)]">→</span>
            {gaps[i] > 0 ? <><span className="rounded-full border border-dashed border-[var(--line)] px-2.5 py-1 text-[var(--muted)]">⏱ Wait {gaps[i]} {gaps[i] === 1 ? "day" : "days"}</span><span className="text-[var(--faint)]">→</span></> : null}
            <span className="rounded-full bg-[var(--blue-l)] px-3 py-1 font-semibold text-[var(--blue-ink)]">{KIND[x.kind].icon} {what(x)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
