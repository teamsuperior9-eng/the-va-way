"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { useZillowInbox } from "@/lib/zillow-bridge";
import { applyZillowEvent, zillowConfig, type ZEvent } from "@/lib/zillow-helper";
import { applyCraigslistEvent, craigslistConfig, type CEvent } from "@/lib/craigslist-helper";
import { applyLinkedInEvent, linkedinConfig, type LiEvent } from "@/lib/linkedin-helper";

/**
 * On every CoBunk page: tells the CoBunk helper that CoBunk is open, and files what it sends from Zillow, Craigslist and LinkedIn (a saved
 * listing, a landlord message Zillow says went) into Leads. Shows a short note when it does.
 */
export function ZillowInbox() {
  const { state, act } = useStore();
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tpl = { ...zillowConfig(state), craigslist: craigslistConfig(), linkedin: linkedinConfig(state) };
  const key = JSON.stringify(tpl);
  const config = useMemo(() => JSON.parse(key) as typeof tpl, [key]);

  const apply = useCallback((e: { id: string; kind: string; site?: string }) => {
    let result: { outcome: string; detail: string; leadIds?: string[] } = { outcome: "failed", detail: "CoBunk could not file this" };
    const site = e.site === "craigslist" ? "Craigslist" : e.site === "linkedin" ? "LinkedIn" : "Zillow";
    act((s, now) => {
      const r = site === "Craigslist" ? applyCraigslistEvent(s, e as CEvent, now) : site === "LinkedIn" ? applyLinkedInEvent(s, e as LiEvent, now) : applyZillowEvent(s, e as ZEvent, now);
      result = r.result;
      return r.state;
    });
    setNote(`${site}: ${result.detail}`);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(null), 5000);
    return result;
  }, [act]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useZillowInbox(config, apply);
  return note ? <div className="toast" role="status" aria-live="polite">{note}</div> : null;
}
