"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { alertTitle, recentAlerts } from "@/lib/inbound-email";
import { when } from "./when";

/** Zillow saved-search alerts received this week: their listings are New finds, not replies. */
export function ZillowAlerts() {
  const { state } = useStore();
  const [now] = useState(() => new Date().toISOString());
  const alerts = recentAlerts(state, now);
  if (!alerts.length) return null;
  return (
    <section className="card flex flex-col gap-3" aria-label="Zillow alerts">
      {alerts.map((a) => (
        <div key={a.id} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="mr-auto text-[16px]">{alertTitle(a.added)}{a.posts.some((p) => p.sample) ? <span className="chip y ml-2 align-middle">Sample</span> : null}</h3>
            <span className="faint text-[12px]">{when(a.at)}</span>
            <Link className="btn sm" href="/leads/find">Open Find leads</Link>
          </div>
          {a.posts.length ? (
            <ul className="flex flex-col gap-1.5 text-[13.5px]">
              {a.posts.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[12px] bg-[#f4f8f6] px-3 py-2">
                  <b className="mr-auto min-w-0 break-words">{p.address ? `${p.address}${p.city ? `, ${p.city}` : ""}` : p.title}</b>
                  <span className="muted">{[p.rent ? `$${p.rent.toLocaleString("en-US")}/mo` : "", p.bedrooms ? `${p.bedrooms} bd` : "", p.bathrooms ? `${p.bathrooms} ba` : "", p.sqft ? `${p.sqft.toLocaleString("en-US")} sqft` : ""].filter(Boolean).join(" · ")}</span>
                  {p.url && !p.sample ? <a className="underline" href={p.url} target="_blank" rel="noreferrer noopener">Open on Zillow</a> : p.sample ? <span className="faint" title={p.url}>Sample: the link goes nowhere</span> : null}
                </li>
              ))}
            </ul>
          ) : <p className="faint text-[13px]">{a.text}</p>}
          <p className="faint text-[12.5px]">Check &ldquo;Listed by&rdquo; on Zillow before you send a message yourself. CoBunk doesn&apos;t open Zillow or send anything.</p>
        </div>
      ))}
    </section>
  );
}
