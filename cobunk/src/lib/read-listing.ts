"use client";

// "Read it with AI" for a pasted listing (Leads › Find leads › Add a listing).
//   accounts mode  the readListing function (functions/src/listing.ts): Gemini reads the text, counted
//                  against the company's daily AI allowance; the emulator answers with the instant reader
//   sample mode    the instant reader, right here, marked as a sample
// The instant reader (listing-read.ts) always runs first, as you type, for free.

import { useCallback } from "react";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { useStore } from "./store";
import { friendly } from "./stripe";
import { LISTING_TEXT_MAX, readListingText, type ListingRead } from "../../functions/src/listing-read";

export type AiRead = { listing: ListingRead; sample: boolean };

export function useReadListing() {
  const { mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? undefined;
  return useCallback(async (text: string, url?: string): Promise<AiRead> => {
    const body = text.slice(0, LISTING_TEXT_MAX);
    if (body.trim().length < 10) throw new Error("Paste the listing's text first.");
    if (mode === "local") return { listing: readListingText(body, url), sample: true };
    try {
      return (await httpsCallable<{ orgId?: string; text: string; url?: string }, AiRead>(firebase().functions, "readListing")({ orgId, text: body, url: url || undefined })).data;
    } catch (e) {
      throw new Error(friendly(e));
    }
  }, [mode, orgId]);
}
