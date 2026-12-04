// The memberApplication function: the Member Application page (cobunk.com/apply/{orgId}) posts
// here. Anyone can, so, like the website contact form: the company must have turned the link on
// (publicApplications/{orgId}.enabled), a filled-in hidden field is taken as a script and quietly
// dropped, an application sent within seconds of opening is turned back, and there are limits.
// applicationCounts/{orgId} counts a company's applications per day and applicationIps/{hash} each
// address per hour (the hash is of the address with the website form's secret salt and the hour,
// so the address itself is never saved). No rule in firestore.rules allows either.
// The application lands in orgs/{orgId}/applications/{id}, which only the team can read; the
// first team app to see it adds it to the records and removes it (src/lib/member-application.ts).

import { createHash } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/https";
import type { Response } from "express";
import { allowedOrigin } from "./stripe";
import { dayOf, hourOf, ipHashInput, nextWindowCount } from "./webform";
import {
  APP_IP_HOUR_LIMIT, APP_MESSAGES, APP_ORG_DAY_LIMIT, appIsBot, appTooQuick, applicationProblem, newApplication, readApplication, readPublicApplication,
} from "./member-application";

function visitorIp(req: Request) {
  return req.ip || (req.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

/** The request handler. index.ts passes in the app's addresses and the website form's salt. */
export function memberApplicationHandler(deps: { origins: () => string; salt: () => Promise<string> }) {
  return async (req: Request, res: Response) => {
    const from = allowedOrigin(req.get("origin"), deps.origins());
    if (from) {
      res.set("Access-Control-Allow-Origin", from);
      res.set("Vary", "Origin");
      res.set("Access-Control-Allow-Methods", "POST");
      res.set("Access-Control-Allow-Headers", "Content-Type");
      res.set("Access-Control-Max-Age", "3600");
    }
    if (req.method === "OPTIONS") { res.status(from ? 204 : 403).end(); return; }
    if (req.method !== "POST") { res.status(405).json({ ok: false, error: "POST only" }); return; }
    if (!from) { res.status(403).json({ ok: false, error: APP_MESSAGES.broken }); return; }
    if ((req.rawBody?.length ?? 0) > 16000) { res.status(413).json({ ok: false, error: "That application is too long." }); return; }

    const f = readApplication(req.body);
    if (appIsBot(f)) { res.json({ ok: true }); return; }
    const problem = applicationProblem(f);
    if (problem) { res.status(400).json({ ok: false, error: problem }); return; }
    if (appTooQuick(f)) { res.status(400).json({ ok: false, error: APP_MESSAGES.quick }); return; }

    const db = getFirestore();
    try {
      const [formSnap, org] = await Promise.all([db.doc(`publicApplications/${f.orgId}`).get(), db.doc(`orgs/${f.orgId}`).get()]);
      const form = readPublicApplication(formSnap.data(), f.orgId);
      if (!org.exists || !form?.enabled) { res.status(403).json({ ok: false, error: APP_MESSAGES.closed }); return; }

      const now = new Date().toISOString();
      const hour = hourOf(now);
      const hash = createHash("sha256").update(ipHashInput(await deps.salt(), visitorIp(req), hour)).digest("hex");
      const orgRef = db.doc(`applicationCounts/${f.orgId}`);
      const ipRef = db.doc(`applicationIps/${hash}`);
      const ref = db.collection(`orgs/${f.orgId}/applications`).doc();
      const saved = await db.runTransaction(async (tx) => {
        const [o, ip] = await Promise.all([tx.get(orgRef), tx.get(ipRef)]);
        const day = dayOf(now);
        const orgCount = nextWindowCount(o.data(), day, APP_ORG_DAY_LIMIT);
        const ipCount = nextWindowCount(ip.data(), hour, APP_IP_HOUR_LIMIT);
        if (orgCount === null || ipCount === null) return false;
        tx.set(orgRef, { window: day, count: orgCount });
        // expireAt: for a Firestore TTL policy on applicationIps, if one is set up. Nothing depends on it.
        tx.set(ipRef, { window: hour, count: ipCount, expireAt: new Date(Date.now() + 2 * 3600_000) });
        tx.create(ref, newApplication(f, { id: ref.id, now, form }));
        return true;
      });
      if (!saved) { res.status(429).json({ ok: false, error: APP_MESSAGES.busy }); return; }
      res.json({ ok: true });
    } catch (e) {
      logger.error("Member Application failed", { orgId: f.orgId, error: String(e) });
      res.status(500).json({ ok: false, error: APP_MESSAGES.broken });
    }
  };
}
