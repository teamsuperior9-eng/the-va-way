"use client";

// On a house: members with written notice running, soonest move-out first, with the countdown.
// On the move-out date, the move-out starts from here or from the member's page.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { countdownLabel, daysLeft, noticesAt, startMoveOut, stayOf } from "@/lib/membership-end";
import { fmtDate, useToast } from "@/components/ui";
import type { House } from "@/lib/types";

export function HouseNotices({ house }: { house: House }) {
  const { state, act } = useStore();
  const toast = useToast();
  const [today] = useState(() => dayString(new Date()));
  const list = noticesAt(state, house.id);
  if (!list.length) return null;
  return (
    <section className="card flex flex-col gap-3" aria-label="Memberships ending">
      <h3>Memberships ending</h3>
      <ul className="flex flex-col gap-2">
        {list.map(({ member, notice: n }) => {
          const left = daysLeft(n, today);
          return (
            <li key={n.id} className="flex flex-wrap items-center gap-2 text-[14px]">
              <Link className="font-semibold underline" href={`/people/${member.id}`}>{member.name}</Link>
              <span className="faint">{stayOf(state, member.id)?.bed ?? ""} · moves out {fmtDate(n.moveOutOn)} · notice from {n.by === "member" ? "them" : "the company"}</span>
              <span className={`chip ml-auto ${left <= 0 ? "r" : left <= 7 ? "y" : "b"}`}>{countdownLabel(n, today)}</span>
              {left <= 0 ? (
                <button className="btn sm pri" onClick={() => { if (confirm(`Start the move-out for ${member.name}? The bed turns over, their rent ends and the deposit's return date is set.`)) { act((s, t) => startMoveOut(s, member.id, n.id, t)); toast.show("Move-out started. The house manager has the turnover task."); } }}>Start the move-out</button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
