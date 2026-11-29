"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { leadRows, type LeadRow } from "@/lib/leads";
import { postSite, updatePost } from "@/lib/ops-grow";
import { addDays, dayString } from "@/lib/ops";
import { SOURCE_LABEL, money } from "@/components/ui";
import { Picture, photoOf, useMinute } from "./parts";
import { areaClass, yearOf } from "@/lib/area-class";

/** New finds, plus houses the helpers saved in the last 3 days that nobody has reached out about yet. */
export function freshRows(rows: LeadRow[], now: string | null): LeadRow[] {
  const since = now ? addDays(dayString(new Date(now)), -2) : "";
  return rows
    .filter((r) => r.stage === "found" || (r.stage === "contact" && !!r.lead && r.lead.attempts === 0 && r.post?.status !== "messaged" && !!since && dayString(new Date(r.lead.createdAt)) >= since))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Find leads › Fresh finds: what came in and hasn't been looked at, newest first, with the deal check on each. */
export function FreshFinds({ onDone }: { onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const now = useMinute();
  const finds = useMemo(() => freshRows(leadRows(state), now), [state, now]);

  return (
    <section className="hn-sec" aria-labelledby="hn-fresh">
      <div className="hn-sec-h">
        <div><p className="hn-eyebrow">Fresh finds</p><h2 id="hn-fresh">New houses to look at</h2></div>
        {finds.length ? <Link className="hn-link" href="/leads">All of them in Leads →</Link> : null}
      </div>
      {finds.length ? (
        <ul className="hn-finds">
          {finds.slice(0, 12).map((r) => {
            const who = r.post?.who ?? (r.house?.listing?.contactKind ? "agent" : undefined);
            const agent = who === "agent";
            const room = who === "not_house";
            const stamp = agent ? { cls: "r", text: "Listed by an agent" } : room ? { cls: "", text: "A single room" } : { cls: r.check.tone === "g" ? "g" : "", text: r.check.label };
            const open = `/leads?sel=${encodeURIComponent(r.key)}`;
            const age = now ? areaClass(yearOf(r.house, r.post), now) : null;
            return (
              <li key={r.key} className="hn-find">
                <Picture seed={r.house?.id ?? r.key} photo={photoOf(r.house, r.post)} alt={r.title} dim={agent} />
                <div className="hn-shade" />
                <span className="hn-badge">{r.post ? postSite(r.post) : SOURCE_LABEL[r.source]}{who === "owner" ? " · by owner" : ""}</span>
                <span className={`hn-stamp ${stamp.cls}`}>{stamp.text}</span>
                <div className="hn-find-b">
                  {age ? <span className={`hn-cls ${age.cls}`}>{age.tag}</span> : null}
                  <h4>{r.title}</h4>
                  <p className="hn-facts">{r.sub.replace(/ · \$[\d,]+\/mo/, "") || "Details not known yet"}</p>
                  <div className="hn-rent">
                    <b>{r.rent ? money(r.rent) : "Rent?"}</b>
                    <span>{r.rent ? "/mo" : ""}{agent ? " · the book contacts owners only" : r.check.profit && r.check.profit > 0 ? ` · about ${money(r.check.profit)} a month for you` : ""}</span>
                  </div>
                  <div className="hn-find-acts">
                    {agent || room ? <Link className="btn sm" href={open}>Look at it</Link> : <Link className="btn sm gold" href={open}>Message the owner</Link>}
                    {r.post && !r.lead ? (
                      <button type="button" className="hn-skip" onClick={() => { act((s) => updatePost(s, r.post!.id, { status: "skipped" })); onDone(`Skipped ${r.title}. It's under Not a fit in Leads.`); }}>Skip</button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hn-empty">Nothing new to look at. Open your search from What to look for, or drop a listing in below. Everything you save shows here first.</p>
      )}
    </section>
  );
}
