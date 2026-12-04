"use client";

// Where signing requests live: signing/{token} in Firestore with accounts on, or this browser's
// storage in sample mode (so the sample signing page and the sample team app see the same ones).

import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, type DocumentData } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { cloudEnabled, firebase } from "./cloud/firebase";
import { applySignatures, type SignRequest } from "./signing";
import type { AppState } from "./types";
import type { SignerStep } from "./esign-types";

/** Asks the server to note the browser and IP address this step came from, for the audit trail. Never holds up signing. */
function noteDevice(token: string, step: SignerStep) {
  void httpsCallable(firebase().functions, "noteSigningDevice")({ token, step }).catch(() => undefined);
}

const KEY = "cobunk:signing";
const EVENT = "cobunk:signing";

function readLocal(): Record<string, SignRequest> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, SignRequest>;
  } catch {
    return {};
  }
}

function writeLocal(token: string, change: (r: SignRequest | undefined) => SignRequest | undefined) {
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

function fromFirestore(d: DocumentData): SignRequest {
  const r = { ...d } as SignRequest;
  for (const k of ["openedAt", "signedAt", "teamSignedAt", "expiresAt", "declinedAt"] as const) {
    const v = iso(d[k]);
    if (v) r[k] = v;
    else delete r[k];
  }
  return r;
}

/** Saves a new request. */
export async function saveSignRequest(r: SignRequest) {
  // Firestore takes no undefined values; the link's last day is a timestamp the rules compare.
  const plain = JSON.parse(JSON.stringify(r)) as SignRequest;
  if (!cloudEnabled) return writeLocal(r.token, () => plain);
  const { expiresAt, ...rest } = plain;
  await setDoc(doc(firebase().db, "signing", r.token), expiresAt ? { ...rest, expiresAt: Timestamp.fromDate(new Date(expiresAt)) } : rest);
}

/** Takes back a link that hasn't been signed (voiding the document). */
export async function withdrawSignRequest(token: string) {
  if (!cloudEnabled) return writeLocal(token, (r) => (r && !r.signedAt ? undefined : r));
  await deleteDoc(doc(firebase().db, "signing", token));
}

export type FieldSignature = { name: string; values: Record<string, string>; method: "typed" | "drawn"; signature?: string };

/** Signs a document with fields: the name, what they filled in and a drawn signature. The time is the server's. */
export async function signWithFields(token: string, a: FieldSignature) {
  const extra = { values: a.values, method: a.method, ...(a.method === "drawn" && a.signature ? { signature: a.signature } : {}) };
  if (!cloudEnabled) return writeLocal(token, (r) => (r && !r.signedAt && !r.declinedAt ? { ...r, signedName: a.name.trim(), signedAt: new Date().toISOString(), agreed: true, ...extra } : r));
  await updateDoc(doc(firebase().db, "signing", token), { signedName: a.name.trim(), signedAt: serverTimestamp(), agreed: true, ...extra });
  noteDevice(token, "signed");
}

/** The signer declines to sign, with an optional reason. */
export async function declineRequest(token: string, reason: string) {
  const why = reason.trim().slice(0, 500);
  if (!cloudEnabled) return writeLocal(token, (r) => (r && !r.signedAt && !r.declinedAt ? { ...r, declinedAt: new Date().toISOString(), ...(why ? { declineReason: why } : {}) } : r));
  await updateDoc(doc(firebase().db, "signing", token), { declinedAt: serverTimestamp(), ...(why ? { declineReason: why } : {}) });
  noteDevice(token, "declined");
}

/** Follows one request. Null if there's no such link (or it was withdrawn). */
export function watchSignRequest(token: string, onChange: (r: SignRequest | null) => void, onError: (e: Error) => void) {
  if (!cloudEnabled) return onLocal(() => onChange(readLocal()[token] ?? null));
  return onSnapshot(doc(firebase().db, "signing", token), (s) => onChange(s.exists() ? fromFirestore(s.data()) : null), onError);
}

/** Notes the first time the signer opens it. */
export async function markOpened(token: string) {
  if (!cloudEnabled) return writeLocal(token, (r) => (r && !r.openedAt ? { ...r, openedAt: new Date().toISOString() } : r));
  await updateDoc(doc(firebase().db, "signing", token), { openedAt: serverTimestamp() });
  noteDevice(token, "opened");
}

/** Signs it with the typed name. The time is the server's. */
export async function signRequest(token: string, name: string) {
  if (!cloudEnabled) return writeLocal(token, (r) => (r && !r.signedAt ? { ...r, signedName: name.trim(), signedAt: new Date().toISOString(), agreed: true } : r));
  await updateDoc(doc(firebase().db, "signing", token), { signedName: name.trim(), signedAt: serverTimestamp(), agreed: true });
  noteDevice(token, "signed");
}

/** The team signs after them, for documents both sides sign. */
export async function countersignRequest(token: string, name: string) {
  if (!cloudEnabled) return writeLocal(token, (r) => (r && r.signedAt && !r.teamSignedAt ? { ...r, teamName: name.trim(), teamSignedAt: new Date().toISOString() } : r));
  await updateDoc(doc(firebase().db, "signing", token), { teamName: name.trim(), teamSignedAt: serverTimestamp() });
}

/** Every request a company has sent. */
export function watchOrgSignRequests(orgId: string, onChange: (rs: SignRequest[]) => void, onError: (e: Error) => void) {
  if (!cloudEnabled) return onLocal(() => onChange(Object.values(readLocal()).filter((r) => r.orgId === orgId)));
  return onSnapshot(query(collection(firebase().db, "signing"), where("orgId", "==", orgId)), (s) => onChange(s.docs.map((d) => fromFirestore(d.data()))), onError);
}

/**
 * Copies opens and signatures onto the documents. Any open team app does it; the changes are the
 * same whichever app gets there first. Waits while the plan doesn't allow changes.
 */
export function useSignatureIntake(orgId: string | null, state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const [reqs, setReqs] = useState<SignRequest[]>([]);
  useEffect(() => {
    if (!orgId) return;
    return watchOrgSignRequests(orgId, setReqs, (e) => console.warn("Signatures:", e.message));
  }, [orgId]);
  useEffect(() => {
    if (!state || !reqs.length || !writable) return;
    const now = new Date().toISOString();
    if (applySignatures(state, reqs, now) === state) return;
    const t = setTimeout(() => act((s, at) => applySignatures(s, reqs, at)), 600);
    return () => clearTimeout(t);
  }, [reqs, state, writable, act]);
}
