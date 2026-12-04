"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useMember } from "@/lib/member";
import { memberRent } from "@/lib/portal";
import { firstName, greeting, rentRing } from "@/lib/member-home";
import { Emergency } from "@/components/MemberShell";
import { ManagerCard, RentCard, RepairItem, ToSign } from "@/components/MemberParts";
import { AttentionBanner, GettingStarted, Shortcuts } from "@/components/member/Cards";
import { Chores } from "@/components/member/Chores";
import { PayLinks } from "@/components/member/Pay";
import { NightStreet } from "@/components/member/art";
import { EmptyState, MIcon, Ring, SectionTitle } from "@/components/member/kit";
import { fmtDate, money } from "@/components/ui";

export default function MemberHome() {
  const { portal, repairs } = useMember();
  const open = repairs.filter((r) => r.status !== "done");
  return (
    <>
      <Hero />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <AttentionBanner />
          <GettingStarted />
          <ToSign />
          <RentCard />
          <PayLinks openOnly />
          <section className="flex flex-col gap-2.5" aria-label="Repairs">
            <SectionTitle action={<Link href="/my/repairs" className="mp-link !text-[13px]">Report a problem</Link>}>Repairs</SectionTitle>
            {open.length ? (
              <ul className="mp-card mp-rise flex flex-col divide-y divide-[var(--line)] overflow-hidden">
                {open.slice(0, 3).map((r, i) => <RepairItem key={r.id} r={r} i={i} />)}
              </ul>
            ) : (
              <EmptyState
                icon="wrench"
                title="Nothing broken"
                text={`Something not working? Tell ${portal.orgName} here and follow along until it's fixed.`}
                action={<Link href="/my/repairs" className="btn sm pri mp-tap">Report a problem</Link>}
              />
            )}
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Shortcuts />
          <Chores />
          <ManagerCard />
          <Emergency />
        </div>
      </div>
    </>
  );
}

/** The night-sky card: hello, your rent ring, and your house with your window lit. */
function Hero() {
  const { portal, today } = useMember();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date());
  }, []);
  const rent = memberRent(portal, today);
  const ring = rentRing(portal, today);
  const late = !!rent?.late.length && portal.account?.payer !== "agency";
  const status = late
    ? { text: "Rent is late", dot: "bg-[#ff8a8a]", live: true }
    : rent && rent.owedTotal > 0 && portal.account?.payer !== "agency"
      ? { text: "Rent is due", dot: "bg-[var(--gold)]", live: true }
      : { text: portal.toSign?.length ? "A document to sign" : "All good at home", dot: "bg-[#4fd1a1]", live: !!portal.toSign?.length };
  const chore = portal.cleaning?.mine[0];
  return (
    <section className={`mp-hero mp-rise ${late ? "late" : ""}`} aria-label="Welcome">
      <div className="mp-drift-a absolute -right-12 -top-14 h-48 w-48 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
      <div className="mp-drift-b absolute -bottom-20 -left-10 h-44 w-44 rounded-full bg-[#4fd1a1]/10 blur-2xl" aria-hidden="true" />
      <div className="relative px-5 pt-5 lg:px-7 lg:pt-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] text-white/70">{now ? fmtDate(today, { weekday: "long", month: "long", day: "numeric" }) : " "}</p>
            <h1 className="mp-title mt-0.5 text-[26px] text-white lg:text-[32px]">{now ? greeting(now.getHours()) : "Hello"}, {firstName(portal.name)}</h1>
            {portal.house ? <p className="mt-1 truncate text-[13.5px] text-white/80">{portal.house.address}{portal.house.bed ? ` · ${portal.house.bed}` : ""}</p> : null}
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold">
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                {status.live ? <span className={`absolute inset-0 animate-ping rounded-full ${status.dot}`} /> : null}
                <span className={`relative h-1.5 w-1.5 rounded-full ${status.dot}`} />
              </span>
              {status.text}
            </span>
          </div>
          <Link href="/my/rent" className="mp-tap flex-none rounded-full no-underline" aria-label={`Rent: ${ring.big} ${ring.small}`}>
            <Ring value={ring.progress} size={84} stroke={7} color={late ? "#ff8a8a" : "#ffffff"} track="rgba(255,255,255,.18)" glow>
              <span className="mp-num mp-title text-[21px] text-white">{ring.big}</span>
              <span className="mt-0.5 max-w-[60px] text-[9px] font-semibold leading-tight text-white/75">{ring.small}</span>
            </Ring>
          </Link>
        </div>
        <div className="relative mt-4 grid grid-cols-2 gap-2">
          <Link href="/my/rent" className="mp-glass mp-tap px-3 py-2.5 text-white no-underline">
            <span className="flex items-center justify-between text-[11px] text-white/70">{rent && rent.owedTotal > 0 ? "To pay now" : "Next rent"} <MIcon name="right" size={12} /></span>
            <span className="mp-num block text-[17px] font-extrabold">{rent ? (rent.owedTotal > 0 ? money(rent.owedTotal) : rent.next ? money(rent.next.amount - rent.next.paid) : "Paid up") : "Not set up"}</span>
            {rent?.next && !rent.owedTotal ? <span className="block text-[11px] text-white/70">{fmtDate(rent.next.due, { month: "short", day: "numeric" })}</span> : null}
          </Link>
          <Link href={chore ? "/my/house#chores" : "/my/house"} className="mp-glass mp-tap px-3 py-2.5 text-white no-underline">
            <span className="flex items-center justify-between text-[11px] text-white/70">{portal.cleaning ? "Your chore" : "Your house"} <MIcon name="right" size={12} /></span>
            <span className="block truncate text-[15px] font-extrabold">{portal.cleaning ? chore ?? "Week off" : portal.house?.city || "See it"}</span>
            {portal.cleaning ? <span className="block text-[11px] text-white/70">this week</span> : null}
          </Link>
        </div>
      </div>
      <NightStreet className="relative mt-1 block h-[112px] w-full lg:h-[140px]" />
    </section>
  );
}
