"use client";

import { useState } from "react";
import type { BuyInputs, LeaseInputs } from "@/lib/deal-math";
import { BuyCalc, LeaseCalc } from "@/components/DealCalc";

const LEASE: LeaseInputs = { rooms: 4, peoplePerRoom: 1, pricePerPerson: 950, vacancyPct: 5, rent: 1600, utilities: 250, deposit: 1600, furnishing: 2200, otherStartup: 250 };
const BUY: BuyInputs = { rooms: 4, peoplePerRoom: 1, pricePerPerson: 950, vacancyPct: 5, comps: [180000, 175000, 190000], repairs: 10000, askingPrice: 120000, down: 10000, years: 10, ratePct: 0, balloonYears: 5, utilities: 250, taxesInsurance: 300, furnishing: 2200 };

export default function AnalyzePage() {
  const [mode, setMode] = useState<"lease" | "buy">("lease");
  const [lease, setLease] = useState(LEASE);
  const [buy, setBuy] = useState(BUY);
  return (
    <div className="card flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2>Quick deal check</h2>
          <p className="muted mt-1 text-sm">Try numbers on any house before it&apos;s a lead. To save numbers to a house, run them inside its deal.</p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Lease or buy">
          <button className={`btn sm ${mode === "lease" ? "pri" : ""}`} aria-pressed={mode === "lease"} onClick={() => setMode("lease")}>Lease the house</button>
          <button className={`btn sm ${mode === "buy" ? "pri" : ""}`} aria-pressed={mode === "buy"} onClick={() => setMode("buy")}>Buy with seller financing</button>
        </div>
      </div>
      {mode === "lease" ? <LeaseCalc value={lease} onChange={setLease} /> : <BuyCalc value={buy} onChange={setBuy} />}
    </div>
  );
}
