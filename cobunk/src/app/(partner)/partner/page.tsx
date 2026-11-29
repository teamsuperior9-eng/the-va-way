"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePartner } from "@/lib/partner-app";
import { greeting } from "@/lib/member-home";
import { callName, shortDay } from "@/lib/partner-clients";
import { MIcon, Ring, SectionTitle, EmptyState } from "@/components/member/kit";
import { JourneyArt } from "@/components/partner/art";
import { ClientCard } from "@/components/partner/kit";
import { BedCard, GettingStarted, NeedsYou, Tours } from "@/components/partner/Cards";
import { PortalPhone } from "@/components/partner/PortalPhone";

export default function PartnerHome() {
  const p = usePartner();
  const [now, setNow] = useState<Date | null>(null);
  // The greeting and the date are only known in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setNow(new Date()), []);

  const active = p.clients.filter((c) => c.stage === "active");
  const housed = p.clients.filter((c) => c.stage === "housed");
  const beds = p.page.beds.reduce((n, b) => n + b.count, 0);
  const openNow = p.page.beds.filter((b) => b.when === "Open now").reduce((n, b) => n + b.count, 0);
  // The furthest a client in progress has got, for the road's milestones.
  const furthest = active.reduce((m, c) => Math.max(m, c.step + 1), housed.length ? 6 : 0);
  const total = p.clients.filter((c) => c.stage === "active" || c.stage === "housed").length;
  const shown = [...active, ...housed].slice(0, 6);

  return (
    <>
      <section className="mp-hero mp-rise" aria-label="Welcome">
        <div className="mp-drift-a absolute -right-12 -top-14 h-48 w-48 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="mp-drift-b absolute -bottom-20 -left-10 h-44 w-44 rounded-full bg-[#4fd1a1]/10 blur-2xl" aria-hidden="true" />
        <div className="relative px-5 pt-5 lg:px-7 lg:pt-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[13px] text-white/70">{now ? now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : " "}</p>
              <h1 className="mp-title mt-0.5 text-[26px] text-white lg:text-[32px]">{now ? greeting(now.getHours()) : "Hello"}, {callName(p.page.name)}</h1>
              <p className="mt-1 text-[13.5px] text-white/80">Your clients&apos; road to a room at {p.page.orgName}</p>
              <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold">
                <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                  {openNow ? <span className="absolute inset-0 animate-ping rounded-full bg-[#4fd1a1]" /> : null}
                  <span className={`relative h-1.5 w-1.5 rounded-full ${openNow ? "bg-[#4fd1a1]" : "bg-[var(--gold)]"}`} />
                </span>
                {openNow ? `${openNow} ${openNow === 1 ? "bed" : "beds"} open now` : beds ? `${beds} ${beds === 1 ? "bed" : "beds"} opening soon` : "Waitlist open"}
              </span>
            </div>
            <Link href="/partner/clients" className="mp-tap flex-none rounded-full no-underline" aria-label={`${housed.length} of ${total} clients housed`}>
              <Ring value={total ? housed.length / total : 0} size={84} stroke={7} color="#ffffff" track="rgba(255,255,255,.18)" glow>
                <span className="mp-num mp-title text-[21px] text-white">{housed.length}/{total}</span>
                <span className="mt-0.5 text-[9px] font-semibold leading-tight text-white/75">housed</span>
              </Ring>
            </Link>
          </div>
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            <Link href="/partner/clients" className="mp-glass mp-tap px-3 py-2.5 text-white no-underline">
              <span className="block text-[11px] text-white/70">In progress</span>
              <span className="mp-num block text-[19px] font-extrabold">{active.length}</span>
            </Link>
            <Link href="/partner/beds" className="mp-glass mp-tap px-3 py-2.5 text-white no-underline">
              <span className="block text-[11px] text-white/70">Open beds</span>
              <span className="mp-num block text-[19px] font-extrabold">{beds}</span>
            </Link>
            <Link href="/partner/refer" className="mp-tap flex flex-col justify-center rounded-[18px] bg-white px-3 py-2.5 no-underline shadow-[0_10px_22px_-12px_rgba(0,0,0,.6)]" style={{ color: "var(--acc-ink)" }}>
              <MIcon name="plus" size={18} stroke={2.8} />
              <span className="mt-0.5 block text-[13px] font-extrabold leading-tight">Refer a client</span>
            </Link>
          </div>
        </div>
        <JourneyArt className="relative mt-1 block h-[112px] w-full lg:h-[140px]" reached={furthest} />
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <NeedsYou />
          <section className="flex flex-col gap-2" aria-label="Your clients">
            <SectionTitle action={p.clients.length ? <Link href="/partner/clients" className="mp-link">All clients<MIcon name="right" size={14} /></Link> : undefined}>Your clients</SectionTitle>
            {p.pending.length ? (
              <ul className="flex flex-col gap-2">
                {p.pending.map((x) => (
                  <li key={x.id} className="mp-card flex items-center gap-3 p-3 text-[14px]">
                    <span className="mp-ico y h-9 w-9"><MIcon name="send" size={16} /></span>
                    <b className="min-w-0 flex-1 truncate">{x.name}</b>
                    <span className="text-[12.5px] text-[var(--muted)]">Sent {shortDay(x.sentOn)}</span>
                    <span className="chip">On its way</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {shown.length ? (
              <div className="grid gap-3 sm:grid-cols-2">{shown.map((c, i) => <ClientCard key={c.id} c={c} i={i} />)}</div>
            ) : !p.pending.length ? (
              <EmptyState icon="user" title="No clients yet" text="Refer a client and follow every step to their room here: application, documents, screening, agreement and move-in." action={<Link href="/partner/refer" className="mp-big mp-tap px-5 no-underline">Refer a client</Link>} />
            ) : null}
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <GettingStarted />
          {p.page.notices?.length ? (
            <Link href="/partner/notices" className="mp-card mp-lift mp-rise flex items-center gap-3 border-l-4 !border-l-[var(--red)] p-4 no-underline">
              <span className="mp-ico r h-11 w-11"><MIcon name="calendar" size={20} /></span>
              <span className="min-w-0 flex-1">
                <b className="block text-[14.5px]">{p.page.notices.length === 1 ? `${p.page.notices[0].name}'s membership is ending` : `${p.page.notices.length} memberships ending`}</b>
                <span className="block text-[12.5px] text-[var(--muted)]">{p.page.notices.length === 1 ? `Moves out ${shortDay(p.page.notices[0].moveOutOn)}` : "See the move-out dates"}</span>
              </span>
              <MIcon name="right" size={16} className="text-[var(--faint)]" />
            </Link>
          ) : null}
          <section className="flex flex-col gap-2" aria-label="Open beds">
            <SectionTitle action={p.page.beds.length ? <Link href="/partner/beds" className="mp-link">All beds<MIcon name="right" size={14} /></Link> : undefined}>Open beds</SectionTitle>
            {p.page.beds.length ? (
              <ul className="flex flex-col gap-3">{p.page.beds.slice(0, 2).map((b, i) => <BedCard key={b.key} b={b} i={i} />)}</ul>
            ) : (
              <EmptyState icon="house" tone="y" title="No open beds right now" text="You can still refer a client: they go on the waitlist for the next bed." />
            )}
          </section>
          <Tours />
          <section className="mp-card po-card" aria-label="Keep it on your phone">
            <PortalPhone beds={beds} clients={total} company={p.page.orgName} />
            <div className="min-w-0">
              <b className="block text-[15px]">Keep it on your phone</b>
              <p>Open this page on your phone, then Share › Add to Home Screen. It opens like an app, with your clients and the open beds a tap away.</p>
              {p.picker && now ? <p>Caseworkers sign in at <span className="po-url">{window.location.origin}/signin</span>. Invite each one from their agency&apos;s card in Referral partners.</p> : null}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
