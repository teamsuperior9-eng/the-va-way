"use client";

// Who is signed in, which companies they belong to, and which one is open.
// Only used when accounts are turned on (see firebase.ts).

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signOut as fbSignOut, type User } from "firebase/auth";
import { cloudEnabled, firebase } from "./firebase";
import { myCaseworkerInvites, myHomes, myInvites, myMemberships, myPartnerHomes, myResidentInvites, type Me } from "./sync";
import type { CaseworkerInvite, Home, Invite, Membership, PartnerHome, ResidentInvite, TeamRole } from "./team";

type Auth = {
  /** False until Firebase has said whether someone is signed in (and their companies are loaded). */
  ready: boolean;
  user: User | null;
  me: Me | null;
  memberships: Membership[];
  invites: (Invite & { orgId: string })[];
  /** Companies where you rent a room, and their member app invites. */
  homes: Home[];
  memberInvites: (ResidentInvite & { orgId: string })[];
  /** Companies whose partner portal you use (you're a caseworker), and their invites. */
  partnerHomes: PartnerHome[];
  partnerInvites: (CaseworkerInvite & { orgId: string })[];
  orgId: string | null;
  role: TeamRole | undefined;
  switchOrg: (orgId: string) => void;
  /** Reloads companies and invites, after creating, joining or leaving one. */
  refresh: (preferOrg?: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Auth | null>(null);
const lastOrgKey = (uid: string) => `cobunk:org:${uid}`;

export function meFrom(u: User): Me {
  return { uid: u.uid, email: u.email ?? "", name: u.displayName || (u.email ?? "").split("@")[0] };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [invites, setInvites] = useState<(Invite & { orgId: string })[]>([]);
  const [homes, setHomes] = useState<Home[]>([]);
  const [memberInvites, setMemberInvites] = useState<(ResidentInvite & { orgId: string })[]>([]);
  const [partnerHomes, setPartnerHomes] = useState<PartnerHome[]>([]);
  const [partnerInvites, setPartnerInvites] = useState<(CaseworkerInvite & { orgId: string })[]>([]);
  const [orgId, setOrgId] = useState<string | null>(null);

  const load = useCallback(async (u: User | null, preferOrg?: string) => {
    if (!u) {
      setMemberships([]);
      setInvites([]);
      setHomes([]);
      setMemberInvites([]);
      setPartnerHomes([]);
      setPartnerInvites([]);
      setOrgId(null);
      return;
    }
    const { db } = firebase();
    // Your companies come first. The other lookups (invites, the member app, the partner portal)
    // can't take them away: if one fails, it counts as none, and you still get into your company.
    const extra = <T,>(p: Promise<T[]>): Promise<T[]> => p.catch((e: unknown) => { console.warn("CoBunk sign-in lookup failed", e); return []; });
    const [ms, inv, hs, minv, ph, pinv] = await Promise.all([
      myMemberships(db, u.uid),
      u.email ? extra(myInvites(db, u.email)) : Promise.resolve([]),
      extra(myHomes(db, u.uid)),
      u.email ? extra(myResidentInvites(db, u.email)) : Promise.resolve([]),
      extra(myPartnerHomes(db, u.uid)),
      u.email ? extra(myCaseworkerInvites(db, u.email)) : Promise.resolve([]),
    ]);
    setMemberships(ms);
    setInvites(inv);
    setHomes(hs);
    setMemberInvites(minv);
    setPartnerHomes(ph);
    setPartnerInvites(pinv);
    const saved = preferOrg ?? localStorage.getItem(lastOrgKey(u.uid));
    const pick = ms.find((m) => m.orgId === saved)?.orgId ?? ms[0]?.orgId ?? null;
    if (pick) localStorage.setItem(lastOrgKey(u.uid), pick);
    setOrgId(pick);
  }, []);

  useEffect(() => {
    if (!cloudEnabled) return;
    const { auth } = firebase();
    return onAuthStateChanged(auth, async (u) => {
      setReady(false);
      setUser(u);
      try {
        await load(u);
      } finally {
        setReady(true);
      }
    });
  }, [load]);

  const refresh = useCallback(async (preferOrg?: string) => {
    const { auth } = firebase();
    await load(auth.currentUser, preferOrg);
  }, [load]);

  const switchOrg = useCallback((id: string) => {
    if (!user) return;
    localStorage.setItem(lastOrgKey(user.uid), id);
    setOrgId(id);
  }, [user]);

  const signOut = useCallback(async () => {
    await fbSignOut(firebase().auth);
  }, []);

  const value = useMemo<Auth>(() => ({
    ready,
    user,
    me: user ? meFrom(user) : null,
    memberships,
    invites,
    homes,
    memberInvites,
    partnerHomes,
    partnerInvites,
    orgId,
    role: memberships.find((m) => m.orgId === orgId)?.role,
    switchOrg,
    refresh,
    signOut,
  }), [ready, user, memberships, invites, homes, memberInvites, partnerHomes, partnerInvites, orgId, switchOrg, refresh, signOut]);

  // Sample mode: no accounts, so useAccount() returns null.
  if (!cloudEnabled) return <>{children}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be used inside AuthProvider");
  return v;
}

/** The same as useAuth, but null when accounts are off (sample mode). */
export function useAccount(): Auth | null {
  return useContext(Ctx);
}
