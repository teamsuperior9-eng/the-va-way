"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useStripeAccount } from "@/lib/stripe";

/** Settings → Integrations: connect the company's own Stripe account so members can pay rent online. */
export function StripeConnect() {
  const { account, mode, connect, refresh, disconnectSample, role } = useStripeAccount();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const owner = mode === "local" || role === "owner";

  // Back from Stripe's sign-up (?stripe=done) or its link ran out (?stripe=again): ask Stripe where it stands.
  useEffect(() => {
    const back = new URLSearchParams(window.location.search).get("stripe");
    if (!back || mode === "local") return;
    refresh()
      .then(() => setNote({ text: back === "done" ? "Back from Stripe. The status below is up to date." : "That Stripe link ran out. Press Finish in Stripe to pick up where you left off." }))
      .catch((e) => setNote({ text: (e as Error).message, bad: true }));
  }, [mode, refresh]);

  const run = async (fn: () => Promise<void>, done?: string) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      if (done) setNote({ text: done });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const status = account === undefined ? { label: "Checking…", tone: "" }
    : !account ? { label: "Not connected", tone: "" }
    : account.ready ? { label: account.test ? "On, test mode" : "Taking rent online", tone: account.test ? "y" : "g" }
    : { label: "Stripe needs more", tone: "y" };

  return (
    <section className="card flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3>Stripe</h3>
        <span className={`chip ${status.tone}`}>{status.label}</span>
      </div>
      <p className="text-[14px]">Members pay rent online by card or bank, straight into your company&apos;s own Stripe account.</p>
      <p className="muted text-[13px]">CoBunk never holds the money and takes no fee. Stripe&apos;s own fees come out of each payment, and payouts go to your bank from Stripe. Each payment shows in Money and in the member&apos;s app on its own.</p>

      {account === undefined ? null : !account ? (
        owner ? (
          <button className="btn pri self-start" disabled={busy} onClick={() => run(connect, mode === "local" ? "Connected in sample mode. Open the member app and press Pay to try it: no money moves." : undefined)}>
            {busy ? "Opening Stripe…" : "Connect Stripe"}
          </button>
        ) : <p className="faint text-[13px]">An owner connects the company&apos;s Stripe account.</p>
      ) : !account.ready ? (
        <>
          <p className="text-[13.5px]">Stripe needs a few more details before members can pay{account.needs ? `: ${account.needs.replace(/[._]/g, " ")}` : ""}.</p>
          <div className="flex flex-wrap gap-2">
            {owner ? <button className="btn pri" disabled={busy} onClick={() => run(connect)}>{busy ? "Opening Stripe…" : "Finish in Stripe"}</button> : null}
            <button className="btn" disabled={busy} onClick={() => run(refresh, "Checked with Stripe.")}>Check again</button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {account.test ? (
            mode === "local"
              ? <><Link className="btn" href="/my">Try it in the member app</Link><button className="btn ghost" onClick={disconnectSample}>Turn off</button></>
              : <span className="faint text-[12.5px]">Test mode: there&apos;s no Stripe key yet, so payments are recorded but no money moves.</span>
          ) : (
            <>
              <a className="btn" href="https://dashboard.stripe.com" target="_blank" rel="noreferrer">Open Stripe</a>
              <span className="faint text-[12.5px]">{account.payoutsEnabled ? "Payouts to your bank are on." : "Add your bank in Stripe to get payouts."}</span>
            </>
          )}
        </div>
      )}
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0f6b4f]"}`}>{note.text}</p> : null}
    </section>
  );
}
