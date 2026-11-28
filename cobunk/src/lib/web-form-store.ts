"use client";

// The website contact form, from the browser. Two ways, like signing-store.ts:
//   accounts mode  settings in publicForms/{orgId}, messages sent to the webForm function, which
//                  saves them to orgs/{orgId}/webInquiries/{id} for the team's app to pick up
//   sample mode    settings and messages kept in this browser's storage, with the same checks,
//                  so the form page and the sample company's app see the same ones

import { useEffect, useState } from "react";
import { cloudEnabled, firebase, usingEmulator } from "./cloud/firebase";
import { clearInquiries, getPublicForm, savePublicForm, watchInquiries } from "./cloud/sync";
import { APP_HOST, SITE_HOSTS } from "./hosts";
import { inquiryTaken, takeInquiries } from "./web-inquiry";
import type { AppState } from "./types";
import {
  FORM_MESSAGES, formProblem, isBot, newInquiry, readForm, tooQuick, type PublicFormDoc, type WebFormInput, type WebInquiryDoc,
} from "../../functions/src/webform";

const FORMS = "cobunk:webform:settings";
const INBOX = "cobunk:webform:inbox";
const EVENT = "cobunk:webform";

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

/** Where the form page lives: the public site (cobunk.com), or this address when running elsewhere. */
export function formOrigin() {
  if (typeof window === "undefined") return `https://${SITE_HOSTS[0]}`;
  return window.location.hostname === APP_HOST ? `https://${SITE_HOSTS[0]}` : window.location.origin;
}

/** The webForm function's address. NEXT_PUBLIC_WEBFORM_URL overrides it (a custom domain, say). */
function functionUrl() {
  if (process.env.NEXT_PUBLIC_WEBFORM_URL) return process.env.NEXT_PUBLIC_WEBFORM_URL;
  const project = firebase().app.options.projectId;
  return usingEmulator ? `http://127.0.0.1:5101/${project}/us-central1/webForm` : `https://us-central1-${project}.cloudfunctions.net/webForm`;
}

/** A company's form settings. Null if it was never set up. */
export async function loadPublicForm(orgId: string): Promise<PublicFormDoc | null> {
  if (!cloudEnabled) return readForm(readLocal<Record<string, unknown>>(FORMS, {})[orgId], orgId);
  return getPublicForm(firebase().db, orgId);
}

export async function storePublicForm(f: PublicFormDoc) {
  if (!cloudEnabled) return writeLocal(FORMS, { ...readLocal<Record<string, unknown>>(FORMS, {}), [f.orgId]: f });
  await savePublicForm(firebase().db, f);
}

export type SendResult = { ok: true } | { ok: false; error: string };

/** Sends a message from the form page. The checks are the function's own. */
export async function sendWebForm(f: WebFormInput): Promise<SendResult> {
  if (!cloudEnabled) {
    if (isBot(f)) return { ok: true };
    const problem = formProblem(f) ?? (tooQuick(f) ? FORM_MESSAGES.quick : null);
    if (problem) return { ok: false, error: problem };
    if (!(await loadPublicForm(f.orgId))?.enabled) return { ok: false, error: FORM_MESSAGES.closed };
    const id = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    writeLocal(INBOX, [...readLocal<WebInquiryDoc[]>(INBOX, []), newInquiry(f, { id, now: new Date().toISOString() })]);
    return { ok: true };
  }
  try {
    const res = await fetch(functionUrl(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (res.ok && body.ok) return { ok: true };
    return { ok: false, error: body.error || FORM_MESSAGES.broken };
  } catch {
    return { ok: false, error: "We couldn't reach the server. Check your connection and try again." };
  }
}

function watchLocalInbox(orgId: string, onChange: (qs: WebInquiryDoc[]) => void) {
  const fn = () => onChange(readLocal<WebInquiryDoc[]>(INBOX, []).filter((q) => q.orgId === orgId));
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
  if (!cloudEnabled) return writeLocal(INBOX, readLocal<WebInquiryDoc[]>(INBOX, []).filter((q) => !(q.orgId === orgId && ids.includes(q.id))));
  await clearInquiries(firebase().db, orgId, ids);
}

/**
 * Website messages: the first team app to see one adds it to the records (takeInquiries), then
 * removes it. Not while the trial has ended without a plan: they wait until there's one.
 */
export function useWebInquiryIntake(orgId: string | null, state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const [qs, setQs] = useState<WebInquiryDoc[]>([]);
  useEffect(() => {
    if (!orgId) return;
    if (!cloudEnabled) return watchLocalInbox(orgId, setQs);
    return watchInquiries(firebase().db, orgId, setQs, (e) => console.warn("Website form:", e.message));
  }, [orgId]);
  useEffect(() => {
    if (!orgId || !state || !qs.length || !writable) return;
    const waiting = qs.filter((q) => !inquiryTaken(state, q.id));
    const done = qs.filter((q) => inquiryTaken(state, q.id)).map((q) => q.id);
    const t = setTimeout(() => {
      if (waiting.length) act((s, now) => takeInquiries(s, waiting, now));
      if (done.length) clear(orgId, done).catch((e) => console.warn("Website form:", (e as Error).message));
    }, 800);
    return () => clearTimeout(t);
  }, [orgId, qs, state, writable, act]);
}
