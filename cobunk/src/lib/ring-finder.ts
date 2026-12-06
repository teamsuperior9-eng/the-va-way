"use client";

// The ring finder talks to the server here: ringZips (a city's ZIP codes, scored A, B or C) and ringCities
// (city names as you type), in functions/src/ring-zips.ts. Team members only, so it needs an account:
// in sample mode there's no company on the server, and the step says to pin ZIPs by hand.

import { useCallback, useEffect, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { friendly } from "./stripe";
import type { RingCitiesInput, RingCitiesResult, RingZipsInput, RingZipsResult } from "./ring-zips";

async function call<I, O>(name: string, data: I): Promise<O> {
  try {
    return (await httpsCallable<I, O>(firebase().functions, name, { timeout: 70_000 })(data)).data;
  } catch (e) {
    throw new Error(friendly(e));
  }
}

export type RingFind = { status: "idle" } | { status: "busy"; city: string; state: string } | { status: "done"; result: RingZipsResult } | { status: "error"; error: string };

/** Finds a city's ZIP codes. `ready` is false in sample mode (no company on the server). */
export function useRingFinder() {
  const acc = useAccount();
  const orgId = acc?.orgId ?? null;
  const [find, setFind] = useState<RingFind>({ status: "idle" });
  const run = useRef(0);
  const go = useCallback(async (city: string, state: string) => {
    if (!orgId) return;
    const n = ++run.current;
    setFind({ status: "busy", city, state });
    try {
      const result = await call<RingZipsInput, RingZipsResult>("ringZips", { orgId, city: city.trim(), state: state.trim().toUpperCase() });
      if (n === run.current) setFind({ status: "done", result });
    } catch (e) {
      if (n === run.current) setFind({ status: "error", error: (e as Error).message });
    }
  }, [orgId]);
  const clear = useCallback(() => { run.current++; setFind({ status: "idle" }); }, []);
  return { ready: !!orgId, find, go, clear };
}

/** City names that start with what's typed, a moment after typing stops. Empty in sample mode. */
export function useCityNames(prefix: string, state: string) {
  const acc = useAccount();
  const orgId = acc?.orgId ?? null;
  const [cities, setCities] = useState<RingCitiesResult["cities"]>([]);
  const p = prefix.trim(), st = state.trim().toUpperCase();
  useEffect(() => {
    if (!orgId || p.length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      call<RingCitiesInput, RingCitiesResult>("ringCities", { orgId, prefix: p, ...(/^[A-Z]{2}$/.test(st) ? { state: st } : {}) })
        .then((r) => { if (live) setCities(r.cities); })
        .catch(() => { if (live) setCities([]); });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [orgId, p, st]);
  return orgId && p.length >= 2 ? cities : [];
}
