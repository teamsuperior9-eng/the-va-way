"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { firebase } from "@/lib/cloud/firebase";
import { deleteInvite, removeMember, sendInvite, setMemberRole, watchTeam } from "@/lib/cloud/sync";
import { InviteEmailButton } from "@/components/Email";
import { ROLES, ROLE_LABEL, canManageTeam, inviteMessage, normEmail, validEmail, type Invite, type Member, type TeamRole } from "@/lib/cloud/team";
import { useToast } from "@/components/ui";

function Roles() {
  return (
    <section className="card flex flex-col gap-2">
      <h3>What each role can do</h3>
      {ROLES.map((r) => (
        <div key={r.key} className="border-b border-[#f0f2f1] py-2 text-[14px] last:border-0">
          <b>{r.label}</b>
          <div className="muted text-[13px]">{r.does}</div>
        </div>
      ))}
      <p className="faint text-[12.5px]">Everyone on the team can see and update the company&apos;s records. Only owners manage the team, and only owners and VAs change settings.</p>
    </section>
  );
}

export default function TeamPage() {
  const acc = useAccount();
  if (!acc) {
    return (
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="card flex flex-col gap-2">
          <h3>Your team</h3>
          <p className="muted text-[14.5px]">This copy runs on the sample company in this browser, so there are no accounts to invite. With accounts turned on, each person signs in with their own email and sees the same company, live.</p>
        </section>
        <Roles />
      </div>
    );
  }
  // Sign-in is still being checked (the workspace opened early from this device).
  if (!acc.me) return <p className="muted text-[14px]" role="status">Checking your account…</p>;
  return <Team />;
}

function Team() {
  const acc = useAccount()!;
  const { state } = useStore();
  const router = useRouter();
  const toast = useToast();
  const [team, setTeam] = useState<{ members: Member[]; invites: Invite[] }>({ members: [], invites: [] });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("va");
  const [error, setError] = useState<string | null>(null);
  const [justInvited, setJustInvited] = useState<Invite | null>(null);
  const orgId = acc.orgId!;
  const me = acc.me!;
  const owner = canManageTeam(acc.role);
  const owners = team.members.filter((m) => m.role === "owner").length;

  useEffect(() => watchTeam(firebase().db, orgId, setTeam, (e) => setError(e.message)), [orgId]);

  const run = async (fn: () => Promise<void>, done?: string) => {
    setError(null);
    try {
      await fn();
      if (done) toast.show(done);
    } catch (e) {
      setError((e as { code?: string })?.code === "permission-denied" ? "Your role doesn't allow that." : "That didn't save. Try again.");
    }
  };

  const link = typeof window === "undefined" ? "/signin" : `${window.location.origin}/signin`;
  const message = (i: Invite) => inviteMessage({ orgName: state.org.name, role: i.role, from: me.name, link, email: i.email });
  const copy = (i: Invite) => {
    navigator.clipboard?.writeText(message(i));
    toast.show(`Copied. Send it to ${i.email} yourself.`);
  };

  const invite = (e: React.FormEvent) => {
    e.preventDefault();
    const addr = normEmail(email);
    if (!validEmail(addr)) return setError("Enter their email address.");
    if (team.members.some((m) => m.email === addr)) return setError("They're already on the team.");
    const i: Invite = { email: addr, role, orgName: state.org.name, invitedBy: me.name, createdAt: new Date().toISOString() };
    run(async () => {
      await sendInvite(firebase().db, orgId, i);
      setJustInvited(i);
      setEmail("");
    });
  };

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex flex-col gap-5">
        <section className="card !p-0">
          <div className="p-5 pb-2">
            <h3>Your team</h3>
            <p className="muted text-[14px]">Everyone signs in with their own email and works in {state.org.name} live.</p>
          </div>
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>Name</th><th className="hidden md:table-cell">Email</th><th>Role</th><th /></tr></thead>
            <tbody>
              {team.members.map((m) => {
                const self = m.uid === me.uid;
                return (
                  <tr key={m.uid}>
                    <td><b>{m.name}</b>{self ? <span className="muted"> (you)</span> : null}</td>
                    <td className="hidden md:table-cell muted">{m.email}</td>
                    <td>
                      {owner && !self ? (
                        <select className="select !min-h-[34px] !py-1" aria-label={`Role for ${m.name}`} value={m.role} onChange={(e) => run(() => setMemberRole(firebase().db, orgId, m, e.target.value as TeamRole), "Role changed.")}>
                          {ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                        </select>
                      ) : ROLE_LABEL[m.role]}
                    </td>
                    <td className="text-right">
                      {owner && !self ? (
                        <button className="btn sm ghost" onClick={() => { if (confirm(`Remove ${m.name} from ${state.org.name}? They won't be able to see it any more.`)) run(() => removeMember(firebase().db, orgId, m.uid), "Removed."); }}>Remove</button>
                      ) : self && m.role !== "owner" ? (
                        <button className="btn sm ghost" onClick={() => {
                          if (!confirm(`Leave ${state.org.name}? You'll need a new invite to come back.`)) return;
                          run(async () => { await removeMember(firebase().db, orgId, m.uid); await acc.refresh(); router.push("/start"); });
                        }}>Leave</button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          {owner && owners === 1 ? <p className="faint px-5 pb-4 text-[12.5px]">You&apos;re the only owner. Make someone else an owner too, so the company is never locked out.</p> : null}
        </section>

        <section className="card flex flex-col gap-3">
          <h3>Invite someone</h3>
          {owner ? (
            <>
              <form className="flex flex-wrap items-end gap-2" onSubmit={invite} noValidate>
                <label className="field min-w-[220px] flex-1">
                  Email
                  <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                <label className="field">
                  Role
                  <select className="select" value={role} onChange={(e) => setRole(e.target.value as TeamRole)}>
                    {ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                </label>
                <button className="btn pri" type="submit">Add invite</button>
              </form>
              {justInvited ? (
                <div className="rounded-[12px] bg-[var(--mint)] p-3 text-[13.5px]">
                  <b>Invite saved for {justInvited.email}.</b> Email it from CoBunk, or copy the message and send it yourself. When they sign in with that email, they can join.
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <InviteEmailButton kind="invite" inviteEmail={justInvited.email} subject={`Join ${state.org.name} on CoBunk`} text={message(justInvited)} onDone={toast.show} />
                    <button className="btn sm" onClick={() => copy(justInvited)}>Copy invite message</button>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="muted text-[14px]">Only an owner can invite people or change roles.</p>
          )}
          {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
          {team.invites.length ? (
            <div className="flex flex-col">
              <div className="mt-2 text-[12px] font-bold uppercase tracking-[.08em] text-[#7a888c]">Waiting to join</div>
              {team.invites.map((i) => (
                <div key={i.email} className="flex flex-wrap items-center gap-2 border-b border-[#f0f2f1] py-2 text-[14px] last:border-0">
                  <span className="min-w-0 flex-1"><b>{i.email}</b> <span className="muted">· {ROLE_LABEL[i.role]}</span></span>
                  {owner ? (
                    <>
                      {i.email !== justInvited?.email ? <InviteEmailButton kind="invite" inviteEmail={i.email} subject={`Join ${state.org.name} on CoBunk`} text={message(i)} onDone={toast.show} /> : null}
                      <button className="btn sm" onClick={() => copy(i)}>Copy message</button>
                      <button className="btn sm ghost" onClick={() => run(() => deleteInvite(firebase().db, orgId, i.email), "Invite cancelled.")}>Cancel</button>
                    </>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>
      <Roles />
      {toast.node}
    </div>
  );
}
