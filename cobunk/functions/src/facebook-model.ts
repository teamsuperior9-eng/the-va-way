// The company's own Facebook Page: the pure parts of functions/src/facebook.ts, with tests.
//
// How it works (Meta's Facebook Login for Business and the Pages API):
//   1. An owner presses Connect in Settings › Integrations. facebookConnect makes a one-time state
//      (facebookOAuth/{state}, 10 minutes) and sends them to Meta's sign-in dialog, asking only for the
//      Page permissions below.
//   2. Meta sends them back to facebookOAuth with a code. The function trades it for a long-lived user
//      token, then asks for the Pages they manage. A Page token got from a long-lived user token does
//      not expire. The tokens are sealed (AES-256-GCM, TWILIO_CRED_KEY) in facebookAccounts/{orgId},
//      which no rule allows. The browser never sees a token.
//   3. With one Page it's connected; with several, the owner picks one in the app (facebookPickPage).
//   4. facebookPost puts up one post, with up to 4 photos, when a team member presses Post.
//
// Before other companies can connect, the Meta app needs App Review for pages_manage_posts (and
// pages_read_engagement, pages_show_list) and Business Verification. Until then only people with a
// role on the Meta app can connect (Development mode).

import { FAIR_HOUSING } from "./ai";

/** Meta's Graph API version CoBunk was written against. Meta keeps each version for about two years. */
export const GRAPH_VERSION = "v24.0";
export const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
export const DIALOG = `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`;
/** Only what posting on the Page needs. */
export const SCOPES = ["pages_show_list", "pages_manage_posts", "pages_read_engagement"] as const;

export const STATE_MINUTES = 10;
export const PAGE_POSTS_PER_DAY = 10;
export const POST_MAX = 2000;
export const PHOTOS_MAX = 4;
export const PHOTO_BYTES_MAX = 8_000_000;

export function oauthUrl(appId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, state, response_type: "code", scope: SCOPES.join(",") });
  return `${DIALOG}?${q.toString()}`;
}

export type OAuthState = { orgId: string; uid: string; back: string; createdAt: string };

/** Why a returned state can't be used, or null. Each state works once, for 10 minutes. */
export function stateProblem(doc: OAuthState | undefined, now: Date): string | null {
  if (!doc || !doc.orgId || !doc.back) return "That Facebook sign-in link was already used or isn't from CoBunk. Press Connect again.";
  const age = now.getTime() - new Date(doc.createdAt).getTime();
  if (!(age >= 0 && age <= STATE_MINUTES * 60_000)) return "That Facebook sign-in took longer than 10 minutes. Press Connect again.";
  return null;
}

export type PageChoice = { id: string; name: string; token: string };

/** The Pages from GET /me/accounts that this person can post on. */
export function readPages(json: unknown): PageChoice[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  return data
    .map((p) => p as { id?: unknown; name?: unknown; access_token?: unknown; tasks?: unknown })
    .filter((p) => typeof p.id === "string" && /^\d{1,30}$/.test(p.id) && typeof p.access_token === "string" && p.access_token.length > 10)
    .filter((p) => !Array.isArray(p.tasks) || p.tasks.includes("CREATE_CONTENT") || p.tasks.includes("MANAGE"))
    .map((p) => ({ id: p.id as string, name: String(p.name ?? "Your Page").slice(0, 120), token: p.access_token as string }));
}

/** Where to send the owner back to in the app after Meta's dialog. */
export function backUrl(origin: string, result: "connected" | "pick" | "error", detail?: string): string {
  const q = new URLSearchParams({ facebook: result, ...(detail ? { why: detail.slice(0, 200) } : {}) });
  return `${origin.replace(/\/+$/, "")}/settings/integrations?${q.toString()}`;
}

const ENDORSE = /\b((va|hud|government|federal(ly)?|state|city|county)[- ](approved|endorsed|backed|certified|sanctioned|sponsored)|approved by (the )?(va|hud|government))\b/i;
const GUARANTEE = /\bguarant(ee|eed|ees|y)\b/i;
const CARE = /\b(24\/7 (care|supervision)|personal care|medical care|care (home|facility)|supervised)\b/i;

/**
 * What's wrong with a post, or an empty list. The app runs the full fair housing check before Post is
 * pressed; the server checks again so nothing that fails it goes up.
 */
export function postProblems(text: string): string[] {
  const out: string[] = [];
  if (!text.trim()) out.push("The post is empty.");
  if (text.length > POST_MAX) out.push(`Keep the post under ${POST_MAX} characters.`);
  if (FAIR_HOUSING.test(text)) out.push("It says who would or wouldn't live there by a protected trait. Describe the room, not the person.");
  if (ENDORSE.test(text)) out.push("It claims an approval or endorsement. Take it out.");
  if (GUARANTEE.test(text)) out.push("It makes a guarantee. Take it out.");
  if (CARE.test(text)) out.push("CoBunk homes don't offer care or supervision. Take it out.");
  return out;
}

/** Photos for a Page post: the company's own stored files, never a member's. */
export function photoPathsOk(orgId: string, paths: unknown): string[] | null {
  if (paths === undefined) return [];
  if (!Array.isArray(paths) || paths.length > PHOTOS_MAX) return null;
  const ok = paths.every((p) => typeof p === "string" && p.startsWith(`orgs/${orgId}/`) && !p.includes("..") && !p.startsWith(`orgs/${orgId}/fromMembers/`) && p.length < 400);
  return ok ? (paths as string[]) : null;
}

/** A post's link: Meta's permalink when it gives one, otherwise built from the post id ("<page>_<post>"). */
export function permalinkOf(postId: string, permalink?: unknown): string {
  if (typeof permalink === "string" && /^https:\/\/(www\.)?facebook\.com\//.test(permalink)) return permalink;
  const [page, post] = postId.split("_");
  return post ? `https://www.facebook.com/${page}/posts/${post}` : `https://www.facebook.com/${postId}`;
}

/** Meta's error, said plainly. */
export function graphError(json: unknown): string {
  const e = (json as { error?: { message?: unknown; code?: unknown; error_subcode?: unknown } })?.error;
  if (!e) return "Facebook didn't answer.";
  const code = Number(e.code);
  if (code === 190) return "Facebook signed CoBunk out of the Page. An owner can connect it again.";
  if (code === 10 || code === 200 || code === 3) return "The Page didn't give CoBunk permission to post. An owner can connect it again and allow posting.";
  if (code === 368) return "Facebook is limiting posts from this Page right now. Check the Page's notifications on Facebook.";
  if (code === 4 || code === 17 || code === 32 || code === 613) return "Facebook says too many posts too fast. Try again later.";
  return `Facebook said: ${String(e.message ?? "something went wrong").slice(0, 200)}`;
}

// ---------- the AI writes the post ----------

/** The company's real data for one post, from the app. Every field is checked and cut to size. */
export type PostFacts = {
  company: string;
  where: "page" | "group" | "marketplace";
  kind: "rooms_open" | "house_opening" | "waitlist";
  city: string;
  /** The street, never the house number. */
  area?: string;
  price?: number;
  moveIn?: string;
  rooms?: number;
  bedrooms?: number;
  bathrooms?: number;
  opens?: string;
  rules?: string[];
  contact?: string;
  groupName?: string;
  groupRules?: string;
  /** CoBunk's own draft, which the AI improves. */
  draft: string;
};

const str = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : undefined);
const num = (x: unknown, max: number) => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= max ? Math.round(x) : undefined);

export function readFacts(x: unknown): PostFacts | null {
  const f = (x ?? {}) as Record<string, unknown>;
  const where = f.where === "page" || f.where === "group" || f.where === "marketplace" ? f.where : null;
  const kind = f.kind === "rooms_open" || f.kind === "house_opening" || f.kind === "waitlist" ? f.kind : null;
  const draft = typeof f.draft === "string" ? f.draft.slice(0, POST_MAX) : "";
  if (!where || !kind || !draft.trim()) return null;
  return {
    company: str(f.company, 120) ?? "",
    where,
    kind,
    city: str(f.city, 80) ?? "",
    area: str(f.area, 80),
    price: num(f.price, 100_000),
    moveIn: str(f.moveIn, 40),
    rooms: num(f.rooms, 100),
    bedrooms: num(f.bedrooms, 50),
    bathrooms: num(f.bathrooms, 50),
    opens: str(f.opens, 40),
    rules: Array.isArray(f.rules) ? f.rules.map((r) => str(r, 80)).filter((r): r is string => !!r).slice(0, 6) : undefined,
    contact: str(f.contact, 120),
    groupName: str(f.groupName, 120),
    groupRules: str(f.groupRules, 1500),
    draft,
  };
}

export const FB_POST_SYSTEM = `You write one Facebook post for a small company that runs furnished shared homes (rooms for rent, one room at a time). A person on the company's team reads your post, edits it and puts it up themselves. You never post anything.

Rules:
- Use only the facts given. Never invent a price, date, address, amenity, phone number, link or promise.
- Describe the room and the home, never the person who should live there. Never mention or hint at race, color, religion, sex, disability, family status, children, national origin, age, or source of income (vouchers, benefits), for or against.
- No claims of approval or endorsement by the VA, HUD or any government. No guarantees. No care, treatment or supervision.
- Never give the house number. The street name and city are fine.
- Plain, friendly words. Short lines. At most 2 emoji, or none.
- Marketplace: no links, and a title under 90 characters. Groups: follow the group's own rules when given; no links unless the facts include one.
- Write it differently from the draft so the same words don't appear in many groups, but keep every fact.`;

export const FB_POST_SCHEMA = { type: "object", properties: { title: { type: "string" }, text: { type: "string" } }, required: ["text"] } as const;

export function factsText(f: PostFacts): string {
  const lines = [
    `Company: ${f.company || "(not given)"}`,
    `Where it goes: ${f.where === "page" ? "the company's own Facebook Page" : f.where === "group" ? `a Facebook group${f.groupName ? ` called "${f.groupName}"` : ""}` : "Facebook Marketplace, Property for rent"}`,
    `What it's about: ${f.kind === "rooms_open" ? "rooms open now" : f.kind === "house_opening" ? "a new house opening" : "the waitlist is open"}`,
    f.city ? `City: ${f.city}` : "",
    f.area ? `Street (no house number): ${f.area}` : "",
    f.price !== undefined ? `Price: $${f.price.toLocaleString("en-US")} a month${f.rooms && f.rooms > 1 ? " (the lowest)" : ""}` : "",
    f.rooms !== undefined ? `Rooms open: ${f.rooms}` : "",
    f.moveIn ? `Move in: ${f.moveIn}` : "",
    f.opens ? `Opens: ${f.opens}` : "",
    f.bedrooms ? `Bedrooms in the home: ${f.bedrooms}` : "",
    f.bathrooms ? `Bathrooms: ${f.bathrooms}` : "",
    "Included: utilities, Wi-Fi and laundry. Furnished private rooms, shared kitchen and living room, a house manager.",
    f.rules?.length ? `House rules every member signs: ${f.rules.join("; ")}` : "",
    f.contact ? `How to reach the company: ${f.contact}` : "How to reach the company: send a message",
    f.groupRules ? `The group's own posting rules: ${f.groupRules}` : "",
    "",
    "CoBunk's draft:",
    f.draft,
  ];
  return lines.filter((l) => l !== "").join("\n");
}

/** The AI's answer, checked. A post with problems isn't returned: the app keeps CoBunk's own draft. */
export function readAiPost(raw: string, where: PostFacts["where"]): { title?: string; text: string; problems: string[] } {
  let j: { title?: unknown; text?: unknown } = {};
  try {
    j = JSON.parse(raw) as typeof j;
  } catch {
    return { text: "", problems: ["The AI's answer didn't come back right."] };
  }
  const text = typeof j.text === "string" ? j.text.trim() : "";
  const title = typeof j.title === "string" ? j.title.trim().slice(0, 100) : undefined;
  const problems = postProblems(`${title ?? ""}\n${text}`);
  if (/\b\d{1,6}\s+[A-Z][a-z]+\s+(St|Street|Ave|Avenue|Ln|Lane|Rd|Road|Ct|Court|Dr|Drive|Pl|Place|Way|Blvd)\b/.test(text)) problems.push("It shows a house number.");
  if (where === "marketplace" && /\bhttps?:\/\/|\bwww\./i.test(text)) problems.push("Marketplace posts can't have links.");
  if (where === "marketplace" && !title) problems.push("A Marketplace listing needs a title.");
  return { title: where === "page" || where === "group" ? undefined : title, text, problems };
}
