"use client";

// Today › Alerts: what happened that you should know about, newest first, urgent ones on top. The bell in
// the sidebar counts the new ones. Who gets which alert, and by email or text too, is in Settings › Alerts.

import Link from "next/link";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { markAlertsSeen, useMyAlerts } from "@/lib/alerts-seen";
import { useAccount } from "@/lib/cloud/auth";
import { DEF, alertsFor, type Alert, type AlertGroup, type AlertKey } from "@/lib/alerts";
import { ago, Empty } from "@/components/ui";

const GROUPS: ("All" | AlertGroup)[] = ["All", "Houses", "Members", "Leads", "Money", "System"];

function how(a: Alert): string {
  const parts: string[] = [];
  if (a.email) parts.push(a.sent?.email ? "emailed" : "email on its way");
  if (a.text) parts.push(a.sent?.text ? "texted" : "text on its way");
  return parts.join(" · ");
}

export default function AlertsFeed() {
  const { state } = useStore();
  const { role, alerts: mine, seen, latest } = useMyAlerts(state);
  // A sample company has no server: nothing is emailed or texted, so say nothing about it.
  const cloud = !!useAccount()?.orgId;
  const [group, setGroup] = useState<(typeof GROUPS)[number]>("All");
  const [everyone, setEveryone] = useState(false);
  // What was new when you opened the page stays marked until you leave.
  const [newSince] = useState(() => (typeof window === "undefined" ? seen : localStorage.getItem(`cobunk.alertsSeen.${state.org.id}`) ?? ""));
  const orgId = state.org.id;
  useEffect(() => { const t = setTimeout(() => markAlertsSeen(orgId, latest), 1500); return () => clearTimeout(t); }, [orgId, latest]);

  const list = (everyone ? alertsFor(state, "all") : mine).filter((a) => group === "All" || DEF[a.kind as AlertKey]?.group === group);
  const since = state.settings.alertsSince;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto">Alerts</h3>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Show">
            {GROUPS.map((g) => <button key={g} className={`btn sm ${group === g ? "pri" : "ghost"}`} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
          </div>
        </div>
        {role !== "all" ? (
          <label className="check text-[13.5px]"><input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} /><span>Show the whole team&apos;s alerts, not just the ones for you ({role})</span></label>
        ) : null}

        {list.length ? (
          <ul className="flex flex-col">
            {list.map((a) => {
              const isNew = a.at > newSince;
              return (
                <li key={a.id} className={`flex items-start gap-3 border-t border-[#eef2f0] py-3 first:border-t-0 ${a.urgent ? "rounded-[12px] border-t-0 bg-[var(--red-l)] px-3" : ""}`}>
                  <span className={`mt-[7px] h-[9px] w-[9px] flex-none rounded-full ${a.urgent ? "bg-[#f04438]" : isNew ? "bg-[var(--acc)]" : "bg-[#cfdad5]"}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="text-[14px]">{a.title}</b>
                      {a.urgent ? <span className="chip r">Urgent</span> : isNew ? <span className="chip g">New</span> : null}
                    </div>
                    {a.body ? <p className="muted mt-[2px] text-[13px]">{a.body}</p> : null}
                    <p className="faint mt-1 text-[12px]">{ago(a.at)} · {DEF[a.kind as AlertKey]?.label ?? "Alert"}{cloud && how(a) ? ` · ${how(a)}` : ""}{a.sent?.note ? ` · ${a.sent.note}` : ""}</p>
                  </div>
                  <Link href={a.url} className="btn sm flex-none">Open</Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title="Nothing to know about right now">
            {since ? "When a member reports a problem, an application comes in, rent is late or a bed opens, it shows here." : "Alerts start now. From here on, what you should know about shows here."}
          </Empty>
        )}
      </section>

      <aside className="flex flex-col gap-4">
        <section className="card flex flex-col gap-2 text-[13.5px]">
          <h3>How alerts reach you</h3>
          <p className="muted">Each alert goes to the team roles it&apos;s for, here and, if you choose, by email and text. Emergencies at a house text right away, even in quiet hours.</p>
          <Link href="/settings/alerts" className="btn sm self-start">Choose who gets what</Link>
        </section>
        <section className="card flex flex-col gap-2 text-[13.5px]">
          <h3>Referral partners</h3>
          <p className="muted">When a bed opens, your referral partners hear about it by email, text or their partner portal, as each one chooses.</p>
          <Link href="/partners" className="btn sm self-start">Your partners</Link>
        </section>
      </aside>
    </div>
  );
}
