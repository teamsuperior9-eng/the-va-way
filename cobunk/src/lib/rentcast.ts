"use client";

// Find leads with RentCast: houses listed for rent, and who owns a house.
//   accounts mode  the findRentals and lookupOwner functions (functions/src/index.ts) call RentCast
//                  with the company's monthly allowance; with no key they answer with samples
//   sample mode    made-up sample results, right here
// Owner lookups are kept for the company (settings.ownerLookups, and on the server), so looking
// up the same address again is free.

import { useCallback } from "react";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { useStore } from "./store";
import { asOwner, keepOwner } from "./find-leads";
import { addressKey, findProblem, MONTH_LIMIT, sampleFinds, sampleOwner, type FindQuery, type OwnerRecord, type RentalFind } from "../../functions/src/rentcast";

export { MONTH_LIMIT, PROPERTY_TYPES, companyOwned, lookupAddress, type FindQuery, type OwnerRecord, type PropertyType, type RentalFind } from "../../functions/src/rentcast";

type Usage = { sample: boolean; used: number; limit: number };
export type Search = Usage & { finds: RentalFind[] };
/** cached: the company had already looked this address up, so it used nothing. */
export type Lookup = { owner: OwnerRecord | null; sample: boolean; cached?: boolean; used?: number; limit?: number };

function friendly(e: unknown) {
  const err = e as { code?: string; message?: string };
  // The functions' own errors are written for people; "internal" means something unexpected broke.
  if (!err.message || err.code === "functions/internal") return "Searching isn't working right now. Try again in a minute.";
  return err.message;
}

export function useRentcast() {
  const { mode, state, act } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId;
  const lookups = state.settings.ownerLookups;

  const search = useCallback(async (query: FindQuery): Promise<Search> => {
    const problem = findProblem(query);
    if (problem) throw new Error(problem);
    if (mode === "local") return { finds: sampleFinds(query, new Date().toISOString()), sample: true, used: 0, limit: MONTH_LIMIT };
    try {
      const r = await httpsCallable<{ orgId?: string; query: FindQuery }, Search>(firebase().functions, "findRentals")({ orgId: orgId ?? undefined, query });
      return r.data;
    } catch (e) {
      throw new Error(friendly(e));
    }
  }, [mode, orgId]);

  const owner = useCallback(async (address: string): Promise<Lookup> => {
    if (address.trim().length < 6) throw new Error("Add the house's full address.");
    const kept = lookups?.[addressKey(address)];
    if (kept) return { owner: asOwner(kept), sample: !!kept.sample, cached: true };
    let r: Lookup;
    if (mode === "local") r = { owner: sampleOwner(address), sample: true, used: 0, limit: MONTH_LIMIT };
    else {
      try {
        r = (await httpsCallable<{ orgId?: string; address: string }, Lookup>(firebase().functions, "lookupOwner")({ orgId: orgId ?? undefined, address })).data;
      } catch (e) {
        throw new Error(friendly(e));
      }
    }
    act((s, now) => keepOwner(s, address, r.owner, now, r.sample));
    return r;
  }, [mode, orgId, lookups, act]);

  return { search, owner, mode };
}
