"use client";

// One person's full history, newest first, grouped by day (member-history.ts).

import Link from "next/link";
import { useState } from "react";
import { HISTORY_FILTERS, type HistoryItem, type HistoryKind } from "@/lib/member-history";

const DOT: Record<HistoryKind, string> = {
  joined: "#9fdcc4", step: "#119a6c", screening: "#1fa476", decision: "#0e2a30", skip: "#e9b949",
  document: "#3b82c4", payment: "#f5b533", deposit: "#f5b533", message: "#6fcaa6", call: "#6fcaa6",
  repair: "#e07a3f", notice: "#e9b949", automation: "#8b7fd6", note: "#9aa6a8",
};

const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export function Timeline({ items, limit = 40 }: { items: HistoryItem[]; limit?: number }) {
  const [f, setF] = useState("all");
  const [all, setAll] = useState(false);
  const kinds = HISTORY_FILTERS.find((x) => x.key === f)!.kinds;
  const shown = items.filter((x) => !kinds.length || kinds.includes(x.kind));
  const list = all ? shown : shown.slice(0, limit);
  const days: { day: string; items: HistoryItem[] }[] = [];
  for (const x of list) {
    const d = dayOf(x.at);
    if (days.at(-1)?.day === d) days.at(-1)!.items.push(x);
    else days.push({ day: d, items: [x] });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Show">
        {HISTORY_FILTERS.map((x) => {
          const n = x.kinds.length ? items.filter((i) => x.kinds.includes(i.kind)).length : items.length;
          if (!n && x.key !== "all") return null;
          return <button key={x.key} className={`btn sm ${f === x.key ? "pri" : "ghost"}`} aria-pressed={f === x.key} onClick={() => setF(x.key)}>{x.label} · {n}</button>;
        })}
      </div>
      {days.length ? (
        <ol className="flex flex-col gap-4">
          {days.map((d) => (
            <li key={d.day}>
              <div className="mb-1 text-[11.5px] font-bold uppercase tracking-[.08em] text-[#7a888c]">{d.day}</div>
              <ul className="relative ml-[5px] flex flex-col gap-3 border-l-2 border-[#e6ece9] pl-4">
                {d.items.map((x) => (
                  <li key={x.id} className="relative">
                    <span className="absolute -left-[22px] top-[5px] h-[10px] w-[10px] rounded-full ring-2 ring-white" style={{ background: DOT[x.kind] }} aria-hidden />
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      {x.href ? <Link className="text-[14px] font-semibold underline decoration-[#cfe0d8] underline-offset-4" href={x.href}>{x.text}</Link> : <span className="text-[14px] font-semibold">{x.text}</span>}
                      <span className="faint text-[12px]">{timeOf(x.at)}</span>
                    </div>
                    {x.detail ? <p className="muted mt-[2px] whitespace-pre-line text-[13px]">{x.detail}</p> : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      ) : <p className="faint text-sm">Nothing here yet.</p>}
      {shown.length > list.length ? <button className="btn sm self-start" onClick={() => setAll(true)}>Show all {shown.length}</button> : null}
    </div>
  );
}
