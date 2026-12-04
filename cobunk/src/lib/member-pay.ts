"use client";

// A member's saved card and autopay, for the member app (server side: functions/src/member-pay.ts).
//   accounts mode  orgs/{orgId}/memberPay/{personId}, written only by the saveCard / setAutopay /
//                  removeCard functions, the Stripe webhook and the daily autopayRent
//   sample mode    kept in this browser; autopay pays due rent as a test payment when the app opens

import { doc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { firebase } from "./cloud/firebase";
import { friendly } from "./stripe";
import { appOrigin, isNativeApp } from "./native-app";

export type SavedCard = { brand: string; last4: string; expMonth: number; expYear: number; test?: true };
export type LastCharge = { at: string; amount: number; parts: string; status: "paid" | "failed" | "processing"; note?: string; tries: number };
export type MemberPay = { card?: SavedCard; autopay: boolean; lastCharge?: LastCharge };

export const NO_CARD: MemberPay = { autopay: false };

const BRAND: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover", diners: "Diners Club", jcb: "JCB", unionpay: "UnionPay" };
export const brandName = (b: string) => BRAND[b] ?? "Card";
export const expiry = (c: SavedCard) => `${String(c.expMonth).padStart(2, "0")}/${String(c.expYear).slice(-2)}`;

/** Ends this month or already ended. */
export function cardEnding(c: SavedCard, today: string): "expired" | "soon" | null {
  const [y, m] = today.split("-").map(Number);
  if (c.expYear < y || (c.expYear === y && c.expMonth < m)) return "expired";
  if (c.expYear === y && c.expMonth === m) return "soon";
  return null;
}

// ---------- accounts mode ----------

export function watchMemberPay(orgId: string, personId: string, onChange: (p: MemberPay) => void, onError: (e: Error) => void) {
  return onSnapshot(doc(firebase().db, "orgs", orgId, "memberPay", personId), (s) => {
    const d = s.data() as (MemberPay & Record<string, unknown>) | undefined;
    onChange(d ? { card: d.card, autopay: d.autopay === true, lastCharge: d.lastCharge } : NO_CARD);
  }, onError);
}

async function call<I, O>(name: string, data: I): Promise<O> {
  try {
    return (await httpsCallable<I, O>(firebase().functions, name)(data)).data;
  } catch (e) {
    throw new Error(friendly(e));
  }
}

/** Opens Stripe to save a card (or saves a test card at once on a test Stripe account). */
export const startSaveCard = (orgId: string, autopay: boolean) =>
  call<{ orgId: string; origin: string; autopay: boolean; app: boolean }, { url: string; test?: boolean }>("saveCard", { orgId, origin: appOrigin(), autopay, app: isNativeApp() });

export const setAutopayCloud = (orgId: string, on: boolean) => call<{ orgId: string; on: boolean }, { autopay: boolean }>("setAutopay", { orgId, on });

export const removeCardCloud = (orgId: string) => call<{ orgId: string }, { removed: boolean }>("removeCard", { orgId });

// ---------- sample mode ----------

const sampleKey = (orgId: string, personId: string) => `cobunk:member-pay:${orgId}:${personId}`;

export function readSamplePay(orgId: string, personId: string): MemberPay {
  try {
    return { ...NO_CARD, ...(JSON.parse(localStorage.getItem(sampleKey(orgId, personId)) ?? "null") as MemberPay | null) };
  } catch {
    return NO_CARD;
  }
}

export function writeSamplePay(orgId: string, personId: string, p: MemberPay) {
  localStorage.setItem(sampleKey(orgId, personId), JSON.stringify(p));
}

/** The test card sample mode saves: no real card, no money moves. */
export function sampleCard(today: string): SavedCard {
  return { brand: "visa", last4: "4242", expMonth: 12, expYear: Number(today.slice(0, 4)) + 3, test: true };
}
