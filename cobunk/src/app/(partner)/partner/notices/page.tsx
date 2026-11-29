"use client";

import Link from "next/link";
import { usePartner } from "@/lib/partner-app";
import { shortDay } from "@/lib/partner-clients";
import { daysBetween } from "@/lib/membership-end";
import { EmptyState, MIcon, PageHeader } from "@/components/member/kit";
import { CountdownArt } from "@/components/partner/art";

export default function NoticesPage() {
  const p = usePartner();
  const notices = p.page.notices ?? [];

  return (
    <>
      <PageHeader title="Notices" subtitle="Clients you placed whose membership is ending, so you can plan their next step in time." />
      {notices.length ? (
        <ul className="flex flex-col gap-3">
          {notices.map((n, i) => {
            const left = daysBetween(p.today, n.moveOutOn);
            const of = Math.max(1, daysBetween(n.givenOn, n.moveOutOn));
            return (
              <li key={n.id} className="mp-card mp-rise flex flex-col gap-3 p-4" style={{ ["--i" as string]: i }}>
                <div className="flex items-center gap-4">
                  <CountdownArt days={left} of={of} size={68} />
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[16px]">{n.name}</b>
                    <span className="block text-[13px] text-[var(--muted)]">{n.near}</span>
                    <span className="mt-1 block text-[13px] font-semibold">{left > 0 ? `Moves out ${shortDay(n.moveOutOn)}` : left === 0 ? "Moves out today" : `Was due to move out ${shortDay(n.moveOutOn)}`}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[12.5px]">
                  <div className="mp-soft px-3 py-2"><span className="block text-[var(--muted)]">Notice given</span><b>{shortDay(n.givenOn)}</b></div>
                  <div className="mp-soft px-3 py-2"><span className="block text-[var(--muted)]">Given by</span><b>{n.by === "member" ? "Your client" : p.page.orgName}</b></div>
                </div>
                <Link href="/partner/messages" className="btn mp-tap justify-center !gap-1.5"><MIcon name="chat" size={16} /> Talk to the team about it</Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon="calendar" title="No memberships ending" text="When a client you placed gives notice, or the house gives them notice, you'll see the move-out date and a countdown here." />
      )}
    </>
  );
}
