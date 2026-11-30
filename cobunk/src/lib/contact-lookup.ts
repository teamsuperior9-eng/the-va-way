"use client";

// Who to talk to at a partner, from the company's own Hunter, Apollo or Clay account.
//   accounts mode  connectLookup / disconnectLookup / lookupContacts / revealContact / sendToClay
//                  (functions/src/contact-lookup.ts). The keys stay on the server; the app reads only
//                  orgs/{orgId}/lookup/status and /counts.
//   sample mode    nothing connects: the lookups use a company's own paid account, so they run in the
//                  company's account, not the sample.

import { useCallback, useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { friendly } from "./stripe";
import { useStore } from "./store";
import type { LookupContact, LookupPlace, LookupProvider, LookupResult } from "../../functions/src/contact-lookup-model";

export type LookupConn = { connected: boolean; keyEnd?: string; connectedBy?: string; connectedAt?: string; plan?: string; left?: number; test?: boolean };
export type LookupStatus = Partial<Record<LookupProvider, LookupConn>>;

export const SAMPLE_NOTE = "Contact lookup uses your own Hunter, Apollo or Clay account and its credits, so it connects in your company's account, not this sample.";

async function call<I, O>(name: string, data: I): Promise<O> {
  try {
    return (await httpsCallable<I, O>(firebase().functions, name, { timeout: 70_000 })(data)).data;
  } catch (e) {
    throw new Error(friendly(e));
  }
}

export function useContactLookup() {
  const { mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? undefined;
  const local = mode === "local";
  const [status, setStatus] = useState<LookupStatus | undefined>(undefined);
  const [count, setCount] = useState<{ day?: string; count?: number }>({});

  useEffect(() => {
    if (local) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus({});
      return;
    }
    if (!orgId) return;
    const db = firebase().db;
    const a = onSnapshot(doc(db, "orgs", orgId, "lookup", "status"), (d) => setStatus((d.data() as LookupStatus) ?? {}), () => setStatus({}));
    const b = onSnapshot(doc(db, "orgs", orgId, "lookup", "counts"), (d) => setCount((d.data() as { day?: string; count?: number }) ?? {}), () => setCount({}));
    return () => { a(); b(); };
  }, [local, orgId]);

  const sample = () => { throw new Error(SAMPLE_NOTE); };

  const connect = useCallback(async (provider: LookupProvider, key: string, token?: string) => {
    if (local) sample();
    await call("connectLookup", { orgId, provider, key, token });
  }, [local, orgId]);

  const disconnect = useCallback(async (provider: LookupProvider) => {
    if (local) sample();
    await call("disconnectLookup", { orgId, provider });
  }, [local, orgId]);

  const lookup = useCallback(async (provider: "hunter" | "apollo", place: LookupPlace, titles: string[]): Promise<LookupResult> => {
    if (local) sample();
    return call("lookupContacts", { orgId, provider, place, titles });
  }, [local, orgId]);

  const reveal = useCallback(async (personId: string): Promise<LookupContact | null> => {
    if (local) sample();
    return (await call<unknown, { contact: LookupContact | null }>("revealContact", { orgId, personId })).contact;
  }, [local, orgId]);

  const toClay = useCallback(async (place: LookupPlace, titles: string[]) => {
    if (local) sample();
    await call("sendToClay", { orgId, place, titles });
  }, [local, orgId]);

  const on = (p: LookupProvider) => !!status?.[p]?.connected;
  const today = new Date().toISOString().slice(0, 10);
  return { status, local, on, usedToday: count.day === today ? count.count ?? 0 : 0, connect, disconnect, lookup, reveal, toClay };
}
