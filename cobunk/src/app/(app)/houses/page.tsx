"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { bedsOf } from "@/lib/ops";
import type { HouseStatus } from "@/lib/types";
import { HouseChip, money, Windows } from "@/components/ui";

const GROUPS: { title: string; statuses: HouseStatus[]; note: string }[] = [
  { title: "Running", statuses: ["full", "open"], note: "Members living here and paying rent" },
  { title: "Launching", statuses: ["launching"], note: "Signed. Getting ready to open beds" },
  { title: "In a deal", statuses: ["deal"], note: "Being worked in Deals" },
  { title: "Leads", statuses: ["lead"], note: "In House hunt" },
];

export default function HousesPage() {
  const { state } = useStore();
  return (
    <div className="flex flex-col gap-6">
      {GROUPS.map((g) => {
        const list = state.houses.filter((h) => g.statuses.includes(h.status));
        if (!list.length) return null;
        return (
          <section key={g.title} className="flex flex-col gap-3">
            <div className="flex items-baseline gap-3">
              <h2>{g.title}</h2>
              <span className="muted text-sm">{list.length} · {g.note}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((h) => {
                const b = bedsOf(h);
                const owner = state.people.find((p) => p.id === h.ownerId);
                return (
                  <Link key={h.id} href={`/houses/${h.id}`} className="card flex flex-col gap-3 !p-4 no-underline transition hover:-translate-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <b className="text-[16px]">{h.address}</b>
                        <div className="muted text-[13px]">{h.city} · {h.bedrooms} bd{h.bathrooms ? ` · ${h.bathrooms} ba` : ""}{owner ? ` · ${owner.name}` : ""}</div>
                      </div>
                      <HouseChip status={h.status} />
                    </div>
                    <Windows beds={h.rooms.flatMap((r) => r.beds)} light />
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                      {b.total ? <span><b>{b.filled}</b>/{b.total} beds</span> : null}
                      {b.rent ? <span><b>{money(b.rent)}</b> rent</span> : null}
                      {h.monthlyProfit ? <span className="text-[var(--acc-ink)]"><b>{money(h.monthlyProfit)}</b> profit</span> : null}
                      {b.late ? <span className="font-bold text-[#9b1c1c]">{b.late} late</span> : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
