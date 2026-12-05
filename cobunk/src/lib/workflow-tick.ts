"use client";

// Moves Automations & AI workflows along (lib/workflows.ts tickWorkflows) while the team's app is
// open: right away when something changes, and once a minute for waits that run out. Run ids are
// fixed by what happened, so two team members' apps doing it at once write the same records.
// Not while the trial has ended without a plan, like the other changes the app makes by itself.

import { useEffect, useMemo, useState } from "react";
import type { AppState } from "./types";
import { tickWorkflows, workflowsDue } from "./workflows";
import { campaignsDue, queueCampaigns } from "./campaign-send";
import { sampleAutoSend } from "./auto-docs";
import { saveSignRequest } from "./signing-store";
import { tickAlerts } from "./alerts";
import { appNoticesWaiting, noticesFromApp } from "./membership-end";

export function useWorkflowTick(state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMinute((m) => m + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const due = useMemo(() => !!state && writable && workflowsDue(state, new Date().toISOString()), [state, writable, minute]);
  useEffect(() => {
    if (!due) return;
    const t = setTimeout(() => act(tickWorkflows), 800);
    return () => clearTimeout(t);
  }, [due, minute, act]);
  // Campaigns that send by themselves (campaign-send.ts): due steps go into To send. The server does
  // the same every 5 minutes; ids are fixed, so both write the same records.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const campaigns = useMemo(() => !!state && writable && campaignsDue(state, new Date().toISOString()), [state, writable, minute]);
  useEffect(() => {
    if (!campaigns) return;
    const t = setTimeout(() => act(queueCampaigns), 1000);
    return () => clearTimeout(t);
  }, [campaigns, minute, act]);
}

/**
 * Alerts (lib/alerts.ts tickAlerts) while the team's app is open, so they show here right away. The
 * server does the same every 5 minutes and sends them by email and text; alert ids are fixed by what
 * happened, so both write the same records.
 */
export function useAlertTick(state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMinute((m) => m + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const due = useMemo(() => !!state && writable && tickAlerts(state, new Date().toISOString()) !== state, [state, writable, minute]);
  useEffect(() => {
    if (!due) return;
    const t = setTimeout(() => act(tickAlerts), 1200);
    return () => clearTimeout(t);
  }, [due, minute, act]);
}

/** Written notice members send from the member app becomes their notice (membership-end.ts › noticesFromApp). */
export function useAppNoticeTick(state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const due = !!state && writable && appNoticesWaiting(state);
  useEffect(() => {
    if (!due) return;
    const t = setTimeout(() => act(noticesFromApp), 1000);
    return () => clearTimeout(t);
  }, [due, act]);
}

/**
 * Sample companies have no server: what an automation queues to go out by itself is marked sent
 * here (nothing leaves CoBunk), and a document it sends gets a Sample signing link in this browser.
 */
export function useSampleAutoSend(state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const queued = !!state && writable && state.toSend.some((t) => t.auto && t.status === "queued");
  useEffect(() => {
    if (!queued) return;
    const t = setTimeout(() => act((s, now) => {
      const out = sampleAutoSend(s, now, window.location.origin);
      for (const r of out.requests) void saveSignRequest(r);
      return out.state;
    }), 1500);
    return () => clearTimeout(t);
  }, [queued, act]);
}
