"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addApplicant } from "@/lib/ops-fill";
import { PLACEMENT_STEPS, SOURCE_APPLICANT, bedName, placementLabel } from "@/lib/placement-steps";
import type { ApplicantSource, Placement } from "@/lib/types";
import { placementStage, type StageKey } from "@/lib/stages";
import { ago, Empty, fmtDate, TextField, useToast } from "@/components/ui";
import { ApplicationLink } from "@/components/ApplicationLink";

// The filters read each placement's stage (stages.ts), so they match the chips and the Members funnel.
type F = "all" | "new" | "docs" | "screening" | "approved" | "closed";
const at = (...k: StageKey[]) => (p: Placement) => p.status === "active" && k.includes(placementStage(p));
const FILTERS: { key: F; label: string; test: (p: Placement) => boolean }[] = [
  { key: "all", label: "Waiting", test: (p) => p.status === "active" },
  { key: "new", label: "New", test: at("interested", "applied") },
  { key: "docs", label: "Documents needed", test: at("documents") },
  { key: "screening", label: "Screening", test: at("decision") },
  { key: "approved", label: "Approved", test: at("ready", "moving_in") },
  { key: "closed", label: "Moved in & closed", test: (p) => p.status !== "active" },
];

export default function WaitlistPage() {
  const { state } = useStore();
  const [f, setF] = useState<F>("all");
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  const list = state.placements.filter(FILTERS.find((x) => x.key === f)!.test).sort((a, b) => b.step - a.step || b.savedAt.localeCompare(a.savedAt));
  const waiting = state.placements.filter((p) => p.status === "active").length;
  const openBeds = state.houses.filter((h) => h.status === "open" || h.status === "full").flatMap((h) => h.rooms.flatMap((r) => r.beds)).filter((b) => b.status === "open" && !b.matchedId).length;
  const listing = `Furnished rooms in clean, managed shared homes in ${state.org.city}. Utilities, Wi-Fi and laundry included. Every member signs the same house rules. Join the waitlist: call or text us, or ask your caseworker to refer you.`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip g">{waiting} on the waitlist</span>
        <span className="chip">{openBeds} open {openBeds === 1 ? "bed" : "beds"} without a match</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(listing); toast.show("Waitlist listing copied."); }}>Copy waitlist listing</button>
          <Link className="btn sm" href="/placements/rules">Screening rules</Link>
          <button className="btn sm pri" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>{adding ? "Close" : "Add applicant"}</button>
        </div>
      </div>

      {adding ? <AddApplicant onDone={() => setAdding(false)} /> : null}

      <ApplicationLink />


      <nav className="flex flex-wrap gap-2" aria-label="Filter applicants">
        {FILTERS.map((x) => {
          const n = state.placements.filter(x.test).length;
          return <button key={x.key} className={`btn sm ${f === x.key ? "pri" : ""}`} aria-pressed={f === x.key} onClick={() => setF(x.key)}>{x.label} · {n}</button>;
        })}
      </nav>

      <section className="card overflow-x-auto !p-0">
        {list.length ? (
          <table className="tbl">
            <thead>
              <tr><th>Applicant</th><th>Came from</th><th className="hidden md:table-cell">Wants to move</th><th>Step</th><th className="hidden lg:table-cell">Bed</th><th>Status</th></tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const who = state.people.find((x) => x.id === p.personId);
                const cw = state.people.find((x) => x.id === p.caseworkerId);
                const h = state.houses.find((x) => x.id === p.houseId);
                const b = h?.rooms.flatMap((r) => r.beds).find((x) => x.id === p.bedId);
                const lab = placementLabel(p);
                return (
                  <tr key={p.id}>
                    <td>
                      <Link className="font-semibold underline decoration-[#cfe0d8] underline-offset-4" href={`/placements/${p.id}`}>{who?.name}</Link>
                      <span className="faint block text-[12px]">Saved {ago(p.savedAt)}</span>
                    </td>
                    <td className="text-[13.5px]">{p.source === "referral" && cw ? <>{cw.company ?? "Referral"}<span className="faint block text-[12px]">{cw.name}</span></> : SOURCE_APPLICANT[p.source]}</td>
                    <td className="hidden text-[13.5px] md:table-cell">{p.fields.wantsBy ? `By ${fmtDate(p.fields.wantsBy)}` : "—"}</td>
                    <td className="text-[13.5px]">{p.status === "active" ? `${Math.min(p.step, PLACEMENT_STEPS.length - 1) + 1}. ${PLACEMENT_STEPS[Math.min(p.step, PLACEMENT_STEPS.length - 1)].title}` : "—"}</td>
                    <td className="hidden text-[13px] lg:table-cell">{b ? bedName(h, b) : <span className="faint">Not matched</span>}</td>
                    <td><span className={`chip ${lab.tone}`}>{lab.text}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <div className="p-5"><Empty title="No one here">Add an applicant, or ask a partner agency to refer someone.</Empty></div>}
      </section>
      <p className="faint text-[12.5px]">CoBunk doesn&apos;t ask for or store diagnoses, medical records, religion or ethnicity. If someone needs a ground-floor room or another accommodation, note only that.</p>
      {toast.node}
    </div>
  );
}

function AddApplicant({ onDone }: { onDone: () => void }) {
  const { state, act } = useStore();
  const router = useRouter();
  const [v, setV] = useState({ name: "", phone: "", email: "", textOk: false, source: "referral" as ApplicantSource, caseworkerId: "", wantsBy: "", note: "" });
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker"));
  const ok = v.name.trim() && (v.phone.trim() || v.email.trim());
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((o) => ({ ...o, [k]: x }));

  function save() {
    let id = "";
    act((s, now) => {
      const r = addApplicant(s, { ...v, caseworkerId: v.source === "referral" ? v.caseworkerId || undefined : undefined }, now);
      id = r.placementId;
      return r.state;
    });
    onDone();
    if (id) router.push(`/placements/${id}`);
  }

  return (
    <section className="card flex flex-col gap-4">
      <h3>Add applicant</h3>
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
        <button className="btn pri" disabled={!ok} onClick={save}>Add &amp; start placement steps</button>
        <span className="faint self-center text-[12.5px]">Same phone or email as someone saved? CoBunk uses that record.</span>
      </div>
    </section>
  );
}
