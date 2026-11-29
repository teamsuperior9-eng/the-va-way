"use client";

import Link from "next/link";
import { usePartner } from "@/lib/partner-app";
import { shortDay } from "@/lib/partner-clients";
import { EmptyState, MIcon, PageHeader, Pill, SectionTitle, usd } from "@/components/member/kit";
import { PayArt } from "@/components/partner/art";

export default function PayPage() {
  const p = usePartner();
  const rows = p.clients.flatMap((c) => c.pay.map((x) => ({ ...x, client: c })));
  const open = rows.filter((x) => !x.paidAt).sort((a, b) => (a.dueOn ?? "9").localeCompare(b.dueOn ?? "9"));
  const paid = rows.filter((x) => x.paidAt).sort((a, b) => b.paidAt!.localeCompare(a.paidAt!));
  const owed = open.reduce((n, x) => n + x.amount, 0);
  const late = open.filter((x) => x.dueOn && x.dueOn < p.today);

  return (
    <>
      <PageHeader title="Payments" subtitle="Hold payments and deposits for your clients. Many agencies pay these, by card." />
      <section className={`mp-hero mp-rise ${late.length ? "late" : ""}`} aria-label="To pay">
        <div className="mp-drift-a absolute -right-12 -top-14 h-48 w-48 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="relative flex items-center gap-4 p-5">
          <PayArt size={92} paid={!open.length && !!paid.length} />
          <div className="min-w-0">
            <p className="text-[13px] text-white/70">{open.length ? `${open.length} waiting${late.length ? `, ${late.length} past due` : ""}` : "Nothing waiting"}</p>
            <p className="mp-title mp-num text-[34px] text-white">{usd(owed)}</p>
            <p className="text-[12.5px] text-white/70">{paid.length ? `${usd(paid.reduce((n, x) => n + x.amount, 0))} paid lately` : "Paid ones stay here as receipts"}</p>
          </div>
        </div>
      </section>

      {open.length ? (
        <section className="flex flex-col gap-2" aria-label="Waiting">
          <SectionTitle>Waiting</SectionTitle>
          <ul className="flex flex-col gap-2">
            {open.map((x, i) => {
              const isLate = !!x.dueOn && x.dueOn < p.today;
              return (
                <li key={x.token} className="mp-card mp-rise flex flex-wrap items-center gap-3 p-4" style={{ ["--i" as string]: i }}>
                  <span className={`mp-ico ${isLate ? "r" : "y"} h-11 w-11`}><MIcon name={x.kind === "deposit" ? "bank" : "lock"} size={20} /></span>
                  <div className="min-w-0 flex-1">
                    <b className="block text-[15px]">{x.kind === "deposit" ? "Deposit" : "Hold payment"} for {x.client.name}</b>
                    <span className="block text-[12.5px] text-[var(--muted)]">{x.dueOn ? `${isLate ? "Was due" : "Due"} ${shortDay(x.dueOn)}` : "No due date"}{x.client.near ? ` · ${x.client.near}` : ""}</span>
                  </div>
                  <span className="mp-num mp-title text-[20px]">{usd(x.amount)}</span>
                  <a href={`/pay/${x.token}`} target="_blank" rel="noopener" className={`mp-big mp-tap w-full no-underline sm:w-auto sm:px-6 ${isLate ? "!bg-[var(--red)] ![box-shadow:none]" : ""}`}><MIcon name="card" size={18} /> Pay {usd(x.amount)}</a>
                </li>
              );
            })}
          </ul>
          <p className="text-[12px] text-[var(--faint)]">Pay opens a secure page with the amount and what it&apos;s for. The card goes through {p.page.orgName}&apos;s own payment account, and the team sees it paid straight away.</p>
        </section>
      ) : null}

      {paid.length ? (
        <section className="flex flex-col gap-2" aria-label="Paid">
          <SectionTitle>Paid</SectionTitle>
          <ul className="mp-card divide-y divide-[#eef2f0]">
            {paid.map((x) => (
              <li key={x.token} className="flex items-center gap-3 px-4 py-3">
                <span className="mp-ico g h-9 w-9"><MIcon name="checkCircle" size={18} /></span>
                <span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{x.kind === "deposit" ? "Deposit" : "Hold payment"} · {x.client.name}</b><span className="text-[12.5px] text-[var(--muted)]">Paid {shortDay(x.paidAt!)}</span></span>
                <span className="mp-num font-extrabold">{usd(x.amount)}</span>
                <Pill tone="g">Paid</Pill>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!rows.length ? (
        <EmptyState icon="card" title="No payments yet" text="When the team sends a hold payment or deposit link for one of your clients, it shows here so you can pay it by card."
          action={<Link href="/partner/clients" className="btn mp-tap">See your clients</Link>} />
      ) : null}
    </>
  );
}
