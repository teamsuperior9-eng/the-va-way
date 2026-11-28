"use client";

// Closes nudges that no longer need sending (lib/follow-ups.ts closeFollowUps): an owner replied
// (a text to the Twilio number arrives on the server, so this runs wherever the change came from),
// the lead was answered, or they opted out. The first team app to see it closes them. Not while
// the trial has ended without a plan, like the other changes the app makes by itself.

import { useEffect } from "react";
import type { AppState } from "./types";
import { closeFollowUps, staleFollowUps } from "./follow-ups";

export function useFollowUpSweep(state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const stale = state && writable ? staleFollowUps(state).map((x) => x.id).join(",") : "";
  useEffect(() => {
    if (!stale) return;
    const t = setTimeout(() => act(closeFollowUps), 500);
    return () => clearTimeout(t);
  }, [stale, act]);
}
