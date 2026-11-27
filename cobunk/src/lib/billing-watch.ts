"use client";

// Where the company stands with CoBunk's plans (free trial, subscribed, or ended), kept current
// for the store, which won't save changes the plan doesn't allow. The rules in firestore.rules
// refuse them anyway; this says why before anything is sent.
//   accounts mode  orgs/{orgId}.trialStart and orgs/{orgId}/billing/subscription
//   sample mode    a pretend trial and plan kept in this browser

import { useEffect, useState } from "react";
import { doc, onSnapshot, type Firestore } from "firebase/firestore";
import { firebase } from "./cloud/firebase";
import { access, bedsIn, type Access, type BillingDoc } from "../../functions/src/plans";
import type { AppState } from "./types";

export { bedsIn };

const SAMPLE_KEY = "cobunk:billing:sample";
const SAMPLE_EVENT = "cobunk:billing";

export type SampleBilling = { trialStart: number; sub?: BillingDoc };

/** The sample company's trial and plan. Its trial starts the first time it's opened here. */
export function readSampleBilling(): SampleBilling {
  try {
    const raw = localStorage.getItem(SAMPLE_KEY);
    const b = raw ? (JSON.parse(raw) as SampleBilling) : null;
    if (b && typeof b.trialStart === "number") return b;
  } catch {
    // start a new trial
  }
  const fresh = { trialStart: Date.now() };
  try { localStorage.setItem(SAMPLE_KEY, JSON.stringify(fresh)); } catch { /* private window */ }
  return fresh;
}

export function writeSampleBilling(b: SampleBilling) {
  localStorage.setItem(SAMPLE_KEY, JSON.stringify(b));
  window.dispatchEvent(new Event(SAMPLE_EVENT));
}

function watchSample(onChange: (a: Access) => void) {
  const emit = () => { const b = readSampleBilling(); onChange(access(b.trialStart, b.sub, Date.now())); };
  emit();
  const onStorage = (e: StorageEvent) => { if (e.key === SAMPLE_KEY) emit(); };
  window.addEventListener(SAMPLE_EVENT, emit);
  window.addEventListener("storage", onStorage);
  const t = setInterval(emit, 60_000);
  return () => { window.removeEventListener(SAMPLE_EVENT, emit); window.removeEventListener("storage", onStorage); clearInterval(t); };
}

export function watchBilling(db: Firestore, orgId: string, onChange: (a: Access) => void, onError: (e: Error) => void) {
  let trial: number | null | undefined;
  let sub: BillingDoc | null | undefined;
  const emit = () => { if (trial !== undefined && sub !== undefined) onChange(access(trial, sub, Date.now())); };
  const a = onSnapshot(doc(db, "orgs", orgId), (s) => {
    // A new company's trialStart is the server's clock: estimate it until the server confirms.
    const t = s.get("trialStart", { serverTimestamps: "estimate" }) as { toMillis?: () => number } | undefined;
    trial = typeof t?.toMillis === "function" ? t.toMillis() : null;
    emit();
  }, onError);
  const b = onSnapshot(doc(db, "orgs", orgId, "billing", "subscription"), (s) => {
    sub = s.exists() ? (s.data() as BillingDoc) : null;
    emit();
  }, (e) => { sub = null; emit(); onError(e); });
  // The trial can run out while the app is open.
  const t = setInterval(emit, 60_000);
  return () => { a(); b(); clearInterval(t); };
}

/** The company's standing, kept current. Null until it's known. orgId null: sample mode. */
export function useBillingAccess(orgId: string | null): Access | null {
  const [a, setA] = useState<Access | null>(null);
  useEffect(() => {
    if (!orgId) return watchSample(setA);
    return watchBilling(firebase().db, orgId, setA, (e) => console.warn("Billing:", e.message));
  }, [orgId]);
  return a;
}

export const ENDED_NOTE = "Your free trial has ended, so changes can't be saved. Everything is still here to read. An owner can choose a plan in Settings → Billing.";

/** Why the plan won't allow this change, or null if it's fine. */
export function blockedChange(a: Access | null, prev: AppState, next: AppState): string | null {
  if (!a) return null;
  if (!a.writable) return ENDED_NOTE;
  if (a.bedLimit !== null && a.plan && prev.houses !== next.houses) {
    const after = bedsIn(next.houses);
    if (after > a.bedLimit && after > bedsIn(prev.houses)) {
      return `Your ${a.plan.name} plan is for up to ${a.bedLimit} beds, and this would make ${after}. To add more, an owner can switch plans in Settings → Billing.`;
    }
  }
  return null;
}
