"use client";

// The Member Application link, from the browser. Two ways, like web-form-store.ts:
//   accounts mode  settings in publicApplications/{orgId}; applications sent to the
//                  memberApplication function, which saves them to orgs/{orgId}/applications/{id}
//                  for the team's app to pick up
//   sample mode    settings and applications kept in this browser's storage, with the same checks,
//                  so the application page and the sample company's app see the same ones

import { useEffect, useState } from "react";
import { collection, doc, getDoc, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import { cloudEnabled, firebase, usingEmulator } from "./cloud/firebase";
import { applicationTaken, takeApplications } from "./member-application";
import type { AppState } from "./types";
import {
  APP_MESSAGES, appIsBot, appTooQuick, applicationProblem, newApplication, readPublicApplication,
  type ApplicationDoc, type ApplicationInput, type PublicApplicationDoc,
} from "../../functions/src/member-application";

const SETTINGS = "cobunk:apply:settings";
const INBOX = "cobunk:apply:inbox";
const EVENT = "cobunk:apply";

function readLocal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new Event(EVENT));
}

/** The memberApplication function's address. NEXT_PUBLIC_APPLY_URL overrides it (a custom domain, say). */
function functionUrl() {
  if (process.env.NEXT_PUBLIC_APPLY_URL) return process.env.NEXT_PUBLIC_APPLY_URL;
  const project = firebase().app.options.projectId;
  return usingEmulator ? `http://127.0.0.1:5101/${project}/us-central1/memberApplication` : `https://us-central1-${project}.cloudfunctions.net/memberApplication`;
}

/** A company's link settings. Null if it was never set up. */
export async function loadPublicApplication(orgId: string): Promise<PublicApplicationDoc | null> {
  if (!cloudEnabled) return readPublicApplication(readLocal<Record<string, unknown>>(SETTINGS, {})[orgId], orgId);
  return readPublicApplication((await getDoc(doc(firebase().db, "publicApplications", orgId))).data(), orgId);
}

export async function storePublicApplication(f: PublicApplicationDoc) {
  if (!cloudEnabled) return writeLocal(SETTINGS, { ...readLocal<Record<string, unknown>>(SETTINGS, {}), [f.orgId]: f });
  await setDoc(doc(firebase().db, "publicApplications", f.orgId), f);
}

/** The link's settings, kept current. Undefined while loading. */
export function usePublicApplication(orgId: string | null): [PublicApplicationDoc | null | undefined, () => void] {
  const [v, setV] = useState<PublicApplicationDoc | null | undefined>(undefined);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!orgId) return;
    let live = true;
    loadPublicApplication(orgId).then((x) => { if (live) setV(x); }).catch(() => { if (live) setV(null); });
    return () => { live = false; };
  }, [orgId, n]);
  return [v, () => setN((x) => x + 1)];
}

export type SendResult = { ok: true } | { ok: false; error: string };

/** Sends an application from the page. The checks are the function's own. */
export async function sendApplication(f: ApplicationInput): Promise<SendResult> {
  if (!cloudEnabled) {
    if (appIsBot(f)) return { ok: true };
    const problem = applicationProblem(f) ?? (appTooQuick(f) ? APP_MESSAGES.quick : null);
    if (problem) return { ok: false, error: problem };
    const form = await loadPublicApplication(f.orgId);
    if (!form?.enabled) return { ok: false, error: APP_MESSAGES.closed };
    const id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    writeLocal(INBOX, [...readLocal<ApplicationDoc[]>(INBOX, []), newApplication(f, { id, now: new Date().toISOString(), form })]);
    return { ok: true };
  }
  try {
    const res = await fetch(functionUrl(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (res.ok && body.ok) return { ok: true };
    return { ok: false, error: body.error || APP_MESSAGES.broken };
  } catch {
    return { ok: false, error: "We couldn't reach the server. Check your connection and try again." };
  }
}

function watchLocal(orgId: string, onChange: (qs: ApplicationDoc[]) => void) {
  const fn = () => onChange(readLocal<ApplicationDoc[]>(INBOX, []).filter((q) => q.orgId === orgId));
  const onStorage = (e: StorageEvent) => { if (e.key === INBOX) fn(); };
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", onStorage);
  fn();
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
}

async function clear(orgId: string, ids: string[]) {
  if (!cloudEnabled) return writeLocal(INBOX, readLocal<ApplicationDoc[]>(INBOX, []).filter((q) => !(q.orgId === orgId && ids.includes(q.id))));
  const db = firebase().db;
  const batch = writeBatch(db);
  for (const id of ids) batch.delete(doc(db, "orgs", orgId, "applications", id));
  await batch.commit();
}

/**
 * Applications: the first team app to see one adds it to the records (takeApplications), then
 * removes it. Not while the trial has ended without a plan: they wait until there's one.
 */
export function useApplicationIntake(orgId: string | null, state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const [qs, setQs] = useState<ApplicationDoc[]>([]);
  useEffect(() => {
    if (!orgId) return;
    if (!cloudEnabled) return watchLocal(orgId, setQs);
    return onSnapshot(collection(firebase().db, "orgs", orgId, "applications"), (s) => setQs(s.docs.map((d) => d.data() as ApplicationDoc)), (e) => console.warn("Member Application:", e.message));
  }, [orgId]);
  useEffect(() => {
    if (!orgId || !state || !qs.length || !writable) return;
    const waiting = qs.filter((q) => !applicationTaken(state, q.id));
    const done = qs.filter((q) => applicationTaken(state, q.id)).map((q) => q.id);
    const t = setTimeout(() => {
      if (waiting.length) act((s, now) => takeApplications(s, waiting, now));
      if (done.length) clear(orgId, done).catch((e) => console.warn("Member Application:", (e as Error).message));
    }, 800);
    return () => clearTimeout(t);
  }, [orgId, qs, state, writable, act]);
}
