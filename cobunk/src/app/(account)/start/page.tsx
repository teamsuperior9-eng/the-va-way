"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { sendEmailVerification } from "firebase/auth";
import { cloudEnabled, firebase } from "@/lib/cloud/firebase";
import { useAccount } from "@/lib/cloud/auth";
import { acceptCaseworkerInvite, acceptInvite, acceptResidentInvite, createCompany, deleteCaseworkerInvite, deleteInvite, deleteResidentInvite } from "@/lib/cloud/sync";
import { ROLE_LABEL } from "@/lib/cloud/team";

export default function StartPage() {
  const acc = useAccount();
  const router = useRouter();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [sample, setSample] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!cloudEnabled) router.replace("/today");
    else if (acc?.ready && !acc.user) router.replace("/signin");
  }, [acc?.ready, acc?.user, router]);

  if (!acc?.ready || !acc.user || !acc.me) {
    return <section className="card muted text-center text-[14.5px]" role="status">Checking your account…</section>;
  }
  const { user, me, invites, memberships, homes, memberInvites, partnerHomes, partnerInvites, refresh, switchOrg, signOut } = acc;
  const anyInvites = invites.length + memberInvites.length + partnerInvites.length > 0;
  // Members and caseworkers who don't run a company see the company form folded away.
  const memberOnly = !memberships.length && (homes.length + memberInvites.length + partnerHomes.length + partnerInvites.length > 0);
  const openPartner = (orgId: string) => {
    localStorage.setItem(`cobunk:partner:${user.uid}`, orgId);
    router.push("/partner");
  };
  const openHome = (orgId: string) => {
    localStorage.setItem(`cobunk:home:${user.uid}`, orgId);
    router.push("/my");
  };
  const needsVerify = !user.emailVerified && user.providerData.some((p) => p.providerId === "password");

  const run = async (key: string, fn: () => Promise<void>) => {
    setError(null);
    setNote(null);
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setError(code === "permission-denied"
        ? needsVerify ? "Confirm your email first, then join." : "That didn't work: you may not have permission. Ask the owner to check the invite."
        : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Enter your company's name.");
    run("create", async () => {
      const orgId = await createCompany(firebase().db, me, { name, city, sample });
      await refresh(orgId);
      router.push("/today");
    });
  };

  return (
    <>
      {anyInvites ? (
        <section className="card flex flex-col gap-3">
          <h2>You&apos;re invited</h2>
          {needsVerify ? (
            <div className="rounded-[12px] bg-[var(--gold-l)] p-3 text-[13.5px] text-[var(--gold-ink)]">
              <b>Confirm your email to join.</b> We sent a link to {me.email}.
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn sm" disabled={!!busy} onClick={() => run("resend", async () => { await sendEmailVerification(user); setNote("Sent. Check your inbox."); })}>Send the link again</button>
                <button className="btn sm" disabled={!!busy} onClick={() => run("reload", async () => { await user.reload(); await user.getIdToken(true); await refresh(); if (!firebase().auth.currentUser?.emailVerified) setNote("Not confirmed yet. Open the link in the email, then try again."); })}>I&apos;ve confirmed it</button>
              </div>
            </div>
          ) : null}
          {invites.map((i) => (
            <div key={i.orgId} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <div className="min-w-0 flex-1">
                <b className="block">{i.orgName}</b>
                <span className="muted text-[13px]">as {ROLE_LABEL[i.role]} · from {i.invitedBy}</span>
              </div>
              <button className="btn sm" disabled={!!busy} onClick={() => run(`no-${i.orgId}`, async () => { await deleteInvite(firebase().db, i.orgId, i.email); await refresh(); })}>Decline</button>
              <button className="btn sm pri" disabled={!!busy || needsVerify} onClick={() => run(`join-${i.orgId}`, async () => { await acceptInvite(firebase().db, me, i); await refresh(i.orgId); router.push("/today"); })}>
                {busy === `join-${i.orgId}` ? "Joining…" : "Join"}
              </button>
            </div>
          ))}
          {memberInvites.map((i) => (
            <div key={`m-${i.orgId}`} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <div className="min-w-0 flex-1">
                <b className="block">{i.orgName}</b>
                <span className="muted text-[13px]">Member app · your rent, house rules and repairs</span>
              </div>
              <button className="btn sm" disabled={!!busy} onClick={() => run(`mno-${i.orgId}`, async () => { await deleteResidentInvite(firebase().db, i.orgId, i.email); await refresh(); })}>Decline</button>
              <button className="btn sm pri" disabled={!!busy || needsVerify} onClick={() => run(`mjoin-${i.orgId}`, async () => { await acceptResidentInvite(firebase().db, me, i); await refresh(); openHome(i.orgId); })}>
                {busy === `mjoin-${i.orgId}` ? "Opening…" : "Open my member app"}
              </button>
            </div>
          ))}
          {partnerInvites.map((i) => (
            <div key={`p-${i.orgId}`} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
              <div className="min-w-0 flex-1">
                <b className="block">{i.orgName}</b>
                <span className="muted text-[13px]">Partner portal · their open beds and your referrals{i.invitedBy ? ` · from ${i.invitedBy}` : ""}</span>
              </div>
              <button className="btn sm" disabled={!!busy} onClick={() => run(`pno-${i.orgId}`, async () => { await deleteCaseworkerInvite(firebase().db, i.orgId, i.email); await refresh(); })}>Decline</button>
              <button className="btn sm pri" disabled={!!busy || needsVerify} onClick={() => run(`pjoin-${i.orgId}`, async () => { await acceptCaseworkerInvite(firebase().db, me, i); await refresh(); openPartner(i.orgId); })}>
                {busy === `pjoin-${i.orgId}` ? "Opening…" : "Open the partner portal"}
              </button>
            </div>
          ))}
        </section>
      ) : null}

      {partnerHomes.length ? (
        <section className="card flex flex-col gap-2">
          <h2>Partner portals</h2>
          {partnerHomes.map((h) => (
            <div key={h.orgId} className="flex items-center gap-3 border-b border-[#f0f2f1] py-2 last:border-0">
              <div className="min-w-0 flex-1"><b>{h.orgName}</b> <span className="muted text-[13px]">· open beds and your referrals</span></div>
              <button className="btn sm" onClick={() => openPartner(h.orgId)}>Open</button>
            </div>
          ))}
        </section>
      ) : null}

      {homes.length ? (
        <section className="card flex flex-col gap-2">
          <h2>Your member app</h2>
          {homes.map((h) => (
            <div key={h.orgId} className="flex items-center gap-3 border-b border-[#f0f2f1] py-2 last:border-0">
              <div className="min-w-0 flex-1"><b>{h.orgName}</b> <span className="muted text-[13px]">· where you rent a room</span></div>
              <button className="btn sm" onClick={() => openHome(h.orgId)}>Open</button>
            </div>
          ))}
        </section>
      ) : null}

      {memberships.length ? (
        <section className="card flex flex-col gap-2">
          <h2>Your companies</h2>
          {memberships.map((m) => (
            <div key={m.orgId} className="flex items-center gap-3 border-b border-[#f0f2f1] py-2 last:border-0">
              <div className="min-w-0 flex-1"><b>{m.orgName}</b> <span className="muted text-[13px]">· {ROLE_LABEL[m.role]}</span></div>
              <button className="btn sm" onClick={() => { switchOrg(m.orgId); router.push("/today"); }}>Open</button>
            </div>
          ))}
        </section>
      ) : null}

      {memberOnly && (error || note) ? (
        <section className="card">
          {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
          {note ? <p role="status" className="text-[13.5px] font-semibold text-[var(--acc-ink)]">{note}</p> : null}
        </section>
      ) : null}

      <details className="card flex flex-col gap-4" open={!memberOnly}>
        <summary className={memberOnly ? "cursor-pointer font-bold" : "list-none"} onClick={(e) => { if (!memberOnly) e.preventDefault(); }}>
          {memberOnly ? "Run co-living houses yourself? Set up a company" : (
            <div>
              <h2>{memberships.length ? "Add a company" : "Set up your company"}</h2>
              <p className="muted text-[14px]">{invites.length && !memberships.length ? "Or start your own. " : ""}You&apos;ll be its owner, and you can invite your team from Settings.</p>
            </div>
          )}
        </summary>
        <form className="mt-4 flex flex-col gap-3" onSubmit={create} noValidate>
          <label className="field">
            Company name
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Example: Northside Co-Living LLC" />
          </label>
          <label className="field">
            City
            <input className="input" value={city} onChange={(e) => setCity(e.target.value)} />
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend className="field mb-1">Start with</legend>
            <label className="flex items-start gap-2 text-[14px]">
              <input type="radio" name="start" className="mt-1" checked={!sample} onChange={() => setSample(false)} />
              <span><b>An empty company</b> <span className="muted">· add your own houses, people and leads</span></span>
            </label>
            <label className="flex items-start gap-2 text-[14px]">
              <input type="radio" name="start" className="mt-1" checked={sample} onChange={() => setSample(true)} />
              <span><b>Sample data</b> <span className="muted">· made-up houses and people to try things out. Best in a separate practice company.</span></span>
            </label>
          </fieldset>
          {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
          {note ? <p role="status" className="text-[13.5px] font-semibold text-[var(--acc-ink)]">{note}</p> : null}
          <button className="btn pri" type="submit" disabled={!!busy}>{busy === "create" ? "Setting it up…" : "Create company"}</button>
        </form>
      </details>

      <p className="muted text-center text-[13px]">
        Signed in as {me.email} · <button className="underline" onClick={() => signOut()}>Sign out</button>
      </p>
    </>
  );
}
