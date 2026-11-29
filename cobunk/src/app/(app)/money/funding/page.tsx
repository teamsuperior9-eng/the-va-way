"use client";

// Money › Funding & goals: where the money to open each house came from and what's owed, add-on income,
// and the quit-your-9-5 check (book 7.2) from real profit by house.

import Link from "next/link";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { monthLabel } from "@/lib/money";
import {
  QUIT_HOUSES, QUIT_SAVED_MONTHS, QUIT_STEADY_MONTHS, addOnsTotal, fundingTotals, planOf, quitCheck, quitOf, setQuit,
} from "@/lib/house-plan";
import { Empty, NumberField, Stat, money } from "@/components/ui";

export default function FundingPage() {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const q = quitOf(state);
  const c = quitCheck(state, today);
  const houses = state.houses.filter((h) => h.status !== "lead");
  const rows = houses.map((h) => ({ h, t: fundingTotals(state, h), addOns: addOnsTotal(planOf(h)) })).filter((r) => r.t.raised || r.addOns || r.h.status === "launching" || r.h.status === "deal");
  const tot = rows.reduce((a, r) => ({ raised: a.raised + r.t.raised, owed: a.owed + r.t.owed, gap: a.gap + r.t.gap, monthly: a.monthly + r.t.monthly, addOns: a.addOns + r.addOns }), { raised: 0, owed: 0, gap: 0, monthly: 0, addOns: 0 });
  const setSign = (k: "sign2" | "sign3", patch: { yes?: boolean; proof?: string }) => act((s) => setQuit(s, { [k]: { ...quitOf(s)[k], ...patch } }));

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h3 className="mr-auto">Know when to quit your 9-5</h3>
          <span className={`chip ${c.ready ? "g" : c.houses >= QUIT_HOUSES ? "y" : ""}`}>{c.ready ? "All four signs are yes" : c.houses >= QUIT_HOUSES ? "Check the four signs every month" : `${c.houses} of ${QUIT_HOUSES} houses running`}</span>
        </div>
        <p className="muted text-[13px]">Three houses is the milestone. You quit when all four are true, not before. Until then you keep your job and keep growing.</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Houses running" value={`${c.houses}/${QUIT_HOUSES}`} sub="Open or full" tone={c.houses >= QUIT_HOUSES ? "g" : undefined} />
          <Stat label={`Profit, ${monthLabel(c.month)}`} value={money(c.income)} sub="Rent collected minus the houses' rent and bills" tone={c.budget && c.income >= c.budget ? "g" : undefined} />
          <Stat label="Steady months" value={c.steady} sub={`Rent from ${QUIT_HOUSES} houses, in a row · at least ${QUIT_STEADY_MONTHS} to 6`} tone={c.steady >= QUIT_STEADY_MONTHS ? "g" : undefined} />
          <Stat label="Savings" value={c.budget ? `${Math.floor((c.savings / c.budget) * 10) / 10} months` : "—"} sub={`At least ${QUIT_SAVED_MONTHS} months of personal expenses`} tone={c.budget && c.savings >= c.budget * QUIT_SAVED_MONTHS ? "g" : undefined} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField label="Your personal budget for the month" prefix="$" step={100} value={q.budget ?? 0} onChange={(n) => act((s) => setQuit(s, { budget: n || undefined }))} />
          <NumberField label="Personal savings" prefix="$" step={500} value={q.savings ?? 0} onChange={(n) => act((s) => setQuit(s, { savings: n || undefined }))} />
        </div>
        <ol className="flex flex-col gap-2">
          {c.signs.map((x) => (
            <li key={x.n} className="rounded-[14px] border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b className="mr-auto text-[14px]">{x.n}. {x.title}</b>
                {x.n === 2 || x.n === 3 ? (
                  <span className="flex gap-1">
                    <button className={`chip ${x.yes === true ? "g" : ""}`} aria-pressed={x.yes === true} onClick={() => setSign(x.n === 2 ? "sign2" : "sign3", { yes: true })}>Yes</button>
                    <button className={`chip ${x.yes === false ? "r" : ""}`} aria-pressed={x.yes === false} onClick={() => setSign(x.n === 2 ? "sign2" : "sign3", { yes: false })}>No</button>
                  </span>
                ) : <span className={`chip ${x.yes === true ? "g" : x.yes === false ? "r" : ""}`}>{x.yes === true ? "Yes" : x.yes === false ? "No" : "Not yet"}</span>}
              </div>
              {x.n === 2 || x.n === 3 ? (
                <input className="input mt-2" value={x.proof} aria-label={`What proves sign ${x.n}`} onChange={(e) => setSign(x.n === 2 ? "sign2" : "sign3", { proof: e.target.value })}
                  placeholder={x.n === 2 ? "House by house: cleaning and the house lead, signed Member Agreements and house rules, referrals, rent collection" : "The landlords who reached out and the caseworkers who asked for rooms this month"} />
              ) : <p className="muted mt-1 text-[13px]">{x.proof}</p>}
            </li>
          ))}
        </ol>
        {c.byHouse.length ? (
          <div className="flex flex-col gap-1">
            <b className="text-[14px]">Profit by house, {monthLabel(c.month)}</b>
            <ul className="flex flex-col gap-1 text-[13.5px]">
              {c.byHouse.map((x) => <li key={x.house.id} className="flex gap-3"><Link className="min-w-0 flex-1 underline" href={`/houses/${x.house.id}`}>{x.house.address}</Link><span className="num font-semibold">{money(x.profit)}</span></li>)}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="card flex flex-col gap-3">
        <h3>Funding by house</h3>
        {rows.length ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Raised" value={money(tot.raised)} tone="g" />
              <Stat label="Still to find" value={money(tot.gap)} tone={tot.gap ? "r" : undefined} />
              <Stat label="Owed" value={money(tot.owed)} sub={tot.monthly ? `${money(tot.monthly)} a month on loans` : undefined} />
              <Stat label="Add-on income" value={money(tot.addOns)} sub="Each month" tone="y" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead><tr className="faint text-left text-[12px]"><th className="py-1">House</th><th>Needed</th><th>Raised</th><th>Still to find</th><th>Owed</th><th>Add-ons</th></tr></thead>
                <tbody>
                  {rows.map(({ h, t, addOns }) => (
                    <tr key={h.id} className="border-t border-[var(--line)]">
                      <td className="py-1.5"><Link className="underline" href={`/houses/${h.id}#plan`}>{h.address}</Link></td>
                      <td className="num">{money(t.need)}</td>
                      <td className="num">{money(t.raised)}</td>
                      <td className={`num ${t.gap ? "font-semibold text-[#b42318]" : ""}`}>{money(t.gap)}</td>
                      <td className="num">{money(t.owed)}</td>
                      <td className="num">{addOns ? `${money(addOns)}/mo` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : <Empty title="No house to fund yet">Each house&apos;s funding is on its page, under Plan &amp; fund.</Empty>}
        <p className="faint text-[12.5px]">Loans, cards and seller-finance notes are in <Link className="underline" href="/money/loans">Seller-finance loans</Link>; add one to a house&apos;s funding from its Plan &amp; fund card.</p>
      </section>
    </div>
  );
}
