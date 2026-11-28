"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { PersonRole } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { ROLE_LABEL } from "@/components/ui";

const ROLES: ("all" | PersonRole)[] = ["all", "owner_lead", "landlord", "member", "applicant", "caseworker", "team"];

export default function PeoplePage() {
  const { state } = useStore();
  const [role, setRole] = useState<(typeof ROLES)[number]>("all");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return state.people
      .filter((p) => role === "all" || p.roles.includes(role))
      .filter((p) => !n || `${p.name} ${p.phone} ${p.email} ${p.company}`.toLowerCase().includes(n))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state.people, role, q]);

  const where = (pid: string) => {
    for (const h of state.houses) for (const r of h.rooms) for (const b of r.beds) if (b.memberId === pid) return `${h.address} · ${b.label}`;
    const owned = state.houses.filter((h) => h.ownerId === pid);
    if (owned.length) return owned.map((h) => h.address).join(", ");
    return "";
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {ROLES.map((r) => (
          <button key={r} className={`btn sm ${role === r ? "pri" : ""}`} aria-pressed={role === r} onClick={() => setRole(r)}>
            {r === "all" ? "Everyone" : ROLE_LABEL[r]} <span className="opacity-70">{r === "all" ? state.people.length : state.people.filter((p) => p.roles.includes(r)).length}</span>
          </button>
        ))}
        <label className="relative ml-auto">
          <span className="sr-only">Search people</span>
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7a888c]"><Icon name="search" size={16} /></span>
          <input className="input !min-h-[38px] !w-[240px] !pl-9" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <div className="card !p-0 overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Name</th><th>Role</th><th>Contact</th><th>House</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link className="font-semibold underline decoration-[#cfe0d8] underline-offset-4" href={`/people/${p.id}`}>{p.name}</Link>
                  {p.company || p.title ? <div className="muted text-[12.5px]">{p.company ?? p.title}</div> : null}
                </td>
                <td><span className="flex flex-wrap gap-1">{p.roles.map((r) => <span key={r} className={`chip ${r === "member" ? "g" : r === "landlord" ? "dark" : r === "caseworker" ? "b" : r === "applicant" ? "y" : ""}`}>{ROLE_LABEL[r]}</span>)}</span></td>
                <td className="text-[13px]">{p.phone || p.email || <span className="faint">—</span>}{p.textOk ? <span className="chip g ml-2 !py-0 !text-[11px]">OK to text</span> : null}</td>
                <td className="muted text-[13px]">{where(p.id) || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
