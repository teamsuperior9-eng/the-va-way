"use client";

import { SearchPanel } from "@/components/leads/hunt/SearchPanel";
import { HelperRows } from "@/components/leads/hunt/HelperRows";
import "@/components/leads/hunt/hunt.css";

/** Leads › What to look for: the search every site opens with, and the helpers turned on and off. */
export default function WhatToLookForPage() {
  return (
    <div className="hn hn-first">
      <SearchPanel />
      <HelperRows />
    </div>
  );
}
