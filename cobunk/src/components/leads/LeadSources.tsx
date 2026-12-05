"use client";

// House leads › Find leads: where leads come from, how many each source brought in, and which plan
// (Automations & AI) each one starts. Moved here from Automations & AI so sources live with the leads.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { sourceOf } from "@/lib/workflows";
import type { SourceKey } from "@/lib/workflow-types";

export const SOURCE_CARDS: { name: string; how: string; keys: SourceKey[]; setup: string }[] = [
  { name: "Facebook Marketplace and groups", how: "Pasted posts, or found by the finder", keys: ["facebook"], setup: "/leads/search" },
  { name: "Zillow", how: "Saved-search emails into your inbox, or pasted listings", keys: ["zillow"], setup: "/leads/search" },
  { name: "Craigslist", how: "Pasted listings", keys: ["craigslist"], setup: "/leads/find" },
  { name: "HotPads and other sites", how: "Pasted listings", keys: ["hotpads", "other_site"], setup: "/leads/find" },
  { name: "Website contact form", how: "The form on your own site", keys: ["website"], setup: "/settings/integrations" },
  { name: "Referrals", how: "Partners, caseworkers and owners you know", keys: ["referral"], setup: "/leads" },
  { name: "Mailer replies", how: "Calls and texts back from your mailers", keys: ["mailer", "records"], setup: "/leads" },
];

export function LeadSources() {
  const { state } = useStore();
  const [opened] = useState(() => Date.now());
  const week = new Date(opened - 7 * 86_400_000).toISOString();
  const month = new Date(opened - 30 * 86_400_000).toISOString();
  const starts = (keys: SourceKey[]) => state.workflows.filter((w) => w.status === "live" && w.published && (w.published.trigger.kind === "lead_messaged" || (w.published.trigger.kind === "lead_added" && (!w.published.trigger.source || keys.includes(w.published.trigger.source)))));
  const rows = SOURCE_CARDS.map((c) => {
    const leads = state.leads.filter((l) => c.keys.includes(sourceOf(state, l)));
    return { c, leads: leads.length, recent: leads.filter((l) => l.createdAt >= week).length, on: leads.some((l) => l.createdAt >= month), flows: starts(c.keys) };
  });
  const on = rows.filter((r) => r.on).length;
  return (
    <section className="hn-sec scroll-mt-4" id="lead-sources" aria-labelledby="hn-sources">
      <div className="hn-sec-h">
        <div>
          <p className="hn-eyebrow">Where they come from</p>
          <h2 id="hn-sources">Lead sources · {on} of {SOURCE_CARDS.length} bringing in leads</h2>
          <p>How many leads each source brought in, and which plan in Automations &amp; AI starts when one comes in.</p>
        </div>
        <Link className="btn sm" href="/automations?s=plans">Open Plans</Link>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ c, leads, recent, on: active, flows }) => (
          <div key={c.name} className="card flat flex flex-col gap-1 !p-4">
            <div className="flex items-center justify-between gap-2"><b>{c.name}</b><span className={`chip ${active ? "g" : "y"}`}>{active ? "Bringing in leads" : "Nothing in 30 days"}</span></div>
            <div className="text-[12.5px] text-[var(--muted)]">{c.how}{recent ? ` · ${recent} new in 7 days` : ""} · {leads} leads in all</div>
            <div className="text-[12.5px] text-[var(--muted)]">Starts: {flows.length ? flows.map((w) => w.name).join(", ") : "no plan yet"}</div>
            <div className="mt-1.5"><Link className="btn sm ghost" href={c.setup}>Set it up</Link></div>
          </div>
        ))}
      </div>
    </section>
  );
}
