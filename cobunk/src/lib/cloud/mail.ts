// Email from CoBunk: the app saves it to orgs/{orgId}/outbox and the sendMail function
// (functions/src/index.ts) sends it and writes back what happened.

import { collection, doc, limit, onSnapshot, orderBy, query, setDoc, type Firestore } from "firebase/firestore";
import type { OutboxDoc } from "../../../functions/src/compose";

export async function queueMail(db: Firestore, orgId: string, m: OutboxDoc) {
  // Only the fields the rules allow; undefined ones are left out.
  const data: Record<string, unknown> = {};
  for (const k of ["id", "kind", "personId", "inviteEmail", "subject", "text", "createdBy", "createdAt", "status"] as const) {
    if (m[k] !== undefined) data[k] = m[k];
  }
  await setDoc(doc(db, "orgs", orgId, "outbox", m.id), data);
}

/** The company's latest emails, newest first, kept up to date. */
export function watchOutbox(db: Firestore, orgId: string, onChange: (docs: OutboxDoc[]) => void, onError: (e: Error) => void, max = 200) {
  return onSnapshot(
    query(collection(db, "orgs", orgId, "outbox"), orderBy("createdAt", "desc"), limit(max)),
    (s) => onChange(s.docs.map((d) => d.data() as OutboxDoc)),
    onError,
  );
}
