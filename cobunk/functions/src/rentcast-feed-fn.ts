// Runs the RentCast feed (rentcast-feed.ts) every morning: for each company, today's share of the
// monthly RentCast allowance goes to its pinned ZIPs that waited longest, and what's newly listed
// there is filed in Leads › Find leads. The allowance is counted in ops/rentcast before each request,
// so two runs can't spend past it; each company's last check per ZIP is in orgs/{orgId}/meta/rentcast.

import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import { onSchedule } from "firebase-functions/scheduler";
import { loadState, saveState } from "./org-state";
import { mustBeWritable, okId } from "./mail-server";
import { RENTCAST_BASE, monthKey, toFinds } from "./rentcast";
import { budgetToday, daysBack, dueZips, feedParams, feedZips, fileFinds } from "./rentcast-feed";
import { siteSearchOf } from "../../src/lib/site-search";

export const RENTCAST_API_KEY = defineSecret("RENTCAST_API_KEY");
/** Requests a month the feed may use, across every company. The free plan allows 50; a few stay free for checks by hand. */
const RENTCAST_MONTHLY = defineString("RENTCAST_MONTHLY", { default: "45" });

const limit = () => Math.max(0, Math.floor(Number(RENTCAST_MONTHLY.value()) || 0));

/** Counts one request against this month's allowance. False at the limit. */
async function claim(month: string, max: number): Promise<boolean> {
  const db = getFirestore();
  const ref = db.doc("ops/rentcast");
  return db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() as { month?: string; count?: number } | undefined;
    const used = d?.month === month ? d.count ?? 0 : 0;
    if (used >= max) return false;
    tx.set(ref, { month, count: used + 1 });
    return true;
  });
}

async function usedThisMonth(month: string): Promise<number> {
  const d = (await getFirestore().doc("ops/rentcast").get()).data() as { month?: string; count?: number } | undefined;
  return d?.month === month ? d.count ?? 0 : 0;
}

class Stop extends Error {}

async function search(params: URLSearchParams): Promise<unknown> {
  const r = await fetch(`${RENTCAST_BASE}/listings/rental/long-term?${params}`, { headers: { "X-Api-Key": RENTCAST_API_KEY.value(), accept: "application/json" } });
  // A bad key or a spent plan: no point asking again today.
  if (r.status === 401 || r.status === 403 || r.status === 429) throw new Stop(`RentCast answered ${r.status}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`RentCast answered ${r.status}`);
  return r.json();
}

/** One morning's feed for every company. Returns how many requests it made and finds it filed. */
export async function runFeed(now = new Date().toISOString()) {
  const db = getFirestore();
  const month = monthKey(now);
  const max = limit();
  let budget = budgetToday(await usedThisMonth(month), max, now);
  let requests = 0, added = 0;
  if (!budget) return { requests, added };
  const orgs = (await db.collection("orgs").select().get()).docs.map((d) => d.id).filter(okId);
  for (const orgId of orgs) {
    if (budget <= 0) break;
    try { await mustBeWritable(orgId); } catch { continue; }
    const { state, orders } = await loadState(orgId);
    const zips = feedZips(state);
    if (!zips.length) continue;
    const metaRef = db.doc(`orgs/${orgId}/meta/rentcast`);
    const last = { ...(((await metaRef.get()).data()?.zips as Record<string, string> | undefined) ?? {}) };
    const filters = siteSearchOf(state).filters;
    let next = state;
    try {
      for (const zip of dueZips(zips, last, budget)) {
        if (!(await claim(month, max))) { budget = 0; break; }
        budget -= 1;
        requests += 1;
        const finds = toFinds(await search(feedParams(zip, filters, daysBack(last[zip], now))));
        const r = fileFinds(next, zip, finds, now);
        next = r.state;
        added += r.added;
        last[zip] = now;
        logger.info("RentCast feed", { orgId, zip, found: finds.length, added: r.added, already: r.already, skipped: r.skipped });
      }
    } catch (e) {
      if (e instanceof Stop) { logger.error("RentCast feed stopped", { error: e.message }); budget = 0; }
      else logger.error("RentCast feed failed for a company", { orgId, error: String(e) });
    }
    await saveState(orgId, state, next, orders);
    await metaRef.set({ zips: last }, { merge: true });
  }
  return { requests, added };
}

export const rentcastFeed = onSchedule({ schedule: "every day 07:00", timeZone: "America/New_York", secrets: [RENTCAST_API_KEY], maxInstances: 1, timeoutSeconds: 540, memory: "512MiB" }, async () => {
  const r = await runFeed();
  logger.info("RentCast feed done", r);
});
