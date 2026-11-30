"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addDays, dayString, updateHouse } from "@/lib/ops";
import { MEMBER_METHODS, METHOD_LABEL, WEEKDAY, WEEKDAY_SHORT, daysBetween, dueDates, landlordDays, lateRows, nextDue, remindDays, rentRows } from "@/lib/money";
import { changePlan, updateAccount } from "@/lib/ops-run";
import { updateSettings } from "@/lib/ops-fill";
import { setAutoLate } from "@/lib/charges";
import { DEFAULT_DUE, RENT_PLAN_LABEL, planAmount } from "@/lib/placement-steps";
import type { MoveInFee, PayMethod, RentAccount, RentPlanKind } from "@/lib/types";
import { NumberField, Stat, fmtDate, money, useToast } from "@/components/ui";

const PLANS: RentPlanKind[] = ["weekly", "biweekly", "monthly"];

export default function RentPlans() {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const toast = useToast();
  const people = state.accounts.filter((a) => a.personId && !a.endOn);
  const often = people.filter((a) => a.plan !== "monthly");

  // Next Friday's weekly payments.
  const fri = addDays(today, (5 - new Date(today + "T12:00:00").getDay() + 7) % 7);
  const friDues = rentRows(state, fri, fri, today).filter((r) => r.account && r.account.plan !== "monthly" && !r.charge);
  const late = lateRows(state, today).filter((r, i, all) => all.findIndex((x) => x.account?.id === r.account?.id) === i);

  // On time = paid in full by the end of the grace period, over the last 8 weeks.
  const grace = state.settings.money.graceDays;
  const past = rentRows(state, addDays(today, -56), addDays(today, -grace - 1), today).filter((r) => r.person && !r.charge);
  const onTime = past.filter((r) => r.paid >= r.amount && r.payments.every((p) => daysBetween(r.due, p.on) <= grace)).length;
  const rate = past.length ? Math.round((onTime / past.length) * 100) : 100;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="On weekly or every 2 weeks" value={`${often.length} of ${people.length}`} sub="members" />
        <Stat label={`Due ${fmtDate(fri, { weekday: "short", month: "short", day: "numeric" })}`} value={money(friDues.reduce((a, r) => a + r.amount, 0))} sub={`${friDues.length} ${friDues.length === 1 ? "payment" : "payments"} · ${friDues.filter((r) => r.account?.autopay).length} on autopay`} />
        <Stat label="Late right now" value={late.length} sub={late.length ? late.map((r) => r.person?.name).filter(Boolean).join(", ") : "Nobody"} tone={late.length ? "r" : "g"} />
        <Stat label="On-time rate" value={`${rate}%`} sub="Last 8 weeks" tone={rate >= 90 ? "g" : "y"} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <PlanBuilder onSaved={toast.show} />
        <section className="card flex flex-col gap-3">
          <h3>Rules for every plan</h3>
          <NumberField label="Grace period" suffix="days" value={state.settings.money.graceDays} onChange={(n) => act((s) => updateSettings(s, (x) => ({ ...x, money: { ...x.money, graceDays: Math.max(0, Math.min(10, Math.round(n))) } })))} hint="Rent counts as late after this." />
          <NumberField label="Rent reminder" suffix="days before" value={remindDays(state)} onChange={(n) => act((s) => updateSettings(s, (x) => ({ ...x, money: { ...x.money, remindDays: Math.max(1, Math.min(14, Math.round(n))) } })))} hint="When the Rent reminder workflow emails each member. 5 to 7 days gives them time to plan." />
          <NumberField label="Landlord rent reminder" suffix="days before" value={landlordDays(state)} onChange={(n) => act((s) => updateSettings(s, (x) => ({ ...x, money: { ...x.money, landlordDays: Math.max(1, Math.min(14, Math.round(n))) } })))} hint="When the Landlord rent reminder puts a task on Today to pay each landlord's rent in full, before it's due. Turn it on in Automations." />
          <NumberField label="Late fee" prefix="$" value={state.settings.money.lateFee} onChange={(n) => act((s) => updateSettings(s, (x) => ({ ...x, money: { ...x.money, lateFee: Math.max(0, n) } })))} hint="$0 means no late fee. Many states cap late fees: check yours, and put the fee in your Member Agreement before you charge it." />
          <label className="flex items-start gap-2.5 text-[13.5px]">
            <input type="checkbox" className="mt-0.5 h-[18px] w-[18px] accent-[var(--acc)]" checked={!!state.settings.money.autoLateFrom} disabled={!(state.settings.money.lateFee > 0)} onChange={(e) => {
              const on = e.target.checked;
              act((s, now) => setAutoLate(s, on, now));
              toast.show(on ? "From today, rent that goes late gets the late fee by itself. You can waive it in Money." : "Late fees won't be added by themselves. Add one from Money when you need it.");
            }} />
            <span><b className="block">Add the late fee by itself</b>Once rent passes the grace period, the fee goes on what the member owes and shows in their app. Off: you add it from Money with one click.{state.settings.money.autoLateFrom ? ` On since ${fmtDate(state.settings.money.autoLateFrom)}.` : ""}</span>
          </label>
          <NumberField label="Returned payment fee" prefix="$" value={state.settings.money.returnedFee} onChange={(n) => act((s) => updateSettings(s, (x) => ({ ...x, money: { ...x.money, returnedFee: Math.max(0, n) } })))} />
          <MoveInFees onSaved={toast.show} />
          <div className="rounded-[14px] bg-[#f4f8f6] p-3 text-[13.5px]"><b className="block">First payment: pro-rated</b>From move-in day to the first regular due date, so nobody pays twice.</div>
          <p className="faint text-[12.5px]">Stays under 30 days can count as lodging in some cities and may need hotel or occupancy taxes. Weekly payments on a longer membership agreement are usually different. Check your city&apos;s rule in <Link className="underline" href="/leads/market">Market check</Link>.</p>
        </section>
      </div>

      <section className="card !p-0">
        <div className="flex flex-wrap items-center gap-2 p-4 pb-2">
          <h3 className="mr-auto">Members and their plans</h3>
          <span className="faint text-[13px]">Changing a plan starts the new schedule tomorrow.</span>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Member</th><th>Room</th><th>Plan</th><th>Amount</th><th>Next due</th><th>Pays by</th><th>Status</th></tr></thead>
            <tbody>
              {people.sort((a, b) => (a.plan === "monthly" ? 1 : 0) - (b.plan === "monthly" ? 1 : 0) || (nextDue(a, today)[0] ?? "").localeCompare(nextDue(b, today)[0] ?? "")).map((a) => (
                <MemberPlan key={a.id} a={a} late={late.find((r) => r.account?.id === a.id)?.due} onChange={(plan) => {
                  const who = state.people.find((p) => p.id === a.personId)?.name ?? "This member";
                  if (!confirm(`Move ${who} to ${RENT_PLAN_LABEL[plan].toLowerCase()} rent? Tell them first: their agreement should show the new amount.`)) return;
                  act((s, now) => changePlan(s, a.id, plan, undefined, now));
                  toast.show(`${who} is on ${RENT_PLAN_LABEL[plan].toLowerCase()} rent now.`);
                }} />
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {toast.node}
    </div>
  );
}

function MemberPlan({ a, late, onChange }: { a: RentAccount; late?: string; onChange: (p: RentPlanKind) => void }) {
  const { state, act } = useStore();
  const [note, setNote] = useState(a.payNote ?? "");
  const today = dayString(new Date());
  const p = state.people.find((x) => x.id === a.personId);
  const h = state.houses.find((x) => x.id === a.houseId);
  const bed = h?.rooms.flatMap((r) => r.beds).find((b) => b.id === a.bedId);
  const next = nextDue(a, today)[0];
  const status = late ? <span className="chip r">Late · was {fmtDate(late)}</span> : a.payer === "agency" ? <span className="chip b">Agency pays</span> : a.payer === "payee" ? <span className="chip b">Payee pays</span> : a.autopay ? <span className="chip g">Autopay on</span> : <span className="chip">Pays by hand</span>;
  return (
    <tr>
      <td className="font-semibold">{p ? <Link className="underline-offset-2 hover:underline" href={`/people/${p.id}`}>{p.name}</Link> : "Member"}</td>
      <td className="text-[13.5px]">{h?.address.replace(/^\d+\s/, "")} · {bed?.label}</td>
      <td>
        <select className="input !min-h-[34px] !py-1 text-[13px]" value={a.plan} onChange={(e) => onChange(e.target.value as RentPlanKind)} aria-label={`Plan for ${p?.name ?? "member"}`}>
          {PLANS.map((k) => <option key={k} value={k}>{RENT_PLAN_LABEL[k]}{k !== "monthly" ? ` · ${WEEKDAY_SHORT[a.plan === k ? a.dueDay : DEFAULT_DUE[k]]}` : ""}</option>)}
        </select>
      </td>
      <td className="font-semibold">{money(a.amount)}</td>
      <td className="text-[13.5px]">{next ? fmtDate(next, { weekday: "short", month: "short", day: "numeric" }) : "—"}</td>
      <td className="min-w-[190px]">
        <select className="input !min-h-[34px] !py-1 text-[13px]" value={a.payBy ?? ""} onChange={(e) => act((s) => updateAccount(s, a.id, { payBy: (e.target.value || undefined) as PayMethod | undefined }))} aria-label={`How ${p?.name ?? "this member"} pays`}>
          <option value="">Not set</option>
          {MEMBER_METHODS.map((k) => <option key={k} value={k}>{METHOD_LABEL[k]}</option>)}
        </select>
        <input className="input mt-1 !min-h-[32px] !py-1 text-[12.5px]" placeholder="Note, e.g. pays cash: ATM on the 1st" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note.trim() !== (a.payNote ?? "")) act((s) => updateAccount(s, a.id, { payNote: note.trim() || undefined })); }} aria-label={`Payment note for ${p?.name ?? "this member"}`} />
      </td>
      <td>{status}</td>
    </tr>
  );
}

function PlanBuilder({ onSaved }: { onSaved: (m: string) => void }) {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const houses = state.houses.filter((h) => ["open", "full", "launching"].includes(h.status));
  const [houseId, setHouseId] = useState(houses.find((h) => h.defaultPlan)?.id ?? houses[0]?.id ?? "");
  const house = houses.find((h) => h.id === houseId);
  const [plan, setPlan] = useState<RentPlanKind>(house?.defaultPlan?.plan ?? "weekly");
  const [dueDay, setDueDay] = useState(house?.defaultPlan?.dueDay ?? DEFAULT_DUE.weekly);
  const firstBed = house?.rooms.flatMap((r) => r.beds)[0];
  const [price, setPrice] = useState(firstBed?.price ?? 1000);
  const per = planAmount(price, plan);
  const perYear = plan === "weekly" ? per * 52 : plan === "biweekly" ? per * 26 : per * 12;
  const dates = dueDates({ id: "x", plan, amount: per, dueDay, startOn: today }, today, addDays(today, 140)).slice(0, 4);
  const isDefault = house?.defaultPlan?.plan === plan && house.defaultPlan.dueDay === dueDay;

  const pick = (id: string) => {
    setHouseId(id);
    const h = houses.find((x) => x.id === id);
    if (h?.defaultPlan) { setPlan(h.defaultPlan.plan); setDueDay(h.defaultPlan.dueDay); }
    const b = h?.rooms.flatMap((r) => r.beds)[0];
    if (b) setPrice(b.price);
  };

  return (
    <section className="card flex flex-col gap-4">
      <div>
        <h3>Plan builder</h3>
        <p className="muted text-[14px]">Many members get paid weekly. Matching rent to payday makes it easier to pay on time.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="field">
            Pay every
            <div className="flex flex-wrap gap-2" role="group" aria-label="Pay every">
              {PLANS.map((k) => <button key={k} className={`btn sm ${plan === k ? "pri" : ""}`} aria-pressed={plan === k} onClick={() => { setPlan(k); setDueDay(DEFAULT_DUE[k]); }}>{k === "weekly" ? "Week" : k === "biweekly" ? "2 weeks" : "Month"}</button>)}
            </div>
          </div>
          <NumberField label="Monthly room price" prefix="$" step={25} value={price} onChange={setPrice} />
          <div className="field">
            Due on
            {plan === "monthly" ? (
              <NumberField label="" value={dueDay} min={1} onChange={(n) => setDueDay(Math.min(28, Math.max(1, Math.round(n))))} hint="Day of the month, 1 to 28" />
            ) : (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Due on">
                {WEEKDAY_SHORT.map((d, i) => <button key={d} className={`btn sm ${dueDay === i ? "pri" : ""}`} aria-pressed={dueDay === i} onClick={() => setDueDay(i)}>{d}</button>)}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-3 rounded-[18px] bg-[#f4f8f6] p-4">
          <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">Each payment</div>
          <div className="h text-[34px] text-[var(--acc-ink)]">{money(per)}</div>
          <p className="text-[13.5px]">{plan === "monthly" ? `${money(per)} on day ${dueDay} of every month: ${money(perYear)} a year.` : `${plan === "weekly" ? "52" : "26"} payments of ${money(per)} every ${WEEKDAY[dueDay]}: ${money(perYear)} a year, against ${money(price * 12)} on monthly rent.`}</p>
          <p className="faint text-[12.5px]">CoBunk rounds up to the next dollar so a year of weekly payments is never less than 12 monthly ones. Members see the same total in their agreement.</p>
        </div>
      </div>
      <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="field !flex-row items-center gap-2">
            <span className="whitespace-nowrap">Next 4 due dates at</span>
            <select className="input !min-h-[36px] !py-1" value={houseId} onChange={(e) => pick(e.target.value)}>{houses.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select>
          </label>
        </div>
        <ol className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {dates.map((d) => (
            <li key={d} className="rounded-[14px] border border-[var(--line)] bg-white p-3">
              <div className="faint text-[12px] font-bold uppercase">{fmtDate(d, { weekday: "short" })}</div>
              <b className="block text-[15px]">{fmtDate(d)}</b>
              <span className="text-[13px] text-[var(--acc-ink)]">{money(per)}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn pri" disabled={!house || isDefault} onClick={() => { act((s) => updateHouse(s, houseId, { defaultPlan: { plan, dueDay } })); onSaved(`New members at ${house?.address} start on ${RENT_PLAN_LABEL[plan].toLowerCase()} rent.`); }}>{isDefault ? `Default for ${house?.address}` : `Make this the default for ${house?.address ?? "this house"}`}</button>
          <span className="faint text-[12.5px]">New members start on it at move-in. Current members keep their plan unless you change it below.</span>
        </div>
      </div>
    </section>
  );
}

/** One-time fees every new member owes on move-in day, like an admin fee. Added to their rent when they move in. */
function MoveInFees({ onSaved }: { onSaved: (msg: string) => void }) {
  const { state, act } = useStore();
  const fees = state.settings.money.fees ?? [];
  const save = (next: MoveInFee[]) => act((s) => updateSettings(s, (x) => ({ ...x, money: { ...x.money, fees: next.length ? next : undefined } })));
  const [label, setLabel] = useState("Admin fee");
  const [amount, setAmount] = useState(0);
  return (
    <div className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
      <b className="text-[13.5px]">One-time fees at move-in</b>
      {fees.length ? (
        <ul className="flex flex-col gap-1.5 text-[13.5px]">
          {fees.map((f, i) => (
            <li key={`${f.label}-${i}`} className="flex items-center gap-2">
              <span className="mr-auto">{f.label}</span>
              <b>{money(f.amount)}</b>
              <button className="btn sm ghost" aria-label={`Remove ${f.label}`} onClick={() => { save(fees.filter((_, j) => j !== i)); onSaved(`${f.label} removed. Members already moved in still owe theirs.`); }}>Remove</button>
            </li>
          ))}
        </ul>
      ) : <p className="faint text-[12.5px]">None yet. Add one, like a $150 non-refundable admin fee.</p>}
      {fees.length < 5 ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="field min-w-[140px] flex-1">
            Fee
            <input className="input" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <div className="w-[120px]"><NumberField label="Amount" prefix="$" value={amount} onChange={setAmount} /></div>
          <button className="btn sm" disabled={!label.trim() || !(amount > 0) || amount > 10000} onClick={() => {
            save([...fees, { label: label.trim().slice(0, 60), amount: Math.round(amount * 100) / 100 }]);
            onSaved(`${label.trim()} of ${money(amount)} added. New members owe it on move-in day.`);
            setAmount(0);
          }}>Add</button>
        </div>
      ) : null}
      <p className="faint text-[12.5px]">Owed on move-in day with the first payment, and shown in the member app. Say in your Member Agreement whether it&apos;s refundable.</p>
    </div>
  );
}
