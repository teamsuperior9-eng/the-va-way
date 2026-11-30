"use client";

// Talking to the CoBunk Facebook helper (the browser extension in extension/). Its bridge runs on CoBunk's own
// pages and answers window messages: { source: "cobunk", type: "ping" | "fill" | "resume" | "stop" }.
// The helper fills in; the person presses Post or Publish on Facebook. Results come back twice for a fill:
//   stage "fill"   ready (filled in, waiting for the person), refused, failed, not_member or blocked
//   stage "watch"  posted, pending, closed (couldn't tell), open (left open) or blocked

import { useCallback, useEffect, useRef, useState } from "react";

export type HelperJob = {
  id: string;
  kind: "group" | "marketplace";
  url?: string;
  text: string;
  title?: string;
  price?: number;
  bathrooms?: number;
  /** Marketplace: the book's form (Chapter 4.1), filled in field by field. An older helper ignores it. */
  form?: import("./listing-templates").MarketplaceFields;
  images?: { name: string; type: string; base64: string }[];
};
export type HelperOutcome = "ready" | "refused" | "failed" | "not_member" | "blocked" | "posted" | "pending" | "closed" | "open";
export type HelperResult = { jobId: string; stage: "fill" | "watch"; outcome: HelperOutcome; detail?: string; url?: string };
export type HelperState = { ready: boolean; version?: string; halted?: string | null; busy?: boolean };

type Msg = { source?: string; type?: string } & Partial<HelperResult> & { version?: string; halted?: string | null; busy?: boolean };

export function useFbHelper(onResult: (r: HelperResult) => void) {
  const [helper, setHelper] = useState<HelperState>({ ready: false });
  const cb = useRef(onResult);
  useEffect(() => { cb.current = onResult; }, [onResult]);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const m = e.data as Msg;
      if (!m || m.source !== "cobunk-helper") return;
      if (m.type === "ready") setHelper({ ready: true, version: m.version, halted: m.halted ?? null, busy: m.busy });
      if (m.type === "result" && m.jobId && m.stage && m.outcome) {
        if (m.version) setHelper((h) => ({ ...h, ready: true, version: m.version }));
        cb.current({ jobId: m.jobId, stage: m.stage, outcome: m.outcome, detail: m.detail, url: m.url });
      }
    };
    window.addEventListener("message", on);
    window.postMessage({ source: "cobunk", type: "ping" }, window.location.origin);
    return () => window.removeEventListener("message", on);
  }, []);

  const send = useCallback((type: "fill" | "resume" | "stop", job?: HelperJob) => {
    window.postMessage({ source: "cobunk", type, job }, window.location.origin);
  }, []);

  return { helper, fill: (job: HelperJob) => send("fill", job), resume: () => send("resume"), stop: () => send("stop") };
}

/** A stored photo as the helper takes it (base64), from a blob: or object URL. */
export async function photoForHelper(url: string, name: string): Promise<{ name: string; type: string; base64: string }> {
  const blob = await (await fetch(url)).blob();
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { name, type: blob.type || "image/jpeg", base64: btoa(bin) };
}
