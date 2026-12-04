"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import type { PersonRole } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { ROLE_LABEL } from "@/components/ui";
import { when } from "@/components/messages/when";
import { AUTO_MODE_LABEL } from "@/lib/workflows";
import { searchApplication } from "@/lib/application-search";

const ROLES: ("all" | PersonRole)[] = ["all", "owner_lead", "landlord", "member", "applicant", "caseworker", "team"];

export default function PeoplePage() {
  const { state } = useStore();
  const [role, setRole] = useState<(typeof ROLES)[number]>("all");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return state.people
      .filter((p) => role === "all" || p.roles.includes(role))
      .map((p) => ({
        p,
        // What they answered on their application, so an applicant can be found by an answer and not
        // only by their name or phone. Kept when the query is empty, so the row shows nothing extra.
        answers: n ? searchApplication(p.application, n, { max: 2 }) : { hits: [], count: 0 },
      }))
      .filter(({ p, answers }) => !n || answers.count > 0 || `${p.name} ${p.phone} ${p.email} ${p.company}`.toLowerCase().includes(n))
      .sort((a, b) => a.p.name.localeCompare(b.p.name));
  }, [state.people, role, q]);

  const last = useMemo(() => {
    const m = new Map<string, { at: string; dir: "in" | "out"; body: string }>();
    for (const x of state.messages) if (!m.has(x.personId) || m.get(x.personId)!.at < x.at) m.set(x.personId, x);
    return m;
  }, [state.messages]);
  const drafts = (pid: string) => state.toSend.filter((t) => t.personId === pid && (t.status === "waiting" || t.status === "failed")).length;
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
          <span className="sr-only">Search people or their application answers</span>
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7a888c]"><Icon name="search" size={16} /></span>
          <input className="input !min-h-[38px] !w-[240px] !pl-9" placeholder="Name, contact or an answer" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <div className="card !p-0 overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Name</th><th>Role</th><th>Contact</th><th>House</th><th>Conversation</th><th>Automations</th></tr></thead>
          <tbody>
            {rows.map(({ p, answers }) => (
              <tr key={p.id}>
                <td className={answers.count ? "min-w-[300px] align-top" : undefined}>
                  <Link className="font-semibold underline decoration-[#cfe0d8] underline-offset-4" href={`/people/${p.id}`}>{p.name}</Link>
                  {p.company || p.title ? <div className="muted text-[12.5px]">{p.company ?? p.title}</div> : null}
                  {answers.count ? (
                    <div className="mt-1.5 flex flex-col gap-1">
                      <span className="chip y self-start !py-0 !text-[11px]">Their application</span>
                      {answers.hits.map((h) => (
                        <p key={`${h.section}:${h.q}`} className="muted max-w-[430px] text-[12px] leading-snug">
                          <span className="font-semibold">{h.section} · {h.q}</span> — {h.snippet}
                        </p>
                      ))}
                      {answers.count > answers.hits.length ? (
                        <span className="faint text-[11.5px]">
                          +{answers.count - answers.hits.length} more {answers.count - answers.hits.length === 1 ? "answer" : "answers"}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </td>
                <td><span className="flex flex-wrap gap-1">{p.roles.map((r) => <span key={r} className={`chip ${r === "member" ? "g" : r === "landlord" ? "dark" : r === "caseworker" ? "b" : r === "applicant" ? "y" : ""}`}>{ROLE_LABEL[r]}</span>)}</span></td>
                <td className="text-[13px]">{p.phone || p.email || <span className="faint">—</span>}{p.textOk ? <span className="chip g ml-2 !py-0 !text-[11px]">OK to text</span> : null}</td>
                <td className="muted text-[13px]">{where(p.id) || "—"}</td>
                <td className="text-[13px]">
                  <Link className="font-semibold underline decoration-[#cfe0d8] underline-offset-4" href={`/inbox?p=${p.id}`}>{last.get(p.id) ? `${last.get(p.id)!.dir === "in" ? "They wrote" : "You wrote"} ${when(last.get(p.id)!.at)}` : "Message"}</Link>
                  {drafts(p.id) ? <span className="chip y ml-2 !py-0 !text-[11px]">{drafts(p.id)} draft{drafts(p.id) === 1 ? "" : "s"}</span> : null}
                </td>
                <td className="text-[12.5px]">{p.autoMode && p.autoMode !== "on" ? <span className="chip y !py-0 !text-[11px]">{AUTO_MODE_LABEL[p.autoMode].label}</span> : <span className="faint">On</span>}</td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={6} className="muted text-[13px]">
                  {q.trim() ? `No one matches “${q.trim()}”, by name, contact or an application answer.`
                    : role === "all" ? "No people yet." : `No one is a ${ROLE_LABEL[role]} yet.`}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
