"use client";

// Moves Automations & AI workflows along (lib/workflows.ts tickWorkflows) while the team's app is
// open: right away when something changes, and once a minute for waits that run out. Run ids are
// fixed by what happened, so two team members' apps doing it at once write the same records.
// Not while the trial has ended without a plan, like the other changes the app makes by itself.

import { useEffect, useMemo, useState } from "react";
import type { AppState } from "./types";
import { tickWorkflows, workflowsDue } from "./workflows";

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
}
