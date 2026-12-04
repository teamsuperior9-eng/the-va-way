"use client";

import Link from "next/link";
import { usePartner } from "@/lib/partner-app";
import { shortDay } from "@/lib/partner-clients";
import { EmptyState, MIcon, PageHeader, SectionTitle } from "@/components/member/kit";

export default function DocumentsPage() {
  const p = usePartner();
  const mine = p.page.toSign ?? [];
  const clientDocs = p.clients.flatMap((c) => c.docs.map((d) => ({ ...d, client: c })));
  const waiting = clientDocs.filter((d) => !d.signed);
  const signed = clientDocs.filter((d) => d.signed);

  return (
    <>
      <PageHeader title="Documents" subtitle="What's waiting for your signature, and where your clients' documents stand." />

      <section className="flex flex-col gap-2" aria-label="For you to sign">
        <SectionTitle>For you to sign</SectionTitle>
        {mine.length ? (
          <ul className="flex flex-col gap-2">
            {mine.map((d, i) => (
              <li key={d.token} className="mp-card mp-rise flex items-center gap-3 border-l-4 !border-l-[var(--gold)] p-4" style={{ ["--i" as string]: i }}>
                <span className="mp-ico y h-11 w-11"><MIcon name="pen" size={20} /></span>
                <span className="min-w-0 flex-1"><b className="block truncate text-[15px]">{d.title}</b><span className="text-[12.5px] text-[var(--muted)]">Sent {shortDay(d.sentOn)}</span></span>
                <a href={`/sign/${d.token}`} target="_blank" rel="noopener" className="btn pri mp-tap">Read &amp; sign</a>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mp-card flex items-center gap-3 p-4">
            <span className="mp-ico g h-10 w-10"><MIcon name="checkCircle" size={20} /></span>
            <span className="text-[14px]"><b>Nothing to sign.</b> <span className="text-[var(--muted)]">When the team sends you a document, it shows here.</span></span>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-label="Your clients' documents">
        <SectionTitle>Your clients&apos; documents</SectionTitle>
        {clientDocs.length ? (
          <>
            <div className="mp-card pad flex items-center gap-4">
              <div className="flex-1">
                <div className="h-3 overflow-hidden rounded-full bg-[#eef2f0]" role="img" aria-label={`${signed.length} of ${clientDocs.length} signed`}>
                  <div className="mp-fill h-full rounded-full bg-gradient-to-r from-[#13a674] to-[#4fd1a1]" style={{ width: `${(signed.length / clientDocs.length) * 100}%` }} />
                </div>
                <p className="mt-2 text-[13px] text-[var(--muted)]"><b className="text-[var(--ink)]">{signed.length} of {clientDocs.length}</b> signed{waiting.length ? `, ${waiting.length} waiting for your clients` : ""}</p>
              </div>
            </div>
            <ul className="mp-card divide-y divide-[#eef2f0]">
              {[...waiting, ...signed].map((d) => (
                <li key={`${d.client.id}${d.title}${d.sentOn}`}>
                  <Link href={`/partner/clients/${d.client.id}`} className="mp-tap flex items-center gap-3 px-4 py-3 no-underline">
                    <span className={`mp-ico ${d.signed ? "g" : "y"} h-9 w-9`}><MIcon name={d.signed ? "checkCircle" : "file"} size={17} /></span>
                    <span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{d.title}</b><span className="block truncate text-[12.5px] text-[var(--muted)]">{d.client.name} · {d.signed ? `signed${d.signedOn ? ` ${shortDay(d.signedOn)}` : ""}` : `sent ${shortDay(d.sentOn)}`}</span></span>
                    <span className={`chip ${d.signed ? "g" : "y"}`}>{d.signed ? "Signed" : "Waiting"}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {waiting.length ? <p className="text-[12.5px] text-[var(--faint)]">Your client signs with their own private link, from the team&apos;s email or text, or in their member app.</p> : null}
          </>
        ) : (
          <EmptyState icon="file" title="No documents yet" text="When the team sends your client the membership agreement or house rules, you'll see whether they've signed." />
        )}
      </section>
    </>
  );
}
