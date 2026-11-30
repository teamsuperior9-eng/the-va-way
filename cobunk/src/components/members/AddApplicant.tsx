"use client";

// Add someone to Members by hand: a call, a walk-in or a caseworker on the phone. Opens their record.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addApplicant } from "@/lib/ops-fill";
import { SOURCE_APPLICANT } from "@/lib/placement-steps";
import type { ApplicantSource } from "@/lib/types";
import { TextField } from "@/components/ui";

export function AddApplicant({ onDone }: { onDone: () => void }) {
  const { state, act } = useStore();
  const router = useRouter();
  const [v, setV] = useState({ name: "", phone: "", email: "", textOk: false, source: "referral" as ApplicantSource, caseworkerId: "", wantsBy: "", note: "" });
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker"));
  const ok = v.name.trim() && (v.phone.trim() || v.email.trim());
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));

  function save() {
    let personId = "";
    act((s, now) => {
      const r = addApplicant(s, { ...v, caseworkerId: v.source === "referral" ? v.caseworkerId || undefined : undefined }, now);
      personId = r.state.placements.find((p) => p.id === r.placementId)?.personId ?? "";
      return r.state;
    });
    onDone();
    if (personId) router.push(`/members/${personId}`);
  }

  return (
    <section className="card flex flex-col gap-4">
      <h3>Add someone</h3>
      <div className="grid gap-4 md:grid-cols-3">
        <TextField label="Name" value={v.name} onChange={(x) => set("name", x)} required />
        <TextField label="Phone" type="tel" value={v.phone} onChange={(x) => set("phone", x)} />
        <TextField label="Email" type="email" value={v.email} onChange={(x) => set("email", x)} />
        <label className="field">
          Came from
          <select className="select" value={v.source} onChange={(e) => set("source", e.target.value as ApplicantSource)}>
            {Object.entries(SOURCE_APPLICANT).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        {v.source === "referral" ? (
          <label className="field">
            Caseworker
            <select className="select" value={v.caseworkerId} onChange={(e) => set("caseworkerId", e.target.value)}>
              <option value="">Choose…</option>
              {caseworkers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` · ${c.company}` : ""}</option>)}
            </select>
          </label>
        ) : null}
        <TextField label="Wants to move by" type="date" value={v.wantsBy} onChange={(x) => set("wantsBy", x)} />
        <label className="field md:col-span-3">
          Anything we should know (accommodations only)
          <input className="input" value={v.note} onChange={(e) => set("note", e.target.value)} placeholder="Needs a ground-floor room" />
        </label>
      </div>
      <label className="check"><input type="checkbox" checked={v.textOk} onChange={(e) => set("textOk", e.target.checked)} /><span>They said yes to texts</span></label>
      <div className="flex gap-2">
        <button className="btn pri" disabled={!ok} onClick={save}>Add &amp; start their steps</button>
        <span className="faint self-center text-[12.5px]">Same phone or email as someone saved? CoBunk uses that record.</span>
      </div>
    </section>
  );
}
