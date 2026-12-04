"use client";

// The CoBunk helper from the office's side (the server is functions/src/helper-fn.ts, the rules are
// src/lib/helper-core.ts). It reads what only the server writes:
//   orgs/{orgId}/helpers        the paired computers
//   orgs/{orgId}/helper/state   the stop, the pace, run-now
//   orgs/{orgId}/helperJobs     the jobs, newest first
//   orgs/{orgId}/helperShares   posts sent from Facebook with "Share to groups"
// and asks the helperOffice function for everything else. Pairing, the jobs and the pace need
// CoBunk's server, so in sample mode (no account) there's nothing to pair with.
//
// It also talks to the helper in this Chrome (bridge.js): which server to use, and "Pair this
// computer" with a fresh code, so nobody has to type it.

import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase, usingEmulator } from "./cloud/firebase";
import { friendly } from "./stripe";
import { useStore } from "./store";
import { helperDot, type HelperDoc, type HelperJobDoc, type HelperState, type JobKind } from "./helper-core";

export type ShareDoc = { id: string; text: string; postUrl?: string; author?: string; from: string; at: string; usedAt?: string };

/** The helperApi address the helper in this Chrome should use: CoBunk's own, or the local emulator's. */
export function helperServer(): string | null {
  const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (usingEmulator ? "demo-cobunk" : "");
  if (!project) return null;
  return usingEmulator ? `http://127.0.0.1:5101/${project}/us-central1/helperApi` : `https://us-central1-${project}.cloudfunctions.net/helperApi`;
}

/** Sends one message to the helper in this Chrome and waits for its answer (or null after a few seconds). */
export function askHelper(msg: Record<string, unknown>, ms = 8000): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    const want = String(msg.type);
    const on = (e: MessageEvent) => {
      const d = e.data as Record<string, unknown> | null;
      if (e.source !== window || !d || d.source !== "cobunk-helper" || d.type !== "core" || d.reply !== want) return;
      window.removeEventListener("message", on);
      clearTimeout(t);
      resolve(d);
    };
    const t = setTimeout(() => { window.removeEventListener("message", on); resolve(null); }, ms);
    window.addEventListener("message", on);
    window.postMessage({ source: "cobunk", ...msg }, window.location.origin);
  });
}

export function useHelperOffice() {
  const { mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? undefined;
  const cloud = mode !== "local" && !!orgId;
  const [helpers, setHelpers] = useState<HelperDoc[]>([]);
  const [hstate, setHstate] = useState<HelperState>({});
  const [jobs, setJobs] = useState<HelperJobDoc[]>([]);
  const [shares, setShares] = useState<ShareDoc[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!cloud || !orgId) return;
    const db = firebase().db;
    const offs = [
      onSnapshot(collection(db, "orgs", orgId, "helpers"), (q) => { setHelpers(q.docs.map((d) => d.data() as HelperDoc)); setLoaded(true); }, () => setLoaded(true)),
      onSnapshot(doc(db, "orgs", orgId, "helper", "state"), (d) => setHstate((d.data() as HelperState | undefined) ?? {}), () => undefined),
      onSnapshot(query(collection(db, "orgs", orgId, "helperJobs"), orderBy("createdAt", "desc"), limit(80)), (q) => setJobs(q.docs.map((d) => d.data() as HelperJobDoc)), () => undefined),
      onSnapshot(query(collection(db, "orgs", orgId, "helperShares"), orderBy("at", "desc"), limit(20)), (q) => setShares(q.docs.map((d) => d.data() as ShareDoc).filter((x) => !x.usedAt)), () => undefined),
    ];
    return () => offs.forEach((f) => f());
  }, [cloud, orgId]);

  // The dot follows the last check-in, so it goes amber by itself when a computer goes quiet.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);

  // Tell the helper in this Chrome which server to use (only CoBunk's own, or the local emulator).
  useEffect(() => {
    const url = helperServer();
    if (cloud && url) void askHelper({ type: "core-server", url }, 3000);
  }, [cloud]);

  const office = useCallback(async <T = Record<string, unknown>>(action: string, data: Record<string, unknown> = {}): Promise<T> => {
    if (!orgId) throw new Error("Sign in to your company's CoBunk account first.");
    try {
      return (await httpsCallable<Record<string, unknown>, T>(firebase().functions, "helperOffice")({ orgId, action, ...data })).data;
    } catch (e) {
      throw new Error(friendly(e));
    }
  }, [orgId]);

  const queue = useCallback((kind: JobKind, payload: Record<string, unknown>, more: { runNow?: boolean; shareId?: string } = {}) =>
    office<{ jobId: string }>("queue", { kind, payload, ...more }), [office]);

  const active = useMemo(() => helpers.filter((h) => h.status === "active"), [helpers]);
  const dot = helperDot(helpers, !!hstate.halt, new Date(now));
  return { cloud, loaded: !cloud || loaded, role: acc?.role ?? (mode === "local" ? "owner" : undefined), helpers: active, state: hstate, jobs, shares, dot, paired: active.length > 0, office, queue, now };
}

/** The newest finished job of a kind (and payload match), for showing what the helper read. */
export function latest(jobs: HelperJobDoc[], kind: JobKind, match?: (j: HelperJobDoc) => boolean): HelperJobDoc | undefined {
  return jobs.find((j) => j.kind === kind && j.status === "done" && (!match || match(j)));
}

/** A job still to do (waiting or being done) of a kind, for showing "Waiting…" and not asking twice. */
export function waiting(jobs: HelperJobDoc[], kind: JobKind, match?: (j: HelperJobDoc) => boolean): HelperJobDoc | undefined {
  return jobs.find((j) => j.kind === kind && (j.status === "queued" || j.status === "leased" || j.status === "submitted") && (!match || match(j)));
}
