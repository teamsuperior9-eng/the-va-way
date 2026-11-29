"use client";

import Link from "next/link";
import { useMember } from "@/lib/member";
import { Emergency } from "@/components/MemberShell";
import { ManagerCard } from "@/components/MemberParts";
import { Chores } from "@/components/member/Chores";
import { useRulesRead } from "@/components/member/Cards";
import { HouseArt } from "@/components/member/art";
import { EmptyState, MIcon, PageHeader, type MIconName } from "@/components/member/kit";

export default function MemberHouse() {
  const { portal } = useMember();
  const h = portal.house;
  return (
    <>
      <PageHeader title="Your house" subtitle={h ? `${h.address}${h.city ? `, ${h.city}` : ""}` : undefined} />
      {h ? (
        <section className="mp-card mp-rise overflow-hidden" aria-label="Your house">
          <div className="relative bg-[linear-gradient(180deg,#dff3ea_0%,#eef8f3_70%,#ffffff_100%)]">
            <HouseArt className="block h-[190px] w-full lg:h-[230px]" />
            {h.bed ? (
              <span className="mp-pop absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-[12.5px] font-extrabold shadow-[0_6px_16px_-8px_rgba(20,37,46,.4)]" style={{ ["--i" as string]: 4 }}>
                <span className="h-3 w-3 rounded-[3px] bg-[radial-gradient(circle_at_50%_35%,#fff2c4,#ffd45e_55%,#f5b533)] shadow-[0_0_8px_rgba(255,205,80,.9)]" aria-hidden="true" />
                Your bed: {h.bed}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
            <Fact icon="house" label="Address" value={h.address} />
            <Fact icon="home" label="City" value={h.city || "Not on file"} />
            <Fact icon="key" label="Your bed" value={h.bed || "Not set yet"} />
          </div>
        </section>
      ) : (
        <EmptyState icon="house" title="No house yet" text="You're not linked to a house yet. Ask your house manager." />
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Chores full />
          <Rules />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <ManagerCard />
          <nav aria-label="More about your stay" className="mp-card mp-rise flex flex-col divide-y divide-[var(--line)] overflow-hidden">
            <More href="/my/documents" icon="file" title="Your documents" text={portal.toSign?.length ? `${portal.toSign.length} waiting for your signature` : "What you've signed"} />
            <More href="/my/moving" icon="key" title="Moving in and out" text={portal.notice ? "Your move-out countdown" : "Your steps, and giving notice"} />
            <More href="/my/messages" icon="chat" title="Message the team" text="Questions about the house" />
          </nav>
          <Emergency />
        </div>
      </div>
    </>
  );
}

function Fact({ icon, label, value }: { icon: MIconName; label: string; value: string }) {
  return (
    <div className="mp-soft flex items-center gap-2.5 px-3 py-2.5 last:col-span-2 sm:last:col-span-1">
      <span className="mp-ico g h-8 w-8 !rounded-[10px]"><MIcon name={icon} size={15} /></span>
      <span className="min-w-0">
        <span className="block text-[11px] font-bold text-[var(--faint)]">{label}</span>
        <span className="block truncate text-[13.5px] font-bold">{value}</span>
      </span>
    </div>
  );
}

function More({ href, icon, title, text }: { href: string; icon: MIconName; title: string; text: string }) {
  return (
    <Link href={href} className="mp-tap flex items-center gap-3 px-4 py-3 no-underline hover:bg-[#f6faf8]">
      <span className="mp-ico g h-10 w-10"><MIcon name={icon} size={18} /></span>
      <span className="min-w-0 flex-1">
        <b className="block text-[14.5px] text-[var(--ink)]">{title}</b>
        <span className="block truncate text-[12.5px] text-[var(--muted)]">{text}</span>
      </span>
      <MIcon name="right" size={16} className="text-[var(--faint)]" />
    </Link>
  );
}

/** The house rules, with "I've read them" for the getting-started steps. */
function Rules() {
  const { portal } = useMember();
  const [read, markRead] = useRulesRead(portal.personId);
  return (
    <section className="mp-card pad mp-rise flex flex-col gap-3 scroll-mt-24" id="rules" aria-label="House rules">
      <div className="flex items-center gap-3">
        <span className="mp-ico b h-10 w-10"><MIcon name="list" size={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px]">House rules</h3>
          <p className="text-[12.5px] text-[var(--faint)]">Everyone in the house follows these.</p>
        </div>
      </div>
      {portal.rules.length ? (
        <>
          <ol className="flex flex-col gap-2">
            {portal.rules.map((r, i) => (
              <li key={i} className="mp-slide flex gap-3 rounded-[16px] bg-[#f6faf8] px-3 py-2.5 text-[14px]" style={{ ["--i" as string]: i }}>
                <span className="mp-num flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[var(--mint)] text-[12.5px] font-extrabold text-[var(--acc-ink)]">{i + 1}</span>
                <span><b>{r.t}</b>{r.d ? <span className="block text-[13px] text-[var(--muted)]">{r.d}</span> : null}</span>
              </li>
            ))}
          </ol>
          {read ? (
            <p className="mp-pop flex items-center gap-2 text-[13.5px] font-bold text-[var(--acc-ink)]"><MIcon name="checkCircle" size={18} /> You&apos;ve read the house rules. Thank you.</p>
          ) : (
            <button type="button" className="mp-big mp-tap" onClick={markRead}><MIcon name="check" size={18} /> I&apos;ve read the house rules</button>
          )}
        </>
      ) : <p className="text-[14px] text-[var(--muted)]">No house rules posted yet.</p>}
    </section>
  );
}
