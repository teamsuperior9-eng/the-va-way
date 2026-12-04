"use client";

// A pay link: a hold payment or a deposit, paid by card with no CoBunk account.

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { startPayLink, watchPayLink } from "@/lib/pay-link-store";
import { PAY_KIND_LABEL, payLinkStatus, type PayLink } from "@/lib/pay-links";
import { isNativeApp, openExternal, useLinkToken } from "@/lib/native-app";

const longDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const today = () => new Date().toLocaleDateString("en-CA");

function PayPage() {
  const token = useLinkToken();
  const back = useSearchParams().get("paid");
  const [l, setL] = useState<PayLink | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => watchPayLink(token, setL, () => setL(null)), [token]);

  if (l === undefined) return <p className="card muted text-center text-[14px]" role="status">Opening…</p>;
  if (!l) return <section className="card text-center"><h2 className="text-[22px]">This link doesn&apos;t work</h2><p className="muted mt-2">It may have been typed wrong or taken back. Ask whoever sent it for a new one.</p></section>;

  const status = payLinkStatus(l, today());
  const what = PAY_KIND_LABEL[l.kind];
  const pay = async () => {
    setBusy(true); setError(null);
    try {
      const r = await startPayLink(l.token);
      if (r.url) {
        // The app opens Stripe in the phone's browser sheet; this page updates by itself once paid.
        await openExternal(r.url);
        if (isNativeApp()) setBusy(false);
      } else setBusy(false);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <section className="card flex flex-col gap-4" aria-label={what}>
      <div>
        <div className="faint text-[12.5px] font-semibold uppercase tracking-wide">{l.orgName}</div>
        <h2 className="text-[24px]">{what} for {l.houseAddress}</h2>
        <p className="muted mt-1 text-[14px]">For {l.payerName}</p>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div><div className="faint text-[12px]">Amount</div><div className="text-[30px] font-bold">${l.amount.toLocaleString("en-US", { minimumFractionDigits: l.amount % 1 ? 2 : 0 })}</div></div>
        {l.dueOn ? <div><div className="faint text-[12px]">Due</div><div className={`text-[16px] font-semibold ${status === "late" ? "text-[#b42318]" : ""}`}>{longDay(l.dueOn)}</div></div> : null}
      </div>

      {status === "paid" ? (
        <p role="status" className="rounded-[14px] bg-[#e7f6ec] p-3 text-[15px] font-semibold text-[#14632f]">
          Paid{l.paidAt ? ` on ${longDay(l.paidAt.slice(0, 10))}` : ""}. Thank you!{l.test ? " (Test: no money moved.)" : ""}
        </p>
      ) : status === "cancelled" ? (
        <p className="rounded-[14px] bg-[#f4f1ea] p-3 text-[14px]">This link was taken back, so there&apos;s nothing to pay here. Ask {l.orgName} if you think that&apos;s a mistake.</p>
      ) : (
        <>
          {back === "cancelled" ? <p className="text-[13.5px]">You didn&apos;t finish paying. You can try again below.</p> : null}
          {back && back !== "cancelled" ? <p role="status" className="text-[13.5px] font-semibold">Thanks! We&apos;re waiting for your bank to confirm. This page updates by itself.</p> : null}
          <button className="btn pri self-start" disabled={busy} onClick={pay}>{busy ? "Opening secure checkout…" : `Pay $${l.amount.toLocaleString("en-US")} by card`}</button>
          <p className="faint text-[12.5px]">You pay {l.orgName} directly through Stripe&apos;s secure checkout. Your card details never reach {l.orgName} or CoBunk.</p>
          {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
        </>
      )}
    </section>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="card muted text-center text-[14px]" role="status">Opening…</p>}>
      <PayPage />
    </Suspense>
  );
}
