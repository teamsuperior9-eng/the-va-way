"use client";

import Link from "next/link";
import { useState } from "react";
import { usePartner } from "@/lib/partner-app";
import { CLIENT_STEPS, shortDay } from "@/lib/partner-clients";
import { EmptyState, MIcon, PageHeader, Segmented } from "@/components/member/kit";
import { ClientCard, STEP_ICON } from "@/components/partner/kit";

type Show = "active" | "housed" | "closed";

export default function ClientsPage() {
  const p = usePartner();
  const [show, setShow] = useState<Show>("active");
  const active = p.clients.filter((c) => c.stage === "active");
  const housed = p.clients.filter((c) => c.stage === "housed");
  const closed = p.clients.filter((c) => c.stage === "declined" || c.stage === "withdrew");
  const list = show === "active" ? active : show === "housed" ? housed : closed;
  // How many clients in progress are on each step: the pipeline at a glance.
  const perStep = CLIENT_STEPS.map((_, i) => active.filter((c) => Math.min(c.step, 5) === i).length);
  const most = Math.max(1, ...perStep);

  return (
    <>
      <PageHeader title="Your clients" subtitle="Every client you referred, and where each one is on the way to a room."
        right={<Link href="/partner/refer" className="btn pri mp-tap hidden !gap-1.5 sm:inline-flex"><MIcon name="plus" size={16} /> Refer</Link>} />

      {active.length ? (
        <section className="mp-card pad mp-rise" aria-label="Clients in progress by step">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[15px]">In progress</h2>
            <span className="text-[12.5px] text-[var(--muted)]">{active.length} {active.length === 1 ? "client" : "clients"}</span>
          </div>
          <div className="grid grid-cols-6 items-end gap-1.5" role="list">
            {CLIENT_STEPS.map((s, i) => (
              <div key={s.key} role="listitem" aria-label={`${s.label}: ${perStep[i]}`} className="flex flex-col items-center gap-1.5">
                <span className="mp-num text-[13px] font-extrabold">{perStep[i] || ""}</span>
                <div className="flex h-[72px] w-full items-end rounded-[12px] bg-[#f1f5f3]">
                  <div className="mp-bar w-full rounded-[12px] bg-gradient-to-t from-[#0b7a55] to-[#4fd1a1]" style={{ height: perStep[i] ? `${Math.max(14, (perStep[i] / most) * 100)}%` : 0, ["--i" as string]: i }} />
                </div>
                <span className="mp-ico n h-7 w-7 !rounded-[10px]"><MIcon name={STEP_ICON[i]} size={13} /></span>
                <span className="text-center text-[10.5px] font-bold leading-tight text-[var(--muted)]"><span className="sm:hidden">{s.short}</span><span className="hidden sm:inline">{s.label}</span></span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <Segmented<Show> label="Which clients" value={show} onChange={setShow}
        options={[{ id: "active", label: "In progress", count: active.length }, { id: "housed", label: "Housed", count: housed.length }, { id: "closed", label: "Closed", count: closed.length }]} />

      {show === "active" && p.pending.length ? (
        <ul className="flex flex-col gap-2">
          {p.pending.map((x) => (
            <li key={x.id} className="mp-card flex items-center gap-3 p-3 text-[14px]">
              <span className="mp-ico y h-9 w-9"><MIcon name="send" size={16} /></span>
              <span className="min-w-0 flex-1"><b className="block truncate">{x.name}</b><span className="text-[12.5px] text-[var(--muted)]">Sent {shortDay(x.sentOn)}. It shows here with every step once the team takes it in.</span></span>
              <span className="chip">On its way</span>
            </li>
          ))}
        </ul>
      ) : null}

      {list.length ? (
        <div className="grid gap-3 sm:grid-cols-2">{list.map((c, i) => <ClientCard key={c.id} c={c} i={i} />)}</div>
      ) : show === "active" && p.pending.length ? null : (
        <EmptyState icon={show === "housed" ? "key" : "user"} title={show === "active" ? "No clients in progress" : show === "housed" ? "No one housed yet" : "Nothing closed"}
          text={show === "active" ? "Refer a client and you'll see each step here as the team works through it." : show === "housed" ? "When a client moves in, they show here." : "Clients who weren't approved or withdrew show here."}
          action={show === "active" ? <Link href="/partner/refer" className="mp-big mp-tap px-5 no-underline">Refer a client</Link> : undefined} />
      )}
      <p className="text-[12.5px] text-[var(--faint)]">{p.page.orgName} also emails you when things change.</p>
    </>
  );
}
