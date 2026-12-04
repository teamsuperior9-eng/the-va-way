"use client";

// Which alerts you've seen, in this browser: the bell counts the newer ones. Your alerts are the ones
// for your team role (Settings › Team); without an account (a sample company) you see them all.

import { useEffect, useState } from "react";
import { useAccount } from "./cloud/auth";
import { ROLE_OWNER, alertsFor, type Alert } from "./alerts";
import type { AppState, TaskOwner } from "./types";

const KEY = (orgId: string) => `cobunk.alertsSeen.${orgId}`;
const EVENT = "cobunk-alerts-seen";

export function useMyRole(): TaskOwner | "all" {
  const role = useAccount()?.role;
  return role ? ROLE_OWNER[role] ?? "all" : "all";
}

/** Marks your alerts seen up to this time, in this browser. */
export function markAlertsSeen(orgId: string, upTo: string) {
  if (!upTo || upTo <= (localStorage.getItem(KEY(orgId)) ?? "")) return;
  localStorage.setItem(KEY(orgId), upTo);
  window.dispatchEvent(new Event(EVENT));
}

/** Your alerts, newest first, how many are new, and the newest one's time. */
export function useMyAlerts(state: AppState): { role: TaskOwner | "all"; alerts: Alert[]; seen: string; fresh: number; latest: string } {
  const role = useMyRole();
  const orgId = state.org.id;
  const [seen, setSeen] = useState("");
  useEffect(() => {
    const read = () => setSeen(localStorage.getItem(KEY(orgId)) ?? "");
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener("storage", read);
    return () => { window.removeEventListener(EVENT, read); window.removeEventListener("storage", read); };
  }, [orgId]);
  const alerts = alertsFor(state, role);
  const latest = alerts.reduce((m, a) => (a.at > m ? a.at : m), "");
  return { role, alerts, seen, fresh: alerts.filter((a) => a.at > seen).length, latest };
}
