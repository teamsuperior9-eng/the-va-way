"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { keptOwner } from "@/lib/find-leads";
import { companyOwned, useRentcast } from "@/lib/rentcast";

/**
 * The owner of record for a pasted listing's address, from public records (RentCast, the same
 * lookup as Find leads). Looked up once per address for the company; a second look is free.
 */
export function ListingOwner({ address }: { address: string }) {
  const { state } = useStore();
  const rc = useRentcast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kept = keptOwner(state, address);

  async function look() {
    setBusy(true);
    setError(null);
    try {
      await rc.owner(address);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[14px] border border-[var(--line)] p-3 text-[13px]">
      <b className="text-[13.5px]">Owner of record</b>
      {kept ? (
        kept.names.length ? (
          <div className="mt-1">
            <b>{kept.names.join(" & ")}</b>{" "}
            {kept.type ? <span className={`chip ${companyOwned(kept) ? "y" : "g"}`}>{companyOwned(kept) ? "Organization" : "Individual"}</span> : null}
            {kept.sample ? <span className="chip y ml-1">Sample</span> : null}
            {kept.mailing ? <div className="muted mt-0.5">Mail: {kept.mailing}</div> : null}
          </div>
        ) : <p className="muted mt-1">No owner on record for {address}.</p>
      ) : (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <button type="button" className="btn sm" disabled={busy} onClick={look}>{busy ? "Looking…" : "Look up the owner"}</button>
          <span className="faint text-[12.5px]">Public records for {address}. Uses one of your RentCast searches{rc.mode === "local" ? " (sample mode: a made-up owner)" : ""}.</span>
        </div>
      )}
      {error ? <p role="alert" className="mt-1 font-semibold text-[#b42318]">{error}</p> : null}
    </div>
  );
}
