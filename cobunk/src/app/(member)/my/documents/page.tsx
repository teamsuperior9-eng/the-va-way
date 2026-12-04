"use client";

import Link from "next/link";
import { useMember } from "@/lib/member";
import { ToSign } from "@/components/MemberParts";
import { SpotArt } from "@/components/member/art";
import { EmptyState, MIcon, PageHeader, SectionTitle } from "@/components/member/kit";
import { fmtDate } from "@/components/ui";

export default function MemberDocuments() {
  const { portal } = useMember();
  const waiting = portal.toSign?.length ?? 0;
  const signed = portal.signed ?? [];
  return (
    <>
      <PageHeader title="Documents" subtitle="What to sign, and what you've signed." />
      <section className="mp-card mp-rise flex items-center gap-4 px-5 py-4" aria-label="Summary">
        <SpotArt kind="doc" size={80} />
        <div className="grid flex-1 grid-cols-2 gap-2">
          <div className="mp-soft px-3 py-2.5">
            <div className="mp-num mp-title text-[24px]">{waiting}</div>
            <div className="text-[12px] font-bold text-[var(--muted)]">to sign</div>
          </div>
          <div className="mp-soft px-3 py-2.5">
            <div className="mp-num mp-title text-[24px]">{signed.length}</div>
            <div className="text-[12px] font-bold text-[var(--muted)]">signed</div>
          </div>
        </div>
      </section>
      <ToSign />
      <section className="flex flex-col gap-2.5" aria-label="Signed">
        <SectionTitle>Signed</SectionTitle>
        {signed.length ? (
          <ul className="mp-card mp-rise flex flex-col divide-y divide-[var(--line)] overflow-hidden">
            {signed.map((d, i) => (
              <li key={`${d.title}-${d.signedOn}-${i}`} className="mp-slide flex items-center gap-3 px-4 py-3" style={{ ["--i" as string]: i }}>
                <span className="mp-ico g h-10 w-10"><MIcon name="checkCircle" size={18} /></span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[14.5px]">{d.title}</b>
                  <span className="text-[12.5px] text-[var(--faint)]">Signed {fmtDate(d.signedOn, { month: "short", day: "numeric", year: "numeric" })}</span>
                </span>
                {d.token ? <Link className="btn sm mp-tap" href={`/sign/${d.token}`}>Open</Link> : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="file" title="Nothing signed yet" text={`When ${portal.orgName} sends you something to sign, it shows here. You read it and sign it on your phone.`} />
        )}
      </section>
    </>
  );
}
