// The company's own Facebook Page: connect it, and put up a post when a team member presses Post.
// The flow, the permissions and what Meta needs first are in facebook-model.ts.
//
//   facebookConnect     an owner starts the sign-in with Meta (returns Meta's dialog link)
//   facebookOAuth       Meta sends the owner back here with a code: the Page tokens are sealed, server-only
//   facebookPickPage    an owner picks which Page, when they manage several
//   facebookPost        one post on the Page, with up to 4 photos, pressed by a team member
//   facebookDraft       the AI writes a post from the company's real data (the app checks it again)
//   facebookDisconnect  an owner disconnects the Page; its tokens are deleted
//
// Secrets (an owner of the Firebase project sets them; nobody pastes them into the app):
//   META_APP_ID, META_APP_SECRET   the Meta app's id and secret (developers.facebook.com › App settings › Basic)
//   TWILIO_CRED_KEY                seals the Page tokens (the same key as the Twilio and Resend credentials)
// Meta app › Facebook Login for Business › Valid OAuth Redirect URIs: <functions address>/facebookOAuth.

import { randomBytes } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall, onRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret } from "firebase-functions/params";
import { allowedOrigin } from "./stripe";
import { TWILIO_CRED_KEY, compact, emulated, functionsBase, mustBeWritable, okId, ownerOnly, sealKey } from "./mail-server";
import { askAi, takeAi, teamMember } from "./outreach";
import { seal, unseal, type Sealed } from "./twilio";
import { nextDayCount } from "./sms";
import {
  FB_POST_SCHEMA, FB_POST_SYSTEM, GRAPH, PAGE_POSTS_PER_DAY, PHOTO_BYTES_MAX, backUrl, factsText, graphError, oauthUrl, permalinkOf, photoPathsOk,
  postProblems, readAiPost, readFacts, readPages, stateProblem, type OAuthState, type PageChoice,
} from "./facebook-model";

const META_APP_ID = defineSecret("META_APP_ID");
const META_APP_SECRET = defineSecret("META_APP_SECRET");

type Rec = Record<string, unknown>;
type AccountDoc = { pages: Sealed; pageId?: string; connectedBy: string; connectedAt: string; test?: true };
type StatusDoc = { connected: boolean; pageId?: string; pageName?: string; choose?: { id: string; name: string }[]; connectedBy?: string; connectedAt?: string; test?: true };

const DEFAULT_ORIGINS = "https://app.cobunk.com,https://cobunk.com,https://cobunk-app.web.app";
const origins = () => `${process.env.APP_ORIGINS || DEFAULT_ORIGINS}${emulated() ? ",http://localhost:3100,http://127.0.0.1:3100" : ""}`;
const redirectUri = () => `${functionsBase()}/facebookOAuth`;
const bind = (orgId: string) => `facebook:${orgId}`;
const statusRef = (orgId: string) => getFirestore().doc(`orgs/${orgId}/facebook/status`);
const accountRef = (orgId: string) => getFirestore().doc(`facebookAccounts/${orgId}`);
const TEST_PAGE: PageChoice = { id: "100000000000001", name: "Test Page (emulator)", token: "emulator-page-token" };

function appCreds(): { id: string; secret: string } {
  const id = (META_APP_ID.value() || "").trim();
  const secret = (META_APP_SECRET.value() || "").trim();
  if (!id || !secret) throw new HttpsError("failed-precondition", "Facebook isn't set up on this CoBunk server yet: the META_APP_ID and META_APP_SECRET secrets are missing.");
  return { id, secret };
}

async function graph(path: string, params: Record<string, string>, method: "GET" | "POST" = "GET", body?: FormData): Promise<Rec> {
  const q = new URLSearchParams(params);
  const url = `${GRAPH}${path}${method === "GET" || body ? `?${q.toString()}` : ""}`;
  const res = await fetch(url, method === "GET" ? {} : { method: "POST", body: body ?? q });
  const json = (await res.json().catch(() => ({}))) as Rec;
  if (!res.ok || json.error) throw new HttpsError("failed-precondition", graphError(json));
  return json;
}

async function savePages(orgId: string, uid: string, by: string, pages: PageChoice[], test: boolean) {
  const now = new Date().toISOString();
  const one = pages.length === 1 ? pages[0] : undefined;
  const acc: AccountDoc = compact({ pages: seal(sealKey(), pages, bind(orgId)), pageId: one?.id, connectedBy: uid, connectedAt: now, test: test ? (true as const) : undefined });
  const status: StatusDoc = one
    ? compact({ connected: true, pageId: one.id, pageName: one.name, connectedBy: by, connectedAt: now, test: test ? (true as const) : undefined })
    : compact({ connected: false, choose: pages.map((p) => ({ id: p.id, name: p.name })), connectedBy: by, test: test ? (true as const) : undefined });
  await Promise.all([accountRef(orgId).set(acc), statusRef(orgId).set(status)]);
  return status;
}

export const facebookConnect = onCall({ secrets: [META_APP_ID, META_APP_SECRET, TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, origin } = (req.data ?? {}) as Rec;
  const me = await ownerOnly(orgId, req.auth?.uid, "connect the company's Facebook Page");
  const id = orgId as string;
  const back = allowedOrigin(origin, origins());
  if (!back) throw new HttpsError("invalid-argument", "CoBunk can't send you back to this address after Facebook.");
  if (emulated()) {
    // The emulator never talks to Meta: a test Page is connected straight away.
    await savePages(id, me.uid, String(me.name ?? ""), [TEST_PAGE], true);
    return { url: backUrl(back, "connected"), test: true };
  }
  const { id: appId } = appCreds();
  const state = randomBytes(24).toString("hex");
  const doc: OAuthState = { orgId: id, uid: me.uid, back, createdAt: new Date().toISOString() };
  await getFirestore().doc(`facebookOAuth/${state}`).set(doc);
  return { url: oauthUrl(appId, redirectUri(), state), redirectUri: redirectUri() };
});

export const facebookOAuth = onRequest({ secrets: [META_APP_ID, META_APP_SECRET, TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 60 }, async (req, res) => {
  const state = typeof req.query.state === "string" && /^[0-9a-f]{48}$/.test(req.query.state) ? req.query.state : "";
  const db = getFirestore();
  const ref = state ? db.doc(`facebookOAuth/${state}`) : null;
  // One use only: the state is deleted before anything else happens.
  const doc = ref ? await db.runTransaction(async (tx) => { const d = await tx.get(ref); if (d.exists) tx.delete(ref); return d.data() as OAuthState | undefined; }) : undefined;
  const problem = stateProblem(doc, new Date());
  if (problem || !doc) { res.status(400).type("text/plain").send(problem ?? "Press Connect again."); return; }
  const fail = (why: string) => res.redirect(302, backUrl(doc.back, "error", why));
  if (typeof req.query.error === "string") { fail(req.query.error === "access_denied" ? "You didn't allow CoBunk on Facebook." : "Facebook didn't finish the sign-in."); return; }
  const code = typeof req.query.code === "string" ? req.query.code : "";
  if (!code) { fail("Facebook didn't send a code back."); return; }
  try {
    const { id: appId, secret } = appCreds();
    const short = await graph("/oauth/access_token", { client_id: appId, client_secret: secret, redirect_uri: redirectUri(), code });
    const long = await graph("/oauth/access_token", { grant_type: "fb_exchange_token", client_id: appId, client_secret: secret, fb_exchange_token: String(short.access_token ?? "") });
    const pages = readPages(await graph("/me/accounts", { fields: "id,name,access_token,tasks", limit: "100", access_token: String(long.access_token ?? "") }));
    if (!pages.length) { fail("You don't manage a Facebook Page CoBunk can post on, or you didn't pick one. Make the business Page first, then connect."); return; }
    const m = await db.doc(`orgs/${doc.orgId}/members/${doc.uid}`).get();
    if (m.get("role") !== "owner") { fail("Only an owner can connect the Page."); return; }
    const status = await savePages(doc.orgId, doc.uid, String(m.get("name") ?? ""), pages, false);
    res.redirect(302, backUrl(doc.back, status.connected ? "connected" : "pick"));
  } catch (e) {
    logger.warn("Facebook connect failed", { orgId: doc.orgId, error: e instanceof HttpsError ? e.message : String(e) });
    fail(e instanceof HttpsError ? e.message : "Facebook didn't finish the sign-in. Try again.");
  }
});

async function loadPages(orgId: string): Promise<{ acc: AccountDoc; pages: PageChoice[] }> {
  const snap = await accountRef(orgId).get();
  if (!snap.exists) throw new HttpsError("failed-precondition", "Connect the company's Facebook Page first (Settings › Integrations).");
  const acc = snap.data() as AccountDoc;
  return { acc, pages: unseal<PageChoice[]>(sealKey(), acc.pages, bind(orgId)) };
}

export const facebookPickPage = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, pageId } = (req.data ?? {}) as Rec;
  const me = await ownerOnly(orgId, req.auth?.uid, "pick the company's Facebook Page");
  const id = orgId as string;
  const { acc, pages } = await loadPages(id);
  const page = pages.find((p) => p.id === pageId);
  if (!page) throw new HttpsError("invalid-argument", "Pick one of the Pages on the list.");
  const now = new Date().toISOString();
  // Only the chosen Page's token is kept.
  await accountRef(id).set({ ...acc, pages: seal(sealKey(), [page], bind(id)), pageId: page.id, connectedAt: now });
  await statusRef(id).set(compact({ connected: true, pageId: page.id, pageName: page.name, connectedBy: String(me.name ?? ""), connectedAt: now, test: acc.test }));
  return { pageId: page.id, pageName: page.name };
});

export const facebookDisconnect = onCall({ maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId } = (req.data ?? {}) as Rec;
  await ownerOnly(orgId, req.auth?.uid, "disconnect the company's Facebook Page");
  const id = orgId as string;
  await Promise.all([accountRef(id).delete(), statusRef(id).set({ connected: false })]);
  return { ok: true };
});

/** One post on the Page. Counted per day (facebook/counts), checked again, sent only on a person's press. */
export const facebookPost = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 120, memory: "512MiB" }, async (req) => {
  const { orgId, text, photoPaths } = (req.data ?? {}) as Rec;
  const me = await teamMember(orgId, req.auth?.uid);
  if (me.role === "manager") throw new HttpsError("permission-denied", "Owners and VAs post on the company's Page.");
  const id = orgId as string;
  if (typeof text !== "string") throw new HttpsError("invalid-argument", "Write the post first.");
  const problems = postProblems(text);
  if (problems.length) throw new HttpsError("invalid-argument", problems[0]);
  const photos = photoPathsOk(id, photoPaths);
  if (!photos) throw new HttpsError("invalid-argument", "Pick up to 4 of the company's own photos.");
  await mustBeWritable(id);
  const { acc, pages } = await loadPages(id);
  const page = pages.find((p) => p.id === acc.pageId);
  if (!page) throw new HttpsError("failed-precondition", "Pick the company's Page first (Settings › Integrations).");

  const db = getFirestore();
  const countRef = db.doc(`orgs/${id}/facebook/counts`);
  const today = new Date().toISOString().slice(0, 10);
  const n = await db.runTransaction(async (tx) => {
    const c = nextDayCount((await tx.get(countRef)).data(), today, PAGE_POSTS_PER_DAY);
    if (c !== null) tx.set(countRef, { day: today, count: c });
    return c;
  });
  if (n === null) throw new HttpsError("resource-exhausted", `That's ${PAGE_POSTS_PER_DAY} Page posts today. More tomorrow.`);

  if (acc.test || emulated()) {
    const postId = `${page.id}_${Date.now()}`;
    return { postId, url: permalinkOf(postId), test: true };
  }
  try {
    const media: string[] = [];
    for (const path of photos) {
      const file = getStorage().bucket().file(path);
      const [meta] = await file.getMetadata();
      if (Number(meta.size ?? 0) > PHOTO_BYTES_MAX || !String(meta.contentType ?? "").startsWith("image/")) throw new HttpsError("invalid-argument", "Photos must be images under 8 MB.");
      const [bytes] = await file.download();
      const form = new FormData();
      form.append("source", new Blob([new Uint8Array(bytes)], { type: String(meta.contentType) }), path.split("/").pop() || "photo.jpg");
      form.append("published", "false");
      const up = await graph(`/${page.id}/photos`, { access_token: page.token }, "POST", form);
      media.push(String(up.id));
    }
    const params: Record<string, string> = { message: text, access_token: page.token };
    media.forEach((m, i) => { params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: m }); });
    const posted = await graph(`/${page.id}/feed`, params, "POST");
    const postId = String(posted.id ?? "");
    const link = await graph(`/${postId}`, { fields: "permalink_url", access_token: page.token }).catch(() => ({} as Rec));
    logger.info("Posted on the Page", { orgId: id, by: me.uid, photos: media.length });
    return { postId, url: permalinkOf(postId, link.permalink_url) };
  } catch (e) {
    logger.warn("Page post failed", { orgId: id, error: e instanceof HttpsError ? e.message : String(e) });
    if (e instanceof HttpsError) throw e;
    throw new HttpsError("unavailable", "Facebook didn't take the post. Try again in a minute.");
  }
});

/** The AI rewrites CoBunk's draft from the company's real data. Nothing is posted. */
export const facebookDraft = onCall({ maxInstances: 10, timeoutSeconds: 120 }, async (req) => {
  const { orgId, facts } = (req.data ?? {}) as Rec;
  await teamMember(orgId, req.auth?.uid);
  if (!okId(orgId)) throw new HttpsError("invalid-argument", "Which company?");
  const f = readFacts(facts);
  if (!f) throw new HttpsError("invalid-argument", "Which post?");
  if (emulated()) return { sample: true };
  await takeAi(orgId);
  let r = readAiPost(await askAi(FB_POST_SYSTEM, factsText(f), FB_POST_SCHEMA as unknown as Record<string, unknown>), f.where);
  if (r.problems.length) {
    const again = `${factsText(f)}\n\nCoBunk's checks found problems with your last post. Write it again without them:\n${r.problems.map((p) => `- ${p}`).join("\n")}`;
    r = readAiPost(await askAi(FB_POST_SYSTEM, again, FB_POST_SCHEMA as unknown as Record<string, unknown>), f.where);
  }
  if (r.problems.length) {
    logger.warn("Facebook draft failed the checks twice", { orgId, problems: r.problems });
    throw new HttpsError("failed-precondition", "The AI's post didn't pass the wording check. CoBunk's own draft is still there.");
  }
  return { title: r.title, text: r.text };
});
