"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { DEAL_STEPS, dealResult, stepTitle } from "@/lib/deal-steps";
import { ago, Empty, money } from "@/components/ui";
import { Icon } from "@/components/Icon";
import type { Deal } from "@/lib/types";

export default function DealsPage() {
  const { state } = useStore();
  const active = state.deals.filter((d) => d.status === "active");
  const signed = state.deals.filter((d) => d.status === "signed");
  const lost = state.deals.filter((d) => d.status === "lost");
  const cols = [...DEAL_STEPS.map((s, i) => ({ key: s.key, title: s.title, owner: s.owner, deals: active.filter((d) => d.step === i) })), { key: "signed", title: "Signed", owner: "Owner" as const, deals: signed }];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="muted text-sm">Every deal follows the same six steps. Open one to pick up exactly where it was left.</p>
        <Link href="/leads" className="btn gold ml-auto"><Icon name="plus" size={16} strokeWidth={2.4} /> Start from a lead</Link>
      </div>
      {state.deals.length === 0 ? (
        <Empty title="No deals yet">Start one from House hunt once an owner is open to it.</Empty>
      ) : (
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3">
          {cols.map((c, i) => (
            <section key={c.key} className="flex w-[250px] flex-none flex-col gap-3 rounded-[20px] border border-[var(--line)] bg-white/60 p-3" aria-label={c.title}>
              <header className="flex items-center gap-2 px-1">
                <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold ${c.key === "signed" ? "bg-[var(--gold)] text-[#4a3300]" : "bg-[#eef2f0] text-[#5e6e73]"}`}>
                  {c.key === "signed" ? <Icon name="check" size={13} strokeWidth={3} /> : i + 1}
                </span>
                <b className="text-[14px]">{c.title}</b>
                <span className="faint ml-auto text-[12px] font-bold">{c.deals.length}</span>
              </header>
              {c.deals.length ? c.deals.map((d) => <DealCard key={d.id} d={d} />) : <div className="faint rounded-[14px] border border-dashed border-[#d7e0dc] p-3 text-center text-[12.5px]">None here</div>}
            </section>
          ))}
        </div>
      )}
      {lost.length ? (
        <details className="card !p-4">
          <summary className="cursor-pointer text-sm font-bold">Closed without a lease ({lost.length})</summary>
          <ul className="mt-3 flex flex-col gap-2">
            {lost.map((d) => {
              const h = state.houses.find((x) => x.id === d.houseId);
              return <li key={d.id}><Link href={`/deals/${d.id}`} className="underline">{h?.address}</Link> <span className="faint text-sm">· {ago(d.savedAt)}</span></li>;
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function DealCard({ d }: { d: Deal }) {
  const { state } = useStore();
  const h = state.houses.find((x) => x.id === d.houseId);
  const p = state.people.find((x) => x.id === d.ownerId);
  const r = dealResult(d);
  return (
    <Link href={`/deals/${d.id}`} className="card flex flex-col gap-2 !rounded-[16px] !p-3 no-underline transition hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-2">
        <b className="text-[14.5px] leading-tight">{h?.address}</b>
        {d.mode === "buy" ? <span className="chip b">Buy</span> : null}
      </div>
      <div className="muted text-[13px]">{p?.name} · {h?.bedrooms} bd</div>
      <div className="flex items-center justify-between text-[13px]">
        <span className={`font-bold ${r.profit > 0 ? "text-[var(--acc-ink)]" : "text-[#9b1c1c]"}`}>{money(r.profit)}/mo</span>
        <span className="faint">{d.status === "signed" ? `Signed ${ago(d.signedAt)}` : `Saved ${ago(d.savedAt)}`}</span>
      </div>
      <div className="bar" aria-hidden="true"><span style={{ width: `${(d.completed.length / DEAL_STEPS.length) * 100}%` }} /></div>
      {d.status === "active" ? <div className="text-[12.5px] font-bold text-[var(--acc-ink)]">Continue: {stepTitle(d.step, d)} →</div> : null}
    </Link>
  );
}
