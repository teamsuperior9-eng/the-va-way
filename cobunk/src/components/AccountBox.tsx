"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- the member app opens as a fresh page on purpose, so it never shares the team app's store. */

import Link from "next/link";
import { useAccount } from "@/lib/cloud/auth";
import { ROLE_LABEL } from "@/lib/cloud/team";

/**
 * Bottom of the sidebar: who is signed in, their role, switching company and signing out.
 * When the sidebar is folded to icons, globals.css swaps the full box for `.acct-mini`: a round initial
 * that unfolds the sidebar (`onExpand`) so the full box is one click away.
 */
export function AccountBox({ onNavigate, onExpand }: { onNavigate: () => void; onExpand: () => void }) {
  const acc = useAccount();
  if (!acc) {
    return (
      <div className="acct-full mt-auto px-3 pt-6 text-[12px] leading-relaxed text-[#7e9a9d]">
        All 4 stages are live: <b className="text-[#cfe3df]">find houses, launch them, fill the rooms, run your homes and grow</b>, plus the <a href="/my" className="font-bold text-[#cfe3df] underline">member app</a>. This copy runs on the sample company in this browser. Sending and payments aren&apos;t connected yet.
      </div>
    );
  }
  const { me, role, memberships, invites, memberInvites, homes, orgId, switchOrg, signOut } = acc;
  const waiting = invites.length + memberInvites.length;
  const initial = (me?.name || me?.email || "?").trim().charAt(0).toUpperCase();
  const miniLabel = `${me?.name || "Your account"}${waiting ? `, ${waiting > 1 ? `${waiting} invites` : "1 invite"} waiting` : ""}. Expand sidebar to see your account`;
  return (
    <>
      <div className="acct-mini mt-auto pt-6">
        <button type="button" onClick={onExpand} aria-label={miniLabel} title={miniLabel}>
          {initial}
          {waiting ? <span className="dot" aria-hidden="true" /> : null}
        </button>
      </div>
      <div className="acct-full mt-auto px-2 pt-6">
        {waiting ? (
          <Link href="/start" onClick={onNavigate} className="mb-2 flex items-center gap-2 rounded-[12px] bg-[var(--gold)] px-3 py-2 text-[12.5px] font-bold text-[var(--ink)] no-underline">
            {waiting > 1 ? `${waiting} invites waiting` : invites[0] ? `Invite to join ${invites[0].orgName}` : `Member app invite from ${memberInvites[0].orgName}`} →
          </Link>
        ) : null}
        <div className="rounded-[12px] bg-white/[.06] p-3 text-[12.5px] text-[#cfe3df]">
          <div className="truncate text-[13.5px] font-bold text-white">{me?.name}</div>
          <div className="truncate text-[#8fb3b0]">{me?.email}</div>
          <div className="mt-0.5 text-[#8fb3b0]">{role ? ROLE_LABEL[role] : ""}</div>
          {memberships.length > 1 ? (
            <label className="mt-2 block">
              <span className="sr-only">Company</span>
              <select
                className="w-full rounded-[8px] border border-white/15 bg-transparent px-2 py-1.5 text-[12.5px] text-white"
                value={orgId ?? ""}
                onChange={(e) => { switchOrg(e.target.value); onNavigate(); }}
              >
                {memberships.map((m) => <option key={m.orgId} value={m.orgId} className="text-black">{m.orgName}</option>)}
              </select>
            </label>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            <Link href="/start" className="font-bold text-[#cfe3df] underline" onClick={onNavigate}>Add a company</Link>
            {homes.length ? <a href="/my" className="font-bold text-[#cfe3df] underline">Your member app</a> : null}
            <button className="font-bold text-[#cfe3df] underline" onClick={() => signOut()}>Sign out</button>
          </div>
        </div>
      </div>
    </>
  );
}
