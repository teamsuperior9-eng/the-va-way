// What a housing voucher pays near a house: HUD's Fair Market Rents, by ZIP. Exported from index.ts
// as voucherRents, with the HUD_API_TOKEN secret. How a ZIP becomes the amounts: hud-fmr-model.ts.
//
// Firestore: hudFmr/{zip}_{year}  one ZIP's figures for HUD's fiscal year (or that nothing was
// found). Public data, shared by every company. No rule allows it; only this function reads and
// writes it. FMRs change once a year, so a ZIP is asked about about once a year.

import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, type CallableRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { member } from "./mail-server";
import { voucherRentsFor, type CacheDoc, type HudGet, type VoucherAnswer } from "./hud-fmr-model";

const cacheRef = (zip: string, year: number) => getFirestore().doc(`hudFmr/${zip}_${year}`);

const hudGet = (token: string): HudGet => async (url) => {
  let r: Response;
  try {
    r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "User-Agent": "CoBunk/1.0 (voucher rents)" }, signal: AbortSignal.timeout(15_000) });
  } catch {
    return { status: 503, body: {} };
  }
  const text = await r.text();
  let body: unknown = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  if (!r.ok && r.status !== 404) logger.warn("HUD refused", { status: r.status, path: new URL(url).pathname });
  return { status: r.status, body };
};

/** voucherRents({ orgId, zips }): what a voucher pays near each ZIP, for a team member. */
export function voucherRentsHandler(token: () => string | undefined) {
  return async (req: CallableRequest<unknown>): Promise<VoucherAnswer> => {
    const data = (req.data ?? {}) as { orgId?: unknown; zips?: unknown };
    await member(data.orgId, req.auth?.uid);
    let t: string | undefined;
    try { t = token(); } catch { t = undefined; }
    try {
      return await voucherRentsFor(data.zips, t, {
        get: hudGet(t ?? ""),
        readCache: async (zip, year) => (await cacheRef(zip, year).get()).data() as CacheDoc | undefined,
        writeCache: async (doc) => { await cacheRef(doc.zip, doc.forYear).set(doc); },
        now: new Date(),
      });
    } catch (e) {
      logger.error("Voucher rents failed", { error: (e as Error).message });
      throw new HttpsError("unavailable", "Couldn't get the voucher amounts from HUD. Try again later.");
    }
  };
}
