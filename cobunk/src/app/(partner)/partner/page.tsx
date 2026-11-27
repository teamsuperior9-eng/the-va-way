"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- "Open CoBunk" loads a fresh page on purpose, so the portal and the team app never share a store. */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cloudEnabled, firebase } from "@/lib/cloud/firebase";
import { useAccount } from "@/lib/cloud/auth";
import { sendReferral, watchPartnerPage } from "@/lib/cloud/sync";
import type { PartnerHome } from "@/lib/cloud/team";
import { newReferral, type PartnerPage, type ReferralInput } from "@/lib/partner";
import { uid as newId } from "@/lib/ops";
import { PartnerPortal, type Pending } from "@/components/PartnerPortal";

const homeKey = (uid: string) => `cobunk:partner:${uid}`;
const pendingKey = (uid: string, orgId: string) => `cobunk:referred:${uid}:${orgId}`;

function Note({ children, role = "status" }: { children: React.ReactNode; role?: string }) {
  return (
    <div className="loading px-6 text-center" role={role} aria-live="polite">
      <span className="max-w-[440px]">{children}</span>
    </div>
  );
}

/** Referrals sent from this device in the last 30 days, until the team's app takes them. */
function readPending(key: string): Pending[] {
  try {
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    return (JSON.parse(localStorage.getItem(key) ?? "[]") as Pending[]).filter((p) => p.sentOn >= cutoff);
  } catch {
    return [];
  }
}

export default function PartnerApp() {
  const acc = useAccount();
  const router = useRouter();
  const [homeId, setHomeId] = useState<string | null>(null);

  useEffect(() => {
    // Sample mode has no sign-in: the team's preview shows the same portal.
    if (!cloudEnabled) { router.replace("/partners/portal"); return; }
    if (!acc?.ready) return;
    if (!acc.user) router.replace("/signin");
    else if (!acc.partnerHomes.length) router.replace(acc.memberships.length ? "/today" : "/start");
  }, [acc?.ready, acc?.user, acc?.partnerHomes.length, acc?.memberships.length, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (acc?.user) setHomeId(localStorage.getItem(homeKey(acc.user.uid)));
  }, [acc?.user]);

  if (!acc?.ready || !acc.user || !acc.partnerHomes.length) return <Note>Opening the partner portal…</Note>;
  const home = acc.partnerHomes.find((h) => h.orgId === homeId) ?? acc.partnerHomes[0];
  const pick = (orgId: string) => { localStorage.setItem(homeKey(acc.user!.uid), orgId); setHomeId(orgId); };
  return <HomePortal key={home.orgId} home={home} homes={acc.partnerHomes} pick={pick} />;
}

function HomePortal({ home, homes, pick }: { home: PartnerHome; homes: PartnerHome[]; pick: (orgId: string) => void }) {
  const acc = useAccount()!;
  const uid = acc.user!.uid;
  const { refresh } = acc;
  const [page, setPage] = useState<PartnerPage | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);

  useEffect(() => watchPartnerPage(firebase().db, home.orgId, home.personId, setPage, (e) => {
    // Access was removed: reload, which moves you on.
    if ((e as { code?: string }).code === "permission-denied") refresh();
    else setError("Couldn't load the portal. Check your connection and try again.");
  }), [home.orgId, home.personId, refresh]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(readPending(pendingKey(uid, home.orgId)));
  }, [uid, home.orgId]);

  const send = useCallback(async (f: ReferralInput) => {
    const now = new Date().toISOString();
    const r = newReferral(f, { id: newId("ref"), orgId: home.orgId, caseworkerId: home.personId, sentBy: uid, now });
    try {
      await sendReferral(firebase().db, r);
    } catch (e) {
      throw new Error((e as { code?: string }).code === "permission-denied" ? "That wasn't sent. Check the details, or ask the housing team to check your access." : "That wasn't sent. Check your connection and try again.");
    }
    const key = pendingKey(uid, home.orgId);
    const next = [{ id: r.id, name: `${r.first} ${r.last}.`, sentOn: now.slice(0, 10) }, ...readPending(key)].slice(0, 30);
    localStorage.setItem(key, JSON.stringify(next));
    setPending(next);
  }, [home.orgId, home.personId, uid]);

  if (error) return <Note role="alert">{error}</Note>;
  if (page === undefined) return <Note>Opening the partner portal…</Note>;
  if (!page) {
    return (
      <Note>
        <b className="block text-[var(--ink)]">Your portal is almost ready.</b>
        {home.orgName} set up your access, and your page appears the next time someone on their team opens CoBunk. Check back soon.
        <button className="btn sm mx-auto mt-4 block" onClick={() => acc.signOut()}>Sign out</button>
      </Note>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--paper)] px-4 py-6">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-4">
        <PartnerPortal page={page} onSend={send} pending={pending} />
        <footer className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[12.5px] text-[var(--muted)]">
          <span>{acc.me?.email}</span>
          {homes.length > 1 ? (
            <label>
              <span className="sr-only">Housing partner</span>
              <select className="input py-1 text-[12.5px]" value={home.orgId} onChange={(e) => pick(e.target.value)}>
                {homes.map((h) => <option key={h.orgId} value={h.orgId}>{h.orgName}</option>)}
              </select>
            </label>
          ) : null}
          {acc.memberships.length ? <a href="/today" className="underline">Open CoBunk</a> : null}
          <button className="underline" onClick={() => acc.signOut()}>Sign out</button>
        </footer>
      </div>
    </div>
  );
}
