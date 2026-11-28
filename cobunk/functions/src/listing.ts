// readListing: Gemini reads a rental listing a team member pasted (Leads › Find leads › Add a
// listing) into address, rent, beds, baths, size, type, who listed it and how to reach them.
// Exported from index.ts. The instant reader in the app (listing-read.ts) runs first; this is for
// when it misses things. Nothing is fetched: the person copied the text from the page themselves.
//
// Same checks as the other AI functions (outreach.ts): team members only, and it counts against
// the company's daily AI allowance (aiCounts/{orgId}). In the emulator it answers with the instant
// reader's result, marked as a sample.

import { HttpsError, onCall } from "firebase-functions/https";
import { LISTING_SCHEMA, LISTING_SYSTEM, LISTING_TEXT_MAX, listingUserText, okListingUrl, parseListingAi, readListingText } from "./listing-read";
import { askAi, takeAi, teamMember } from "./outreach";

const emulated = () => process.env.FUNCTIONS_EMULATOR === "true";

export const readListing = onCall({ maxInstances: 10, timeoutSeconds: 90 }, async (req) => {
  const { orgId, text, url } = (req.data ?? {}) as Record<string, unknown>;
  await teamMember(orgId, req.auth?.uid);
  if (typeof text !== "string" || text.trim().length < 10) throw new HttpsError("invalid-argument", "Paste the listing's text first.");
  const link = typeof url === "string" && okListingUrl(url) ? url.trim().slice(0, 500) : undefined;
  const body = text.slice(0, LISTING_TEXT_MAX);
  if (emulated()) return { listing: readListingText(body, link), sample: true };
  await takeAi(orgId as string);
  return { listing: parseListingAi(await askAi(LISTING_SYSTEM, listingUserText(body, link), LISTING_SCHEMA), body, link), sample: false };
});
