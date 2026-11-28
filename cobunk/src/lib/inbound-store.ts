"use client";

// Received emails, from the browser to the lead's records. Two ways, like web-form-store.ts:
//   accounts mode  the inboundEmail function (functions/src/mail-inbound.ts) saves each received
//                  email to orgs/{orgId}/inboundEmails/{id} for the team's app to pick up
//   sample mode    Sample emails (resend-store.ts) drop into this browser's inbox, picked up the same way

import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, writeBatch } from "firebase/firestore";
import { cloudEnabled, firebase } from "./cloud/firebase";
import { inboundTaken, matchInbound, takeInboundEmails } from "./inbound-email";
import type { AppState } from "./types";
import type { InboundEmailDoc } from "../../functions/src/inbound";

const INBOX = "cobunk:inbound:inbox";
const EVENT = "cobunk:inbound";

function readLocal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private window: the sample just doesn't remember */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Sample mode: Sample emails waiting for this browser's team app to add to the lead's records. */
export function queueSampleIntake(items: InboundEmailDoc[]) {
  if (!items.length) return;
  const have = readLocal<InboundEmailDoc[]>(INBOX, []);
  writeLocal(INBOX, [...have, ...items.filter((q) => !have.some((h) => h.id === q.id)).map((q) => ({ ...q, sample: true }))]);
}

function watchLocal(orgId: string, onChange: (qs: InboundEmailDoc[]) => void) {
  const fn = () => onChange(readLocal<InboundEmailDoc[]>(INBOX, []).filter((q) => q.orgId === orgId));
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
  if (!cloudEnabled) return writeLocal(INBOX, readLocal<InboundEmailDoc[]>(INBOX, []).filter((q) => !(q.orgId === orgId && ids.includes(q.id))));
  const db = firebase().db;
  const batch = writeBatch(db);
  for (const id of ids) batch.delete(doc(db, "orgs", orgId, "inboundEmails", id));
  await batch.commit();
}

/**
 * Received emails: the first team app to see one adds it to the lead's thread (takeInboundEmails),
 * then removes it. One it can't match stays in the Email inbox only, so it's removed here too.
 * Not while the trial has ended without a plan: they wait until there's one.
 */
export function useInboundEmailIntake(orgId: string | null, state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const [qs, setQs] = useState<InboundEmailDoc[]>([]);
  useEffect(() => {
    if (!orgId) return;
    if (!cloudEnabled) return watchLocal(orgId, setQs);
    return onSnapshot(collection(firebase().db, "orgs", orgId, "inboundEmails"), (s) => setQs(s.docs.map((d) => d.data() as InboundEmailDoc)), (e) => console.warn("Received email:", e.message));
  }, [orgId]);
  useEffect(() => {
    if (!orgId || !state || !qs.length || !writable) return;
    const waiting = qs.filter((q) => !inboundTaken(state, q.id));
    const matched = waiting.filter((q) => q.alert?.length || matchInbound(state, q));
    const done = qs.filter((q) => inboundTaken(state, q.id) || !matched.includes(q) && waiting.includes(q)).map((q) => q.id);
    const t = setTimeout(() => {
      if (matched.length) act((s, now) => takeInboundEmails(s, matched, now));
      if (done.length) clear(orgId, done).catch((e) => console.warn("Received email:", (e as Error).message));
    }, 800);
    return () => clearTimeout(t);
  }, [orgId, qs, state, writable, act]);
}
