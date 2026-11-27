"use client";

import { useMember } from "@/lib/member";
import { memberRent } from "@/lib/portal";
import { METHOD_LABEL } from "@/lib/money";
import { DueRow, RentCard } from "@/components/MemberParts";
import { fmtDate, money } from "@/components/ui";

const DEPOSIT: Record<string, string> = { held: "Held for you", returned: "Returned", kept_part: "Part kept for charges", kept_all: "Kept for charges" };

export default function MemberRent() {
  const { portal, today } = useMember();
  const rent = memberRent(portal, today);
  const owedOrNext = rent ? [...rent.owed, ...rent.upcoming] : [];
  return (
    <>
      <h1 className="text-[26px]">Rent</h1>
      <RentCard more={false} />
      {owedOrNext.length ? (
        <section className="card flex flex-col gap-1">
          <h3 className="text-[16px]">Coming up</h3>
          <ul>{owedOrNext.map((d) => <DueRow key={d.due} d={d} />)}</ul>
        </section>
      ) : null}
      <section className="card flex flex-col gap-2">
        <h3 className="text-[16px]">How to pay</h3>
        <p className="whitespace-pre-line text-[14.5px]">{portal.payHow}</p>
      </section>
      <section className="card flex flex-col gap-1">
        <h3 className="text-[16px]">Payments you&apos;ve made</h3>
        {portal.payments.length ? (
          <ul>
            {portal.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b border-[#f0f2f1] py-2.5 last:border-0">
                <div className="min-w-0 flex-1">
                  <b className="block text-[14.5px]">{fmtDate(p.on, { month: "short", day: "numeric", year: "numeric" })}</b>
                  <span className="faint text-[12.5px]">{METHOD_LABEL[p.method]} · for rent due {fmtDate(p.forDue)}{p.label ? ` · ${p.label}` : ""}</span>
                </div>
                <span className="text-[15px] font-bold">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="muted text-[14px]">No payments recorded yet. Payments show here once your house records them.</p>}
      </section>
      {portal.deposit ? (
        <section className="card flex flex-col gap-1">
          <h3 className="text-[16px]">Deposit</h3>
          <p className="text-[14.5px]"><b>{money(portal.deposit.amount)}</b> · {DEPOSIT[portal.deposit.status] ?? portal.deposit.status}</p>
          {portal.deposit.returnBy && portal.deposit.status === "held" ? <p className="muted text-[13.5px]">To be settled by {fmtDate(portal.deposit.returnBy, { month: "long", day: "numeric" })}.</p> : null}
          <p className="faint text-[12.5px]">Kept apart from rent. It comes back when you move out, minus any charges you&apos;re told about.</p>
        </section>
      ) : null}
    </>
  );
}
