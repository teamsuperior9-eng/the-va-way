"use client";

// The member app's data: one member's portal (see portal.ts) and their repair requests.
//
//   sample mode    any member of the sample company, built from the sample data in this browser
//   accounts mode  your own portal document, written by your house's team app
//
// Paying rent online (Stripe): sample mode records a test payment here; accounts mode asks the
// payRent function, which sends you to Stripe Checkout (or records a test payment, with no keys).

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cloudEnabled, firebase } from "./cloud/firebase";
import { useAuth } from "./cloud/auth";
import { sendMemberMessage, sendRepair, watchPortal } from "./cloud/sync";
import type { Home } from "./cloud/team";
import { StoreProvider, useStore } from "./store";
import { addMemberMessage, addMemberRepair, appMembers, buildPortal, memberMessage, memberRent, memberRepair, portalMessage, type Portal, type PortalMessage, type PortalRepair, type RepairInput } from "./portal";
import { dayString, uid as newId } from "./ops";
import { payOnlineSample } from "./online";
import { sampleOnline, startRentPayment, watchStripe, type StripeStatus } from "./stripe";
import { memberPhotoPath, uploadProblem } from "./attach";
import { saveFile, shrinkImage } from "./files";
import { openExternal } from "./native-app";
import { useOrgPayLinks } from "./pay-link-store";
import { NO_CARD, readSamplePay, removeCardCloud, sampleCard, setAutopayCloud, startSaveCard, watchMemberPay, writeSamplePay, type MemberPay } from "./member-pay";

type Member = {
  /** preview: someone on the team, signed in, seeing a member's app from the records. Nothing can be sent from it. */
  mode: "sample" | "preview" | "cloud";
  portal: Portal;
  today: string;
  /** Requests sent, newest first: from the portal, plus ones sent here that it doesn't show yet. */
  repairs: PortalRepair[];
  sendRepair: (input: RepairInput) => Promise<void>;
  /** Their conversation with the team, oldest first: from the portal, plus ones sent here that it doesn't show yet. */
  messages: PortalMessage[];
  /** Sends the team a message from the member app. */
  sendMessage: (body: string, notice?: { moveOutOn: string; reason: string }) => Promise<void>;
  /** Uploads a photo for a repair request and returns where it's stored. */
  savePhoto: (file: File) => Promise<string>;
  /** Paying rent online: on when the house has connected Stripe. Test means no money moves. */
  online: { ready: boolean; test: boolean };
  /** Pays what's owed now (or the next rent). Accounts mode leaves for Stripe Checkout. */
  payRent: () => Promise<{ amount: number; test?: boolean; leaving?: boolean }>;
  /** Their saved card and autopay. */
  pay: MemberPay;
  /** Saves a card for rent (accounts mode leaves for Stripe), and can turn autopay on with it. */
  saveCard: (autopay: boolean) => Promise<{ test?: boolean; leaving?: boolean }>;
  setAutopay: (on: boolean) => Promise<void>;
  removeCard: () => Promise<void>;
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
      <SampleMember mode="sample">{children}</SampleMember>
    </StoreProvider>
  );
}

// ---------- sample mode ----------

const SAMPLE_KEY = "cobunk:sample-member";

const PREVIEW_NOTE = "This is the team's preview, so nothing is sent or paid from here. Members do this from their own app.";

function SampleMember({ mode, children }: { mode: "sample" | "preview"; children: React.ReactNode }) {
  const { state, act } = useStore();
  const preview = mode === "preview";
  const blocked = useCallback(async (): Promise<never> => { throw new Error(PREVIEW_NOTE); }, []);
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
  const links = useOrgPayLinks(state.org.id);
  const portal = useMemo(() => (id ? buildPortal(state, id, links) : undefined), [state, id, links]);

  const pick = useCallback((pid: string) => {
    localStorage.setItem(SAMPLE_KEY, pid);
    setPicked(pid);
  }, []);

  const send = useCallback(async (input: RepairInput) => {
    if (id) act((s, now) => addMemberRepair(s, id, input, now), { member: true });
  }, [act, id]);

  const sendMessage = useCallback(async (body: string, notice?: { moveOutOn: string; reason: string }) => {
    if (id) act((s, now) => addMemberMessage(s, id, body, now, notice), { member: true });
  }, [act, id]);

  const savePhoto = useCallback((file: File) => storePhoto("local", state.org.id, `sample-${id}`, file), [state.org.id, id]);

  const [online, setOnline] = useState<StripeStatus | null>(null);
  useEffect(() => {
    // The preview shows the company's real Stripe connection; sample mode a pretend one.
    if (preview) return watchStripe(state.org.id, setOnline, () => setOnline(null));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnline(sampleOnline());
  }, [preview, state.org.id]);
  const payRent = useCallback(async () => {
    let amount = 0;
    if (id) act((s, now) => { const r = payOnlineSample(s, id, now); amount = r.amount; return r.state; }, { member: true });
    return { amount, test: true };
  }, [act, id]);

  // A saved card and autopay, kept in this browser. Autopay mirrors onto the rent account like accounts mode.
  const orgId = state.org.id;
  const [pay, setPay] = useState<MemberPay>(NO_CARD);
  useEffect(() => {
    if (!id) return;
    // The preview shows the member's real saved card and autopay (the team can read them).
    if (preview) return watchMemberPay(orgId, id, setPay, () => setPay(NO_CARD));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPay(readSamplePay(orgId, id));
  }, [preview, orgId, id]);
  const keepPay = useCallback((next: MemberPay) => {
    if (!id) return;
    writeSamplePay(orgId, id, next);
    setPay(next);
  }, [orgId, id]);
  const acctId = portal?.account?.id;
  const mirror = useCallback((on: boolean) => {
    if (acctId) act((s) => ({ ...s, accounts: s.accounts.map((a) => (a.id === acctId ? { ...a, autopay: on } : a)) }), { member: true });
  }, [act, acctId]);
  const saveCard = useCallback(async (autopay: boolean) => {
    const today = dayString(new Date());
    keepPay({ ...pay, card: sampleCard(today), autopay: autopay || pay.autopay });
    if (autopay) mirror(true);
    return { test: true };
  }, [pay, keepPay, mirror]);
  const setAutopay = useCallback(async (on: boolean) => {
    if (on && !pay.card) throw new Error("Save a card first.");
    keepPay({ ...pay, autopay: on });
    mirror(on);
  }, [pay, keepPay, mirror]);
  const removeCard = useCallback(async () => {
    keepPay({ autopay: false, lastCharge: pay.lastCharge });
    if (pay.autopay) mirror(false);
  }, [pay, keepPay, mirror]);

  // Sample autopay: rent that's due is paid with the test card when the app opens (accounts mode: once a day on the server).
  const owed = portal ? memberRent(portal, dayString(new Date()))?.owedTotal ?? 0 : 0;
  const charged = useRef("");
  useEffect(() => {
    if (preview || !id || !pay.autopay || !pay.card || !(owed > 0) || portal?.account?.payer === "agency") return;
    const key = `${id}:${owed}:${dayString(new Date())}`;
    if (charged.current === key) return;
    charged.current = key;
    let amount = 0;
    act((s, now) => { const r = payOnlineSample(s, id, now); amount = r.amount; return r.state; }, { member: true });
    keepPay({ ...pay, lastCharge: { at: new Date().toISOString(), amount: amount || owed, parts: "", status: "paid", tries: 1 } });
  }, [preview, id, pay, owed, portal?.account?.payer, act, keepPay]);

  const value = useMemo<Member | null>(() => portal ? ({
    mode,
    portal,
    today: dayString(new Date()),
    repairs: portal.repairs,
    sendRepair: preview ? blocked : send,
    messages: portal.messages ?? [],
    sendMessage: preview ? blocked : sendMessage,
    savePhoto: preview ? blocked : savePhoto,
    online: { ready: !!online?.ready, test: preview ? !!online?.test : true },
    payRent: preview ? blocked : payRent,
    pay,
    saveCard: preview ? blocked : saveCard,
    setAutopay: preview ? blocked : setAutopay,
    removeCard: preview ? blocked : removeCard,
    sample: { people: people.map((p) => ({ id: p.id, name: p.name })), pick },
  }) : null, [mode, preview, blocked, portal, people, pick, send, sendMessage, savePhoto, online, payRent, pay, saveCard, setAutopay, removeCard]);

  if (!value) return <Note>The sample company has no members living in a house yet.</Note>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------- accounts mode ----------

const homeKey = (uid: string) => `cobunk:home:${uid}`;
const pendingKey = (uid: string, orgId: string) => `cobunk:sent:${uid}:${orgId}`;
const pendingMsgKey = (uid: string, orgId: string) => `cobunk:said:${uid}:${orgId}`;

/** Messages sent from this device in the last 7 days. */
function readPendingMessages(key: string): PortalMessage[] {
  try {
    const cutoff = new Date(Date.now() - 7 * 86400000).toISOString();
    return (JSON.parse(localStorage.getItem(key) ?? "[]") as PortalMessage[]).filter((m) => m.at > cutoff);
  } catch {
    return [];
  }
}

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
    // Someone on the team with no home of their own sees the preview instead.
    else if (!auth.homes.length && !auth.memberships.length) router.replace(auth.partnerHomes.length ? "/partner" : "/start");
  }, [auth.ready, auth.user, auth.homes.length, auth.memberships.length, auth.partnerHomes.length, router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (auth.user) setHomeId(localStorage.getItem(homeKey(auth.user.uid)));
  }, [auth.user]);

  const switchHome = useCallback((orgId: string) => {
    if (auth.user) localStorage.setItem(homeKey(auth.user.uid), orgId);
    setHomeId(orgId);
  }, [auth.user]);

  if (!auth.ready || !auth.user) return <Note>Opening your member app…</Note>;
  if (!auth.homes.length) {
    if (!auth.memberships.length) return <Note>Opening your member app…</Note>;
    return (
      <StoreProvider>
        <SampleMember mode="preview">{children}</SampleMember>
      </StoreProvider>
    );
  }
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
  const [said, setSaid] = useState<PortalMessage[]>([]);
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
    setSaid(readPendingMessages(pendingMsgKey(uid, home.orgId)));
  }, [uid, home.orgId]);

  // Messages sent from here show until the team's app adds them to your page.
  const messages = useMemo(() => {
    const shown = new Set((portal?.messages ?? []).map((m) => m.id));
    return [...(portal?.messages ?? []), ...said.filter((m) => !shown.has(m.id))].sort((a, b) => a.at.localeCompare(b.at));
  }, [portal, said]);

  const sendMessage = useCallback(async (body: string, notice?: { moveOutOn: string; reason: string }) => {
    if (!portal || !body.trim()) return;
    const m = memberMessage(portal, home.orgId, body, new Date().toISOString(), notice);
    await sendMemberMessage(firebase().db, home.orgId, m);
    const key = pendingMsgKey(uid, home.orgId);
    const next = [...readPendingMessages(key), portalMessage(m)].slice(-20);
    localStorage.setItem(key, JSON.stringify(next));
    setSaid(next);
  }, [portal, home.orgId, uid]);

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
      // In the iPhone / Android app, Stripe opens in the phone's browser sheet (native-app.ts).
      await openExternal(r.url);
      return { amount: r.amount, leaving: true };
    }
    return { amount: r.amount, test: true };
  }, [home.orgId]);

  const [pay, setPay] = useState<MemberPay>(NO_CARD);
  useEffect(() => watchMemberPay(home.orgId, home.personId, setPay, () => setPay(NO_CARD)), [home.orgId, home.personId]);
  const saveCard = useCallback(async (autopay: boolean) => {
    const r = await startSaveCard(home.orgId, autopay);
    if (r.test) return { test: true };
    await openExternal(r.url);
    return { leaving: true };
  }, [home.orgId]);
  const setAutopay = useCallback(async (on: boolean) => { await setAutopayCloud(home.orgId, on); }, [home.orgId]);
  const removeCard = useCallback(async () => { await removeCardCloud(home.orgId); }, [home.orgId]);

  const value = useMemo<Member | null>(() => portal ? ({
    mode: "cloud",
    portal,
    today: dayString(new Date()),
    repairs,
    sendRepair: send,
    messages,
    sendMessage,
    savePhoto,
    online: { ready: !!online?.ready, test: !!online?.test },
    payRent,
    pay,
    saveCard,
    setAutopay,
    removeCard,
    account: { email: auth.me?.email ?? "", homes: auth.homes, orgId: home.orgId, switchHome, signOut: auth.signOut, onTeam: auth.memberships.length > 0 },
  }) : null, [portal, repairs, send, messages, sendMessage, savePhoto, online, payRent, pay, saveCard, setAutopay, removeCard, auth.me?.email, auth.homes, auth.signOut, auth.memberships.length, home.orgId, switchHome]);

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
