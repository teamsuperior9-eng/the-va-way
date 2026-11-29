"use client";

// Where pay links live: payLinks/{token} in Firestore with accounts on, or this browser's storage
// in sample mode (so the sample pay page and the sample team app see the same ones).

import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, type DocumentData } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { cloudEnabled, firebase } from "./cloud/firebase";
import { friendly } from "./stripe";
import { applyPayLinks, type PayLink } from "./pay-links";
import type { AppState, PayMethod } from "./types";
import { appOrigin } from "./native-app";

const KEY = "cobunk:payLinks";
const EVENT = "cobunk:payLinks";

function readLocal(): Record<string, PayLink> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, PayLink>;
  } catch {
    return {};
  }
}

function writeLocal(token: string, change: (l: PayLink | undefined) => PayLink | undefined) {
  const all = readLocal();
  const next = change(all[token]);
  if (next) all[token] = next;
  else delete all[token];
  localStorage.setItem(KEY, JSON.stringify(all));
  window.dispatchEvent(new Event(EVENT));
}

function onLocal(fn: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) fn(); };
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", onStorage);
  fn();
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
}

const iso = (v: unknown) => (v instanceof Timestamp ? v.toDate().toISOString() : typeof v === "string" ? v : undefined);

function fromFirestore(d: DocumentData): PayLink {
  const l = { ...d } as PayLink;
  for (const k of ["paidAt", "cancelledAt"] as const) {
    const v = iso(d[k]);
    if (v) l[k] = v;
    else delete l[k];
  }
  return l;
}

/** Saves a new link. */
export async function savePayLink(l: PayLink) {
  const plain = JSON.parse(JSON.stringify(l)) as PayLink;
  if (!cloudEnabled) return writeLocal(l.token, () => plain);
  await setDoc(doc(firebase().db, "payLinks", l.token), plain);
}

/** Takes back a link that hasn't been paid. */
export async function cancelPayLink(token: string) {
  if (!cloudEnabled) return writeLocal(token, (l) => (l && !l.paidAt ? { ...l, cancelledAt: new Date().toISOString() } : l));
  await updateDoc(doc(firebase().db, "payLinks", token), { cancelledAt: serverTimestamp() });
}

/** Removes a link that was never paid, so it no longer shows. */
export async function deletePayLink(token: string) {
  if (!cloudEnabled) return writeLocal(token, (l) => (l && !l.paidAt ? undefined : l));
  await deleteDoc(doc(firebase().db, "payLinks", token));
}

/** The team got the money another way (cash, Cash App…). */
export async function markPaidByHand(token: string, method: PayMethod) {
  if (!cloudEnabled) return writeLocal(token, (l) => (l && !l.paidAt && !l.cancelledAt ? { ...l, paidAt: new Date().toISOString(), paidBy: "hand", method } : l));
  await updateDoc(doc(firebase().db, "payLinks", token), { paidAt: serverTimestamp(), paidBy: "hand", method });
}

/** Follows one link. Null if there's no such link. */
export function watchPayLink(token: string, onChange: (l: PayLink | null) => void, onError: (e: Error) => void) {
  if (!cloudEnabled) return onLocal(() => onChange(readLocal()[token] ?? null));
  return onSnapshot(doc(firebase().db, "payLinks", token), (s) => onChange(s.exists() ? fromFirestore(s.data()) : null), onError);
}

/** Every link a company has made. */
export function watchOrgPayLinks(orgId: string, onChange: (ls: PayLink[]) => void, onError: (e: Error) => void) {
  if (!cloudEnabled) return onLocal(() => onChange(Object.values(readLocal()).filter((l) => l.orgId === orgId)));
  return onSnapshot(query(collection(firebase().db, "payLinks"), where("orgId", "==", orgId)), (s) => onChange(s.docs.map((d) => fromFirestore(d.data()))), onError);
}

/** The company's links, newest first, for screens that list them. */
export function useOrgPayLinks(orgId: string | null): PayLink[] {
  const [links, setLinks] = useState<PayLink[]>([]);
  useEffect(() => {
    if (!orgId) return;
    return watchOrgPayLinks(orgId, (ls) => setLinks([...ls].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))), (e) => console.warn("Pay links:", e.message));
  }, [orgId]);
  return links;
}

/**
 * The payer presses Pay: Stripe Checkout on the company's own account. Sample mode (no accounts)
 * pays it here at once, with no money moved.
 */
export async function startPayLink(token: string): Promise<{ url?: string; test?: boolean }> {
  if (!cloudEnabled) {
    writeLocal(token, (l) => (l && !l.paidAt && !l.cancelledAt ? { ...l, paidAt: new Date().toISOString(), paidBy: "online", method: "card", test: true, session: `sample-${Date.now()}` } : l));
    return { test: true };
  }
  try {
    const r = await httpsCallable<{ token: string; origin: string }, { url: string; test?: boolean }>(firebase().functions, "payLink")({ token, origin: appOrigin() });
    return r.data;
  } catch (e) {
    throw new Error(friendly(e));
  }
}

/**
 * Copies paid links onto the placements and deposits. Any open team app does it; the changes are
 * the same whichever app gets there first. Waits while the plan doesn't allow changes.
 */
export function usePayLinkIntake(orgId: string | null, state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const [links, setLinks] = useState<PayLink[]>([]);
  useEffect(() => {
    if (!orgId) return;
    return watchOrgPayLinks(orgId, setLinks, (e) => console.warn("Pay links:", e.message));
  }, [orgId]);
  useEffect(() => {
    if (!state || !links.length || !writable) return;
    if (applyPayLinks(state, links, new Date().toISOString()) === state) return;
    const t = setTimeout(() => act((s, at) => applyPayLinks(s, links, at)), 600);
    return () => clearTimeout(t);
  }, [links, state, writable, act]);
}
