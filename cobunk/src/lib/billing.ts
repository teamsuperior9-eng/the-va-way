"use client";

// Choosing and changing the company's CoBunk plan, from Settings → Billing.
//   accounts mode  the subscribe / changePlan / billingPortal / refreshBilling functions
//                  (functions/src/index.ts), on CoBunk's own Stripe account
//   sample mode    a pretend plan kept in this browser; nothing is charged

import { useCallback } from "react";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { useStore } from "./store";
import { friendly } from "./stripe";
import { bedsIn, readSampleBilling, writeSampleBilling } from "./billing-watch";
import { planOf, planProblem, TRIAL_DAYS, type PlanKey } from "../../functions/src/plans";

const DAY = 86_400_000;

export function useBilling() {
  const { billing, mode, state } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? undefined;
  const owner = mode === "local" || acc?.role === "owner";
  const beds = bedsIn(state.houses);

  const call = useCallback(async <T,>(name: string, data: Record<string, unknown>): Promise<T> => {
    try {
      return (await httpsCallable<Record<string, unknown>, T>(firebase().functions, name)({ orgId, ...data })).data;
    } catch (e) {
      throw new Error(friendly(e));
    }
  }, [orgId]);

  const check = useCallback((key: PlanKey) => {
    const plan = planOf(key);
    if (!plan) throw new Error("Which plan?");
    const problem = planProblem(plan, beds);
    if (problem) throw new Error(problem);
    return plan;
  }, [beds]);

  /** Opens Stripe Checkout for a plan (sample mode: turns it on, nothing charged). */
  const subscribe = useCallback(async (key: PlanKey) => {
    const plan = check(key);
    if (mode === "local") {
      const b = readSampleBilling();
      writeSampleBilling({ ...b, sub: { status: "active", plan: plan.key, test: true, cancelAtPeriodEnd: false, periodEnd: new Date(Date.now() + 30 * DAY).toISOString(), updatedAt: new Date().toISOString() } });
      return;
    }
    const r = await call<{ url: string }>("subscribe", { plan: plan.key, origin: window.location.origin });
    window.location.assign(r.url);
  }, [mode, call, check]);

  /** Moves to another plan. Stripe charges or credits the difference on the next bill. */
  const switchPlan = useCallback(async (key: PlanKey) => {
    const plan = check(key);
    if (mode === "local") {
      const b = readSampleBilling();
      if (b.sub) writeSampleBilling({ ...b, sub: { ...b.sub, plan: plan.key, updatedAt: new Date().toISOString() } });
      return;
    }
    await call("changePlan", { plan: plan.key });
  }, [mode, call, check]);

  /** Stripe's billing page: card, invoices, cancelling. */
  const manage = useCallback(async () => {
    const r = await call<{ url: string }>("billingPortal", { origin: window.location.origin });
    window.location.assign(r.url);
  }, [call]);

  /** Ends a test plan (no Stripe key, or sample mode). */
  const endTest = useCallback(async () => {
    if (mode === "local") {
      const b = readSampleBilling();
      writeSampleBilling({ trialStart: b.trialStart });
      return;
    }
    await call("billingPortal", { endTest: true });
  }, [mode, call]);

  /** Asks Stripe for the latest (after coming back from Checkout). */
  const refresh = useCallback(async () => {
    if (mode === "local") return;
    await call("refreshBilling", {});
  }, [mode, call]);

  /** Sample mode only: jump to the end of the trial, or start it again. */
  const sampleTrial = useCallback((ended: boolean) => {
    const b = readSampleBilling();
    writeSampleBilling({ ...b, trialStart: ended ? Date.now() - (TRIAL_DAYS + 1) * DAY : Date.now() });
  }, []);

  return { billing, mode, owner, beds, subscribe, switchPlan, manage, endTest, refresh, sampleTrial };
}
