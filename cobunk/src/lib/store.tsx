"use client";

// Holds the workspace in memory and saves every change to this browser right away,
// so people can stop mid-step and pick up later. Swappable for Firestore later:
// the rest of the app only calls `act` with the pure functions in ops.ts.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { AppState } from "./types";
import { seed, ORG_ID } from "./seed";

const KEY = `cobunk:v1:${ORG_ID}`;

type Store = {
  state: AppState;
  act: (fn: (s: AppState, now: string) => AppState) => void;
  savedAt: string | null;
  reset: () => void;
};

const Ctx = createContext<Store | null>(null);

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as AppState | (Omit<AppState, "version"> & { version: 1 });
      if (s && s.version === 2) return s;
      if (s && s.version === 1) return upgrade(s);
    }
  } catch {
    // fall through to sample data
  }
  return seed();
}

/** Data saved before Stage 2 keeps everything it had and gets the new sample records. */
function upgrade(old: Omit<AppState, "version">): AppState {
  const fresh = seed();
  return { ...fresh, ...old, version: 2, launches: fresh.launches, placements: fresh.placements, agencies: fresh.agencies, events: fresh.events, settings: fresh.settings };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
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

  const value = useMemo(() => ({ state: state as AppState, act, savedAt, reset }), [state, act, savedAt, reset]);

  if (!state) {
    return (
      <div className="loading" role="status" aria-live="polite">
        <span className="win lit" style={{ width: 18 }} aria-hidden="true" />
        Opening your workspace…
      </div>
    );
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore must be used inside StoreProvider");
  return v;
}
