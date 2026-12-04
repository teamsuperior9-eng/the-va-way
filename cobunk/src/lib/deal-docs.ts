/**
 * A landlord signs the lease or the permission letter through CoBunk: the deal's "signed?" answer ticks itself.
 * Paper leases and leases signed in the landlord's own system stay a manual "Yes, signed" on the deal.
 */
import type { AppState, Deal, Doc } from "./types";
import { activity, updateDeal } from "./ops";

export type DealDocKind = "lease" | "permission";

/** The deal answer each kind of document fills in. */
export const DEAL_FIELD: Record<DealDocKind, "leaseSigned" | "permissionSigned"> = { lease: "leaseSigned", permission: "permissionSigned" };

/** Which deal document this is: the company lease (yours or the landlord's) or the permission letter. */
export function dealDocKind(d: { template?: string }): DealDocKind | null {
  return d.template === "lease" || d.template === "permission" ? d.template : null;
}

const isSigned = (d: Doc) => d.status === "signed" || d.status === "signed_both";
const signedBy = (d: Doc, personId: string) => d.personId === personId || !!d.esign?.signers.some((x) => x.personId === personId);

/** Whether this document belongs to the deal: sent from it, or sent to its landlord for its house. */
export function docForDeal(d: Doc, deal: Deal): boolean {
  if (d.dealId) return d.dealId === deal.id;
  return !!d.houseId && d.houseId === deal.houseId && signedBy(d, deal.ownerId);
}

/** A signed document of this kind for the deal, if there is one. */
export function signedDealDoc(s: Pick<AppState, "docs">, deal: Deal, kind: DealDocKind): Doc | undefined {
  return s.docs.find((d) => dealDocKind(d) === kind && isSigned(d) && docForDeal(d, deal));
}

/** After a document is signed: ticks "Lease signed" or "Permission signed" on its open lease deal. Never un-ticks. */
export function tickDealFromDoc(s: AppState, docId: string, now: string): AppState {
  const d = s.docs.find((x) => x.id === docId);
  const kind = d && dealDocKind(d);
  if (!d || !kind || !isSigned(d)) return s;
  const field = DEAL_FIELD[kind];
  let state = s;
  for (const deal of s.deals) {
    if (deal.mode !== "lease" || deal.status !== "active" || deal.fields[field] === "Yes" || !docForDeal(d, deal)) continue;
    state = updateDeal(state, deal.id, (x) => ({ ...x, fields: { ...x.fields, [field]: "Yes" } }), now);
    const what = kind === "lease" ? "Lease signed" : "Room-rental permission signed";
    state = activity(state, { at: now, kind: "system", text: `${what}: ticked on the deal because ${d.title} was signed in CoBunk.`, houseId: deal.houseId, personId: deal.ownerId, dealId: deal.id });
  }
  return state;
}
