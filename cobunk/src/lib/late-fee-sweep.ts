"use client";

import { useEffect } from "react";
import type { AppState } from "./types";
import { addLateFees, lateFeesToAdd } from "./charges";

/**
 * With "Add the late fee by itself" on (Money › Plans), any open team app adds the late fee once
 * rent passes the grace period. The fee's id comes from the due date, so two apps add the same one.
 */
export function useLateFeeSweep(state: AppState | null, act: (fn: (s: AppState, now: string) => AppState) => void, writable: boolean) {
  const todo = state && writable ? lateFeesToAdd(state, new Date().toISOString()).map((x) => `${x.accountId}|${x.due}`).join(",") : "";
  useEffect(() => {
    if (!todo) return;
    const t = setTimeout(() => act(addLateFees), 700);
    return () => clearTimeout(t);
  }, [todo, act]);
}
