"use client";

// The house's Plan & fund card: market research, the two-minute tour video, listings per platform,
// furnishing, add-on income and funding. Data: house.plan (house-plan.ts).

import { useState } from "react";
import type { House } from "@/lib/types";
import { useStore } from "@/lib/store";
import { addOnsTotal, furnishTotals, fundingTotals, planOf, researchStats } from "@/lib/house-plan";
import { money } from "@/components/ui";
import { Research } from "./Research";
import { TourVideo } from "./TourVideo";
import { Listings } from "./Listings";
import { Furnishing } from "./Furnishing";
import { AddOns } from "./AddOns";
import { Funding } from "./Funding";

type Tab = "research" | "tour" | "listings" | "furnish" | "addons" | "funding";

export function HousePlan({ h, start }: { h: House; start?: Tab }) {
  const { state } = useStore();
  const p = planOf(h);
  const st = researchStats(p.research);
  const ft = furnishTotals(p);
  const fu = fundingTotals(state, h);
  const ao = addOnsTotal(p);
  const tabs: { key: Tab; label: string; sub: string }[] = [
    { key: "research", label: "Market research", sub: st ? `${st.count} nearby · nicer rooms ${money(st.nicer)}` : "Not done" },
    { key: "tour", label: "Tour video", sub: p.tour ? "Saved" : "None yet" },
    { key: "listings", label: "Listings", sub: "4 platforms" },
    { key: "furnish", label: "Furnishing", sub: ft.count ? `${money(ft.planned)} of ${money(ft.budget)}` : "Not started" },
    { key: "addons", label: "Add-ons", sub: ao ? `${money(ao)}/mo` : "None yet" },
    { key: "funding", label: "Funding", sub: fu.raised ? (fu.gap ? `${money(fu.gap)} to find` : "Covered") : "Not started" },
  ];
  const [tab, setTab] = useState<Tab>(start ?? (st ? "tour" : "research"));

  return (
    <section className="card flex flex-col gap-4" id="plan">
      <h3>Plan &amp; fund</h3>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Plan and fund">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={`chip ${tab === t.key ? "dark" : ""}`} onClick={() => setTab(t.key)} title={t.sub}>
            {t.label}<span className="font-medium opacity-75">· {t.sub}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "research" ? <Research h={h} /> : null}
        {tab === "tour" ? <TourVideo h={h} /> : null}
        {tab === "listings" ? <Listings h={h} /> : null}
        {tab === "furnish" ? <Furnishing h={h} /> : null}
        {tab === "addons" ? <AddOns h={h} /> : null}
        {tab === "funding" ? <Funding h={h} /> : null}
      </div>
    </section>
  );
}
