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
import { commitWrites, watchCompany, watchMe, watchPortals, watchResidents } from "./cloud/sync";
import { portalWrites } from "./portal";
import { settleOnline, unsettled } from "./online";
import { diffState, type Orders } from "./cloud/state";
import { canEditSettings } from "./cloud/team";

const KEY = `cobunk:v1:${ORG_ID}`;

type Store = {
  state: AppState;
  act: (fn: (s: AppState, now: string) => AppState) => void;
  savedAt: string | null;
  /** Sample mode only: put the sample company back. */
  reset: () => void;
  mode: "local" | "cloud";
  /** Changes not yet confirmed by the server. */
  saving: boolean;
  error: string | null;
  clearError: () => void;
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
  const skipSave = useRef(true);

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

  const act = useCallback((fn: (s: AppState, now: string) => AppState) => {
    const prev = latest.current;
    if (!prev) return;
    const next = fn(prev, new Date().toISOString());
    latest.current = next;
    setState(next);
  }, []);

  const reset = useCallback(() => {
    localStorage.removeItem(KEY);
    skipSave.current = true;
    setState(seed());
    setSavedAt(null);
  }, []);

  const value = useMemo<Store>(
    () => ({ state: state as AppState, act, savedAt, reset, mode: "local", saving: false, error: null, clearError: () => {} }),
    [state, act, savedAt, reset],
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
    else if (!auth.orgId) router.replace(auth.homes.length ? "/my" : "/start");
  }, [auth.ready, auth.user, auth.orgId, auth.homes.length, router]);

  if (!auth.ready || gone || !auth.orgId) return <Opening />;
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

  // Rent paid online is saved by the server; the first team app to see it marks the bed paid and logs it.
  const toSettle = state ? unsettled(state).length : 0;
  useEffect(() => {
    if (!toSettle) return;
    const t = setTimeout(() => act(settleOnline), 500);
    return () => clearTimeout(t);
  }, [toSettle, act]);

  const clearError = useCallback(() => setError(null), []);
  const value = useMemo<Store>(
    () => ({ state: state as AppState, act, savedAt, reset: () => {}, mode: "cloud", saving: pending > 0, error, clearError }),
    [state, act, savedAt, pending, error, clearError],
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

  useEffect(() => {
    const quiet = (e: Error) => console.warn("Member app sync:", e.message);
    const { db } = firebase();
    const a = watchResidents(db, orgId, ({ residents, invites }) => setIds([...new Set([...residents.map((r) => r.personId), ...invites.map((i) => i.personId)])]), quiet);
    const b = watchPortals(db, orgId, setSaved, quiet);
    return () => { a(); b(); };
  }, [orgId]);

  useEffect(() => {
    if (!state || !ids || !saved) return;
    const t = setTimeout(() => {
      const writes = portalWrites(state, ids, saved);
      if (writes.length) commitWrites(firebase().db, orgId, writes).catch((e) => console.warn("Member app sync:", (e as Error).message));
    }, 700);
    return () => clearTimeout(t);
  }, [orgId, state, ids, saved]);
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore must be used inside StoreProvider");
  return v;
}
