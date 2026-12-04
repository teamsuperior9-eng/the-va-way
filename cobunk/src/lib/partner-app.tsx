"use client";

// The partner portal's data: one caseworker's page (partner.ts) and what they send.
//
//   sample mode    any caseworker of the sample company, built from the sample data in this browser
//   preview        someone on the team, signed in, seeing the portal as one of their caseworkers
//   accounts mode  a caseworker's own page, written by the company's team app; referrals and
//                  messages go to orgs/{orgId}/partnerReferrals and orgs/{orgId}/messages
//
// Sample mode and the preview change the records straight away, the way the team's app would
// when it takes a referral in.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { cloudEnabled, firebase } from "./cloud/firebase";
import { useAccount } from "./cloud/auth";
import { sendMemberMessage, sendReferral as saveReferral, watchPartnerPage } from "./cloud/sync";
import type { PartnerHome } from "./cloud/team";
import { StoreProvider, useStore } from "./store";
import { buildPartnerPage, newReferral, takeReferrals, type PartnerPage, type ReferralInput } from "./partner";
import { addPartnerMessage, partnerMessage, type PartnerClient } from "./partner-clients";
import type { PortalMessage } from "./portal";
import { dayString, uid as newId } from "./ops";
import { choosePartnerAlerts, partnerChoiceProblem, type PartnerAlerts } from "./alerts";
import { httpsCallable } from "firebase/functions";
import { useOrgPayLinks } from "./pay-link-store";

export type Pending = { id: string; name: string; sentOn: string };

type Partner = {
  mode: "sample" | "preview" | "cloud";
  page: PartnerPage;
  orgId: string;
  today: string;
  /** Their clients, newest first. */
  clients: PartnerClient[];
  /** Referrals sent from here that the team's app hasn't taken in yet. */
  pending: Pending[];
  sendReferral: (f: ReferralInput) => Promise<void>;
  /** Their conversation with the team, oldest first, with messages sent here that the page doesn't show yet. */
  messages: PortalMessage[];
  sendMessage: (body: string) => Promise<void>;
  /** Bed alerts: how they hear about open beds (email, text, this portal). Throws with what to fix. */
  setAlerts: (patch: Partial<PartnerAlerts> & { phone?: string }) => Promise<void>;
  /** Sample mode and the preview: see the portal as another caseworker. */
  picker?: { people: { id: string; name: string; company?: string }[]; pick: (id: string) => void };
  /** Accounts mode. */
  account?: { email: string; homes: PartnerHome[]; orgId: string; switchHome: (orgId: string) => void; signOut: () => Promise<void>; onTeam: boolean };
};

const Ctx = createContext<Partner | null>(null);

export function usePartner(): Partner {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePartner must be used inside PartnerProvider");
  return v;
}

/** Pages saved before the rebuilt portal have referrals only: show them as clients with no steps. */
function clientsOf(page: PartnerPage): PartnerClient[] {
  if (page.clients) return page.clients;
  return page.referrals.map((r) => ({
    id: r.id, name: r.name, sentOn: r.sentOn, status: r.status, tone: r.tone, stage: r.status === "Housed" ? "housed" : "active",
    step: 0, track: [], needs: [], pay: [], docs: [], updatedAt: r.sentOn,
  }));
}

export function PartnerNote({ children, role = "status" }: { children: React.ReactNode; role?: string }) {
  return (
    <div className="loading px-6 text-center" role={role} aria-live="polite">
      <span className="max-w-[440px]">{children}</span>
    </div>
  );
}

export function PartnerProvider({ children }: { children: React.ReactNode }) {
  if (!cloudEnabled) {
    return (
      <StoreProvider>
        <StorePartner mode="sample">{children}</StorePartner>
      </StoreProvider>
    );
  }
  return <CloudGate>{children}</CloudGate>;
}

// ---------- sample mode and the team's preview ----------

const AS_KEY = "cobunk:sample-partner";

function StorePartner({ mode, children }: { mode: "sample" | "preview"; children: React.ReactNode }) {
  const { state, act } = useStore();
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    // ?as= from "Open their portal" in Referral network, or the last one you looked at.
    const as = new URLSearchParams(window.location.search).get("as");
    if (as) localStorage.setItem(AS_KEY, as);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPicked(as ?? localStorage.getItem(AS_KEY));
  }, []);

  const people = useMemo(
    () => state.people.filter((p) => p.roles.includes("caseworker")).sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ id: p.id, name: p.name, company: p.company })),
    [state.people],
  );
  const withClients = people.find((p) => state.placements.some((pl) => pl.caseworkerId === p.id));
  const id = people.find((p) => p.id === picked)?.id ?? withClients?.id ?? people[0]?.id;
  const links = useOrgPayLinks(state.org.id);
  const page = useMemo(() => (id ? buildPartnerPage(state, id, links) : null), [state, id, links]);

  const pick = useCallback((pid: string) => {
    localStorage.setItem(AS_KEY, pid);
    setPicked(pid);
  }, []);

  const sendReferral = useCallback(async (f: ReferralInput) => {
    if (!id) return;
    act((s, now) => takeReferrals(s, [newReferral(f, { id: newId("ref"), orgId: s.org.id, caseworkerId: id, sentBy: mode, now })], now));
  }, [act, id, mode]);

  const sendMessage = useCallback(async (body: string) => {
    if (id) act((s, now) => addPartnerMessage(s, id, body, now));
  }, [act, id]);

  const person = state.people.find((p) => p.id === id);
  const setAlerts = useCallback(async (patch: Partial<PartnerAlerts> & { phone?: string }) => {
    if (!id || !person) return;
    const bad = partnerChoiceProblem(person, patch);
    if (bad) throw new Error(bad);
    act((s) => choosePartnerAlerts(s, id, patch));
  }, [act, id, person]);

  const value = useMemo<Partner | null>(() => page && {
    mode, page, orgId: state.org.id, today: dayString(new Date()), clients: clientsOf(page), pending: [],
    sendReferral, messages: page.messages ?? [], sendMessage, setAlerts, picker: { people, pick },
  }, [mode, page, state.org.id, sendReferral, sendMessage, setAlerts, people, pick]);

  if (!value) {
    return (
      <PartnerNote>
        <b className="block text-[var(--ink)]">No caseworkers yet.</b>
        Add a contact with the Caseworker role in Referral partners, then open their portal from there.
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- back to the team's app on a fresh page */}
        <a className="btn sm mx-auto mt-4 block w-fit" href="/partners">Open Referral partners</a>
      </PartnerNote>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------- accounts mode ----------

const homeKey = (uid: string) => `cobunk:partner:${uid}`;
const pendingKey = (uid: string, orgId: string) => `cobunk:referred:${uid}:${orgId}`;
const sentKey = (uid: string, orgId: string) => `cobunk:partner-sent:${uid}:${orgId}`;

/** Saved on this device, newest first, for `days` days. */
function readList<T extends { at?: string; sentOn?: string }>(key: string, days: number): T[] {
  try {
    const cutoff = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    return (JSON.parse(localStorage.getItem(key) ?? "[]") as T[]).filter((p) => (p.sentOn ?? p.at ?? "") >= cutoff);
  } catch {
    return [];
  }
}

function CloudGate({ children }: { children: React.ReactNode }) {
  const acc = useAccount();
  const router = useRouter();
  const [homeId, setHomeId] = useState<string | null>(null);
  const team = !!acc?.memberships.length;
  const partner = !!acc?.partnerHomes.length;

  useEffect(() => {
    if (!acc?.ready) return;
    if (!acc.user) router.replace("/signin");
    else if (!partner && !team) router.replace("/start");
  }, [acc?.ready, acc?.user, partner, team, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (acc?.user) setHomeId(localStorage.getItem(homeKey(acc.user.uid)));
  }, [acc?.user]);

  if (!acc?.ready || !acc.user) return <PartnerNote>Opening the partner portal…</PartnerNote>;
  // Someone on the team, not a caseworker: the preview, from the records.
  if (!partner) {
    if (!team) return <PartnerNote>Opening the partner portal…</PartnerNote>;
    return (
      <StoreProvider>
        <StorePartner mode="preview">{children}</StorePartner>
      </StoreProvider>
    );
  }
  const home = acc.partnerHomes.find((h) => h.orgId === homeId) ?? acc.partnerHomes[0];
  const pick = (orgId: string) => { localStorage.setItem(homeKey(acc.user!.uid), orgId); setHomeId(orgId); };
  return <CloudPartner key={home.orgId} home={home} homes={acc.partnerHomes} pick={pick}>{children}</CloudPartner>;
}

function CloudPartner({ home, homes, pick, children }: { home: PartnerHome; homes: PartnerHome[]; pick: (orgId: string) => void; children: React.ReactNode }) {
  const acc = useAccount()!;
  const uid = acc.user!.uid;
  const { refresh } = acc;
  const [page, setPage] = useState<PartnerPage | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [sent, setSent] = useState<PortalMessage[]>([]);

  useEffect(() => watchPartnerPage(firebase().db, home.orgId, home.personId, setPage, (e) => {
    // Access was removed: reload, which moves you on.
    if ((e as { code?: string }).code === "permission-denied") refresh();
    else setError("Couldn't load the portal. Check your connection and try again.");
  }), [home.orgId, home.personId, refresh]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(readList<Pending>(pendingKey(uid, home.orgId), 30));
    setSent(readList<PortalMessage>(sentKey(uid, home.orgId), 7));
  }, [uid, home.orgId]);

  const sendReferral = useCallback(async (f: ReferralInput) => {
    const now = new Date().toISOString();
    const r = newReferral(f, { id: newId("ref"), orgId: home.orgId, caseworkerId: home.personId, sentBy: uid, now });
    try {
      await saveReferral(firebase().db, r);
    } catch (e) {
      throw new Error((e as { code?: string }).code === "permission-denied" ? "That wasn't sent. Check the details, or ask the housing team to check your access." : "That wasn't sent. Check your connection and try again.");
    }
    const key = pendingKey(uid, home.orgId);
    const next = [{ id: r.id, name: `${r.first} ${r.last}.`, sentOn: now.slice(0, 10) }, ...readList<Pending>(key, 30)].slice(0, 30);
    localStorage.setItem(key, JSON.stringify(next));
    setPending(next);
  }, [home.orgId, home.personId, uid]);

  const sendMessage = useCallback(async (body: string) => {
    const m = partnerMessage(home.orgId, home.personId, body, new Date().toISOString());
    try {
      await sendMemberMessage(firebase().db, home.orgId, m);
    } catch (e) {
      throw new Error((e as { code?: string }).code === "permission-denied" ? "That wasn't sent. Ask the housing team to check your access." : "That wasn't sent. Check your connection and try again.");
    }
    const key = sentKey(uid, home.orgId);
    const echo: PortalMessage = { id: m.id, dir: "in", channel: "app", at: m.at, body: m.body };
    const next = [echo, ...readList<PortalMessage>(key, 7)].slice(0, 30);
    localStorage.setItem(key, JSON.stringify(next));
    setSent(next);
  }, [home.orgId, home.personId, uid]);

  const setAlerts = useCallback(async (patch: Partial<PartnerAlerts> & { phone?: string }) => {
    try {
      await httpsCallable(firebase().functions, "setPartnerAlerts")({ orgId: home.orgId, ...patch });
    } catch (e) {
      const m = (e as { message?: string }).message;
      throw new Error(m && !/^internal$/i.test(m) ? m : "That wasn't saved. Check your connection and try again.");
    }
  }, [home.orgId]);

  const value = useMemo<Partner | null>(() => {
    if (!page) return null;
    const shown = new Set((page.messages ?? []).map((m) => m.id));
    const messages = [...(page.messages ?? []), ...sent.filter((m) => !shown.has(m.id))].sort((a, b) => a.at.localeCompare(b.at));
    const taken = new Set(clientsOf(page).map((c) => c.id.replace(/^pl-/, "")));
    return {
      mode: "cloud", page, orgId: home.orgId, today: dayString(new Date()), clients: clientsOf(page), pending: pending.filter((p) => !taken.has(p.id)),
      sendReferral, messages, sendMessage, setAlerts,
      account: { email: acc.me?.email ?? "", homes, orgId: home.orgId, switchHome: pick, signOut: acc.signOut, onTeam: !!acc.memberships.length },
    };
  }, [page, sent, pending, home.orgId, sendReferral, sendMessage, setAlerts, acc.me?.email, acc.signOut, acc.memberships.length, homes, pick]);

  if (error) return <PartnerNote role="alert">{error}</PartnerNote>;
  if (page === undefined) return <PartnerNote>Opening the partner portal…</PartnerNote>;
  if (!value) {
    return (
      <PartnerNote>
        <b className="block text-[var(--ink)]">Your portal is almost ready.</b>
        {home.orgName} set up your access, and your page appears the next time someone on their team opens CoBunk. Check back soon.
        <button className="btn sm mx-auto mt-4 block" onClick={() => acc.signOut()}>Sign out</button>
      </PartnerNote>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
