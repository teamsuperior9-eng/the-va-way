"use client";

import { useMember } from "@/lib/member";
import { Emergency } from "@/components/MemberShell";
import { ManagerCard } from "@/components/MemberParts";

export default function MemberHouse() {
  const { portal } = useMember();
  return (
    <>
      <h1 className="text-[26px]">Your house</h1>
      <section className="card flex flex-col gap-1">
        {portal.house ? (
          <>
            <b className="text-[17px]">{portal.house.address}</b>
            <span className="muted text-[14px]">{portal.house.city}{portal.house.bed ? ` · your bed: ${portal.house.bed}` : ""}</span>
          </>
        ) : <p className="muted text-[14px]">You&apos;re not linked to a house yet. Ask your house manager.</p>}
      </section>
      <ManagerCard />
      <section className="card flex flex-col gap-2">
        <h3 className="text-[16px]">House rules</h3>
        {portal.rules.length ? (
          <ol className="flex flex-col gap-2">
            {portal.rules.map((r, i) => (
              <li key={i} className="flex gap-3 text-[14px]">
                <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[var(--mint)] text-[12px] font-extrabold text-[var(--acc-ink)]">{i + 1}</span>
                <span><b>{r.t}</b>{r.d ? <span className="muted block text-[13px]">{r.d}</span> : null}</span>
              </li>
            ))}
          </ol>
        ) : <p className="muted text-[14px]">No house rules posted yet.</p>}
      </section>
      <Emergency />
    </>
  );
}
