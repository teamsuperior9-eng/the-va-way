// The ring finder (Leads › What to look for): type a city, get its ZIP codes as the book's rings.
// How it reads the Census and what's sent: ring-zips-model.ts. The scoring: src/lib/ring-zips.ts.
// Exported from index.ts.
//
//   ringZips     a team member types a city and state: its ZIPs with the year their homes were built,
//                rent, houses and renters, each scored A, B or C, and their outlines for the map
//   ringCities   city names as you type (2 letters or more)
//
// Firestore:
//   ringZipCache/{cityKey}   the last answer for a city ("ca-riverside"), shared by every company since
//                            it's all public Census numbers. Kept 30 days, or 1 day when the housing
//                            numbers didn't come back, so they fill in soon after the key is added.
//                            No rule allows it; only ringZips reads and writes it.
//
// The Census API key is the CENSUS_API_KEY secret (free: https://api.census.gov/data/key_signup.html).
// Without it the ZIPs still come back, scored by distance from downtown alone.

import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret } from "firebase-functions/params";
import { member } from "./mail-server";
import { RingError, findRingZips, readRingCitiesInput, readRingZipsInput, suggestCities } from "./ring-zips-model";
import { cityKey, type RingCitiesResult, type RingZipsResult } from "../../src/lib/ring-zips";

export const CENSUS_API_KEY = defineSecret("CENSUS_API_KEY");

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long a saved answer is used: 30 days with the housing numbers, 1 day without. */
export const cacheDays = (ages: RingZipsResult["ages"]) => (ages === "ok" ? 30 : 1);

const cacheRef = (key: string) => getFirestore().doc(`ringZipCache/${key}`);

/** The key, or undefined when it's not set (blank, or the emulator's placeholder). */
function censusKey(): string | undefined {
  let k = "";
  try { k = CENSUS_API_KEY.value().trim(); } catch { k = ""; }
  return k && k !== "emulator-only" ? k : undefined;
}

function fresh(doc: Partial<RingZipsResult> | undefined, now: number): doc is Omit<RingZipsResult, "cached"> {
  if (!doc?.fetchedAt || !doc.center || !Array.isArray(doc.zips) || !doc.ages) return false;
  const at = Date.parse(doc.fetchedAt);
  return Number.isFinite(at) && now - at < cacheDays(doc.ages) * DAY_MS;
}

/** A RingError as an HttpsError; anything else as "try again". */
function toHttps(e: unknown, what: string): HttpsError {
  if (e instanceof HttpsError) return e;
  if (e instanceof RingError) return new HttpsError(e.code, e.message);
  logger.error(`Ring finder: ${what} failed`, { error: (e as Error)?.name ?? "unknown" });
  return new HttpsError("unavailable", "Something went wrong looking up that city. Try again in a minute.");
}

export const ringZips = onCall({ secrets: [CENSUS_API_KEY], maxInstances: 10, timeoutSeconds: 60, memory: "256MiB" }, async (req): Promise<RingZipsResult> => {
  const { orgId } = (req.data ?? {}) as Record<string, unknown>;
  await member(orgId, req.auth?.uid);
  const input = readRingZipsInput(req.data);
  if ("problem" in input) throw new HttpsError("invalid-argument", input.problem);

  const ref = cacheRef(cityKey(input.city, input.state));
  const saved = (await ref.get()).data() as Partial<RingZipsResult> | undefined;
  if (fresh(saved, Date.now())) return { ...saved, cached: true };

  let result: RingZipsResult;
  try {
    result = await findRingZips(input, { fetch, key: censusKey() });
  } catch (e) {
    if (e instanceof RingError) logger.warn("Ring finder: no answer", { city: input.city, state: input.state, code: e.code });
    throw toHttps(e, "ringZips");
  }
  // Firestore takes no undefined values: a JSON round trip leaves them out (and "cached" with them).
  await ref.set(JSON.parse(JSON.stringify({ ...result, cached: undefined }))).catch((e) => logger.warn("Ring finder: couldn't save the answer", { error: (e as Error)?.message }));
  return result;
});

export const ringCities = onCall({ maxInstances: 10, timeoutSeconds: 20, memory: "256MiB" }, async (req): Promise<RingCitiesResult> => {
  const { orgId } = (req.data ?? {}) as Record<string, unknown>;
  await member(orgId, req.auth?.uid);
  const input = readRingCitiesInput(req.data);
  if ("problem" in input) throw new HttpsError("invalid-argument", input.problem);
  try {
    return await suggestCities(input.prefix, input.state, { fetch });
  } catch (e) {
    throw toHttps(e, "ringCities");
  }
});
