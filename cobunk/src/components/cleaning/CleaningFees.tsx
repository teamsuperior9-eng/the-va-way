"use client";

// Money › Rent in: the monthly cleaning supply fee at each house that charges one (Chapter 6.3).
// It's its own monthly charge, not part of the rent plans (see lib/cleaning.ts for why), so it's
// ticked paid here and spent on the house's supplies bills.

import Link from "next/link";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { feeRows, markFeePaid } from "@/lib/cleaning";
import { monthLabel } from "@/lib/money";
import { fmtDate, money } from "@/components/ui";

export function CleaningFees({ ym }: { ym: string }) {
  const { state, act } = useStore();
  const rows = feeRows(state, ym);
  if (!rows.length) return null;
  const today = dayString(new Date());
  const expected = rows.reduce((a, r) => a + r.expected, 0);
  const collected = rows.reduce((a, r) => a + r.collected, 0);
  return (
    <section id="cleaning-fees" className="card flex flex-col gap-3 scroll-mt-24" aria-label="Cleaning supply fees">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Cleaning supply fees · {monthLabel(ym)}</h3>
        <span className="text-[14px] font-semibold">{money(collected)} of {money(expected)} paid</span>
      </div>
      <p className="muted text-[13px]">A monthly fee from each member, set on each house&apos;s page under Cleaning. It&apos;s separate from rent, so rent plans and online rent payments stay as they are. Spend it on the house&apos;s cleaning supplies.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((r) => {
          const left = r.members.filter((m) => !m.paidOn);
          return (
            <div key={r.house.id} className="flex flex-col gap-2 rounded-[16px] border border-[var(--line)] bg-white p-3">
              <div className="flex items-center gap-2">
                <Link className="mr-auto font-bold underline" href={`/houses/${r.house.id}`}>{r.house.address}</Link>
                <span className={`chip ${left.length ? "y" : "g"}`}>{money(r.collected)} / {money(r.expected)}</span>
              </div>
              <span className="faint text-[12.5px]">{money(r.fee)} per member · supplies bills this month: {r.supplies ? money(r.supplies) : "none logged in Bills out"}</span>
              <ul className="flex flex-col gap-1">
                {r.members.map(({ p, paidOn, lead }) => (
                  <li key={p.id}>
                    <label className="check text-[13px]">
                      <input type="checkbox" checked={!!paidOn} onChange={(e) => act((s) => markFeePaid(s, r.house.id, ym, p.id, e.target.checked ? (today.slice(0, 7) === ym ? today : `${ym}-01`) : undefined))} />
                      <span>{p.name}{lead ? " (house lead)" : ""}<span className="faint"> · {paidOn ? `paid ${fmtDate(paidOn)}` : "not paid yet"}</span></span>
                    </label>
                  </li>
                ))}
                {!r.members.length ? <li className="faint text-[13px]">No members in the house yet.</li> : null}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
