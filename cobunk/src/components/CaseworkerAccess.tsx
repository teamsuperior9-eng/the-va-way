"use client";

import { useEffect, useState } from "react";
import { useAccount } from "@/lib/cloud/auth";
import { firebase } from "@/lib/cloud/firebase";
import { deleteCaseworkerInvite, removeCaseworker, sendCaseworkerInvite, watchCaseworkers } from "@/lib/cloud/sync";
import { canManageMembers, normEmail, validEmail, type Caseworker, type CaseworkerInvite } from "@/lib/cloud/team";
import { partnerInviteMessage } from "@/lib/partner";
import { useStore } from "@/lib/store";
import type { Person } from "@/lib/types";
import { fmtDate } from "./ui";
import { InviteEmailButton } from "./Email";

export type PartnerLinks = { caseworkers: Caseworker[]; invites: CaseworkerInvite[] };

/** Who has partner portal access and who's invited, kept up to date. Null in sample mode. */
export function useCaseworkers(): PartnerLinks | null {
  const acc = useAccount();
  const orgId = acc?.orgId;
  const [links, setLinks] = useState<PartnerLinks | null>(null);
  useEffect(() => {
    if (!orgId) return;
    return watchCaseworkers(firebase().db, orgId, setLinks, (e) => console.warn("Partner portal access:", e.message));
  }, [orgId]);
  return links;
}

/** One caseworker's partner portal access: invite, copy, cancel and remove (accounts mode). */
export function CaseworkerAccess({ person, links, onDone }: { person: Person; links: PartnerLinks | null; onDone: (msg: string) => void }) {
  const acc = useAccount();
  const { state } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!acc) return <span className="faint text-[12.5px]">With accounts on, you invite caseworkers by email and they sign in to the portal themselves.</span>;
  if (!links) return <span className="faint text-[12.5px]">Checking…</span>;

  const orgId = acc.orgId!;
  const allowed = canManageMembers(acc.role);
  const cw = links.caseworkers.find((c) => c.personId === person.id);
  const invite = links.invites.find((i) => i.personId === person.id);
  const link = typeof window === "undefined" ? "/signin" : `${window.location.origin}/signin`;
  const message = (i: CaseworkerInvite) => partnerInviteMessage({ name: person.name, orgName: state.org.name, from: acc.me?.name ?? state.org.name, link, email: i.email });

  const run = async (fn: () => Promise<void>, done: string) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
      onDone(done);
    } catch (e) {
      setError((e as { code?: string })?.code === "permission-denied" ? "That wasn't saved. Your role may not allow it, or the free trial has ended." : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {cw ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip g">Using the portal since {fmtDate(cw.joinedAt.slice(0, 10))}</span>
          <span className="faint text-[12.5px]">{cw.email}</span>
          {allowed ? <button className="btn sm danger" disabled={busy} onClick={() => run(() => removeCaseworker(firebase().db, orgId, cw.uid), `${person.name} can no longer open the partner portal.`)}>Remove access</button> : null}
        </div>
      ) : invite ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip y">Invited · {invite.email}</span>
          <InviteEmailButton kind="partnerInvite" inviteEmail={invite.email} subject={`Our open beds and referrals: ${state.org.name}`} text={message(invite)} onDone={onDone} />
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(message(invite)); onDone(`Copied. Send it to ${invite.email} yourself.`); }}>Copy invite message</button>
          {allowed ? <button className="btn sm" disabled={busy} onClick={() => run(() => deleteCaseworkerInvite(firebase().db, orgId, invite.email), "Invite cancelled.")}>Cancel invite</button> : null}
        </div>
      ) : !allowed ? (
        <span className="faint text-[12.5px]">Not using the partner portal. Owners, VAs and house managers can invite them.</span>
      ) : !person.email || !validEmail(normEmail(person.email)) ? (
        <span className="faint text-[12.5px]">Add their email address to invite them to the partner portal.</span>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn sm pri" disabled={busy} onClick={() => run(
            () => sendCaseworkerInvite(firebase().db, orgId, { email: normEmail(person.email!), personId: person.id, name: person.name, orgName: state.org.name, invitedBy: acc.me?.name ?? "", createdAt: new Date().toISOString() }),
            `Invite saved for ${person.email}. Email it to them from here, or copy the message.`,
          )}>{busy ? "Inviting…" : "Invite to the partner portal"}</button>
          <span className="faint text-[12.5px]">They sign up with {person.email}.</span>
        </div>
      )}
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
    </div>
  );
}
