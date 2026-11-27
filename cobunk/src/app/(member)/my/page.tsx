"use client";

import Link from "next/link";
import { useState } from "react";
import { useMember } from "@/lib/member";
import { Emergency } from "@/components/MemberShell";
import { ManagerCard, RentCard, RepairItem } from "@/components/MemberParts";
import { SignDocument } from "@/components/SignDocument";
import { fmtDate } from "@/components/ui";

export default function MemberHome() {
  const { portal, repairs } = useMember();
  const open = repairs.filter((r) => r.status !== "done");
  const first = portal.name.replace(/^(Ms\.|Mr\.)\s*/, "").split(" ")[0];
  return (
    <>
      <h1 className="text-[26px]">Hi {first}.</h1>
      {portal.house ? (
        <p className="muted -mt-2 text-[14px]">{portal.house.address}{portal.house.bed ? ` · bed ${portal.house.bed}` : ""}</p>
      ) : null}
      <ToSign />
      <RentCard />
      <section className="card flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <h3 className="flex-1 text-[16px]">Repairs</h3>
          <Link className="btn sm pri" href="/my/repairs">Report a problem</Link>
        </div>
        {open.length ? (
          <ul>{open.slice(0, 3).map((r) => <RepairItem key={r.id} r={r} />)}</ul>
        ) : (
          <p className="muted text-[14px]">Something broken or not working? Tell {portal.orgName} here and follow along until it&apos;s fixed.</p>
        )}
      </section>
      <ManagerCard />
      <Emergency />
    </>
  );
}

/** Documents the company sent for this member's signature. */
function ToSign() {
  const { portal } = useMember();
  type Item = NonNullable<typeof portal.toSign>[number];
  const [open, setOpen] = useState<Item | null>(null);
  const waiting = portal.toSign ?? [];
  // The one you're reading stays open after you sign it, so you can see and print the signed copy.
  const docs = open && !waiting.some((d) => d.token === open.token) ? [open, ...waiting] : waiting;
  if (!docs.length) return null;
  return (
    <section className="card flex flex-col gap-2 border-[var(--gold)]">
      <h3 className="text-[16px]">{waiting.length ? "Waiting for your signature" : "Signed. Thank you."}</h3>
      <ul className="flex flex-col divide-y divide-[var(--line)]">
        {docs.map((d) => (
          <li key={d.token} className="flex flex-col gap-3 py-2">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1"><b>{d.title}</b><span className="muted block text-[12.5px]">Sent {fmtDate(d.sentOn)}</span></span>
              <button className={`btn sm ${open?.token === d.token ? "" : "pri"}`} aria-expanded={open?.token === d.token} onClick={() => setOpen(open?.token === d.token ? null : d)}>{open?.token === d.token ? "Close" : "Read and sign"}</button>
            </div>
            {open?.token === d.token ? <SignDocument token={d.token} compact /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
