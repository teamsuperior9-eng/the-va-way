// A company's records on the server, read and written exactly the way the app does it
// (src/lib/cloud/state.ts): one document per record under orgs/{orgId}/{list}, settings in
// orgs/{orgId}/meta/settings. The automations run the app's own engine on these, then write back
// only the records that changed, so the server and an open team app always agree.

import { getFirestore } from "firebase-admin/firestore";
import type { AppState, Org } from "../../src/lib/types";
import { LISTS, ORDER, assemble, diffState, fromDoc, recordId, type ListKey, type Orders } from "../../src/lib/cloud/state";

type Rec = Record<string, unknown>;

export type Loaded = { state: AppState; orders: Orders };

/** Every record of a company. */
export async function loadState(orgId: string): Promise<Loaded> {
  const db = getFirestore();
  const base = db.doc(`orgs/${orgId}`);
  const [org, meta, ...lists] = await Promise.all([
    base.get(),
    db.doc(`orgs/${orgId}/meta/settings`).get(),
    ...LISTS.map((l) => base.collection(l).get()),
  ]);
  const o = org.data() ?? {};
  const company: Org = { id: orgId, name: String(o.name ?? ""), city: String(o.city ?? ""), ownerName: String(o.ownerName ?? "") };
  const orders: Orders = new Map();
  const read: Partial<Record<ListKey, Rec[]>> = {};
  LISTS.forEach((list, i) => {
    const docs = lists[i].docs.map((d) => d.data() as Rec).sort((a, b) => Number(a[ORDER] ?? 0) - Number(b[ORDER] ?? 0));
    orders.set(list, new Map(docs.map((d) => [recordId(list, d), Number(d[ORDER] ?? 0)])));
    read[list] = docs.map((d) => fromDoc(list, d));
  });
  return { state: assemble(company, meta.data(), read), orders };
}

/** Writes what changed between `prev` and `next`. Returns how many records it wrote. */
export async function saveState(orgId: string, prev: AppState, next: AppState, orders: Orders): Promise<number> {
  if (prev === next) return 0;
  const db = getFirestore();
  const writes = diffState(prev, next, orders);
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const w of writes.slice(i, i + 400)) {
      const ref = w.path.length ? db.doc(`orgs/${orgId}/${w.path.join("/")}`) : db.doc(`orgs/${orgId}`);
      if (w.kind === "delete") batch.delete(ref);
      else batch.set(ref, JSON.parse(JSON.stringify(w.data)) as Rec, w.merge ? { merge: true } : {});
    }
    await batch.commit();
  }
  return writes.length;
}
