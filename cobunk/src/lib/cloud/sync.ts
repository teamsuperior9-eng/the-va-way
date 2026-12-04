// Reads and writes a company in Firestore. The shapes come from state.ts; the rules in
// firestore.rules decide who may do what.

import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import type { AppState, Message, Org, Repair } from "../types";
import { LISTS, ORDER, allWrites, assemble, fromDoc, newCompanyState, recordId, type ListKey, type Orders, type Write } from "./state";
import { newOrgId, normEmail, type Caseworker, type CaseworkerInvite, type Home, type Invite, type Member, type Membership, type PartnerHome, type Resident, type ResidentInvite, type TeamRole } from "./team";
import type { PartnerPage, ReferralDoc } from "../partner";
import type { Portal } from "../portal";
import { readForm, type PublicFormDoc, type WebInquiryDoc } from "../../../functions/src/webform";

type Rec = Record<string, unknown>;

function ref(db: Firestore, orgId: string, path: string[]): DocumentReference {
  return path.length ? doc(db, "orgs", orgId, ...path) : doc(db, "orgs", orgId);
}

/** Commits writes in batches (Firestore allows 500 per batch). */
export async function commitWrites(db: Firestore, orgId: string, writes: Write[]) {
  for (let i = 0; i < writes.length; i += 450) {
    const batch = writeBatch(db);
    for (const w of writes.slice(i, i + 450)) {
      if (w.kind === "delete") batch.delete(ref(db, orgId, w.path));
      else if (w.merge) batch.set(ref(db, orgId, w.path), w.data, { merge: true });
      else batch.set(ref(db, orgId, w.path), w.data);
    }
    await batch.commit();
  }
}

export type Me = { uid: string; email: string; name: string };

/** Companies this person belongs to. */
export async function myMemberships(db: Firestore, uid: string): Promise<Membership[]> {
  const snap = await getDocs(query(collectionGroup(db, "members"), where("uid", "==", uid)));
  const out: Membership[] = [];
  for (const d of snap.docs) {
    const orgId = d.ref.parent.parent?.id;
    if (!orgId) continue;
    const org = await getDoc(doc(db, "orgs", orgId));
    out.push({ orgId, orgName: String(org.data()?.name ?? "Company"), role: d.data().role as TeamRole });
  }
  return out.sort((a, b) => a.orgName.localeCompare(b.orgName));
}

/** Invites waiting for this email address. */
export async function myInvites(db: Firestore, email: string): Promise<(Invite & { orgId: string })[]> {
  const snap = await getDocs(query(collectionGroup(db, "invites"), where("email", "==", normEmail(email))));
  return snap.docs.map((d) => ({ ...(d.data() as Invite), orgId: d.ref.parent.parent?.id ?? "" })).filter((i) => i.orgId);
}

/** Creates a company with you as its owner, empty or with the sample records. Its free trial starts now. Returns its id. */
export async function createCompany(db: Firestore, me: Me, input: { name: string; city: string; sample: boolean }) {
  const orgId = newOrgId(input.name);
  const now = new Date().toISOString();
  const org: Org = { id: orgId, name: input.name.trim(), city: input.city.trim(), ownerName: me.name };
  const first = writeBatch(db);
  first.set(doc(db, "orgs", orgId), { name: org.name, city: org.city, ownerName: org.ownerName, createdBy: me.uid, createdAt: now, trialStart: serverTimestamp() });
  const member: Member = { uid: me.uid, email: normEmail(me.email), name: me.name, role: "owner", joinedAt: now };
  first.set(doc(db, "orgs", orgId, "members", me.uid), member);
  await first.commit();
  await commitWrites(db, orgId, allWrites(newCompanyState(org, input.sample), new Map()));
  return orgId;
}

export async function acceptInvite(db: Firestore, me: Me, invite: Invite & { orgId: string }) {
  const batch = writeBatch(db);
  const member: Member = { uid: me.uid, email: normEmail(me.email), name: me.name, role: invite.role, joinedAt: new Date().toISOString() };
  batch.set(doc(db, "orgs", invite.orgId, "members", me.uid), member);
  batch.delete(doc(db, "orgs", invite.orgId, "invites", normEmail(me.email)));
  await batch.commit();
}

export async function deleteInvite(db: Firestore, orgId: string, email: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "orgs", orgId, "invites", normEmail(email)));
  await batch.commit();
}

export async function sendInvite(db: Firestore, orgId: string, invite: Invite) {
  const batch = writeBatch(db);
  batch.set(doc(db, "orgs", orgId, "invites", normEmail(invite.email)), { ...invite, email: normEmail(invite.email) });
  await batch.commit();
}

export async function setMemberRole(db: Firestore, orgId: string, m: Member, role: TeamRole) {
  const batch = writeBatch(db);
  batch.set(doc(db, "orgs", orgId, "members", m.uid), { ...m, role });
  await batch.commit();
}

export async function removeMember(db: Firestore, orgId: string, uid: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "orgs", orgId, "members", uid));
  await batch.commit();
}

/** Your own place on the team: fires with your role, or null if you were removed. */
export function watchMe(db: Firestore, orgId: string, uid: string, onChange: (role: TeamRole | null) => void) {
  return onSnapshot(
    doc(db, "orgs", orgId, "members", uid),
    (s) => onChange(s.exists() ? (s.data().role as TeamRole) : null),
    () => onChange(null),
  );
}

/** The team and open invites, kept up to date. */
export function watchTeam(db: Firestore, orgId: string, onChange: (t: { members: Member[]; invites: Invite[] }) => void, onError: (e: Error) => void) {
  let members: Member[] = [];
  let invites: Invite[] = [];
  const a = onSnapshot(collection(db, "orgs", orgId, "members"), (s) => { members = s.docs.map((d) => d.data() as Member); onChange({ members, invites }); }, onError);
  const b = onSnapshot(collection(db, "orgs", orgId, "invites"), (s) => { invites = s.docs.map((d) => d.data() as Invite); onChange({ members, invites }); }, onError);
  return () => { a(); b(); };
}

/**
 * Keeps the company's state up to date from Firestore, including this tab's own changes the
 * moment they are made. Records that didn't change keep the same object, so pages re-render less.
 * `orders` is filled with each record's order key, for diffState.
 */
export function watchCompany(db: Firestore, orgId: string, orders: Orders, onState: (s: AppState) => void, onError: (e: Error) => void) {
  const recs = new Map<ListKey, Map<string, Rec>>();
  const arrays: Partial<Record<ListKey, Rec[]>> = {};
  const loaded = new Set<string>();
  const need = LISTS.length + 2;
  let org: Org | undefined;
  let meta: Rec | undefined;

  const emit = () => {
    if (loaded.size < need || !org) return;
    onState(assemble(org, meta, arrays));
  };

  const unsubs = [
    onSnapshot(doc(db, "orgs", orgId), (s) => {
      const d = s.data();
      org = { id: orgId, name: String(d?.name ?? ""), city: String(d?.city ?? ""), ownerName: String(d?.ownerName ?? "") };
      loaded.add("org");
      emit();
    }, onError),
    onSnapshot(doc(db, "orgs", orgId, "meta", "settings"), (s) => {
      meta = s.data();
      loaded.add("meta");
      emit();
    }, onError),
    ...LISTS.map((list) =>
      onSnapshot(collection(db, "orgs", orgId, list), (s) => {
        const map = recs.get(list) ?? new Map<string, Rec>();
        const order = orders.get(list) ?? new Map<string, number>();
        for (const ch of s.docChanges()) {
          if (ch.type === "removed") { map.delete(ch.doc.id); order.delete(ch.doc.id); continue; }
          const data = ch.doc.data();
          const r = fromDoc(list, data);
          map.set(recordId(list, r) || ch.doc.id, r);
          order.set(recordId(list, r) || ch.doc.id, Number(data[ORDER] ?? 0));
        }
        recs.set(list, map);
        orders.set(list, order);
        arrays[list] = [...map.entries()].sort((a, b) => (order.get(a[0]) ?? 0) - (order.get(b[0]) ?? 0)).map(([, r]) => r);
        loaded.add(list);
        emit();
      }, onError),
    ),
  ];
  return () => unsubs.forEach((u) => u());
}

// ---------- the member app ----------

/** Companies where you're a member, with the person record that's you. */
export async function myHomes(db: Firestore, uid: string): Promise<Home[]> {
  const snap = await getDocs(query(collectionGroup(db, "residents"), where("uid", "==", uid)));
  const out: Home[] = [];
  for (const d of snap.docs) {
    const orgId = d.ref.parent.parent?.id;
    if (!orgId) continue;
    const org = await getDoc(doc(db, "orgs", orgId));
    out.push({ orgId, orgName: String(org.data()?.name ?? "Your house"), personId: String(d.data().personId) });
  }
  return out.sort((a, b) => a.orgName.localeCompare(b.orgName));
}

/** Member app invites waiting for this email address. */
export async function myResidentInvites(db: Firestore, email: string): Promise<(ResidentInvite & { orgId: string })[]> {
  const snap = await getDocs(query(collectionGroup(db, "residentInvites"), where("email", "==", normEmail(email))));
  return snap.docs.map((d) => ({ ...(d.data() as ResidentInvite), orgId: d.ref.parent.parent?.id ?? "" })).filter((i) => i.orgId);
}

export async function acceptResidentInvite(db: Firestore, me: Me, invite: ResidentInvite & { orgId: string }) {
  const batch = writeBatch(db);
  const r: Resident = { uid: me.uid, email: normEmail(me.email), name: me.name, personId: invite.personId, joinedAt: new Date().toISOString() };
  batch.set(doc(db, "orgs", invite.orgId, "residents", me.uid), r);
  batch.delete(doc(db, "orgs", invite.orgId, "residentInvites", normEmail(me.email)));
  await batch.commit();
}

export async function sendResidentInvite(db: Firestore, orgId: string, invite: ResidentInvite) {
  await setDoc(doc(db, "orgs", orgId, "residentInvites", normEmail(invite.email)), { ...invite, email: normEmail(invite.email) });
}

export async function deleteResidentInvite(db: Firestore, orgId: string, email: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "orgs", orgId, "residentInvites", normEmail(email)));
  await batch.commit();
}

export async function removeResident(db: Firestore, orgId: string, uid: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "orgs", orgId, "residents", uid));
  await batch.commit();
}

/** Members with access and open invites, kept up to date (for the team). */
export function watchResidents(db: Firestore, orgId: string, onChange: (r: { residents: Resident[]; invites: ResidentInvite[] }) => void, onError: (e: Error) => void) {
  let residents: Resident[] = [];
  let invites: ResidentInvite[] = [];
  const got = new Set<string>();
  const send = () => { if (got.size === 2) onChange({ residents, invites }); };
  const a = onSnapshot(collection(db, "orgs", orgId, "residents"), (s) => { residents = s.docs.map((d) => d.data() as Resident); got.add("r"); send(); }, onError);
  const b = onSnapshot(collection(db, "orgs", orgId, "residentInvites"), (s) => { invites = s.docs.map((d) => d.data() as ResidentInvite); got.add("i"); send(); }, onError);
  return () => { a(); b(); };
}

/** Every member's portal document, by person (for the team, which keeps them current). */
export function watchPortals(db: Firestore, orgId: string, onChange: (docs: Map<string, unknown>) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(db, "orgs", orgId, "portal"), (s) => onChange(new Map(s.docs.map((d) => [d.id, d.data()]))), onError);
}


/** One member's own portal document (for the member). Null until the team's app has written it. */
export function watchPortal(db: Firestore, orgId: string, personId: string, onChange: (p: Portal | null) => void, onError: (e: Error) => void) {
  return onSnapshot(doc(db, "orgs", orgId, "portal", personId), (s) => onChange(s.exists() ? (s.data() as Portal) : null), onError);
}

/** A member sends a repair request. It lands in the team's Upkeep list, newest first. */
export async function sendRepair(db: Firestore, orgId: string, r: Repair) {
  await setDoc(doc(db, "orgs", orgId, "repairs", r.id), { ...r, [ORDER]: -Date.now() });
}

/** A member sends the team a message from the member app. It lands last in the Message center, unread. */
export async function sendMemberMessage(db: Firestore, orgId: string, m: Message) {
  await setDoc(doc(db, "orgs", orgId, "messages", m.id), { ...m, [ORDER]: Date.now() });
}

// ---------- caseworkers and the partner portal ----------

/** Companies whose partner portal you use, with the person record that's you. */
export async function myPartnerHomes(db: Firestore, uid: string): Promise<PartnerHome[]> {
  const snap = await getDocs(query(collectionGroup(db, "caseworkers"), where("uid", "==", uid)));
  const out: PartnerHome[] = [];
  for (const d of snap.docs) {
    const orgId = d.ref.parent.parent?.id;
    if (!orgId) continue;
    const org = await getDoc(doc(db, "orgs", orgId));
    out.push({ orgId, orgName: String(org.data()?.name ?? "Housing partner"), personId: String(d.data().personId) });
  }
  return out.sort((a, b) => a.orgName.localeCompare(b.orgName));
}

/** Partner portal invites waiting for this email address. */
export async function myCaseworkerInvites(db: Firestore, email: string): Promise<(CaseworkerInvite & { orgId: string })[]> {
  const snap = await getDocs(query(collectionGroup(db, "caseworkerInvites"), where("email", "==", normEmail(email))));
  return snap.docs.map((d) => ({ ...(d.data() as CaseworkerInvite), orgId: d.ref.parent.parent?.id ?? "" })).filter((i) => i.orgId);
}

export async function acceptCaseworkerInvite(db: Firestore, me: Me, invite: CaseworkerInvite & { orgId: string }) {
  const batch = writeBatch(db);
  const c: Caseworker = { uid: me.uid, email: normEmail(me.email), name: me.name, personId: invite.personId, joinedAt: new Date().toISOString() };
  batch.set(doc(db, "orgs", invite.orgId, "caseworkers", me.uid), c);
  batch.delete(doc(db, "orgs", invite.orgId, "caseworkerInvites", normEmail(me.email)));
  await batch.commit();
}

export async function sendCaseworkerInvite(db: Firestore, orgId: string, invite: CaseworkerInvite) {
  await setDoc(doc(db, "orgs", orgId, "caseworkerInvites", normEmail(invite.email)), { ...invite, email: normEmail(invite.email) });
}

export async function deleteCaseworkerInvite(db: Firestore, orgId: string, email: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "orgs", orgId, "caseworkerInvites", normEmail(email)));
  await batch.commit();
}

export async function removeCaseworker(db: Firestore, orgId: string, uid: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "orgs", orgId, "caseworkers", uid));
  await batch.commit();
}

/** Caseworkers with access and open invites, kept up to date (for the team). */
export function watchCaseworkers(db: Firestore, orgId: string, onChange: (r: { caseworkers: Caseworker[]; invites: CaseworkerInvite[] }) => void, onError: (e: Error) => void) {
  let caseworkers: Caseworker[] = [];
  let invites: CaseworkerInvite[] = [];
  const got = new Set<string>();
  const send = () => { if (got.size === 2) onChange({ caseworkers, invites }); };
  const a = onSnapshot(collection(db, "orgs", orgId, "caseworkers"), (s) => { caseworkers = s.docs.map((d) => d.data() as Caseworker); got.add("c"); send(); }, onError);
  const b = onSnapshot(collection(db, "orgs", orgId, "caseworkerInvites"), (s) => { invites = s.docs.map((d) => d.data() as CaseworkerInvite); got.add("i"); send(); }, onError);
  return () => { a(); b(); };
}

/** Every caseworker's page, by person (for the team, which keeps them current). */
export function watchPartnerPages(db: Firestore, orgId: string, onChange: (docs: Map<string, unknown>) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(db, "orgs", orgId, "partnerPages"), (s) => onChange(new Map(s.docs.map((d) => [d.id, d.data()]))), onError);
}

/** One caseworker's own page (for the caseworker). Null until a team app has written it. */
export function watchPartnerPage(db: Firestore, orgId: string, personId: string, onChange: (p: PartnerPage | null) => void, onError: (e: Error) => void) {
  return onSnapshot(doc(db, "orgs", orgId, "partnerPages", personId), (s) => onChange(s.exists() ? (s.data() as PartnerPage) : null), onError);
}

/** A caseworker sends a referral. */
export async function sendReferral(db: Firestore, r: ReferralDoc) {
  await setDoc(doc(db, "orgs", r.orgId, "partnerReferrals", r.id), r);
}

/** Referrals waiting to be added to the waitlist (for the team). */
export function watchReferrals(db: Firestore, orgId: string, onChange: (refs: ReferralDoc[]) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(db, "orgs", orgId, "partnerReferrals"), (s) => onChange(s.docs.map((d) => d.data() as ReferralDoc)), onError);
}

export async function clearReferrals(db: Firestore, orgId: string, ids: string[]) {
  const batch = writeBatch(db);
  for (const id of ids) batch.delete(doc(db, "orgs", orgId, "partnerReferrals", id));
  await batch.commit();
}

// ---------- the website contact form ----------

/** A company's public form settings (publicForms/{orgId}), or null if it was never set up. Anyone can read it. */
export async function getPublicForm(db: Firestore, orgId: string): Promise<PublicFormDoc | null> {
  return readForm((await getDoc(doc(db, "publicForms", orgId))).data(), orgId);
}

/** An owner saves the form's settings. firestore.rules checks the shape. */
export async function savePublicForm(db: Firestore, f: PublicFormDoc) {
  await setDoc(doc(db, "publicForms", f.orgId), f);
}

/** Website messages waiting to be added to the records (for the team). */
export function watchInquiries(db: Firestore, orgId: string, onChange: (qs: WebInquiryDoc[]) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(db, "orgs", orgId, "webInquiries"), (s) => onChange(s.docs.map((d) => d.data() as WebInquiryDoc)), onError);
}

export async function clearInquiries(db: Firestore, orgId: string, ids: string[]) {
  const batch = writeBatch(db);
  for (const id of ids) batch.delete(doc(db, "orgs", orgId, "webInquiries", id));
  await batch.commit();
}
