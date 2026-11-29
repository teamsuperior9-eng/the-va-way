"use client";

// Talking to the CoBunk helper about Zillow (extension/background.js, the Zillow section). Same window messages as
// the Facebook helper (fb-helper.ts): CoBunk posts { source: "cobunk", type }, the helper answers as "cobunk-helper".
//   zillow-listen  CoBunk is open: here is the landlord script, the company's details and the search's limits
//   zillow-event   the helper saved a listing, or Zillow said a message went (CoBunk answers with zillow-ack)
//   zillow-job     open a Zillow page, or open a listing and fill in the landlord message (results: "result")
//   resume / stop  with site "zillow": Zillow work only

import { useCallback, useEffect, useState } from "react";

export type ZillowStatus = { halted: string | null; messagesLeft?: number; busy?: boolean };
export type ZillowHelperState = { ready: boolean; version?: string; zillow?: ZillowStatus };
export type ZillowJob = { id: string; kind: "zillow-open" | "zillow-message"; url: string; text?: string; leadId?: string };
export type ZillowResult = { jobId: string; stage: "fill" | "watch"; outcome: string; detail?: string };

type Msg = { source?: string; type?: string; version?: string; zillow?: ZillowStatus; event?: unknown; jobId?: string; stage?: "fill" | "watch"; outcome?: string; detail?: string };

const post = (m: Record<string, unknown>) => window.postMessage({ source: "cobunk", ...m }, window.location.origin);

/** The helper's state for the Zillow card, and the jobs CoBunk can ask of it. */
export function useZillowHelper(onResult?: (r: ZillowResult) => void) {
  const [helper, setHelper] = useState<ZillowHelperState>({ ready: false });
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const m = e.data as Msg;
      if (!m || m.source !== "cobunk-helper") return;
      if ((m.type === "ready" || m.type === "zillow-status") && m.zillow) setHelper({ ready: true, version: m.version, zillow: m.zillow });
      else if (m.type === "ready") setHelper((h) => ({ ...h, ready: true, version: m.version }));
      if (m.type === "result" && m.jobId?.startsWith("zj-") && m.stage && m.outcome) onResult?.({ jobId: m.jobId, stage: m.stage, outcome: m.outcome, detail: m.detail });
    };
    window.addEventListener("message", on);
    post({ type: "ping" });
    return () => window.removeEventListener("message", on);
  }, [onResult]);

  const job = useCallback((j: ZillowJob) => post({ type: "zillow-job", job: j }), []);
  const resume = useCallback(() => post({ type: "resume", site: "zillow" }), []);
  const stop = useCallback(() => post({ type: "stop", site: "zillow" }), []);
  return { helper, job, resume, stop };
}

/** Tells the helper CoBunk is open (with the script and the search), and hands each event to `apply`. */
export function useZillowInbox(config: unknown, apply: (event: { id: string; kind: string }) => unknown) {
  const key = JSON.stringify(config);
  useEffect(() => {
    post({ type: "zillow-listen", config: JSON.parse(key) });
    // The helper may load after this page (or be reloaded): say it again when it says hello.
    const on = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const m = e.data as Msg;
      if (m?.source === "cobunk-helper" && m.type === "ready") post({ type: "zillow-listen", config: JSON.parse(key) });
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [key]);

  useEffect(() => {
    const done = new Map<string, unknown>();
    const on = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const m = e.data as Msg;
      if (!m || m.source !== "cobunk-helper" || m.type !== "zillow-event") return;
      const ev = m.event as { id?: unknown; kind?: unknown } | undefined;
      if (!ev || typeof ev.id !== "string" || typeof ev.kind !== "string") return;
      // The same event twice (a retry from the helper's outbox) is answered, not applied again.
      const result = done.has(ev.id) ? done.get(ev.id) : apply(ev as { id: string; kind: string });
      done.set(ev.id, result);
      post({ type: "zillow-ack", id: ev.id, result });
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [apply]);
}
