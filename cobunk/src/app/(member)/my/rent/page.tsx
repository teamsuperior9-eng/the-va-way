"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useMember } from "@/lib/member";
import { memberRent, planText } from "@/lib/portal";
import { METHOD_LABEL } from "@/lib/money";
import type { PayMethod } from "@/lib/types";
import { DueRow, RentCard } from "@/components/MemberParts";
import { PayChart } from "@/components/member/Cards";
import { CardOnFile, PayLinks, useCardNote } from "@/components/member/Pay";
import { SpotArt } from "@/components/member/art";
import { EmptyState, MIcon, PageHeader, SectionTitle, type MIconName } from "@/components/member/kit";
import { fmtDate, money } from "@/components/ui";

const DEPOSIT: Record<string, string> = { held: "Held for you", returned: "Returned", kept_part: "Part kept for charges", kept_all: "Kept for charges" };

const METHOD_ICON: Partial<Record<PayMethod, MIconName>> = { card: "card", bank: "bank", autopay: "bank", cash: "cash", check: "file", money_order: "file", agency: "shield" };

/** Back from Stripe Checkout: ?paid=<session> after paying, ?paid=cancelled if they backed out. */
function usePaidNote() {
  const paid = useSearchParams().get("paid");
  if (!paid) return null;
  if (paid === "cancelled") return { text: "Payment cancelled. Nothing was charged.", tone: "" };
  if (paid === "test") return { text: "Paid. This was a test, so no money moved.", tone: "g" };
  return { text: "Thank you! Your payment is going through. A card payment shows below in a moment; a bank payment takes a few business days.", tone: "g" };
}

// useSearchParams needs a Suspense boundary.
export default function MemberRentPage() {
  return <Suspense fallback={null}><MemberRent /></Suspense>;
}

function MemberRent() {
  const { portal, today, online } = useMember();
  const paid = usePaidNote();
  const card = useCardNote();
  const paidNote = paid ?? card;
  const rent = memberRent(portal, today);
  const owedOrNext = rent ? [...rent.owed, ...rent.upcoming] : [];
  return (
    <>
      <PageHeader title="Rent" subtitle={portal.account ? planText(portal.account) : "Your rent and payments"} />
      {paidNote ? (
        <p role="status" className={`mp-pop flex items-start gap-2 rounded-[16px] px-4 py-3 text-[13.5px] font-semibold ${paidNote.tone === "g" ? "bg-[var(--mint)] text-[var(--acc-ink)]" : "bg-[#eef2f0] text-[#3e4f54]"}`}>
          <MIcon name={paidNote.tone === "g" ? "checkCircle" : "info"} size={18} /> {paidNote.text}
        </p>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <RentCard more={false} />
          <PayLinks id="pay-links" />
          <CardOnFile />
          {owedOrNext.length ? <ComingUp className="flex lg:hidden" /> : null}
          <PayChart />
          <section className="flex flex-col gap-2.5" aria-label="Payments you've made">
            <SectionTitle>Payments you&apos;ve made</SectionTitle>
            {portal.payments.length ? (
              <ul className="mp-card mp-rise flex flex-col divide-y divide-[var(--line)] overflow-hidden">
                {portal.payments.map((p, i) => (
                  <li key={p.id} className="mp-slide flex items-center gap-3 px-4 py-3" style={{ ["--i" as string]: Math.min(i, 8) }}>
                    <span className="mp-ico g h-10 w-10"><MIcon name={METHOD_ICON[p.method] ?? "wallet"} size={18} /></span>
                    <div className="min-w-0 flex-1">
                      <b className="block text-[14.5px]">{fmtDate(p.on, { month: "short", day: "numeric", year: "numeric" })}</b>
                      <span className="text-[12.5px] text-[var(--faint)]">{METHOD_LABEL[p.method]} · {p.charge ? `for ${portal.account?.charges?.find((c) => c.id === p.charge)?.label.toLowerCase() ?? "a fee"}` : `for rent due ${fmtDate(p.forDue)}`}{p.label ? ` · ${p.label}` : ""}</span>
                    </div>
                    <span className="mp-num text-[15px] font-extrabold text-[var(--acc-ink)]">{money(p.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon="wallet" title="No payments yet" text="Payments show here once your house records them." />}
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {owedOrNext.length ? <ComingUp className="hidden lg:flex" /> : null}
          <section className="mp-card pad mp-rise flex flex-col gap-2" aria-label="How to pay">
            <div className="flex items-center gap-3">
              <span className="mp-ico b h-10 w-10"><MIcon name="info" size={18} /></span>
              <h3 className="text-[16px]">{online.ready ? "Other ways to pay" : "How to pay"}</h3>
            </div>
            <p className="whitespace-pre-line text-[14.5px]">{portal.payHow}</p>
          </section>
          {portal.deposit ? (
            <section className="mp-card pad mp-rise flex items-center gap-4" aria-label="Deposit">
              <SpotArt kind="safe" size={84} />
              <div className="min-w-0 flex-1">
                <p className="mp-section">Deposit</p>
                <p className="mp-num mp-title text-[24px]">{money(portal.deposit.amount)}</p>
                <span className={`chip ${portal.deposit.status === "held" ? "g" : portal.deposit.status === "returned" ? "b" : "y"}`}>{DEPOSIT[portal.deposit.status] ?? portal.deposit.status}</span>
                {portal.deposit.returnBy && portal.deposit.status === "held" ? <p className="mt-1 text-[13px] text-[var(--muted)]">To be settled by {fmtDate(portal.deposit.returnBy, { month: "long", day: "numeric" })}.</p> : null}
                <p className="mt-1 text-[12px] text-[var(--faint)]">Kept apart from rent. It comes back when you move out, minus any charges you&apos;re told about.</p>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** What's owed now and the next few due dates. Shown once: under rent on phones, at the side on computers. */
function ComingUp({ className }: { className: string }) {
  const { portal, today } = useMember();
  const rent = memberRent(portal, today);
  const rows = rent ? [...rent.owed, ...rent.upcoming] : [];
  return (
    <section className={`flex-col gap-2.5 ${className}`} aria-label="Coming up">
      <SectionTitle>Coming up</SectionTitle>
      <ul className="mp-card mp-rise flex flex-col divide-y divide-[var(--line)] overflow-hidden">{rows.map((d, i) => <DueRow key={d.charge ?? d.due} d={d} i={i} />)}</ul>
    </section>
  );
}
