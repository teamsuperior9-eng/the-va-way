"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { useToast } from "@/components/ui";
import { CaseworkerAccess, useCaseworkers } from "@/components/CaseworkerAccess";
import { bedsSoon, faceColor, initials } from "@/components/partners/kit";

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
  const signin = typeof window === "undefined" ? "/signin" : `${window.location.origin}/signin`;
  const beds = bedsSoon(state).length;
  const clients = state.placements.filter((p) => p.caseworkerId).length;

  return (
    <div className="pp">
      <section className="po-hero">
        <Phone beds={beds} clients={clients} company={state.org.name} />
        <div className="po-copy">
          <p className="pp-eyebrow">Caseworker portal</p>
          <h2>Caseworkers refer from their phone</h2>
          <p className="pp-hero-sub">They sign in at <b className="po-url">{signin}</b> on a phone or computer. They see only their own clients and your open beds: never your members, rent or records.</p>
          <p className="pp-hero-sub">{acc ? "Invite each one by email below." : "With accounts on, you invite caseworkers by email and they sign in themselves."} On a phone, Share › Add to Home Screen opens it like an app.</p>
        </div>
      </section>

      <section aria-labelledby="po-cw-h">
        <div className="pp-sec-h">
          <h3 id="po-cw-h">Caseworkers with the portal <span className="pp-count">{caseworkers.length}</span></h3>
          <p>{acc ? "In the preview, a referral or message you send goes into your records, as if they sent it." : "This copy runs on the sample company: a referral or message sent in their portal goes into the sample records."}</p>
        </div>
        {caseworkers.length ? (
          <ul className="pp-list po-list">
            {caseworkers.map((p) => {
              const n = state.placements.filter((pl) => pl.caseworkerId === p.id).length;
              return (
                <li key={p.id} className={`po-row ${acc ? "acc" : ""}`}>
                  <span className="pp-face lg" style={{ background: faceColor(p.name) }} aria-hidden="true">{initials(p.name)}</span>
                  <span className="pp-row-main">
                    <Link className="po-name" href={`/people/${p.id}`}>{p.name}</Link>
                    <span>{[p.company, `${n} ${n === 1 ? "client" : "clients"}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  {acc ? <span className="po-access"><CaseworkerAccess person={p} links={links} onDone={toast.show} /></span> : null}
                  <a className="btn sm" href={`/partner?as=${encodeURIComponent(p.id)}`} onClick={() => open(p.id)}>{acc ? "Preview their portal" : "Open their portal"}</a>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="pp-empty">
            <b>No caseworkers yet</b>
            <p>Add one to an agency in <Link className="mp-link" href="/partners">Partners</Link>. Each caseworker is a contact with the Caseworker role.</p>
          </div>
        )}
      </section>

      <section aria-labelledby="po-sees-h">
        <div className="pp-sec-h"><h3 id="po-sees-h">What they see</h3></div>
        <ol className="po-sees">
          {SEES.map(([t, d], i) => (
            <li key={t}>
              <span className="po-n" aria-hidden="true">{i + 1}</span>
              <span><b>{t}</b><span>{d}</span></span>
            </li>
          ))}
        </ol>
      </section>
      {toast.node}
    </div>
  );
}

/** A phone showing the portal's home screen, drawn from the company's own numbers. */
function Phone({ beds, clients, company }: { beds: number; clients: number; company: string }) {
  return (
    <div className="po-phone" aria-hidden="true">
      <div className="po-screen">
        <div className="po-notch" />
        <p className="po-brand">{company}</p>
        <p className="po-hi">Partner portal</p>
        <div className="po-beds"><b>{beds}</b><span>{beds === 1 ? "open bed" : "open beds"}</span><span className="po-wins">{Array.from({ length: Math.min(Math.max(beds, 1), 5) }, (_, i) => <i key={i} className={i < beds ? "lit" : ""} />)}</span></div>
        <div className="po-refer">Refer a client</div>
        <p className="po-lbl">Your clients · {clients}</p>
        {[5, 3, 1].map((s, i) => (
          <div key={i} className="po-client">
            <i style={{ background: ["#119a6c", "#3b6fe0", "#d99a12"][i] }} />
            <span className="po-track">{Array.from({ length: 6 }, (_, j) => <em key={j} className={j < s ? "on" : ""} />)}</span>
          </div>
        ))}
        <div className="po-tabs"><i className="on" /><i /><i /><i /></div>
      </div>
    </div>
  );
}
