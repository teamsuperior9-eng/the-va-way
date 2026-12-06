"use client";

import { useVoucherRents } from "@/lib/voucher-rents";
import { VOUCHER_NOTE, voucherView, zipOf } from "@/lib/voucher";
import type { LeadRow } from "@/lib/leads";

/** The house panel: what a voucher pays for this house's bedrooms, and whether the asking rent fits. Nothing without a ZIP, bedrooms or a HUD token. */
export function VoucherRent({ row }: { row: LeadRow }) {
  const zip = zipOf(row.house, row.post);
  const { on, rents } = useVoucherRents([zip]);
  const view = on && zip ? voucherView(rents.get(zip), row.bedrooms, row.rent) : undefined;
  if (!view) return null;
  return (
    <div className="rounded-[14px] border border-[var(--line)] p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <b className="text-[13.5px]">Housing voucher</b>
        {view.verdict ? <span className={`chip ${view.tone}`}>{view.verdict.label}</span> : null}
      </div>
      <p className="mt-1 text-[13.5px]">{view.line}</p>
      {view.verdict ? <p className="muted mt-0.5 text-[13px]">{view.verdict.why}</p> : <p className="muted mt-0.5 text-[13px]">Add the asking rent to see if it fits.</p>}
      <p className="faint mt-1.5 text-[12px]">{VOUCHER_NOTE}</p>
    </div>
  );
}
