// openRooms: the open rooms a company's own website lists, read live from its houses.
//   GET …/openRooms?org=<company id>  →  { ok: true, rooms: PublicRoom[], updatedAt }
// Anyone may read it (it's what the website shows), but only for a company whose website contact
// form is on (Settings › Website contact form): that's the company saying it has a public site.
// The answer is cached for a minute, so a busy page doesn't read the houses on every visit.

import { getFirestore } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import type { House, Launch } from "../../src/lib/types";
import { fromDoc } from "../../src/lib/cloud/state";
import { publicRooms } from "../../src/lib/public-rooms";
import { readForm } from "./webform";

/** The company's calendar day. Its houses are in the Carolinas, like every schedule here. */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

export const openRooms = onRequest({ maxInstances: 10, timeoutSeconds: 20, memory: "256MiB" }, async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET");
  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "GET") { res.status(405).json({ ok: false, error: "GET only" }); return; }
  const orgId = typeof req.query.org === "string" ? req.query.org : "";
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(orgId)) { res.status(400).json({ ok: false, error: "Which company?" }); return; }

  const db = getFirestore();
  try {
    const form = readForm((await db.doc(`publicForms/${orgId}`).get()).data(), orgId);
    if (!form?.enabled) { res.status(404).json({ ok: false, error: "This company doesn't list rooms." }); return; }
    const [houses, launches] = await Promise.all([db.collection(`orgs/${orgId}/houses`).get(), db.collection(`orgs/${orgId}/launches`).get()]);
    const rooms = publicRooms(
      houses.docs.map((d) => fromDoc("houses", d.data()) as unknown as House),
      launches.docs.map((d) => fromDoc("launches", d.data()) as unknown as Launch),
      today(),
    );
    res.set("Cache-Control", "public, max-age=60, s-maxage=60");
    res.json({ ok: true, rooms, updatedAt: new Date().toISOString() });
  } catch (e) {
    logger.error("Open rooms failed", { orgId, error: String(e) });
    res.status(500).json({ ok: false, error: "Something went wrong." });
  }
});
