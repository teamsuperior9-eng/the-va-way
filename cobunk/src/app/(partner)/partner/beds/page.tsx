"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePartner } from "@/lib/partner-app";
import { EmptyState, PageHeader, Segmented, usd } from "@/components/member/kit";
import { BedCard, markStart, Tours } from "@/components/partner/Cards";
import { BedAlerts } from "@/components/partner/BedAlerts";

type Show = "all" | "now" | "soon";

export default function BedsPage() {
  const p = usePartner();
  const [show, setShow] = useState<Show>("all");
  useEffect(() => markStart(p.page.personId, "beds"), [p.page.personId]);

  const beds = p.page.beds;
  const now = beds.filter((b) => b.when === "Open now");
  const list = show === "now" ? now : show === "soon" ? beds.filter((b) => b.when !== "Open now") : beds;
  const cities = useMemo(() => [...new Set(beds.map((b) => b.city))], [beds]);
  const prices = beds.map((b) => b.price);
  const count = (xs: typeof beds) => xs.reduce((n, b) => n + b.count, 0);

  return (
    <>
      <PageHeader title="Open beds" subtitle="Furnished shared rooms. Utilities, Wi-Fi and monthly deep cleaning included." />
      {beds.length ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Stat big={String(count(now))} small="open now" tone="g" />
            <Stat big={String(count(beds) - count(now))} small="opening soon" tone="y" />
            <Stat big={prices.length ? (Math.min(...prices) === Math.max(...prices) ? usd(prices[0]) : `${usd(Math.min(...prices))}+`) : "-"} small="a month" tone="n" />
          </div>
          {cities.length > 1 ? <p className="text-[13px] text-[var(--muted)]">In {cities.join(", ")}.</p> : null}
          <Segmented<Show> label="Which beds" value={show} onChange={setShow} options={[{ id: "all", label: "All", count: count(beds) }, { id: "now", label: "Open now", count: count(now) }, { id: "soon", label: "Soon", count: count(beds) - count(now) }]} />
          {list.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((b, i) => <BedCard key={b.key} b={b} i={i} />)}</ul>
          ) : (
            <EmptyState icon="house" tone="y" title={show === "now" ? "Nothing open today" : "Nothing opening soon"} text="Switch to All to see every bed." />
          )}
          <Tours />
          <p className="text-[12.5px] text-[var(--faint)]">Addresses show the street, not the house number. The team shares the full address with your client once there&apos;s a bed for them.</p>
        </>
      ) : (
        <EmptyState icon="house" tone="y" title="No open beds right now"
          text="You can still refer a client: they go on the waitlist, and the team reaches out when a bed opens."
          action={<Link href="/partner/refer" className="mp-big mp-tap px-5 no-underline">Refer a client</Link>} />
      )}
      <BedAlerts />
    </>
  );
}

function Stat({ big, small, tone }: { big: string; small: string; tone: "g" | "y" | "n" }) {
  const bg = tone === "g" ? "from-[#e8f8f1]" : tone === "y" ? "from-[#fdf6dc]" : "from-[#eef2f0]";
  return (
    <div className={`mp-card mp-pop bg-gradient-to-br ${bg} to-white px-3 py-3`}>
      <span className="mp-num mp-title block text-[22px]">{big}</span>
      <span className="text-[12px] font-semibold text-[var(--muted)]">{small}</span>
    </div>
  );
}
