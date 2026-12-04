// The server's share of the website form, on every automations run (automations.ts tickOrg), so a
// message is in the records within minutes even when nobody has CoBunk open:
//   1. takeWebInquiries  adds waiting orgs/{orgId}/webInquiries to the records, exactly as a team app
//                        does (src/lib/web-inquiry.ts, the same ids, so the two never double up)
//   2. markPortal        notes on each caseworker when they first signed in to the partner portal
//                        (orgs/{orgId}/caseworkers), for the automations' "in the partner portal" check
//   3. inviteReferrers   a partner portal invite (orgs/{orgId}/caseworkerInvites/{email}) for each
//                        caseworker who just referred someone from the website and has neither an
//                        account nor an invite, so the portal link in the thank-you email works
//   4. clearWebInquiries removes the messages that are now in the records (after they're saved)

import { getFirestore } from "firebase-admin/firestore";
import type { AppState } from "../../src/lib/types";
import { inquiryTaken, takeInquiries } from "../../src/lib/web-inquiry";
import type { WebInquiryDoc } from "./webform";

const okId = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(x);
const normEmail = (x: string) => x.trim().toLowerCase();

export async function takeWebInquiries(orgId: string, s: AppState, now: string): Promise<{ state: AppState; taken: WebInquiryDoc[] }> {
  const snap = await getFirestore().collection(`orgs/${orgId}/webInquiries`).limit(50).get();
  const qs = snap.docs.map((d) => d.data() as WebInquiryDoc).filter((q) => q && okId(q.id) && q.orgId === orgId);
  if (!qs.length) return { state: s, taken: [] };
  const state = takeInquiries(s, qs, now);
  return { state, taken: qs.filter((q) => inquiryTaken(state, q.id)) };
}

export async function clearWebInquiries(orgId: string, qs: WebInquiryDoc[]) {
  if (!qs.length) return;
  const db = getFirestore();
  const batch = db.batch();
  for (const q of qs) batch.delete(db.doc(`orgs/${orgId}/webInquiries/${q.id}`));
  await batch.commit();
}

/** Each caseworker with a partner portal account gets `portalSince` (the day they joined), once. */
export async function markPortal(orgId: string, s: AppState): Promise<AppState> {
  const snap = await getFirestore().collection(`orgs/${orgId}/caseworkers`).get();
  const joined = new Map<string, string>();
  for (const d of snap.docs) {
    const c = d.data() as { personId?: unknown; joinedAt?: unknown };
    if (typeof c.personId === "string" && typeof c.joinedAt === "string") joined.set(c.personId, c.joinedAt);
  }
  if (!s.people.some((p) => joined.has(p.id) && !p.portalSince)) return s;
  return { ...s, people: s.people.map((p) => (joined.has(p.id) && !p.portalSince ? { ...p, portalSince: joined.get(p.id) } : p)) };
}

/**
 * A partner portal invite for the caseworker behind each website referral (placements `pl-wref-…`,
 * whichever app or run added it), once: the placement's `portalInvite` field says it's done.
 */
export async function inviteReferrers(orgId: string, s: AppState, now: string): Promise<AppState> {
  const db = getFirestore();
  const done = new Map<string, string>();
  for (const p of s.placements) {
    if (!p.id.startsWith("pl-wref-") || p.fields.portalInvite) continue;
    const cw = s.people.find((x) => x.id === p.caseworkerId);
    const email = normEmail(cw?.email ?? "");
    if (!cw || cw.portalSince || !email || email.includes("/")) { done.set(p.id, "not needed"); continue; }
    try {
      await db.doc(`orgs/${orgId}/caseworkerInvites/${email}`).create({ email, personId: cw.id, name: cw.name, orgName: s.org.name, invitedBy: "", createdAt: now });
    } catch {
      // Already invited: the invite that's there stands.
    }
    done.set(p.id, now);
  }
  if (!done.size) return s;
  return { ...s, placements: s.placements.map((p) => (done.has(p.id) ? { ...p, fields: { ...p.fields, portalInvite: done.get(p.id)! } } : p)) };
}
