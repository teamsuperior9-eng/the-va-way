"use client";

// What a voucher pays near each house lead, from the voucherRents function (functions/src/hud-fmr.ts).
// The lead rows and the house panel ask for their ZIPs; this gathers them into one call, and keeps
// the answers for the session (the server keeps them a year). In sample mode it asks nothing.
// Without a HUD token, the function answers configured: false and nothing shows.

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { useStore } from "./store";
import type { VoucherAnswer, VoucherRent } from "../../functions/src/hud-fmr-model";

type Known = { configured?: boolean; problem?: string; rents: Map<string, VoucherRent | null>; version: number };

let known: Known = { rents: new Map(), version: 0 };
const asked = new Set<string>();
const queue = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let queueOrg: string | null = null;

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => known;

async function flush() {
  timer = null;
  const orgId = queueOrg;
  const zips = [...queue].slice(0, 60);
  zips.forEach((z) => queue.delete(z));
  if (!orgId) return;
  try {
    const r = (await httpsCallable<{ orgId: string; zips: string[] }, VoucherAnswer>(firebase().functions, "voucherRents", { timeout: 70_000 })({ orgId, zips })).data;
    const rents = new Map(known.rents);
    for (const z of zips) if (z in r.rents) rents.set(z, r.rents[z]);
    // ZIPs a stopped lookup didn't reach can be asked again later.
    for (const z of zips) if (!(z in r.rents)) asked.delete(z);
    known = { configured: r.configured, problem: r.problem, rents, version: known.version + 1 };
  } catch {
    zips.forEach((z) => asked.delete(z));
  }
  emit();
  if (queue.size) timer = setTimeout(flush, 50);
}

function ask(orgId: string, zips: string[]) {
  if (known.configured === false) return;
  queueOrg = orgId;
  for (const z of zips) if (!asked.has(z)) { asked.add(z); queue.add(z); }
  if (queue.size && !timer) timer = setTimeout(flush, 50);
}

/** What a voucher pays for each ZIP: a VoucherRent, null when HUD has nothing for it, missing while asking. */
export function useVoucherRents(zips: (string | undefined)[]) {
  const { mode } = useStore();
  const orgId = useAccount()?.orgId ?? null;
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const key = useMemo(() => [...new Set(zips.filter((z): z is string => !!z))].sort().join(","), [zips]);
  const on = mode === "cloud" && !!orgId;
  useEffect(() => {
    if (on && key) ask(orgId!, key.split(","));
  }, [on, orgId, key]);
  return { on: on && state.configured !== false, rents: state.rents };
}

/** For Settings: whether the HUD token is saved. Undefined while checking, or in sample mode. */
export function useVoucherStatus(): { configured?: boolean; problem?: string } {
  const { mode } = useStore();
  const orgId = useAccount()?.orgId ?? null;
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const on = mode === "cloud" && !!orgId;
  useEffect(() => {
    if (!on || known.configured !== undefined) return;
    let live = true;
    httpsCallable<{ orgId: string; zips: string[] }, VoucherAnswer>(firebase().functions, "voucherRents")({ orgId: orgId!, zips: [] })
      .then((r) => {
        if (!live) return;
        known = { ...known, configured: r.data.configured, problem: r.data.problem ?? known.problem, version: known.version + 1 };
        emit();
      })
      .catch(() => {});
    return () => { live = false; };
  }, [on, orgId]);
  return on ? { configured: state.configured, problem: state.problem } : {};
}
