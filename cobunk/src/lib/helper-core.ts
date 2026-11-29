// The CoBunk helper's core rules, with no server or browser imports: the server functions
// (functions/src/helper-fn.ts) decide with these, and the app shows the same answers.
//
//   Pairing    The office makes a one-time code (15 minutes, at most 5 computers). The helper
//              trades it for a 32-byte key it keeps in Chrome. The server keeps only SHA-256
//              hashes of both, so a copy of the database can't pair or act as a computer.
//   Jobs       The server hands out one job at a time (/next), in a fixed order, to one computer
//              (a lease). Each job's page work is in the extension's actions.js.
//   Pacing     5–10 random minutes between actions, at most 6 an hour, nothing 22:00–07:00 in the
//              business's time, and daily limits. Shared by every computer of a company.
//   Publish    Before pressing Post, the helper asks /submit, which says yes once per job. The
//              helper marks the job "pressed" first, so a retry after a crash says "maybe sent"
//              and is never pressed twice.
//   Warnings   Any Facebook warning halts the company and alerts the office. Only an owner can
//              resume, and automatic steps stay off for 24 hours after.

// ---------- pairing ----------

export const CODE_TTL_MS = 15 * 60_000;
export const MAX_HELPERS = 5;
export const CODE_LENGTH = 8;
/** No 0/O, 1/I: a code is read off a screen and typed in. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const KEY_BYTES = 32;
export const NAME_MAX = 40;

/** A pairing code from random bytes (one character per byte). */
export function codeFrom(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return s;
}

/** What someone typed, as a code: "abcd-efgh " → "ABCDEFGH". Null when it can't be one. */
export function readCode(raw: unknown): string | null {
  const s = String(raw ?? "").toUpperCase().replace(/[\s-]/g, "");
  if (s.length !== CODE_LENGTH) return null;
  for (const c of s) if (!CODE_ALPHABET.includes(c)) return null;
  return s;
}

/** "ABCD-EFGH", for showing. */
export const showCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** A key as the helper sends it (base64url of 32 bytes). */
export const okKey = (k: unknown): k is string => typeof k === "string" && k.length >= 30 && k.length <= 200 && /^[A-Za-z0-9_-]+$/.test(k);

/** The computer's name as typed in the popup. */
export function cleanName(raw: unknown): string {
  return String(raw ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX) || "This computer";
}

/** helperCodes/{sha256(code)}. */
export type CodeDoc = { orgId: string; expiresAt: string; usedAt?: string; createdBy: string; createdAt: string };

export const PAIR_MESSAGES = {
  bad: "That code isn't right. Make a new one in CoBunk › Settings › CoBunk helper.",
  used: "That code was used already. Make a new one in CoBunk.",
  old: "That code is more than 15 minutes old. Make a new one in CoBunk.",
  full: `This company has ${MAX_HELPERS} computers paired already. Remove one in CoBunk first.`,
} as const;

/** Why a code can't pair a computer, or null when it can. */
export function pairProblem(code: CodeDoc | undefined, now: Date, activeHelpers: number): string | null {
  if (!code) return PAIR_MESSAGES.bad;
  if (code.usedAt) return PAIR_MESSAGES.used;
  if (new Date(code.expiresAt).getTime() <= now.getTime()) return PAIR_MESSAGES.old;
  if (activeHelpers >= MAX_HELPERS) return PAIR_MESSAGES.full;
  return null;
}

/** orgs/{orgId}/helpers/{id}: one paired computer. */
export type HelperDoc = {
  id: string;
  name: string;
  status: "active" | "removed";
  version: string;
  pairedAt: string;
  pairedBy: string;
  lastSeenAt?: string;
  /** What the computer said on its last check-in: running, or stopped from its popup. */
  running?: boolean;
  /** The Facebook profile signed in on that computer, once the helper read it. */
  profile?: { id: string; name: string; at: string };
  removedAt?: string;
};

// ---------- versions ----------

export const HELPER_VERSION = "2.0.0";
/** The oldest helper that can do each job. A computer with an older one gets nothing it can't do. */
export const MIN_VERSIONS: Record<JobKind, string> = {
  profile: "2.0.0", search: "2.0.0", import: "2.0.0", check: "2.0.0", post: "2.0.0", thread: "2.0.0",
  join: "2.0.0", answers: "2.0.0", cancel: "2.0.0", leave: "2.0.0", watch: "2.0.0", reply: "2.0.0", notifs: "2.0.0",
};

/** a >= b, for "1.10.0"-style versions. */
export function versionAtLeast(a: string | undefined, b: string): boolean {
  const pa = String(a ?? "0").split(".").map((x) => parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0;
  }
  return true;
}

// ---------- the status dot ----------

/** A computer is "connected" when it checked in this recently (it checks in every minute). */
export const ONLINE_MS = 10 * 60_000;

export type Dot = { tone: "green" | "amber" | "red" | "grey"; text: string };

/** The dot by "CoBunk helper": from the last check-in of each computer and the company's stop. */
export function helperDot(helpers: Pick<HelperDoc, "status" | "lastSeenAt" | "running">[], halted: boolean, now: Date): Dot {
  const active = helpers.filter((h) => h.status === "active");
  if (!active.length) return { tone: "grey", text: "No helper connected" };
  if (halted) return { tone: "red", text: "Helper stopped" };
  const online = active.filter((h) => h.lastSeenAt && now.getTime() - new Date(h.lastSeenAt).getTime() < ONLINE_MS);
  if (online.some((h) => h.running !== false)) return { tone: "green", text: "Helper connected" };
  if (online.length) return { tone: "red", text: "Helper stopped" };
  return { tone: "amber", text: "Helper offline" };
}

// ---------- jobs ----------

export type JobKind =
  | "profile" // read which Facebook profile is signed in
  | "search" // search Facebook for groups
  | "import" // read the groups you've joined
  | "check" // a group's About page and recent posts
  | "post" // a room ad in a group, photos and all: the helper presses Post (approved by the team)
  | "thread" // the weekly comment on a group's housing thread (approved)
  | "join" // ask to join a group
  | "answers" // answer a group's join questions (approved)
  | "cancel" // cancel a join request
  | "leave" // leave a group
  | "watch" // read the comments on a post that went up
  | "reply" // reply to one comment (approved)
  | "notifs"; // read Facebook notifications

export const JOB_KINDS: JobKind[] = ["profile", "search", "import", "check", "post", "thread", "join", "answers", "cancel", "leave", "watch", "reply", "notifs"];

/** Jobs that press something people see (a post, a comment, a reply, answers): /submit must say yes first. */
export const PRESSES: ReadonlySet<JobKind> = new Set<JobKind>(["post", "thread", "answers", "reply"]);

export const JOB_LABEL: Record<JobKind, string> = {
  profile: "Check the Facebook profile", search: "Search for groups", import: "Read your groups", check: "Check a group",
  post: "Post a room ad", thread: "Comment on the weekly thread", join: "Ask to join", answers: "Answer join questions",
  cancel: "Cancel a join request", leave: "Leave a group", watch: "Read comments", reply: "Reply to a comment", notifs: "Read notifications",
};

/**
 *   queued     waiting for a computer
 *   leased     a computer is doing it (until lease.until)
 *   submitted  /submit said yes: the helper is pressing it now
 *   done       finished (result says how)
 *   failed     didn't work; it tries again once after 30 minutes, then stays failed
 *   uncertain  it may have gone up: someone should look on Facebook. Never tried again.
 *   canceled   the team took it back, or pressed Stop
 */
export type JobStatus = "queued" | "leased" | "submitted" | "done" | "failed" | "uncertain" | "canceled";

/** orgs/{orgId}/helperJobs/{id}. Only the functions write it. */
export type HelperJobDoc = {
  id: string;
  kind: JobKind;
  status: JobStatus;
  /** What the page needs: the group's link, the post's text, the photos' storage paths, the reply… */
  payload: Record<string, unknown>;
  createdAt: string;
  /** Who asked for it in CoBunk (their uid), or "auto" for the helper's own steps. */
  by: string;
  /** For post, thread, answers and reply: who approved the words (their uid) and when. */
  approvedBy?: string;
  approvedAt?: string;
  /** Not before this time (a retry waits 30 minutes). */
  notBefore?: string;
  lease?: { helperId: string; until: string };
  attempts: number;
  /** When /submit said yes. From then on a failure is "uncertain", never a retry. */
  submitAt?: string;
  /** Run now: ignores the gap, the daily limits, the night and a pause (not a halt). */
  unpaced?: true;
  outcome?: string;
  detail?: string;
  result?: Record<string, unknown>;
  doneAt?: string;
  doneBy?: string;
};

export const LEASE_MS = 10 * 60_000;
export const SUBMIT_LEASE_MS = 15 * 60_000;
export const MAX_ATTEMPTS = 2;
export const RETRY_MS = 30 * 60_000;
/** How long the helper gives one job before it gives up on it. Searches read more pages. */
export const JOB_TIMEOUT_MS: Record<JobKind, number> = Object.fromEntries(JOB_KINDS.map((k) => [k, k === "search" || k === "import" || k === "thread" ? 9 * 60_000 : 5 * 60_000])) as Record<JobKind, number>;

/** Held by someone right now. */
export function leaseLive(j: Pick<HelperJobDoc, "status" | "lease">, now: Date): boolean {
  return (j.status === "leased" || j.status === "submitted") && !!j.lease && new Date(j.lease.until).getTime() > now.getTime();
}

/** A job a computer may take now (not counting pacing): queued and due, or a lapsed lease nobody pressed. */
export function takeable(j: HelperJobDoc, now: Date): boolean {
  if (j.status === "queued") return !j.notBefore || new Date(j.notBefore).getTime() <= now.getTime();
  if (j.status === "leased") return !leaseLive(j, now) && !j.submitAt && j.attempts < MAX_ATTEMPTS;
  return false;
}

/** A lapsed lease after /submit said yes: it may have gone up, so it's never handed out again. */
export const lapsedAfterSubmit = (j: HelperJobDoc, now: Date) => j.status === "submitted" && !leaseLive(j, now);

// ---------- pacing ----------

export const PACE = {
  gapMinMinutes: 5,
  gapMaxMinutes: 10,
  perHour: 6,
  quietFrom: 22,
  quietTo: 7,
  restHours: 24,
} as const;

/**
 * Daily limits, per company, counted in the business's day. Posts follow Settings (group posts
 * a day). Reading jobs are generous: they press nothing.
 */
export const DAY_LIMITS: Record<JobKind, number> = {
  profile: 20, search: 10, import: 4, check: 40, post: 5, thread: 10, join: 5, answers: 5, cancel: 10, leave: 10, watch: 40, reply: 20, notifs: 12,
};

/** orgs/{orgId}/helper/state: the company's pace, stop and run-now flags. Only the functions write it. */
export type HelperState = {
  /** When the helper last queued each of its own steps. */
  autoAt?: Partial<Record<JobKind, string>>;
  /** The next paced action may start at this time (5–10 minutes after the last one). */
  nextActionAt?: string;
  /** The business day `counts` is for (YYYY-MM-DD in the business's time). */
  day?: string;
  counts?: Partial<Record<JobKind, number>>;
  /** When the last paced actions started (the newest few), for "6 an hour". */
  recent?: string[];
  /** Stopped: by a Facebook warning (device set) or by someone in the office. */
  halt?: { at: string; reason: string; by: "warning" | "office"; helperId?: string };
  /** After a warning is resumed: automatic steps wait until then. Asked-for work and approved posts still go. */
  restUntil?: string;
  /** "Run now" pressed for a kind: its next job ignores pacing. */
  runNow?: Partial<Record<JobKind, { at: string; by: string }>>;
  /** The time zone the pace, the night and the day are counted in. */
  zone?: string;
  /** Day the office alert for "offline" was last sent. */
  offlineAlertDay?: string;
};

/** The hour and day in a time zone. */
export function zoned(zone: string, at: Date): { hour: number; day: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { hour: Number(get("hour")) % 24, day: `${get("year")}-${get("month")}-${get("day")}` };
}

/** 22:00 up to 07:00 in the business's time. */
export function isNight(zone: string, at: Date): boolean {
  const { hour } = zoned(zone, at);
  return hour >= PACE.quietFrom || hour < PACE.quietTo;
}

/** Counts for today, in the business's day (yesterday's are dropped). */
export function countsToday(st: HelperState, zone: string, now: Date): Partial<Record<JobKind, number>> {
  return st.day === zoned(zone, now).day ? st.counts ?? {} : {};
}

/** Why a paced action must wait, and until when; null when it can go now. */
export function paceWait(st: HelperState, now: Date): { until: string; why: string } | null {
  const t = now.getTime();
  if (st.nextActionAt && new Date(st.nextActionAt).getTime() > t) return { until: st.nextActionAt, why: "gap" };
  const hourAgo = t - 3600_000;
  const recent = (st.recent ?? []).map((x) => new Date(x).getTime()).filter((x) => x > hourAgo).sort((a, b) => a - b);
  if (recent.length >= PACE.perHour) return { until: new Date(recent[recent.length - PACE.perHour] + 3600_000).toISOString(), why: "hour" };
  return null;
}

/** The company's state after a paced action starts now: the next gap is 5–10 minutes (rand in [0,1)). */
export function afterAction(st: HelperState, kind: JobKind, zone: string, now: Date, rand: number, paced = true): HelperState {
  const day = zoned(zone, now).day;
  const counts = { ...countsToday(st, zone, now) };
  counts[kind] = (counts[kind] ?? 0) + 1;
  const next: HelperState = { ...st, day, counts };
  if (!paced) return next;
  const gap = PACE.gapMinMinutes + Math.min(0.999, Math.max(0, rand)) * (PACE.gapMaxMinutes - PACE.gapMinMinutes);
  const hourAgo = now.getTime() - 3600_000;
  return {
    ...next,
    nextActionAt: new Date(now.getTime() + gap * 60_000).toISOString(),
    recent: [...(st.recent ?? []).filter((x) => new Date(x).getTime() > hourAgo), now.toISOString()].slice(-PACE.perHour),
  };
}

// ---------- the fixed job order ----------

/**
 * The order jobs go in. Lower first; within a rank, oldest first.
 *   0 asked-for quick steps that press nothing anyone sees: leave, cancel a request
 *   1 replies the team approved, then answers to join questions
 *   2 posts and weekly thread comments (approved)
 *   3 reading what people said: notifications, comments on posts
 *   4 joining
 *   5 checking groups, reading your groups, the profile
 *   6 searching
 */
export const ORDER: Record<JobKind, number> = {
  leave: 0, cancel: 0, reply: 1, answers: 1, post: 2, thread: 2, notifs: 3, watch: 3, join: 4, check: 5, import: 5, profile: 5, search: 6,
};

/** Steps the helper starts by itself (the rest are asked for or approved by the team). Off for 24 hours after a warning. */
export const isAuto = (j: Pick<HelperJobDoc, "by">) => j.by === "auto";

export type NextContext = {
  now: Date;
  zone: string;
  state: HelperState;
  helperId: string;
  version: string;
  /** Today's group-post limit from Settings (DEFAULT_CAPS.groupsPerDay unless changed). */
  postsPerDay: number;
};

export type NextAnswer =
  | { job: HelperJobDoc; paced: boolean }
  | { job: null; halted: string }
  | { job: null; wait: string; nextDueAt?: string };

const WAIT = {
  none: "Nothing to do right now.",
  night: "Night in the business's time (22:00–07:00). Facebook work starts again at 7.",
  gap: "Waiting between actions, so the account looks like a person.",
  hour: "That's 6 actions this hour. The next one waits.",
  limit: "Today's limits are used up. More tomorrow.",
  version: "This computer's helper is too old for the waiting jobs. Load the new one.",
} as const;

/**
 * The job a computer gets now, by the fixed order. A halt stops everything. Run-now jobs skip
 * pacing, limits and the night. Otherwise: nothing at night, the gap and 6-an-hour wait, each
 * kind's daily limit, and automatic steps wait out the 24-hour rest after a warning.
 */
export function pickNext(jobs: HelperJobDoc[], c: NextContext): NextAnswer {
  if (c.state.halt) return { job: null, halted: c.state.halt.reason };
  const open = jobs.filter((j) => takeable(j, c.now)).sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.createdAt.localeCompare(b.createdAt));
  if (!open.length) {
    const later = jobs.filter((j) => j.status === "queued" && j.notBefore).map((j) => j.notBefore!).sort()[0];
    return { job: null, wait: WAIT.none, nextDueAt: later };
  }
  const fits = open.filter((j) => versionAtLeast(c.version, MIN_VERSIONS[j.kind]));
  if (!fits.length) return { job: null, wait: WAIT.version };

  const run = fits.find((j) => j.unpaced || c.state.runNow?.[j.kind]);
  if (run) return { job: run, paced: false };

  if (isNight(c.zone, c.now)) return { job: null, wait: WAIT.night };
  const wait = paceWait(c.state, c.now);
  if (wait) return { job: null, wait: WAIT[wait.why as "gap" | "hour"], nextDueAt: wait.until };

  const counts = countsToday(c.state, c.zone, c.now);
  const resting = !!c.state.restUntil && new Date(c.state.restUntil).getTime() > c.now.getTime();
  const limit = (k: JobKind) => (k === "post" ? c.postsPerDay : DAY_LIMITS[k]);
  const ok = fits.find((j) => (counts[j.kind] ?? 0) < limit(j.kind) && !(resting && isAuto(j)));
  if (!ok) return { job: null, wait: WAIT.limit };
  return { job: ok, paced: true };
}

/** The job once a computer takes it. */
export function lease(j: HelperJobDoc, helperId: string, now: Date): HelperJobDoc {
  return { ...j, status: "leased", lease: { helperId, until: new Date(now.getTime() + LEASE_MS).toISOString() }, attempts: j.attempts + 1 };
}

// ---------- the publish gate ----------

export type SubmitAnswer = { ok: true; job: HelperJobDoc } | { ok: false; code: "NOT_HELD" | "ALREADY_SUBMITTED" | "NOT_A_PRESS" | "HALTED" | "NOT_APPROVED"; message: string };

/**
 * /submit: may this computer press Post (or Reply, Comment, Submit answers) for this job, now?
 * Yes once per job: only the computer holding a live lease, only for an approved job, never twice,
 * never while the company is stopped. A yes stretches the lease to 15 minutes for the pressing.
 */
export function submitDecision(j: HelperJobDoc | undefined, helperId: string, halted: boolean, now: Date): SubmitAnswer {
  if (!j || j.lease?.helperId !== helperId || !leaseLive(j, now)) return { ok: false, code: "NOT_HELD", message: "This computer doesn't hold that job any more." };
  if (!PRESSES.has(j.kind)) return { ok: false, code: "NOT_A_PRESS", message: "That job doesn't press anything." };
  if (j.submitAt || j.status === "submitted") return { ok: false, code: "ALREADY_SUBMITTED", message: "That one was pressed already." };
  if (!j.approvedAt) return { ok: false, code: "NOT_APPROVED", message: "Nobody approved that one in CoBunk." };
  if (halted) return { ok: false, code: "HALTED", message: "The helper is stopped." };
  const at = now.toISOString();
  return { ok: true, job: { ...j, status: "submitted", submitAt: at, lease: { helperId, until: new Date(now.getTime() + SUBMIT_LEASE_MS).toISOString() } } };
}

export type Report = {
  outcome: string;
  detail?: string;
  /** The helper had marked the job pressed before (a retry, or a crash after pressing). */
  maybeSent?: boolean;
  result?: Record<string, unknown>;
};

/** Outcomes that mean it worked. Everything else is a failure (or a warning). */
export const GOOD_OUTCOMES = new Set([
  "posted", "pending_approval", "already_there", "joined", "requested", "needs_answers", "answered", "canceled", "left", "not_member",
  "read", "replied", "found", "imported", "checked", "no_thread",
]);

/**
 * What a job becomes after a report. A job that may have been pressed (the server said yes, or
 * the helper says maybe) and didn't clearly work is "uncertain": it's never tried again, since a
 * second press could post twice. Otherwise a failure is tried once more after 30 minutes.
 */
export function afterReport(j: HelperJobDoc, r: Report, helperId: string, now: Date): HelperJobDoc {
  const at = now.toISOString();
  const base = { ...j, outcome: r.outcome, detail: r.detail?.slice(0, 500), result: r.result, lease: undefined, doneAt: at, doneBy: helperId };
  const pressed = !!j.submitAt || !!r.maybeSent;
  if (GOOD_OUTCOMES.has(r.outcome)) return { ...base, status: "done" };
  if (r.outcome === "blocked") return { ...base, status: pressed ? "uncertain" : "failed" };
  if (pressed) return { ...base, status: "uncertain" };
  if (r.outcome !== "stopped" && j.attempts < MAX_ATTEMPTS) return { ...base, status: "queued", notBefore: new Date(now.getTime() + RETRY_MS).toISOString(), doneAt: undefined, doneBy: undefined };
  return { ...base, status: r.outcome === "stopped" ? "canceled" : "failed" };
}

/** Only the computer that holds the job may report on it. */
export const mayReport = (j: HelperJobDoc | undefined, helperId: string) =>
  !!j && (j.status === "leased" || j.status === "submitted") && j.lease?.helperId === helperId;

// ---------- warnings and the stop ----------

/** The company after a Facebook warning on one computer. */
export function haltFor(st: HelperState, helperName: string, detail: string, helperId: string, now: Date): HelperState {
  return { ...st, halt: { at: now.toISOString(), reason: `${helperName}: ${detail}`.slice(0, 200), by: "warning", helperId } };
}

/** Resume (owners only). After a warning, automatic steps rest for 24 hours. */
export function resumeFrom(st: HelperState, now: Date): HelperState {
  const { halt, ...rest } = st;
  if (!halt) return st;
  return halt.by === "warning" ? { ...rest, restUntil: new Date(now.getTime() + PACE.restHours * 3600_000).toISOString() } : rest;
}

/** Who may do what from the office. */
export const OFFICE_RULES = {
  /** Pair, remove, resume after a stop: owners. */
  owner: new Set(["pair", "remove", "resume"]),
  /** Stop, run now, queue jobs, approve: anyone on the team but bookkeepers. */
  team: new Set(["stop", "runNow", "queue", "approve", "cancel"]),
} as const;

export function mayDo(role: string | undefined, what: string): boolean {
  if (role === "owner") return true;
  if (OFFICE_RULES.owner.has(what)) return false;
  return OFFICE_RULES.team.has(what) && (role === "va" || role === "manager");
}

// ---------- in-page menu ----------

export type PostAction = "share" | "lead" | "reply" | "group";
export const POST_ACTIONS: PostAction[] = ["share", "lead", "reply", "group"];
export const POST_ACTION_LABEL: Record<PostAction, string> = { share: "Share to groups", lead: "Save as lead", reply: "Suggest a reply", group: "Add this group" };

export type MenuPost = { postUrl?: string; author?: string; authorUrl?: string; text: string; groupUrl?: string; groupName?: string };

/** The post the menu sends, cleaned. Null when there's nothing to go on. */
export function readMenuPost(raw: unknown): MenuPost | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fbUrl = (x: unknown) => {
    const s = String(x ?? "").trim();
    try {
      const u = new URL(s);
      return u.protocol === "https:" && /(^|\.)facebook\.com$/.test(u.hostname) ? `${u.origin}${u.pathname}` : undefined;
    } catch {
      return undefined;
    }
  };
  const p: MenuPost = {
    postUrl: fbUrl(o.postUrl),
    author: String(o.author ?? "").trim().slice(0, 120) || undefined,
    authorUrl: fbUrl(o.authorUrl),
    text: String(o.text ?? "").trim().slice(0, 3000),
    groupUrl: fbUrl(o.groupUrl),
    groupName: String(o.groupName ?? "").trim().slice(0, 160) || undefined,
  };
  return p.text || p.groupUrl || p.postUrl ? p : null;
}

/** A Facebook group's link, as CoBunk keeps it: https://www.facebook.com/groups/<id or name>/ */
export function groupLink(url: string | undefined): string | null {
  const m = /^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/([^/?#]+)/i.exec(String(url ?? ""));
  return m ? `https://www.facebook.com/groups/${m[1]}/` : null;
}

// ---------- what each job carries ----------

export const TEXT_LIMITS = { post: 2000, thread: 1000, reply: 1000, query: 100, answer: 500 } as const;
export const PHOTOS_MAX = 4;

const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");

/** A job's payload as the office sends it, cleaned; or the reason it can't go. */
export function readPayload(kind: JobKind, raw: unknown, orgId: string): { payload: Record<string, unknown> } | { problem: string } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const group = groupLink(str(o.url));
  const groupId = str(o.groupId).slice(0, 80) || undefined;
  const needGroup = () => (group ? null : "Which group? Its link starts https://www.facebook.com/groups/.");
  const fbPost = (u: unknown) => readMenuPost({ postUrl: u, text: "x" })?.postUrl;
  const answers = Array.isArray(o.answers) ? o.answers.slice(0, 10).map((a) => str(a).slice(0, TEXT_LIMITS.answer)) : [];
  switch (kind) {
    case "profile": case "import": case "notifs":
      return { payload: {} };
    case "search": {
      const query = str(o.query).slice(0, TEXT_LIMITS.query);
      return query ? { payload: { query } } : { problem: "What should it search for?" };
    }
    case "check": case "cancel": case "leave":
      return needGroup() ? { problem: needGroup()! } : { payload: { url: group, groupId } };
    case "join":
      return needGroup() ? { problem: needGroup()! } : { payload: { url: group, groupId, answers } };
    case "answers":
      if (needGroup()) return { problem: needGroup()! };
      return answers.some(Boolean) ? { payload: { url: group, groupId, answers } } : { problem: "Write the answers first." };
    case "post": case "thread": {
      if (needGroup()) return { problem: needGroup()! };
      const max = kind === "post" ? TEXT_LIMITS.post : TEXT_LIMITS.thread;
      const text = str(o.text);
      if (!text) return { problem: "Write the post first." };
      if (text.length > max) return { problem: `That's more than ${max} characters.` };
      const photos = Array.isArray(o.photos) ? o.photos : [];
      if (photos.length > PHOTOS_MAX || !photos.every((p) => typeof p === "string" && p.startsWith(`orgs/${orgId}/`) && !p.includes("..") && !p.startsWith(`orgs/${orgId}/fromMembers/`) && p.length < 400)) {
        return { problem: `Up to ${PHOTOS_MAX} of the house's own photos.` };
      }
      const bedIds = Array.isArray(o.bedIds) ? o.bedIds.filter((b): b is string => typeof b === "string").slice(0, 20) : undefined;
      return { payload: { url: group, groupId, text, photos: kind === "post" ? photos : [], topic: str(o.topic) || undefined, houseId: str(o.houseId) || undefined, bedIds } };
    }
    case "watch": {
      const postUrl = fbPost(o.postUrl);
      return postUrl ? { payload: { postUrl, publishId: str(o.publishId) || undefined } } : { problem: "Which post?" };
    }
    case "reply": {
      const postUrl = fbPost(o.postUrl);
      const text = str(o.text);
      if (!postUrl) return { problem: "Which post?" };
      if (!text) return { problem: "Write the reply first." };
      if (text.length > TEXT_LIMITS.reply) return { problem: `That's more than ${TEXT_LIMITS.reply} characters.` };
      return { payload: { postUrl, text, commentId: str(o.commentId).slice(0, 200) || undefined, commentAuthor: str(o.commentAuthor).slice(0, 120) || undefined, commentText: str(o.commentText).slice(0, 500) || undefined } };
    }
  }
}

// ---------- the helper's own steps ----------

/** How often the helper reads notifications by itself, and how long it keeps reading a post's comments. */
export const AUTO = { notifsEveryMs: 3 * 3600_000, profileEveryMs: 24 * 3600_000, watchAfterMs: 2 * 3600_000, watchEveryMs: 6 * 3600_000, watchForMs: 3 * 86_400_000 } as const;

/**
 * Automatic steps due now: the profile check (when unknown or a day old) and notifications every
 * 3 hours. Not while stopped or resting after a warning, and only if none is waiting already.
 */
export function autoDue(st: HelperState, helper: Pick<HelperDoc, "profile">, open: Pick<HelperJobDoc, "kind" | "status">[], now: Date): JobKind[] {
  if (st.halt || (st.restUntil && new Date(st.restUntil).getTime() > now.getTime())) return [];
  const waiting = (k: JobKind) => open.some((j) => j.kind === k && (j.status === "queued" || j.status === "leased"));
  const since = (k: JobKind) => now.getTime() - new Date(st.autoAt?.[k] ?? 0).getTime();
  const due: JobKind[] = [];
  const profileOld = !helper.profile || now.getTime() - new Date(helper.profile.at).getTime() >= AUTO.profileEveryMs;
  if (profileOld && since("profile") >= AUTO.profileEveryMs / 4 && !waiting("profile")) due.push("profile");
  if (since("notifs") >= AUTO.notifsEveryMs && !waiting("notifs")) due.push("notifs");
  return due;
}

/** After a watch: read the comments again in 6 hours, for 3 days after the post went up. */
export function nextWatch(postedAt: string | undefined, now: Date): string | null {
  const t = now.getTime() + AUTO.watchEveryMs;
  return postedAt && t - new Date(postedAt).getTime() <= AUTO.watchForMs ? new Date(t).toISOString() : null;
}
