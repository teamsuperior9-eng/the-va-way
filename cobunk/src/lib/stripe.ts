"use client";

// Rent paid online with Stripe, from the app.
//   accounts mode  the company's Stripe account status lives in orgs/{orgId}/stripe/account,
//                  written only by the connectStripe / refreshStripe functions and the webhook
//   sample mode    a pretend connection kept in this browser; paying records a test payment

import { useCallback, useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { useStore } from "./store";
import { appOrigin, isNativeApp } from "./native-app";

/** What the app shows about a company's Stripe account (see functions/src/stripe.ts). */
export type StripeStatus = {
  accountId: string;
  ready: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  needs?: string;
  test?: true;
  updatedAt: string;
};

const SAMPLE_KEY = "cobunk:stripe:sample";
const SAMPLE: StripeStatus = { accountId: "acct_sample", ready: true, detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: true, test: true, updatedAt: "" };

function readSample(): StripeStatus | null {
  try {
    return localStorage.getItem(SAMPLE_KEY) ? SAMPLE : null;
  } catch {
    return null;
  }
}

export function friendly(e: unknown) {
  const err = e as { code?: string; message?: string };
  if (!err.message || err.code === "functions/internal") return "That didn't work. Try again in a minute.";
  return err.message;
}

/** Watches a company's Stripe account. Undefined while loading, null if it isn't connected. */
export function watchStripe(orgId: string, onChange: (s: StripeStatus | null) => void, onError?: (e: Error) => void) {
  return onSnapshot(doc(firebase().db, "orgs", orgId, "stripe", "account"), (d) => onChange(d.exists() ? (d.data() as StripeStatus) : null), (e) => onError?.(e));
}

/** The company's Stripe connection, for the team. */
export function useStripeAccount() {
  const { mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId;
  const [account, setAccount] = useState<StripeStatus | null | undefined>(undefined);

  useEffect(() => {
    if (mode === "local") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAccount(readSample());
      return;
    }
    if (!orgId) return;
    return watchStripe(orgId, setAccount, () => setAccount(null));
  }, [mode, orgId]);

  /** Opens Stripe's sign-up (accounts mode), or pretends to connect (sample mode). */
  const connect = useCallback(async () => {
    if (mode === "local") {
      localStorage.setItem(SAMPLE_KEY, "1");
      setAccount(SAMPLE);
      return;
    }
    const r = await httpsCallable<{ orgId?: string; origin: string }, { url: string }>(firebase().functions, "connectStripe")({ orgId: orgId ?? undefined, origin: window.location.origin })
      .catch((e) => { throw new Error(friendly(e)); });
    window.location.assign(r.data.url);
  }, [mode, orgId]);

  /** Asks Stripe for the account's latest status (after coming back from Stripe). */
  const refresh = useCallback(async () => {
    if (mode === "local") return;
    await httpsCallable(firebase().functions, "refreshStripe")({ orgId: orgId ?? undefined }).catch((e) => { throw new Error(friendly(e)); });
  }, [mode, orgId]);

  /** Sample mode only: forget the pretend connection. */
  const disconnectSample = useCallback(() => {
    localStorage.removeItem(SAMPLE_KEY);
    setAccount(null);
  }, []);

  return { account, mode, connect, refresh, disconnectSample, role: acc?.role ?? "owner" };
}

/** For the member app in sample mode: is the sample company "connected"? */
export function sampleOnline(): StripeStatus | null {
  return readSample();
}

/** A member pays online (accounts mode): returns where to go, Stripe Checkout or back to Rent. */
export async function startRentPayment(orgId: string, today: string): Promise<{ url: string; test?: boolean; amount: number }> {
  try {
    // From the iPhone / Android app: the public address, and Stripe hands the member back to the app.
    const r = await httpsCallable<{ orgId: string; origin: string; today: string; app: boolean }, { url: string; test?: boolean; amount: number }>(firebase().functions, "payRent")({ orgId, origin: appOrigin(), today, app: isNativeApp() });
    return r.data;
  } catch (e) {
    throw new Error(friendly(e));
  }
}
