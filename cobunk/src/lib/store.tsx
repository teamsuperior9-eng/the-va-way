"use client";

// Holds the workspace in memory and saves every change right away, so people can stop
// mid-step and pick up later. Pages only call `act` with the pure functions in ops*.ts.
//
// Two ways to save, picked by cloud/firebase.ts:
//   sample mode    the sample company, saved in this browser (localStorage)
//   accounts mode  your company in Firestore, shared with your team and kept in sync live

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AppState } from "./types";
import { seed, ORG_ID } from "./seed";
import { fromSaved } from "./migrate";
import { cloudEnabled, firebase } from "./cloud/firebase";
import { useAuth } from "./cloud/auth";
import { clearReferrals, commitWrites, watchCaseworkers, watchCompany, watchMe, watchPartnerPages, watchPortals, watchReferrals, watchResidents } from "./cloud/sync";
import { partnerWrites, referralTaken, takeReferrals, type ReferralDoc } from "./partner";
import { portalWrites } from "./portal";
import { settleOnline, unsettled } from "./online";
import { diffState, type Orders } from "./cloud/state";
import { canEditSettings } from "./cloud/team";
import { blockedChange, ENDED_NOTE, useBillingAccess } from "./billing-watch";
import type { Access } from "../../functions/src/plans";
import { useSignatureIntake } from "./signing-store";
import { usePayLinkIntake, watchOrgPayLinks } from "./pay-link-store";
import type { PayLink } from "./pay-links";
import { useWebInquiryIntake } from "./web-form-store";
import { useApplicationIntake } from "./application-store";
import { useInboundEmailIntake } from "./inbound-store";
import { useFollowUpSweep } from "./follow-up-sweep";
import { useLateFeeSweep } from "./late-fee-sweep";
import { useAlertTick, useAppNoticeTick, useSampleAutoSend, useWorkflowTick } from "./workflow-tick";

const KEY = `cobunk:v1:${ORG_ID}`;

type Store = {
  state: AppState;
  /** `member`: a member's own action from the member app (sample mode), which the company's plan doesn't limit. */
  act: (fn: (s: AppState, now: string) => AppState, opts?: { member?: boolean }) => void;
  savedAt: string | null;
  /** Sample mode only: put the sample company back. */
  reset: () => void;
  mode: "local" | "cloud";
  /** Changes not yet confirmed by the server. */
  saving: boolean;
  error: string | null;
  clearError: () => void;
  /** Free trial, subscribed or ended (CoBunk's plans). Null until it's known. */
  billing: Access | null;
};

const Ctx = createContext<Store | null>(null);

function Opening() {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="win lit" style={{ width: 18 }} aria-hidden="true" />
      Opening your workspace…
    </div>
  );
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  return cloudEnabled ? <CloudStore>{children}</CloudStore> : <LocalStore>{children}</LocalStore>;
}

// ---------- Sample mode: this browser ----------

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = fromSaved(JSON.parse(raw));
      if (s) return s;
    }
  } catch {
    // fall through to sample data
  }
  return seed();
}

function LocalStore({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const skipSave = useRef(true);
  const billing = useBillingAccess(null);
  const billingRef = useRef(billing);
  useEffect(() => {
    billingRef.current = billing;
    // A plan chosen (or the trial started again): the "trial has ended" note no longer applies.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (billing?.writable) setError((e) => (e === ENDED_NOTE ? null : e));
  }, [billing]);

  useEffect(() => {
    // Reading browser storage has to wait until the page is in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(load());
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) {
        skipSave.current = true;
        setState(load());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!state) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    localStorage.setItem(KEY, JSON.stringify(state));
    setSavedAt(new Date().toISOString());
  }, [state]);

  // Latest state, so `act` can run right away and hand results (like new IDs) back to the caller.
  const latest = useRef<AppState | null>(null);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  const act = useCallback((fn: (s: AppState, now: string) => AppState, opts?: { member?: boolean }) => {
    const prev = latest.current;
    if (!prev) return;
    const next = fn(prev, new Date().toISOString());
    if (next === prev) return;
    const blocked = opts?.member ? null : blockedChange(billingRef.current, prev, next);
    if (blocked) {
      setError(blocked);
      return;
    }
    latest.current = next;
    setState(next);
  }, []);

  // Signatures from the sample signing page (/sign/…), saved in this browser.
  useSignatureIntake(state?.org.id ?? null, state, act, !!billing?.writable);
  usePayLinkIntake(state?.org.id ?? null, state, act, !!billing?.writable);
  // Messages from the sample company's website form (/form/…), saved in this browser.
  useWebInquiryIntake(state?.org.id ?? null, state, act, !!billing?.writable);
  // Member Applications from the sample company's link (/apply/…), saved in this browser.
  useApplicationIntake(state?.org.id ?? null, state, act, !!billing?.writable);
  // Sample replies from Settings → Integrations → Owner replies by email, saved in this browser.
  useInboundEmailIntake(state?.org.id ?? null, state, act, !!billing?.writable);
  // Nudges to owners close by themselves when the owner replies or answers (follow-ups.ts).
  useFollowUpSweep(state, act, !!billing?.writable);
  // Late fees Money › Plans says to add by themselves (late-fee-sweep.ts).
  useLateFeeSweep(state, act, !!billing?.writable);
  useWorkflowTick(state, act, !!billing?.writable);
  useAlertTick(state, act, !!billing?.writable);
  useAppNoticeTick(state, act, !!billing?.writable);
  useSampleAutoSend(state, act, !!billing?.writable);

  const reset = useCallback(() => {
    localStorage.removeItem(KEY);
    skipSave.current = true;
    setState(seed());
    setSavedAt(null);
  }, []);

  const value = useMemo<Store>(
    () => ({ state: state as AppState, act, savedAt, reset, mode: "local", saving: false, error, clearError: () => setError(null), billing }),
    [state, act, savedAt, reset, error, billing],
  );

  if (!state) return <Opening />;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------- Accounts mode: Firestore ----------

function CloudStore({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const router = useRouter();
  const gone = auth.ready && (!auth.user || !auth.orgId);

  useEffect(() => {
    if (!auth.ready) return;
    if (!auth.user) router.replace("/signin");
    else if (!auth.orgId) router.replace(auth.homes.length ? "/my" : auth.partnerHomes.length ? "/partner" : "/start");
  }, [auth.ready, auth.user, auth.orgId, auth.homes.length, auth.partnerHomes.length, router]);

  // Before sign-in is checked, auth.orgId is the company this browser opened last: it opens from the data
  // saved on the device and carries on (same key, no restart) once sign-in confirms it.
  if (gone || !auth.orgId) return <Opening />;
  // A new key per company starts each one fresh.
  return <CompanyStore key={auth.orgId} orgId={auth.orgId}>{children}</CompanyStore>;
}

function friendly(e: unknown) {
  const code = (e as { code?: string })?.code;
  if (code === "permission-denied") return "That change wasn't saved: your role doesn't allow it. Ask an owner.";
  if (code === "unavailable") return "You're offline. Changes will save when you're back online.";
  return `That change wasn't saved. ${(e as Error)?.message ?? ""}`.trim();
}

function CompanyStore({ orgId, children }: { orgId: string; children: React.ReactNode }) {
  const { role, user, refresh } = useAuth();
  const [state, setState] = useState<AppState | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<AppState | null>(null);
  const orders = useRef<Orders>(new Map());
  const roleRef = useRef(role);
  const billing = useBillingAccess(orgId);
  const billingRef = useRef(billing);
  useEffect(() => {
    billingRef.current = billing;
    // A plan chosen (or the trial started again): the "trial has ended" note no longer applies.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (billing?.writable) setError((e) => (e === ENDED_NOTE ? null : e));
  }, [billing]);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    const { db } = firebase();
    return watchCompany(
      db,
      orgId,
      orders.current,
      (s) => {
        latest.current = s;
        setState(s);
      },
      (e) => {
        // Reading fails once you're no longer on the team; the membership watch below moves you on.
        if ((e as { code?: string }).code !== "permission-denied") setError(friendly(e));
      },
    );
  }, [orgId]);

  // A new role takes effect right away; if you were removed, open your next company (or /start).
  useEffect(() => {
    if (!user) return;
    const seen = { first: true };
    return watchMe(firebase().db, orgId, user.uid, (r) => {
      if (seen.first) { seen.first = false; if (r === roleRef.current) return; }
      refresh();
    });
  }, [orgId, user, refresh]);

  const act = useCallback((fn: (s: AppState, now: string) => AppState) => {
    const prev = latest.current;
    if (!prev) return;
    const now = new Date().toISOString();
    const next = fn(prev, now);
    if (next === prev) return;
    if (prev.settings !== next.settings && !canEditSettings(roleRef.current)) {
      setError("Only an owner or a VA can change settings.");
      return;
    }
    const blocked = blockedChange(billingRef.current, prev, next);
    if (blocked) {
      setError(blocked);
      return;
    }
    const writes = diffState(prev, next, orders.current);
    latest.current = next;
    setState(next);
    if (!writes.length) return;
    setPending((n) => n + 1);
    commitWrites(firebase().db, orgId, writes)
      .then(() => setSavedAt(new Date().toISOString()))
      // A refused change is rolled back by Firestore, and the live listener puts the screen back.
      .catch((e) => setError(friendly(e)))
      .finally(() => setPending((n) => n - 1));
  }, [orgId]);

  usePortalSync(orgId, state);
  usePartnerSync(orgId, state);
  useSignatureIntake(orgId, state, act, !!billing?.writable);
  usePayLinkIntake(orgId, state, act, !!billing?.writable);
  // Messages from the company's website form, the same way as referrals below.
  useWebInquiryIntake(orgId, state, act, !!billing?.writable);
  // Member Applications from the company's link, the same way.
  useApplicationIntake(orgId, state, act, !!billing?.writable);
  // Owners' replies forwarded to the company's CoBunk address, onto the lead's thread.
  useInboundEmailIntake(orgId, state, act, !!billing?.writable);
  // Nudges to owners close by themselves when the owner replies or answers (follow-ups.ts).
  useFollowUpSweep(state, act, !!billing?.writable);
  // Late fees Money › Plans says to add by themselves (late-fee-sweep.ts).
  useLateFeeSweep(state, act, !!billing?.writable);
  useWorkflowTick(state, act, !!billing?.writable);
  useAlertTick(state, act, !!billing?.writable);
  useAppNoticeTick(state, act, !!billing?.writable);

  // Referrals from the partner portal: the first team app to see one adds it to the waitlist,
  // then removes it. Not while the trial has ended without a plan: they wait until there's one.
  const [refs, setRefs] = useState<ReferralDoc[]>([]);
  useEffect(() => watchReferrals(firebase().db, orgId, setRefs, (e) => console.warn("Referrals:", e.message)), [orgId]);
  const canTake = !!billing?.writable;
  useEffect(() => {
    if (!state || !refs.length || !canTake) return;
    const waiting = refs.filter((r) => !referralTaken(state, r.id));
    const done = refs.filter((r) => referralTaken(state, r.id)).map((r) => r.id);
    const t = setTimeout(() => {
      if (waiting.length) act((s, now) => takeReferrals(s, waiting, now));
      if (done.length) clearReferrals(firebase().db, orgId, done).catch((e) => console.warn("Referrals:", (e as Error).message));
    }, 800);
    return () => clearTimeout(t);
  }, [refs, state, canTake, act, orgId]);

  // Rent paid online is saved by the server; the first team app to see it marks the bed paid and logs it.
  // Not while the trial has ended without a plan: it's settled once there's a plan again.
  const toSettle = state && billing?.writable ? unsettled(state).length : 0;
  useEffect(() => {
    if (!toSettle) return;
    const t = setTimeout(() => act(settleOnline), 500);
    return () => clearTimeout(t);
  }, [toSettle, act]);

  const clearError = useCallback(() => setError(null), []);
  const value = useMemo<Store>(
    () => ({ state: state as AppState, act, savedAt, reset: () => {}, mode: "cloud", saving: pending > 0, error, clearError, billing }),
    [state, act, savedAt, pending, error, clearError, billing],
  );

  if (!state) {
    return error ? <div className="loading" role="alert">{error}</div> : <Opening />;
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * Keeps each member's member-app page (orgs/{orgId}/portal/{personId}) matching the records, for
 * every member with access or an invite. Any open team app does it, a moment after each change.
 */
function usePortalSync(orgId: string, state: AppState | null) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [saved, setSaved] = useState<Map<string, unknown> | null>(null);
  // Hold and deposit links show in the member's app too, so they can pay them there.
  const [links, setLinks] = useState<PayLink[] | null>(null);

  useEffect(() => {
    const quiet = (e: Error) => console.warn("Member app sync:", e.message);
    const { db } = firebase();
    const a = watchResidents(db, orgId, ({ residents, invites }) => setIds([...new Set([...residents.map((r) => r.personId), ...invites.map((i) => i.personId)])]), quiet);
    const b = watchPortals(db, orgId, setSaved, quiet);
    const c = watchOrgPayLinks(orgId, setLinks, (e) => { quiet(e); setLinks([]); });
    return () => { a(); b(); c(); };
  }, [orgId]);

  useEffect(() => {
    if (!state || !ids || !saved || !links) return;
    const t = setTimeout(() => {
      const writes = portalWrites(state, ids, saved, links);
      if (writes.length) commitWrites(firebase().db, orgId, writes).catch((e) => console.warn("Member app sync:", (e as Error).message));
    }, 700);
    return () => clearTimeout(t);
  }, [orgId, state, ids, saved, links]);
}

/** Keeps each caseworker's partner portal page matching the records, like usePortalSync. */
function usePartnerSync(orgId: string, state: AppState | null) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [saved, setSaved] = useState<Map<string, unknown> | null>(null);
  // Hold and deposit pay links for their clients show on their page too.
  const [links, setLinks] = useState<PayLink[] | null>(null);

  useEffect(() => {
    const quiet = (e: Error) => console.warn("Partner portal sync:", e.message);
    const { db } = firebase();
    const a = watchCaseworkers(db, orgId, ({ caseworkers, invites }) => setIds([...new Set([...caseworkers.map((c) => c.personId), ...invites.map((i) => i.personId)])]), quiet);
    const b = watchPartnerPages(db, orgId, setSaved, quiet);
    const c = watchOrgPayLinks(orgId, setLinks, (e) => { quiet(e); setLinks([]); });
    return () => { a(); b(); c(); };
  }, [orgId]);

  useEffect(() => {
    if (!state || !ids || !saved || !links) return;
    const t = setTimeout(() => {
      const writes = partnerWrites(state, ids, saved, links);
      if (writes.length) commitWrites(firebase().db, orgId, writes).catch((e) => console.warn("Partner portal sync:", (e as Error).message));
    }, 700);
    return () => clearTimeout(t);
  }, [orgId, state, ids, saved, links]);
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore must be used inside StoreProvider");
  return v;
}
