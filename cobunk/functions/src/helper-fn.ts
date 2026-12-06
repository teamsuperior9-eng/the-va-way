// The CoBunk helper's server: the Chrome helper on each paired computer asks here what to do, and
// the office pairs computers, queues and approves work, stops and resumes from CoBunk.
//
//   helperApi     onRequest, called only by the helper (Bearer key), one path per step:
//                   /pair          a one-time code → a 32-byte key (no key needed for this one)
//                   /hello         check in: the computer's name, the company, stopped or not
//                   /next          the next job, by the fixed order and the pace, or how long to wait
//                   /job-check     every 20 seconds during a job: should it stop?
//                   /submit        may it press Post now? Yes once per approved job
//                   /report        how the job went; a Facebook warning stops the company
//                   /post-action   the "CoBunk ▾" menu on a Facebook post
//                   /market-search the company's search, for the Marketplace panel's counts
//                   /market-save   the Marketplace panel's "Check and save the owners": reads each listing the
//                                  helper opened and saves only the owners (src/lib/marketplace.ts)
//                   /profile       which Facebook profile is signed in on that computer
//                   /unpair        the helper forgets its key
//   helperOffice  onCall, from CoBunk: code, remove, stop, resume, runNow, queue, cancel
//
// The rules are in src/lib/helper-core.ts. Only SHA-256 hashes of codes and keys are kept:
//   helperCodes/{sha256(code)}        CodeDoc
//   helperKeys/{sha256(key)}          { orgId, helperId }
//   helperRates/{id}                  rate-limit windows
// and per company, readable by the team, written only here:
//   orgs/{orgId}/helpers/{id}         HelperDoc, one per paired computer
//   orgs/{orgId}/helper/state         HelperState: the pace, the stop, run-now flags
//   orgs/{orgId}/helperJobs/{id}      HelperJobDoc
//   orgs/{orgId}/helperShares/{id}    a post someone sent from Facebook with "Share to groups"

import { createHash, randomBytes } from "node:crypto";
import { getFirestore, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall, type Request } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import type { Response } from "express";
import {
  CODE_TTL_MS, HELPER_VERSION, JOB_KINDS, JOB_LABEL, JOB_TIMEOUT_MS, KEY_BYTES, MAX_HELPERS, PAIR_MESSAGES, POST_ACTIONS, PRESSES, afterAction, afterReport,
  autoDue, cleanName, codeFrom, countsToday, groupLink, haltFor, lapsedAfterSubmit, lease, mayDo, mayReport, nextWatch, okKey, pairProblem, pickNext,
  readCode, readMenuPost, readPayload, resumeFrom, showCode, submitDecision, takeable,
  type CodeDoc, type HelperDoc, type HelperJobDoc, type HelperState, type JobKind, type PostAction, type Report,
} from "../../src/lib/helper-core";
import { DEFAULT_CAPS, addGroup, haltPosting, postingOf, recordPublish, resumePosting, updateGroup, type FbPostKind } from "../../src/lib/fb-posting";
import { addPastedPost } from "../../src/lib/ops-grow";
import { fileMarketListings, judgeMarket, marketMessage, marketRead, marketUrl, readMarketListings, type MarketListing } from "../../src/lib/marketplace";
import { siteSearchOf } from "../../src/lib/site-search";
import { LISTING_SCHEMA, LISTING_SYSTEM, listingUserText, parseListingAi, type ListingRead } from "./listing-read";
import { askAi, takeAi } from "./outreach";
import { task } from "../../src/lib/ops";
import { profileOf } from "../../src/lib/company-profile";
import type { AppState } from "../../src/lib/types";
import { STATE_ZONES } from "./sms";
import { dayOf, nextWindowCount } from "./webform";
import { loadState, saveState } from "./org-state";

type Rec = Record<string, unknown>;

// ---------- hashing, keys, limits (pure; tested) ----------

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
/** A new key for a computer: 32 random bytes, base64url. */
export const newKey = () => randomBytes(KEY_BYTES).toString("base64url");
export const newCode = () => codeFrom(randomBytes(8));

/** The key from "Authorization: Bearer <key>", or null. */
export function bearer(header: string | undefined): string | null {
  const m = /^Bearer\s+(\S+)$/.exec(String(header ?? "").trim());
  return m && okKey(m[1]) ? m[1] : null;
}

/** Requests per 10 minutes. Pairing counts per address (hashed), the rest per computer. */
export const RATES = { pair: 20, "post-action": 120, other: 600 } as const;
export const RATE_WINDOW_MS = 10 * 60_000;
export const rateWindow = (now: Date) => String(Math.floor(now.getTime() / RATE_WINDOW_MS));
export const rateOf = (path: string) => (path === "pair" ? RATES.pair : path === "post-action" ? RATES["post-action"] : RATES.other);

/** The business's time zone, from the company profile's state. The East Coast when it's not set. */
export function businessZone(s: Pick<AppState, "org" | "settings">): string {
  const st = profileOf(s).state.toUpperCase();
  return STATE_ZONES[st]?.[0] ?? "America/New_York";
}

/** A report from the helper, cleaned. */
export function readReport(b: Rec): Report & { jobId: string } {
  const result = b.result && typeof b.result === "object" ? (b.result as Rec) : undefined;
  const json = result ? JSON.stringify(result) : "";
  return {
    jobId: typeof b.jobId === "string" ? b.jobId.slice(0, 80) : "",
    outcome: typeof b.outcome === "string" ? b.outcome.slice(0, 40) : "failed",
    detail: typeof b.detail === "string" ? b.detail.slice(0, 500) : undefined,
    maybeSent: b.maybeSent === true,
    // Results are what the helper read off Facebook (groups, comments, notifications). Kept small.
    result: json && json.length <= 120_000 ? (JSON.parse(json) as Rec) : undefined,
  };
}

// ---------- shared reads ----------

const stateRef = (db: Firestore, orgId: string) => db.doc(`orgs/${orgId}/helper/state`);
const helpersOf = (db: Firestore, orgId: string) => db.collection(`orgs/${orgId}/helpers`);
const jobsOf = (db: Firestore, orgId: string) => db.collection(`orgs/${orgId}/helperJobs`);

async function openJobs(db: Firestore, orgId: string): Promise<HelperJobDoc[]> {
  const q = await jobsOf(db, orgId).where("status", "in", ["queued", "leased", "submitted"]).limit(300).get();
  return q.docs.map((d) => d.data() as HelperJobDoc);
}

function newJob(ref: DocumentReference, kind: JobKind, payload: Rec, by: string, now: Date, more: Partial<HelperJobDoc> = {}): HelperJobDoc {
  return { id: ref.id, kind, status: "queued", payload, createdAt: now.toISOString(), by, attempts: 0, ...more };
}

/** Drops undefined (Firestore refuses it). */
const clean = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Runs the app's own rules on the company's records, and writes back what changed. */
async function onRecords(orgId: string, change: (s: AppState, now: string) => AppState) {
  const { state, orders } = await loadState(orgId);
  const next = change(state, new Date().toISOString());
  await saveState(orgId, state, next, orders);
  return next;
}

// ---------- the helper's requests ----------

type Who = { orgId: string; helperId: string; keyHash: string; helper: HelperDoc };

async function whoIs(db: Firestore, key: string): Promise<Who | null> {
  const keyHash = sha256(key);
  const k = (await db.doc(`helperKeys/${keyHash}`).get()).data() as { orgId?: string; helperId?: string } | undefined;
  if (!k?.orgId || !k.helperId) return null;
  const h = (await helpersOf(db, k.orgId).doc(k.helperId).get()).data() as HelperDoc | undefined;
  if (!h || h.status !== "active") return null;
  return { orgId: k.orgId, helperId: k.helperId, keyHash, helper: h };
}

async function underLimit(db: Firestore, id: string, limit: number, now: Date): Promise<boolean> {
  const ref = db.doc(`helperRates/${id}`);
  return db.runTransaction(async (tx) => {
    const w = rateWindow(now);
    const n = nextWindowCount((await tx.get(ref)).data(), w, limit);
    if (n === null) return false;
    tx.set(ref, { window: w, count: n, expireAt: new Date(now.getTime() + 2 * RATE_WINDOW_MS) });
    return true;
  });
}

function visitorIp(req: Request) {
  return req.ip || (req.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

async function pair(db: Firestore, b: Rec, now: Date) {
  const code = readCode(b.code);
  if (!code) return { status: 400, body: { success: false, message: PAIR_MESSAGES.bad } };
  const codeRef = db.doc(`helperCodes/${sha256(code)}`);
  const first = (await codeRef.get()).data() as CodeDoc | undefined;
  if (!first) return { status: 400, body: { success: false, message: PAIR_MESSAGES.bad } };
  const orgId = first.orgId;
  const key = newKey();
  const name = cleanName(b.name);
  const version = typeof b.version === "string" ? b.version.slice(0, 20) : "";
  const helperRef = helpersOf(db, orgId).doc();
  const out = await db.runTransaction(async (tx) => {
    const c = (await tx.get(codeRef)).data() as CodeDoc | undefined;
    const active = await tx.get(helpersOf(db, orgId).where("status", "==", "active"));
    const problem = pairProblem(c, now, active.size);
    if (problem) return problem;
    const at = now.toISOString();
    tx.update(codeRef, { usedAt: at });
    const doc: HelperDoc = { id: helperRef.id, name, status: "active", version, pairedAt: at, pairedBy: c!.createdBy, lastSeenAt: at, running: true };
    tx.set(helperRef, doc);
    tx.set(db.doc(`helperKeys/${sha256(key)}`), { orgId, helperId: helperRef.id, createdAt: at });
    return null;
  });
  if (out) return { status: 400, body: { success: false, message: out } };
  const org = (await db.doc(`orgs/${orgId}`).get()).data() ?? {};
  return { status: 200, body: { success: true, key, deviceName: name, businessName: String(org.name ?? "") } };
}

async function checkIn(db: Firestore, w: Who, b: Rec, now: Date) {
  const patch: Partial<HelperDoc> = { lastSeenAt: now.toISOString() };
  if (typeof b.version === "string") patch.version = b.version.slice(0, 20);
  if (typeof b.running === "boolean") patch.running = b.running;
  await helpersOf(db, w.orgId).doc(w.helperId).set(patch, { merge: true });
  return { ...w.helper, ...patch };
}

/** Reads a post's photos from Storage for the helper (it can't sign in to Storage). */
async function photosFor(paths: unknown): Promise<{ name: string; type: string; base64: string }[]> {
  if (!Array.isArray(paths)) return [];
  const out: { name: string; type: string; base64: string }[] = [];
  for (const path of paths.slice(0, 4)) {
    try {
      const file = getStorage().bucket().file(String(path));
      const [meta] = await file.getMetadata();
      if (Number(meta.size ?? 0) > 8_000_000 || !String(meta.contentType ?? "").startsWith("image/")) continue;
      const [bytes] = await file.download();
      out.push({ name: String(path).split("/").pop() || "photo.jpg", type: String(meta.contentType), base64: bytes.toString("base64") });
    } catch (e) {
      logger.warn("helper photo not read", { path, error: String(e) });
    }
  }
  return out;
}

async function next(db: Firestore, w: Who, b: Rec, now: Date) {
  const helper = await checkIn(db, w, b, now);
  if (helper.running === false) return { success: true, job: null, wait: "Stopped on this computer." };
  const sRef = stateRef(db, w.orgId);
  let st = ((await sRef.get()).data() ?? {}) as HelperState;
  if (st.halt) return { success: true, job: null, halted: st.halt.reason };
  let jobs = await openJobs(db, w.orgId);

  // A lease that lapsed after /submit said yes: it may be up on Facebook. Never handed out again.
  for (const j of jobs.filter((x) => lapsedAfterSubmit(x, now))) {
    await jobsOf(db, w.orgId).doc(j.id).set({ status: "uncertain", detail: "The computer stopped answering after it was allowed to press Post. Look on Facebook to see if it went up.", lease: null }, { merge: true });
  }
  jobs = jobs.filter((x) => !lapsedAfterSubmit(x, now));

  // The helper's own steps.
  const due = autoDue(st, helper, jobs, now);
  if (due.length) {
    const autoAt = { ...(st.autoAt ?? {}) };
    for (const k of due) {
      const ref = jobsOf(db, w.orgId).doc();
      const j = newJob(ref, k, {}, "auto", now);
      await ref.set(j);
      jobs.push(j);
      autoAt[k] = now.toISOString();
    }
    st = { ...st, autoAt };
    await sRef.set({ autoAt }, { merge: true });
  }

  const zone = st.zone ?? "America/New_York";
  const settings = (await db.doc(`orgs/${w.orgId}/meta/settings`).get()).data() as { fbPosting?: { caps?: { groupsPerDay?: number } } } | undefined;
  const postsPerDay = settings?.fbPosting?.caps?.groupsPerDay ?? DEFAULT_CAPS.groupsPerDay;
  const pick = pickNext(jobs, { now, zone, state: st, helperId: w.helperId, version: helper.version, postsPerDay });
  if (!pick.job) return { success: true, job: null, ...("halted" in pick ? { halted: pick.halted } : { wait: pick.wait, nextDueAt: pick.nextDueAt }) };

  const chosen = pick.job;
  const taken = await db.runTransaction(async (tx) => {
    const jRef = jobsOf(db, w.orgId).doc(chosen.id);
    const [jSnap, sSnap] = await Promise.all([tx.get(jRef), tx.get(sRef)]);
    const j = jSnap.data() as HelperJobDoc | undefined;
    const cur = (sSnap.data() ?? {}) as HelperState;
    if (!j || !takeable(j, now) || cur.halt) return null;
    const leased = lease(j, w.helperId, now);
    let nextState = afterAction(cur, j.kind, zone, now, Math.random(), pick.paced);
    if (nextState.runNow?.[j.kind]) {
      const runNow = { ...nextState.runNow };
      delete runNow[j.kind];
      nextState = { ...nextState, runNow };
    }
    tx.set(jRef, clean(leased));
    tx.set(sRef, clean(nextState));
    return leased;
  });
  if (!taken) return { success: true, job: null, wait: "Another computer took that one." };
  const photos = taken.kind === "post" ? await photosFor(taken.payload.photos) : [];
  return {
    success: true,
    job: { id: taken.id, kind: taken.kind, payload: taken.payload, photos, timeoutMs: JOB_TIMEOUT_MS[taken.kind], presses: PRESSES.has(taken.kind), label: JOB_LABEL[taken.kind] },
    today: countsToday({ ...st, day: st.day }, zone, now),
  };
}

async function jobCheck(db: Firestore, w: Who, b: Rec, now: Date) {
  const id = typeof b.jobId === "string" ? b.jobId : "";
  const [j, st] = await Promise.all([
    id ? jobsOf(db, w.orgId).doc(id).get().then((d) => d.data() as HelperJobDoc | undefined) : undefined,
    stateRef(db, w.orgId).get().then((d) => (d.data() ?? {}) as HelperState),
  ]);
  const held = !!j && j.lease?.helperId === w.helperId && (j.status === "leased" || j.status === "submitted");
  void now;
  return { success: true, stop: !held || !!st.halt, reason: st.halt ? st.halt.reason : !held ? "This job was taken back in CoBunk." : undefined };
}

async function submit(db: Firestore, w: Who, b: Rec, now: Date) {
  const id = typeof b.jobId === "string" ? b.jobId : "";
  if (!id) return { success: true, ok: false, message: "Which job?" };
  const jRef = jobsOf(db, w.orgId).doc(id);
  const sRef = stateRef(db, w.orgId);
  return db.runTransaction(async (tx) => {
    const [j, st] = await Promise.all([tx.get(jRef), tx.get(sRef)]);
    const d = submitDecision(j.data() as HelperJobDoc | undefined, w.helperId, !!(st.data() as HelperState | undefined)?.halt, now);
    if (!d.ok) return { success: true, ok: false, code: d.code, message: d.message };
    tx.set(jRef, clean(d.job));
    return { success: true, ok: true, message: "Go ahead." };
  });
}

/** What a finished job changes in the company's records. */
async function applyResult(orgId: string, j: HelperJobDoc, helper: HelperDoc) {
  const db = getFirestore();
  const p = j.payload;
  const r = (j.result ?? {}) as Rec;
  if (j.kind === "post" && (j.outcome === "posted" || j.outcome === "pending_approval")) {
    let publishId = "";
    await onRecords(orgId, (s, now) => {
      const out = recordPublish(s, {
        where: "group", groupId: typeof p.groupId === "string" ? p.groupId : undefined, kind: (typeof p.topic === "string" ? p.topic : "rooms_open") as FbPostKind,
        houseId: typeof p.houseId === "string" ? p.houseId : undefined, bedIds: Array.isArray(p.bedIds) ? (p.bedIds as string[]) : undefined,
        text: String(p.text ?? ""), photos: Array.isArray(p.photos) ? p.photos.length : 0, url: typeof r.postUrl === "string" ? r.postUrl : undefined,
        status: j.outcome === "posted" ? "posted" : "pending", by: `CoBunk helper (${helper.name})`,
      }, now);
      publishId = out.id;
      return { ...out.state, settings: { ...out.state.settings, fbPosting: { ...postingOf(out.state), lastFillAt: now } } };
    });
    if (j.outcome === "posted" && typeof r.postUrl === "string") {
      const ref = jobsOf(db, orgId).doc();
      await ref.set(newJob(ref, "watch", { postUrl: r.postUrl, publishId, postedAt: j.doneAt }, "auto", new Date(), { notBefore: new Date(Date.now() + 2 * 3600_000).toISOString() }));
    }
  }
  if (j.kind === "watch" && j.status === "done") {
    const at = nextWatch(typeof p.postedAt === "string" ? p.postedAt : undefined, new Date());
    if (at) {
      const ref = jobsOf(db, orgId).doc();
      await ref.set(clean(newJob(ref, "watch", p, "auto", new Date(), { notBefore: at })));
    }
  }
  if (j.kind === "check" && j.status === "done" && typeof p.groupId === "string" && typeof r.rulesText === "string" && r.rulesText.trim()) {
    const groupId = p.groupId;
    await onRecords(orgId, (s) => (postingOf(s).groups.some((g) => g.id === groupId && !g.rules) ? updateGroup(s, groupId, { rules: String(r.rulesText).slice(0, 2000) }) : s));
  }
  if (j.kind === "leave" && (j.outcome === "left" || j.outcome === "not_member") && typeof p.groupId === "string") {
    const groupId = p.groupId;
    await onRecords(orgId, (s) => (postingOf(s).groups.some((g) => g.id === groupId) ? updateGroup(s, groupId, { on: false }) : s));
  }
  if (j.kind === "profile" && j.status === "done" && typeof r.id === "string") {
    await helpersOf(db, orgId).doc(helper.id).set({ profile: { id: r.id.slice(0, 40), name: String(r.name ?? "").slice(0, 120), at: new Date().toISOString() } }, { merge: true });
  }
}

async function report(db: Firestore, w: Who, b: Rec, now: Date) {
  const r = readReport(b);
  const jRef = jobsOf(db, w.orgId).doc(r.jobId || "-");
  const sRef = stateRef(db, w.orgId);
  const out = await db.runTransaction(async (tx) => {
    const [jSnap, sSnap] = await Promise.all([tx.get(jRef), tx.get(sRef)]);
    const j = jSnap.data() as HelperJobDoc | undefined;
    if (!mayReport(j, w.helperId)) return { held: false as const };
    const done = afterReport(j!, r, w.helperId, now);
    tx.set(jRef, clean({ ...done, lease: null }));
    let halted = false;
    if (r.outcome === "blocked") {
      const st = (sSnap.data() ?? {}) as HelperState;
      if (!st.halt) {
        tx.set(sRef, clean(haltFor(st, w.helper.name, r.detail || "Facebook showed a warning", w.helperId, now)));
        halted = true;
      }
    }
    return { held: true as const, job: done, halted };
  });
  if (!out.held) return { status: 409, body: { success: false, code: "JOB_NOT_HELD", message: "This computer doesn't hold that job any more." } };
  try {
    if (out.halted) {
      const why = `${w.helper.name}: ${r.detail || "Facebook showed a warning"}`;
      await onRecords(w.orgId, (s, at) => task(haltPosting(s, why, at), { title: `Facebook warning on ${w.helper.name}. Check Facebook there, then resume the helper in Settings › CoBunk helper.`, owner: "Owner", due: dayOf(at) }, at));
    } else {
      await applyResult(w.orgId, out.job, w.helper);
    }
  } catch (e) {
    logger.error("helper result not applied", { orgId: w.orgId, jobId: r.jobId, error: String(e) });
  }
  return { status: 200, body: { success: true } };
}

async function postAction(db: Firestore, w: Who, b: Rec) {
  const action = String(b.action ?? "") as PostAction;
  if (!POST_ACTIONS.includes(action)) return { success: false, message: "That isn't something the menu does." };
  const post = readMenuPost(b.post);
  if (!post) return { success: false, message: "CoBunk couldn't read that post." };
  if (action === "group") {
    const url = groupLink(post.groupUrl);
    if (!url) return { success: false, message: "Open the post inside its group, then try again." };
    let added = false;
    await onRecords(w.orgId, (s, now) => {
      if (postingOf(s).groups.some((g) => groupLink(g.url) === url)) return s;
      added = true;
      return addGroup(s, { name: post.groupName || "Facebook group", url }, now).state;
    });
    return { success: true, message: added ? `Added ${post.groupName || "the group"} to your groups.` : "That group is in your list already.", openPath: "/rooms/facebook" };
  }
  if (action === "lead" || action === "reply") {
    if (!post.text) return { success: false, message: "There's no text in that post to save." };
    let dup = false;
    await onRecords(w.orgId, (s, now) => {
      const r = addPastedPost(s, { text: post.text, url: post.postUrl, author: post.author || "", where: post.groupName || "Facebook" }, now);
      dup = r.duplicate;
      return r.state;
    });
    const where = "Leads › Find leads";
    return { success: true, message: dup ? `That post is in ${where} already.` : action === "reply" ? `Saved to ${where} with a first message written. Read it there and send it yourself.` : `Saved to ${where}.`, openPath: "/leads/find" };
  }
  // share: kept for the office to pick the groups and approve.
  if (!post.text) return { success: false, message: "There's no text in that post to share." };
  const ref = db.collection(`orgs/${w.orgId}/helperShares`).doc();
  await ref.set(clean({ id: ref.id, text: post.text, postUrl: post.postUrl, author: post.author, from: w.helper.name, at: new Date().toISOString() }));
  return { success: true, message: "Sent to CoBunk. Pick the groups and approve it under Rooms › Facebook.", openPath: "/rooms/facebook" };
}

/** The Marketplace panel's "Save to Leads": whole houses that fit the search, as New finds. */
/** The company's search as it is now (Leads › What to look for), in the numbers the Marketplace panel sorts by. */
async function marketSearch(db: Firestore, w: Who) {
  const d = (await db.doc(`orgs/${w.orgId}/meta/settings`).get()).data() as { settings?: AppState["settings"] } | undefined;
  const f = siteSearchOf({ settings: d?.settings ?? {} } as AppState).filters;
  const nr = (v: string) => (Number(v) > 0 ? Number(v) : undefined);
  return { success: true, filters: { minBeds: nr(f.minBeds), minSqft: nr(f.minSqft), maxRent: nr(f.maxRent), housesOnly: f.housesOnly !== false, ownersOnly: f.ownersOnly !== false, exactBeds: f.exactBeds === true } };
}

/**
 * The AI's read of a listing whose own words didn't say who lists it (no "realty", no "by owner"). Off in the
 * emulator, and past the company's daily AI allowance or after 30 seconds the instant reader's answer stands.
 */
async function aiRead(orgId: string, l: MarketListing): Promise<ListingRead | null> {
  if (process.env.FUNCTIONS_EMULATOR === "true" || !l.text) return null;
  try {
    await takeAi(orgId);
    const url = marketUrl(l.id);
    const raw = await Promise.race([askAi(LISTING_SYSTEM, listingUserText(l.text, url), LISTING_SCHEMA), new Promise<string>((_, no) => setTimeout(() => no(new Error("slow")), 30_000))]);
    const r = parseListingAi(raw, l.text, url);
    const base = marketRead(l);
    return { ...base, who: r.who, whoFrom: r.whoFrom, posterName: r.posterName ?? base.posterName, address: r.address ?? base.address, zip: r.zip ?? base.zip, phone: r.phone ?? base.phone, email: r.email ?? base.email, sqft: r.sqft ?? base.sqft };
  } catch {
    return null;
  }
}

async function marketSave(w: Who, b: Rec) {
  const list = readMarketListings(b.listings);
  if (!list.length) return { success: false, message: "CoBunk couldn't read those listings." };
  const settings = (await getFirestore().doc(`orgs/${w.orgId}/meta/settings`).get()).data() as { settings?: AppState["settings"] } | undefined;
  const f = siteSearchOf({ settings: settings?.settings ?? {} } as AppState).filters;
  // The instant reader first; the AI only for the owners' houses whose words didn't say who lists them.
  const reads: Record<string, ListingRead> = {};
  await Promise.all(list.map(async (l) => {
    const r = marketRead(l);
    if (judgeMarket(l, r, f).outcome !== "saved" || r.whoFrom) return;
    const ai = await aiRead(w.orgId, l);
    if (ai) reads[l.id] = ai;
  }));
  let results: ReturnType<typeof fileMarketListings>["results"] = [];
  await onRecords(w.orgId, (s, now) => {
    const r = fileMarketListings(s, list, f, now, reads);
    results = r.results;
    return r.state;
  });
  return { success: true, message: marketMessage(results), results, openPath: "/leads/find" };
}

async function profile(db: Firestore, w: Who, b: Rec, now: Date) {
  const id = String(b.id ?? "").replace(/\D/g, "").slice(0, 40);
  if (!id) return { success: false, message: "No profile read." };
  const prev = w.helper.profile;
  await helpersOf(db, w.orgId).doc(w.helperId).set({ profile: { id, name: String(b.name ?? "").slice(0, 120), at: now.toISOString() } }, { merge: true });
  return { success: true, changed: !!prev && prev.id !== id };
}

async function unpair(db: Firestore, w: Who, now: Date) {
  await Promise.all([
    helpersOf(db, w.orgId).doc(w.helperId).set({ status: "removed", removedAt: now.toISOString() }, { merge: true }),
    db.doc(`helperKeys/${w.keyHash}`).delete(),
  ]);
  return { success: true };
}

/** The helperApi request handler. index.ts passes the salt used to hash addresses for the pairing limit. */
export function helperApiHandler(deps: { salt: () => Promise<string> }) {
  return async (req: Request, res: Response) => {
    const origin = req.get("origin");
    // Only the helper calls this, from its own background page (no web page can).
    if (origin && !origin.startsWith("chrome-extension://")) { res.status(403).json({ success: false, message: "Only the CoBunk helper can call this." }); return; }
    if (req.method !== "POST") { res.status(405).json({ success: false, message: "POST only" }); return; }
    if ((req.rawBody?.length ?? 0) > 200_000) { res.status(413).json({ success: false, message: "Too long." }); return; }
    const path = req.path.replace(/^\/+|\/+$/g, "");
    const b = (req.body && typeof req.body === "object" ? req.body : {}) as Rec;
    const db = getFirestore();
    const now = new Date();
    try {
      if (path === "pair") {
        const ipHash = sha256(`${await deps.salt()}|helper|${visitorIp(req)}`);
        if (!(await underLimit(db, `pair_${ipHash}`, RATES.pair, now))) { res.status(429).json({ success: false, message: "Too many tries. Wait a few minutes." }); return; }
        const r = await pair(db, b, now);
        res.status(r.status).json(r.body);
        return;
      }
      const key = bearer(req.get("authorization"));
      const w = key ? await whoIs(db, key) : null;
      if (!w) { res.status(401).json({ success: false, code: "UNPAIRED", message: "This computer was removed from CoBunk. Pair it again." }); return; }
      if (!(await underLimit(db, `${path === "post-action" ? "menu" : "api"}_${w.keyHash.slice(0, 32)}`, rateOf(path), now))) { res.status(429).json({ success: false, message: "Slow down a little." }); return; }
      switch (path) {
        case "hello": {
          const h = await checkIn(db, w, b, now);
          const [org, st] = await Promise.all([db.doc(`orgs/${w.orgId}`).get(), stateRef(db, w.orgId).get()]);
          const s = (st.data() ?? {}) as HelperState;
          res.json({ success: true, deviceName: h.name, businessName: String(org.data()?.name ?? ""), halted: s.halt?.reason ?? null, today: countsToday(s, s.zone ?? "America/New_York", now), workProfile: h.profile ?? null, latest: HELPER_VERSION });
          return;
        }
        case "next": res.json(await next(db, w, b, now)); return;
        case "job-check": res.json(await jobCheck(db, w, b, now)); return;
        case "submit": res.json(await submit(db, w, b, now)); return;
        case "report": { const r = await report(db, w, b, now); res.status(r.status).json(r.body); return; }
        case "post-action": res.json(await postAction(db, w, b)); return;
        case "market-search": res.json(await marketSearch(db, w)); return;
        case "market-save": res.json(await marketSave(w, b)); return;
        case "profile": res.json(await profile(db, w, b, now)); return;
        case "unpair": res.json(await unpair(db, w, now)); return;
        default: res.status(404).json({ success: false, message: "No such step." });
      }
    } catch (e) {
      logger.error("helperApi failed", { path, error: String(e) });
      res.status(500).json({ success: false, message: "CoBunk had a problem. The helper tries again in a minute." });
    }
  };
}

// ---------- the office ----------

async function roleIn(orgId: unknown, uid: string | undefined): Promise<{ orgId: string; uid: string; role: string; name: string }> {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (typeof orgId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(orgId)) throw new HttpsError("invalid-argument", "Which company?");
  const m = (await getFirestore().doc(`orgs/${orgId}/members/${uid}`).get()).data();
  if (!m) throw new HttpsError("permission-denied", "Only people on the team can do that.");
  return { orgId, uid, role: String(m.role ?? ""), name: String(m.name ?? m.email ?? "someone") };
}

const OWNER_ONLY: Record<string, string> = { code: "pair a computer", remove: "remove a computer", resume: "resume the helper" };

export const helperOffice = onCall({ maxInstances: 5, timeoutSeconds: 60, memory: "512MiB" }, async (req) => {
  const d = (req.data ?? {}) as Rec;
  const action = String(d.action ?? "");
  const me = await roleIn(d.orgId, req.auth?.uid);
  const what = action === "code" ? "pair" : action === "dismissShare" ? "cancel" : action;
  if (!mayDo(me.role, what)) throw new HttpsError("permission-denied", OWNER_ONLY[action] ? `Only an owner can ${OWNER_ONLY[action]}.` : "Your role can't do that.");
  const db = getFirestore();
  const now = new Date();
  const sRef = stateRef(db, me.orgId);

  if (action === "code") {
    const active = await helpersOf(db, me.orgId).where("status", "==", "active").count().get();
    if (active.data().count >= MAX_HELPERS) throw new HttpsError("failed-precondition", PAIR_MESSAGES.full);
    const code = newCode();
    const doc: CodeDoc = { orgId: me.orgId, createdBy: me.uid, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + CODE_TTL_MS).toISOString() };
    await db.doc(`helperCodes/${sha256(code)}`).set(doc);
    // The pace and the night are counted in the business's time, from the company profile's state.
    const { state } = await loadState(me.orgId);
    await sRef.set({ zone: businessZone(state) }, { merge: true });
    return { code: showCode(code), expiresAt: doc.expiresAt };
  }
  if (action === "remove") {
    const helperId = String(d.helperId ?? "");
    const ref = helpersOf(db, me.orgId).doc(helperId);
    if (!helperId || !(await ref.get()).exists) throw new HttpsError("not-found", "That computer isn't paired.");
    const keys = await db.collection("helperKeys").where("helperId", "==", helperId).get();
    await Promise.all([ref.set({ status: "removed", removedAt: now.toISOString() }, { merge: true }), ...keys.docs.filter((k) => k.data().orgId === me.orgId).map((k) => k.ref.delete())]);
    return { ok: true };
  }
  if (action === "stop") {
    await db.runTransaction(async (tx) => {
      const st = ((await tx.get(sRef)).data() ?? {}) as HelperState;
      if (!st.halt) tx.set(sRef, clean({ ...st, halt: { at: now.toISOString(), reason: `Stopped in CoBunk by ${me.name}`, by: "office" } }));
    });
    return { ok: true };
  }
  if (action === "resume") {
    await db.runTransaction(async (tx) => {
      const st = ((await tx.get(sRef)).data() ?? {}) as HelperState;
      tx.set(sRef, clean(resumeFrom(st, now)));
    });
    await onRecords(me.orgId, (s) => (postingOf(s).halted ? resumePosting(s) : s));
    return { ok: true };
  }
  if (action === "runNow") {
    const kind = String(d.kind ?? "") as JobKind;
    if (!JOB_KINDS.includes(kind)) throw new HttpsError("invalid-argument", "Run what?");
    const open = await openJobs(db, me.orgId);
    // Steps with nothing to say (read notifications, read your groups, check the profile) are queued here.
    if (!open.some((j) => j.kind === kind) && (kind === "notifs" || kind === "import" || kind === "profile")) {
      const ref = jobsOf(db, me.orgId).doc();
      await ref.set(newJob(ref, kind, {}, me.uid, now));
    }
    await sRef.set({ runNow: { [kind]: { at: now.toISOString(), by: me.uid } } }, { merge: true });
    return { ok: true };
  }
  if (action === "queue") {
    const kind = String(d.kind ?? "") as JobKind;
    if (!JOB_KINDS.includes(kind)) throw new HttpsError("invalid-argument", "Queue what?");
    const read = readPayload(kind, d.payload, me.orgId);
    if ("problem" in read) throw new HttpsError("invalid-argument", read.problem);
    const ref = jobsOf(db, me.orgId).doc();
    // Pressing Queue on words the team can read is the approval: the helper presses Post for these.
    const approval = PRESSES.has(kind) ? { approvedBy: me.uid, approvedAt: now.toISOString() } : {};
    await ref.set(clean(newJob(ref, kind, read.payload, me.uid, now, { ...approval, unpaced: d.runNow === true ? true : undefined })));
    if (typeof d.shareId === "string" && d.shareId) await db.doc(`orgs/${me.orgId}/helperShares/${d.shareId}`).set({ usedAt: now.toISOString() }, { merge: true });
    return { jobId: ref.id };
  }
  if (action === "cancel") {
    const jobId = String(d.jobId ?? "");
    const ref = jobsOf(db, me.orgId).doc(jobId || "-");
    const r = await db.runTransaction(async (tx) => {
      const j = (await tx.get(ref)).data() as HelperJobDoc | undefined;
      if (!j) return "That job isn't there.";
      if (j.status === "submitted") return "The helper is pressing it right now. It can't be taken back.";
      if (j.status !== "queued" && j.status !== "leased") return null;
      tx.set(ref, { status: "canceled", doneAt: now.toISOString(), detail: `Taken back by ${me.name}` }, { merge: true });
      return null;
    });
    if (r) throw new HttpsError("failed-precondition", r);
    return { ok: true };
  }
  if (action === "dismissShare") {
    const id = String(d.shareId ?? "");
    if (id) await db.doc(`orgs/${me.orgId}/helperShares/${id}`).delete();
    return { ok: true };
  }
  throw new HttpsError("invalid-argument", "What should it do?");
});
