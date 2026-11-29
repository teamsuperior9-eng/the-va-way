"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { useToast } from "@/components/ui";
import { CaseworkerAccess, useCaseworkers } from "@/components/CaseworkerAccess";

const AS_KEY = "cobunk:sample-partner";

const SEES = [
  ["Home", "What needs them (documents to sign, payments, notices, what a client is missing), getting started, their clients and your open beds."],
  ["Refer a client", "A short referral, or the full Member Application filled in with their client. Both land on your waitlist."],
  ["Open beds", "City and street (never a house number), price, open now or the date, and each house's tour video."],
  ["Clients", "Each client they referred on a six-step tracker: referred, application, documents, screening, agreement and deposit, moved in. Plus what's still missing."],
  ["Payments", "Hold and deposit pay links for their clients, to pay by card."],
  ["Documents", "Documents you send them to sign, and whether their clients have signed theirs."],
  ["Messages", "A conversation with you. Their messages land in the Message center."],
  ["Notices", "When a client they placed has notice to move out, with the date."],
];

/** Who can use the partner portal, and a way in to see it as any caseworker. */
export default function PortalPage() {
  const { state } = useStore();
  const acc = useAccount();
  const toast = useToast();
  const links = useCaseworkers();
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker")).sort((a, b) => a.name.localeCompare(b.name));
  const open = (id: string) => localStorage.setItem(AS_KEY, id);

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="card flex flex-col gap-3">
        <div>
          <h3>Caseworkers with the portal</h3>
          <p className="muted text-[13.5px]">
            Caseworkers sign in at {typeof window === "undefined" ? "/signin" : `${window.location.origin}/signin`} on their phone or computer. They see only their own clients and your open beds: never your members, rent or records.
            {acc ? " Invite each one by email below." : " With accounts on, you invite caseworkers by email and they sign in themselves."}
          </p>
        </div>
        {caseworkers.length ? (
          <ul className="flex flex-col divide-y divide-[var(--line)]">
            {caseworkers.map((p) => {
              const clients = state.placements.filter((pl) => pl.caseworkerId === p.id).length;
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 sm:min-w-[200px]">
                    <Link className="font-semibold underline-offset-2 hover:underline" href={`/people/${p.id}`}>{p.name}</Link>
                    <span className="muted block text-[12.5px]">{[p.company, `${clients} ${clients === 1 ? "client" : "clients"}`].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="min-w-0 flex-1">{acc ? <CaseworkerAccess person={p} links={links} onDone={toast.show} /> : null}</div>
                  <a className="btn sm" href={`/partner?as=${encodeURIComponent(p.id)}`} onClick={() => open(p.id)}>{acc ? "Preview their portal" : "Open their portal"}</a>
                </li>
              );
            })}
          </ul>
        ) : <p className="muted text-[14px]">No caseworkers yet. Add one in <Link className="underline" href="/partners">Partners</Link> (a contact with the Caseworker role).</p>}
        <p className="faint text-[12.5px]">{acc ? "In the preview, a referral or message you send goes into your records, as if they sent it." : "This copy runs on the sample company: a referral or message sent in their portal goes into the sample records."}</p>
      </section>

      <aside className="flex flex-col gap-4">
        <section className="card flex flex-col gap-2">
          <h3>What they see</h3>
          {SEES.map(([t, d]) => (
            <div key={t} className="border-b border-[#f0f2f1] py-2 text-[14px] last:border-0">
              <b>{t}</b>
              <div className="muted text-[13px]">{d}</div>
            </div>
          ))}
        </section>
        <section className="card flex flex-col gap-2">
          <h3>On their phone</h3>
          <p className="muted text-[13.5px]">The portal works in any phone browser. Share › Add to Home Screen opens it like an app.</p>
        </section>
      </aside>
      {toast.node}
    </div>
  );
}
