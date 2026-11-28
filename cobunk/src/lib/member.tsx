"use client";

// The member app's data: one member's portal (see portal.ts) and their repair requests.
//
//   sample mode    any member of the sample company, built from the sample data in this browser
//   accounts mode  your own portal document, written by your house's team app
//
// Paying rent online (Stripe): sample mode records a test payment here; accounts mode asks the
// payRent function, which sends you to Stripe Checkout (or records a test payment, with no keys).

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { cloudEnabled, firebase } from "./cloud/firebase";
import { useAuth } from "./cloud/auth";
import { sendRepair, watchPortal } from "./cloud/sync";
import type { Home } from "./cloud/team";
import { StoreProvider, useStore } from "./store";
import { addMemberRepair, appMembers, buildPortal, memberRepair, type Portal, type PortalRepair, type RepairInput } from "./portal";
import { dayString, uid as newId } from "./ops";
import { payOnlineSample } from "./online";
import { sampleOnline, startRentPayment, watchStripe, type StripeStatus } from "./stripe";
import { memberPhotoPath, uploadProblem } from "./attach";
import { saveFile, shrinkImage } from "./files";

type Member = {
  mode: "sample" | "cloud";
  portal: Portal;
  today: string;
  /** Requests sent, newest first: from the portal, plus ones sent here that it doesn't show yet. */
  repairs: PortalRepair[];
  sendRepair: (input: RepairInput) => Promise<void>;
  /** Uploads a photo for a repair request and returns where it's stored. */
  savePhoto: (file: File) => Promise<string>;
  /** Paying rent online: on when the house has connected Stripe. Test means no money moves. */
  online: { ready: boolean; test: boolean };
  /** Pays what's owed now (or the next rent). Accounts mode leaves for Stripe Checkout. */
  payRent: () => Promise<{ amount: number; test?: boolean; leaving?: boolean }>;
  /** Sample mode: see the app as another member. */
  sample?: { people: { id: string; name: string }[]; pick: (id: string) => void };
  /** Accounts mode. */
  account?: { email: string; homes: Home[]; orgId: string; switchHome: (orgId: string) => void; signOut: () => Promise<void>; onTeam: boolean };
};

const Ctx = createContext<Member | null>(null);

/** Shrinks and saves one repair photo in the member's own folder. */
async function storePhoto(mode: "local" | "cloud", orgId: string, folder: string, raw: File) {
  const f = await shrinkImage(raw);
  const problem = uploadProblem(f, true);
  if (problem) throw new Error(problem);
  const path = memberPhotoPath(orgId, folder, newId("file"), f.name);
  await saveFile(mode, path, f);
  return path;
}

export function useMember(): Member {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMember must be used inside MemberProvider");
  return v;
}

function Note({ children, role = "status" }: { children: React.ReactNode; role?: string }) {
  return (
    <div className="loading px-6 text-center" role={role} aria-live="polite">
      <span className="max-w-[420px]">{children}</span>
    </div>
  );
}

export function MemberProvider({ children }: { children: React.ReactNode }) {
  if (cloudEnabled) return <CloudMember>{children}</CloudMember>;
  return (
    <StoreProvider>
      <SampleMember>{children}</SampleMember>
    </StoreProvider>
  );
}

// ---------- sample mode ----------

const SAMPLE_KEY = "cobunk:sample-member";

function SampleMember({ children }: { children: React.ReactNode }) {
  const { state, act } = useStore();
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    // ?as= from "Open their member app" on a person's record, or the last one you looked at.
    const as = new URLSearchParams(window.location.search).get("as");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPicked(as ?? localStorage.getItem(SAMPLE_KEY));
  }, []);

  const people = useMemo(() => appMembers(state), [state]);
  const withRent = people.find((p) => state.accounts.some((a) => a.personId === p.id && !a.endOn));
  const id = people.find((p) => p.id === picked)?.id ?? withRent?.id ?? people[0]?.id;
  const portal = useMemo(() => (id ? buildPortal(state, id) : undefined), [state, id]);

  const pick = useCallback((pid: string) => {
    localStorage.setItem(SAMPLE_KEY, pid);
    setPicked(pid);
  }, []);

  const send = useCallback(async (input: RepairInput) => {
    if (id) act((s, now) => addMemberRepair(s, id, input, now), { member: true });
  }, [act, id]);

  const savePhoto = useCallback((file: File) => storePhoto("local", state.org.id, `sample-${id}`, file), [state.org.id, id]);

  const [online, setOnline] = useState<StripeStatus | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnline(sampleOnline());
  }, []);
  const payRent = useCallback(async () => {
    let amount = 0;
    if (id) act((s, now) => { const r = payOnlineSample(s, id, now); amount = r.amount; return r.state; }, { member: true });
    return { amount, test: true };
  }, [act, id]);

  const value = useMemo<Member | null>(() => portal ? ({
    mode: "sample",
    portal,
    today: dayString(new Date()),
    repairs: portal.repairs,
    sendRepair: send,
    savePhoto,
    online: { ready: !!online?.ready, test: true },
    payRent,
    sample: { people: people.map((p) => ({ id: p.id, name: p.name })), pick },
  }) : null, [portal, people, pick, send, savePhoto, online, payRent]);

  if (!value) return <Note>The sample company has no members living in a house yet.</Note>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------- accounts mode ----------

const homeKey = (uid: string) => `cobunk:home:${uid}`;
const pendingKey = (uid: string, orgId: string) => `cobunk:sent:${uid}:${orgId}`;

/** Requests sent from this device in the last 30 days. */
function readPending(key: string): PortalRepair[] {
  try {
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
    return (JSON.parse(localStorage.getItem(key) ?? "[]") as PortalRepair[]).filter((r) => r.createdAt > cutoff);
  } catch {
    return [];
  }
}

function CloudMember({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const [homeId, setHomeId] = useState<string | null>(null);

  useEffect(() => {
    if (!auth.ready) return;
    if (!auth.user) router.replace("/signin");
    else if (!auth.homes.length) router.replace(auth.memberships.length ? "/today" : auth.partnerHomes.length ? "/partner" : "/start");
  }, [auth.ready, auth.user, auth.homes.length, auth.memberships.length, auth.partnerHomes.length, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (auth.user) setHomeId(localStorage.getItem(homeKey(auth.user.uid)));
  }, [auth.user]);

  const switchHome = useCallback((orgId: string) => {
    if (auth.user) localStorage.setItem(homeKey(auth.user.uid), orgId);
    setHomeId(orgId);
  }, [auth.user]);

  if (!auth.ready || !auth.user || !auth.homes.length) return <Note>Opening your member app…</Note>;
  const home = auth.homes.find((h) => h.orgId === homeId) ?? auth.homes[0];
  return (
    <HomeMember key={home.orgId} home={home} switchHome={switchHome}>
      {children}
    </HomeMember>
  );
}

function HomeMember({ home, switchHome, children }: { home: Home; switchHome: (orgId: string) => void; children: React.ReactNode }) {
  const auth = useAuth();
  const uid = auth.user!.uid;
  const [portal, setPortal] = useState<Portal | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PortalRepair[]>([]);
  const { refresh } = auth;

  useEffect(() => {
    return watchPortal(firebase().db, home.orgId, home.personId, setPortal, (e) => {
      // Access was removed: reload your homes, which moves you on.
      if ((e as { code?: string }).code === "permission-denied") refresh();
      else setError("Couldn't load your page. Check your connection and try again.");
    });
  }, [home.orgId, home.personId, refresh]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(readPending(pendingKey(uid, home.orgId)));
  }, [uid, home.orgId]);

  // Requests sent from here show until the team's app adds them to your page (or for 30 days).
  const repairs = useMemo(() => {
    const shown = new Set((portal?.repairs ?? []).map((r) => r.id));
    const extra = pending.filter((r) => !shown.has(r.id));
    return [...extra, ...(portal?.repairs ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [portal, pending]);

  const send = useCallback(async (input: RepairInput) => {
    if (!portal) return;
    const r = memberRepair(portal, home.orgId, input, new Date().toISOString(), uid);
    await sendRepair(firebase().db, home.orgId, r);
    const key = pendingKey(uid, home.orgId);
    const next = [{ id: r.id, title: r.title, where: r.where, note: r.note, photos: r.photos, status: r.status, createdAt: r.createdAt }, ...readPending(key)].slice(0, 20);
    localStorage.setItem(key, JSON.stringify(next));
    setPending(next);
  }, [portal, home.orgId, uid]);

  const savePhoto = useCallback((file: File) => storePhoto("cloud", home.orgId, uid, file), [home.orgId, uid]);

  const [online, setOnline] = useState<StripeStatus | null>(null);
  useEffect(() => watchStripe(home.orgId, setOnline, () => setOnline(null)), [home.orgId]);
  const payRent = useCallback(async () => {
    const r = await startRentPayment(home.orgId, dayString(new Date()));
    if (!r.test) {
      window.location.assign(r.url);
      return { amount: r.amount, leaving: true };
    }
    return { amount: r.amount, test: true };
  }, [home.orgId]);

  const value = useMemo<Member | null>(() => portal ? ({
    mode: "cloud",
    portal,
    today: dayString(new Date()),
    repairs,
    sendRepair: send,
    savePhoto,
    online: { ready: !!online?.ready, test: !!online?.test },
    payRent,
    account: { email: auth.me?.email ?? "", homes: auth.homes, orgId: home.orgId, switchHome, signOut: auth.signOut, onTeam: auth.memberships.length > 0 },
  }) : null, [portal, repairs, send, savePhoto, online, payRent, auth.me?.email, auth.homes, auth.signOut, auth.memberships.length, home.orgId, switchHome]);

  if (error) return <Note role="alert">{error}</Note>;
  if (portal === undefined) return <Note>Opening your member app…</Note>;
  if (!value) {
    return (
      <Note>
        <b className="block text-[var(--ink)]">Your page is almost ready.</b>
        {home.orgName} set up your access, and your page appears the next time someone on their team opens CoBunk. Check back soon.
        <button className="btn sm mx-auto mt-4 block" onClick={() => auth.signOut()}>Sign out</button>
      </Note>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
