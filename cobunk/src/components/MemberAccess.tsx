"use client";

import { useEffect, useState } from "react";
import { useAccount } from "@/lib/cloud/auth";
import { firebase } from "@/lib/cloud/firebase";
import { deleteResidentInvite, removeResident, sendResidentInvite, watchResidents } from "@/lib/cloud/sync";
import { canManageMembers, normEmail, validEmail, type Resident, type ResidentInvite } from "@/lib/cloud/team";
import { memberInviteMessage } from "@/lib/portal";
import { useStore } from "@/lib/store";
import type { Person } from "@/lib/types";
import { fmtDate } from "./ui";
import { InviteEmailButton } from "./Email";

export type Links = { residents: Resident[]; invites: ResidentInvite[] };

/** Who has member app access and who's invited, kept up to date. Null in sample mode. */
export function useResidents(): Links | null {
  const acc = useAccount();
  const orgId = acc?.orgId;
  const [links, setLinks] = useState<Links | null>(null);
  useEffect(() => {
    if (!orgId) return;
    return watchResidents(firebase().db, orgId, setLinks, (e) => console.warn("Member app access:", e.message));
  }, [orgId]);
  return links;
}

/** One member's access to the member app: preview it (sample), or invite, copy, cancel and remove. */
export function MemberAccess({ person, links, onDone, hint = true }: { person: Person; links: Links | null; onDone: (msg: string) => void; hint?: boolean }) {
  const acc = useAccount();
  const { state } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!acc) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <a className="btn sm" href={`/my?as=${encodeURIComponent(person.id)}`}>See their member app</a>
        {hint ? <span className="faint text-[12.5px]">With accounts on, you invite them by email.</span> : null}
      </div>
    );
  }
  if (!links) return <span className="faint text-[12.5px]">Checking…</span>;

  const orgId = acc.orgId!;
  const allowed = canManageMembers(acc.role);
  const resident = links.residents.find((r) => r.personId === person.id);
  const invite = links.invites.find((i) => i.personId === person.id);
  const link = typeof window === "undefined" ? "/signin" : `${window.location.origin}/signin`;
  const message = (i: ResidentInvite) => memberInviteMessage({ name: person.name, orgName: state.org.name, from: acc.me?.name ?? state.org.name, link, email: i.email });

  const run = async (fn: () => Promise<void>, done: string) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
      onDone(done);
    } catch (e) {
      setError((e as { code?: string })?.code === "permission-denied" ? "Your role doesn't allow that. Ask an owner, VA or house manager." : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const copy = (i: ResidentInvite) => {
    navigator.clipboard?.writeText(message(i));
    onDone(`Copied. Send it to ${i.email} yourself.`);
  };

  return (
    <div className="flex flex-col gap-2">
      {resident ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip g">Using the app since {fmtDate(resident.joinedAt.slice(0, 10))}</span>
          <span className="faint text-[12.5px]">{resident.email}</span>
          {allowed ? <button className="btn sm danger" disabled={busy} onClick={() => run(() => removeResident(firebase().db, orgId, resident.uid), `${person.name} can no longer open the member app.`)}>Remove access</button> : null}
        </div>
      ) : invite ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip y">Invited · {invite.email}</span>
          <InviteEmailButton kind="memberInvite" inviteEmail={invite.email} subject={`Your member app for ${state.org.name}`} text={message(invite)} onDone={onDone} />
          <button className="btn sm" onClick={() => copy(invite)}>Copy invite message</button>
          {allowed ? <button className="btn sm" disabled={busy} onClick={() => run(() => deleteResidentInvite(firebase().db, orgId, invite.email), "Invite cancelled.")}>Cancel invite</button> : null}
        </div>
      ) : !allowed ? (
        <span className="faint text-[12.5px]">Not using the member app. Owners, VAs and house managers can invite them.</span>
      ) : !person.email || !validEmail(normEmail(person.email)) ? (
        <span className="faint text-[12.5px]">Add their email address to invite them to the member app.</span>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn sm pri" disabled={busy} onClick={() => run(
            () => sendResidentInvite(firebase().db, orgId, { email: normEmail(person.email!), personId: person.id, name: person.name, orgName: state.org.name, invitedBy: acc.me?.name ?? "", createdAt: new Date().toISOString() }),
            `Invite saved for ${person.email}. Email it to them from here, or copy the message.`,
          )}>{busy ? "Inviting…" : "Invite to the member app"}</button>
          <span className="faint text-[12.5px]">They sign up with {person.email}.</span>
        </div>
      )}
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
    </div>
  );
}
