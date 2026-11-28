"use client";

// Find leads with RentCast: houses listed for rent, and who owns a house.
//   accounts mode  the findRentals and lookupOwner functions (functions/src/index.ts) call RentCast
//                  with the company's monthly allowance; with no key they answer with samples
//   sample mode    made-up sample results, right here

import { useCallback } from "react";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { useStore } from "./store";
import { findProblem, MONTH_LIMIT, sampleFinds, sampleOwner, type FindQuery, type OwnerRecord, type RentalFind } from "../../functions/src/rentcast";

export { MONTH_LIMIT, PROPERTY_TYPES, lookupAddress, type FindQuery, type OwnerRecord, type PropertyType, type RentalFind } from "../../functions/src/rentcast";

type Usage = { sample: boolean; used: number; limit: number };
export type Search = Usage & { finds: RentalFind[] };
export type Lookup = Usage & { owner: OwnerRecord | null };

function friendly(e: unknown) {
  const err = e as { code?: string; message?: string };
  // The functions' own errors are written for people; "internal" means something unexpected broke.
  if (!err.message || err.code === "functions/internal") return "Searching isn't working right now. Try again in a minute.";
  return err.message;
}

export function useRentcast() {
  const { mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId;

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
    if (mode === "local") return { owner: sampleOwner(address), sample: true, used: 0, limit: MONTH_LIMIT };
    try {
      const r = await httpsCallable<{ orgId?: string; address: string }, Lookup>(firebase().functions, "lookupOwner")({ orgId: orgId ?? undefined, address });
      return r.data;
    } catch (e) {
      throw new Error(friendly(e));
    }
  }, [mode, orgId]);

  return { search, owner, mode };
}
