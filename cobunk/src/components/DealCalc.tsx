"use client";

import { buyDeal, leaseDeal, money, type BuyInputs, type LeaseInputs, type Verdict } from "@/lib/deal-math";
import { NumberField } from "./ui";

const VERDICT: Record<Verdict, { label: string; tone: string; bg: string }> = {
  good: { label: "Good deal", tone: "#0b5d43", bg: "linear-gradient(160deg,#e3f6ec,#cdeedd)" },
  thin: { label: "Thin deal", tone: "#6c4a00", bg: "linear-gradient(160deg,#fff6cf,#ffeaa0)" },
  loss: { label: "Loses money", tone: "#9b1c1c", bg: "linear-gradient(160deg,#ffe9e6,#ffd5cf)" },
};

function Verdict({ verdict, message, children }: { verdict: Verdict; message: string; children: React.ReactNode }) {
  const v = VERDICT[verdict];
  return (
    <div className="flex flex-col gap-3 rounded-[20px] p-5" style={{ background: v.bg, color: v.tone }} aria-live="polite">
      <div className="text-[12px] font-extrabold uppercase tracking-[.1em]">{v.label}</div>
      {children}
      <p className="text-[14px] font-semibold leading-snug">{message}</p>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 text-[14px] ${strong ? "font-extrabold" : ""}`}>
      <span>{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}

export function LeaseCalc({ value, onChange }: { value: LeaseInputs; onChange: (v: LeaseInputs) => void }) {
  const r = leaseDeal(value);
  const set = (k: keyof LeaseInputs) => (n: number) => onChange({ ...value, [k]: n });
  const beds = value.rooms * value.peoplePerRoom;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid content-start gap-4 sm:grid-cols-3">
        <NumberField label="Rooms to rent" value={value.rooms} onChange={set("rooms")} />
        <NumberField label="People per room" value={value.peoplePerRoom} onChange={set("peoplePerRoom")} />
        <NumberField label="Price per person" prefix="$" step={25} value={value.pricePerPerson} onChange={set("pricePerPerson")} hint="Market check helps here" />
        <NumberField label="Rent to the owner" prefix="$" step={50} value={value.rent} onChange={set("rent")} hint="From the house record" />
        <NumberField label="Utilities & internet" prefix="$" step={10} value={value.utilities} onChange={set("utilities")} />
        <NumberField label="Empty-bed reserve" suffix="%" value={value.vacancyPct} onChange={set("vacancyPct")} />
        <NumberField label="Deposit" prefix="$" step={50} value={value.deposit} onChange={set("deposit")} />
        <NumberField label="Furnishing" prefix="$" step={100} value={value.furnishing} onChange={set("furnishing")} />
        <NumberField label="Other startup" prefix="$" step={50} value={value.otherStartup} onChange={set("otherStartup")} />
      </div>
      <Verdict verdict={r.verdict} message={r.message}>
        <div className="h text-[40px]">{money(r.profit)}<span className="text-[16px]"> /month</span></div>
        <div className="flex flex-col gap-1 border-t border-current/15 pt-3">
          <Row k={`${beds} beds bring in`} v={money(r.income)} />
          <Row k="Empty-bed reserve" v={"−" + money(r.vacancyLoss)} />
          <Row k="Rent + utilities" v={"−" + money(r.costs)} />
          <Row k="Rooms to cover costs" v={String(r.roomsToCover)} strong />
          <Row k="Cash to open" v={money(r.startupCash)} />
          <Row k="Pays back in" v={r.paybackMonths ? `${r.paybackMonths} months` : "—"} />
        </div>
      </Verdict>
    </div>
  );
}

export function BuyCalc({ value, onChange }: { value: BuyInputs; onChange: (v: BuyInputs) => void }) {
  const r = buyDeal(value);
  const set = (k: keyof BuyInputs) => (n: number) => onChange({ ...value, [k]: n });
  const comps = [0, 1, 2].map((i) => value.comps[i] ?? 0);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid content-start gap-4 sm:grid-cols-3">
        {comps.map((c, i) => (
          <NumberField key={i} label={`Recent sale nearby ${i + 1}`} prefix="$" step={1000} value={c} onChange={(n) => { const next = [...comps]; next[i] = n; onChange({ ...value, comps: next }); }} />
        ))}
        <NumberField label="Asking price" prefix="$" step={1000} value={value.askingPrice} onChange={set("askingPrice")} />
        <NumberField label="Repairs" prefix="$" step={500} value={value.repairs} onChange={set("repairs")} />
        <NumberField label="Down payment" prefix="$" step={500} value={value.down} onChange={set("down")} />
        <NumberField label="Seller-finance years" value={value.years} onChange={set("years")} />
        <NumberField label="Interest rate" suffix="%" step={0.25} value={value.ratePct} onChange={set("ratePct")} />
        <NumberField label="Balloon after (years)" value={value.balloonYears} onChange={set("balloonYears")} />
        <NumberField label="Rooms to rent" value={value.rooms} onChange={set("rooms")} />
        <NumberField label="People per room" value={value.peoplePerRoom} onChange={set("peoplePerRoom")} />
        <NumberField label="Price per person" prefix="$" step={25} value={value.pricePerPerson} onChange={set("pricePerPerson")} />
        <NumberField label="Utilities" prefix="$" step={10} value={value.utilities} onChange={set("utilities")} />
        <NumberField label="Taxes & insurance / mo" prefix="$" step={10} value={value.taxesInsurance} onChange={set("taxesInsurance")} />
        <NumberField label="Furnishing" prefix="$" step={100} value={value.furnishing} onChange={set("furnishing")} />
      </div>
      <Verdict verdict={r.verdict} message={r.message}>
        <div className="h text-[40px]">{money(r.profit)}<span className="text-[16px]"> /month</span></div>
        <div className="flex flex-col gap-1 border-t border-current/15 pt-3">
          <Row k="Worth after repairs" v={money(r.arv)} />
          <Row k="Max offer (70% − repairs)" v={money(r.maxOffer)} strong />
          <Row k="Loan from the seller" v={money(r.loan)} />
          <Row k="Monthly payment" v={money(r.payment)} />
          <Row k={`Balloon due in year ${value.balloonYears}`} v={money(r.balloon)} />
          <Row k="Cash to open" v={money(r.cashToOpen)} />
        </div>
      </Verdict>
    </div>
  );
}
