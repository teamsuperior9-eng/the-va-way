"use client";

import Link from "next/link";
import { useState } from "react";
import { ADU_TYPES, aduPlan, homeRooms } from "@/lib/grow";
import { money } from "@/components/ui";

type Tab = "home" | "adu" | "partner";
const TABS: [Tab, string][] = [["home", "Rent rooms in your home"], ["adu", "Add an ADU"], ["partner", "Partner with a homeowner"]];

const HOME_CHECKS = ["Your mortgage allows renting rooms", "HOA rules allow it", "Tell your insurer and add room-rental coverage", "City rental registration, if required", "House rules and membership agreement ready"];
const ADU_CHECKS = ["ADUs allowed in your zone", "Owner must live on site? Check the rule", "Building permit and inspections", "Separate entrance and egress windows", "Utility hookups and meters", "Insurance updated"];
const PARTNER_FLOW = [
  ["Owner signs a company lease", "With written room-rental permission."],
  ["You furnish and set up", "Same rooms, same rules as your other houses."],
  ["You fill the beds", "Waitlist, referrals and your listing."],
  ["Owner gets one rent payment", "On the same day every month."],
];

function Step({ label, value, show, step, min, max, onChange }: { label: string; value: number; show?: string; step: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-3 border-b border-[#f0f2f1] py-3">
      <span className="flex-1 text-[14px] font-bold">{label}</span>
      <button className="btn sm !w-9 !px-0" aria-label={`Less: ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
      <span className="w-[80px] text-center text-[16px] font-bold" aria-live="polite">{show ?? value}</span>
      <button className="btn sm !w-9 !px-0" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className={`flex justify-between py-1.5 text-[14px] ${strong ? "text-[16px] font-bold" : ""}`}><span className={strong ? "" : "muted"}>{k}</span><span>{v}</span></div>;
}

function Checklist({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="card flex flex-col gap-2">
      <h3>{title}</h3>
      <ul className="flex flex-col gap-2 text-[14px]">
        {items.map((t) => <li key={t} className="flex items-center gap-2"><span className="win open" style={{ width: 11 }} aria-hidden="true" />{t}</li>)}
      </ul>
    </section>
  );
}

export default function HomeownerPage() {
  const [tab, setTab] = useState<Tab>("home");
  const [rooms, setRooms] = useState(3);
  const [price, setPrice] = useState(850);
  const [type, setType] = useState(0);
  const [aduRooms, setAduRooms] = useState(2);
  const [aduPrice, setAduPrice] = useState(900);
  const h = homeRooms(rooms, price);
  const cost = ADU_TYPES[type].cost;
  const a = aduPlan(aduRooms, aduPrice, cost);

  return (
    <div className="flex flex-col gap-5">
      <p className="muted text-[14px]">Start with a home you own, add space to it, or lease a homeowner&apos;s house to your company.</p>
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={`btn sm ${tab === k ? "pri" : ""}`} onClick={() => setTab(k)}>{label}</button>)}
      </div>

      {tab === "home" ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section className="card flex flex-col">
            <h3>Rent rooms in the home you live in</h3>
            <p className="muted text-[13.5px]">The fastest way to start: no lease to win, and you&apos;re already there to manage it.</p>
            <Step label="Rooms to rent (keep one for yourself)" value={rooms} step={1} min={1} max={5} onChange={setRooms} />
            <Step label="Price per room" value={price} show={money(price)} step={25} min={400} max={1500} onChange={setPrice} />
            <div className="mt-3 flex flex-col">
              <Row k="Room income" v={money(h.income)} />
              <Row k="Added costs (utilities share, supplies, insurance rider)" v={`−${money(h.costs)}`} />
              <Row k="Extra each month" v={money(h.net)} strong />
              <p className="muted text-[13px]">{money(h.year)} a year before taxes. Check room prices near you in <Link className="underline" href="/leads/market">Market check</Link>.</p>
            </div>
            <p className="faint mt-3 text-[12.5px]">Renting rooms in your home may change your mortgage, insurance and taxes. Check with your lender, insurer and a tax pro.</p>
          </section>
          <Checklist title="Before your first member" items={HOME_CHECKS} />
        </div>
      ) : null}

      {tab === "adu" ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section className="card flex flex-col">
            <h3>Add an ADU or convert space</h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ADU_TYPES.map((t, i) => <button key={t.key} className={`btn sm ${type === i ? "pri" : ""}`} aria-pressed={type === i} onClick={() => setType(i)}>{t.label}</button>)}
            </div>
            <Step label="Rooms in the ADU" value={aduRooms} step={1} min={1} max={4} onChange={setAduRooms} />
            <Step label="Price per room" value={aduPrice} show={money(aduPrice)} step={25} min={400} max={1500} onChange={setAduPrice} />
            <div className="mt-3 flex flex-col">
              <Row k="Build cost (rough example)" v={money(cost)} />
              <Row k="Net per month" v={money(a.net)} strong />
              <Row k="Pays back in" v={a.paybackMonths ? `${a.paybackMonths} months` : "Never at these numbers"} />
              <p className="muted text-[13px]">Borrowed with a home equity line at 8.5% over 15 years, the payment is about {money(a.loan)} a month, leaving {money(a.afterLoan)} a month.</p>
            </div>
            <p className="faint mt-3 text-[12.5px]">Costs are rough examples. Get bids from licensed contractors and check your city&apos;s ADU rules first.</p>
          </section>
          <Checklist title="ADU checklist" items={ADU_CHECKS} />
        </div>
      ) : null}

      {tab === "partner" ? (
        <section className="card flex flex-col gap-4">
          <div>
            <h3>Partner with a homeowner</h3>
            <p className="muted text-[14px]">For owners who want steady income from a house without managing it. They lease it to your company; you furnish it and fill it.</p>
          </div>
          <ol className="grid gap-3 md:grid-cols-4">
            {PARTNER_FLOW.map(([t, d], i) => (
              <li key={t} className="rounded-[16px] border border-[var(--line)] p-4">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#dcefe6] text-[13px] font-bold text-[var(--acc-ink)]">{i + 1}</span>
                <b className="mt-2 block">{t}</b>
                <p className="muted mt-1 text-[13px]">{d}</p>
              </li>
            ))}
          </ol>
          <p className="text-[14px]">Good homeowner leads: someone moving in with family, tired of tenant turnover, or heirs deciding whether to sell. Add them in House hunt with &ldquo;referral&rdquo; or &ldquo;other&rdquo; as the source.</p>
          <div className="flex flex-wrap gap-2">
            <Link className="btn" href="/leads">Add a homeowner to House hunt</Link>
            <Link className="btn pri" href="/deals/analyze">Build a company lease offer →</Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
