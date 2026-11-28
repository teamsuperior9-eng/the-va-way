"use client";

import { useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { addApplicant } from "@/lib/ops-fill";
import { buildPartnerPage, referralApplicant } from "@/lib/partner";
import { useToast } from "@/components/ui";
import { PartnerPortal } from "@/components/PartnerPortal";
import { CaseworkerAccess, useCaseworkers } from "@/components/CaseworkerAccess";

/** Who can use the partner portal, and a preview of it as any caseworker. */
export default function PortalPage() {
  const { state, act } = useStore();
  const acc = useAccount();
  const toast = useToast();
  const links = useCaseworkers();
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker"));
  const [cwId, setCwId] = useState(caseworkers[0]?.id ?? "");
  const page = cwId ? buildPartnerPage(state, cwId) : null;

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-3">
        <div>
          <h3>Caseworkers with the portal</h3>
          <p className="muted text-[13.5px]">
            Caseworkers sign in at {typeof window === "undefined" ? "/signin" : `${window.location.origin}/signin`} and see your open beds (city and street, never a house number), a short referral form and where each of their referrals stands. They never see members, payments or your records. Referrals land on your waitlist.
          </p>
        </div>
        {caseworkers.length ? (
          <ul className="flex flex-col divide-y divide-[var(--line)]">
            {caseworkers.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 sm:min-w-[180px]"><Link className="font-semibold underline-offset-2 hover:underline" href={`/people/${p.id}`}>{p.name}</Link>{p.company ? <span className="muted block text-[12.5px]">{p.company}</span> : null}</div>
                <div className="min-w-0 flex-1">{acc ? <CaseworkerAccess person={p} links={links} onDone={toast.show} /> : <button className="btn sm max-w-full !whitespace-normal" onClick={() => setCwId(p.id)}>Preview as {p.name}</button>}</div>
              </li>
            ))}
          </ul>
        ) : <p className="muted text-[14px]">No caseworkers yet. Add one in <Link className="underline" href="/partners">Partners</Link> (a person with the Caseworker role).</p>}
        {!acc ? <p className="faint text-[12.5px]">Sample mode: with accounts on, you invite caseworkers by email and they sign in themselves. Below, you can send a referral as them.</p> : null}
      </section>

      {page ? (
        <>
          <div className="flex flex-wrap items-center gap-3 text-[13.5px]">
            <span className="chip y">Preview</span>
            <span className="flex-1">What {page.name} sees.{acc ? " A referral sent here goes on your waitlist, as if they sent it." : ""}</span>
            <label className="field max-w-full !flex-row items-center gap-2">
              Preview as
              <select className="select min-w-0 !w-auto max-w-full" value={cwId} onChange={(e) => setCwId(e.target.value)}>
                {caseworkers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` · ${c.company}` : ""}</option>)}
              </select>
            </label>
          </div>
          <PartnerPortal
            page={page}
            onSend={async (f) => {
              act((s, now) => addApplicant(s, referralApplicant(f, cwId), now).state);
              toast.show("Referral added to your waitlist.");
            }}
          />
        </>
      ) : null}
      {toast.node}
    </div>
  );
}
