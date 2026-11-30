"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { areaName, siteSearchOf } from "@/lib/site-search";

const n = (v: string) => Number(String(v).replace(/[$,\s]/g, "")) || 0;

// The search itself is changed in Leads › What to look for (components/leads/look).

/** Find leads: the search in one line, with the way to change it. */
export function SearchSummary() {
  const { state } = useStore();
  const { filters: f, areas } = siteSearchOf(state);
  const bits = [f.housesOnly ? "Houses" : "Any home", n(f.minBeds) ? `${n(f.minBeds)}+ bedrooms` : "", n(f.minSqft) ? `${n(f.minSqft).toLocaleString("en-US")}+ sq ft` : "", n(f.maxRent) ? `up to $${n(f.maxRent).toLocaleString("en-US")}` : "", f.ownersOnly ? "private owners" : ""].filter(Boolean).join(" · ");
  return (
    <p className="hn-strip">
      <span className="hn-label">Looking for</span>
      <b>{bits}</b>
      <span>in {areas.length ? <b>{areas.map(areaName).join(", ")}</b> : "no area yet"}</span>
      <Link className="hn-link" href="/leads/search">Change what to look for →</Link>
    </p>
  );
}
