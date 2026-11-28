"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { addDays, dayString } from "@/lib/ops";
import { AGENCY_CALL_LABEL, addAgency, addCaseworker, updateAgency } from "@/lib/ops-fill";
import type { Agency, AgencyKind } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { ago, PersonLink, TextField, useToast } from "@/components/ui";

const KIND_LABEL: Record<AgencyKind, string> = { government: "Government", nonprofit: "Nonprofit", health: "Hospital", faith: "Faith group", jobs: "Job center" };
const LIST_LABEL: Record<Agency["providerList"], { t: string; tone: string }> = { approved: { t: "Approved", tone: "g" }, applied: { t: "Applied", tone: "y" }, not_asked: { t: "Not asked yet", tone: "" } };

export default function PartnersPage() {
  const { state } = useStore();
  const toast = useToast();
  const [sel, setSel] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  // Below the two-column layout the agency's panel sits under the table, so bring it into view.
  const pick = (id: string) => {
    setSel(id);
    if (window.matchMedia("(max-width: 1279px)").matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
  };
  const [adding, setAdding] = useState(false);
  const [announce, setAnnounce] = useState(false);
  const order: AgencyKind[] = ["government", "health", "nonprofit", "jobs", "faith"];
  const agencies = [...state.agencies].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name));
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker"));
  const soon = addDays(dayString(new Date()), 14);
  const beds = state.houses.flatMap((h) => {
    const l = state.launches.find((x) => x.houseId === h.id && x.status === "active");
    return h.rooms.flatMap((r) => r.beds.filter((b) => !b.matchedId && (b.status === "open" || (b.status === "turnover" && (b.readyOn ?? "") <= soon) || (b.status === "setup" && (l?.fields.openDate ?? "9") <= soon))).map((b) => ({ h, b })));
  });
  const a = state.agencies.find((x) => x.id === sel);
  const note = `Hi, this is ${state.org.ownerName} with ${state.org.name}. We have ${beds.length} furnished ${beds.length === 1 ? "room" : "rooms"} opening in the next two weeks${beds.length ? ` at ${Array.from(new Set(beds.map((x) => x.h.address))).join(", ")}` : ""}. Utilities and Wi-Fi are included, and VA benefits, SSI, vouchers and program payments all count as income. Reply or use the portal to refer someone.`;

  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-wrap items-center gap-4 !border-0">
        <div className="min-w-0 flex-1">
          <h2 className="text-[22px] text-white">{beds.length} {beds.length === 1 ? "bed opens" : "beds open"} in the next 2 weeks</h2>
          <p className="mt-1 text-[14px] text-[#bcd2cf]">Send a &ldquo;new beds available&rdquo; note to the {caseworkers.length} caseworkers on your list.</p>
        </div>
        <button className="btn gold" onClick={() => setAnnounce((v) => !v)} aria-expanded={announce}>{announce ? "Hide announcement" : "Preview announcement"}</button>
        {announce ? (
          <div className="w-full rounded-[16px] bg-white/95 p-4 text-[14px] text-[var(--ink)]">
            <p>{note}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn sm pri" onClick={() => { navigator.clipboard?.writeText(note); toast.show("Announcement copied."); }}>Copy the note</button>
              <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(caseworkers.map((c) => c.email).filter(Boolean).join(", ")); toast.show("Caseworker emails copied. Paste them into BCC."); }}>Copy caseworker emails</button>
              <span className="faint self-center text-[12.5px]">You send it. Sending from CoBunk, with unsubscribe, arrives with cloud accounts.</span>
            </div>
          </div>
        ) : null}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Link className="btn sm pri" href="/partners/calls"><Icon name="phone" size={14} /> Start an agency call session</Link>
        <Link className="btn sm" href="/partners/portal">Caseworker portal</Link>
        <button className="btn sm ml-auto" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>{adding ? "Close" : "Add agency"}</button>
      </div>

      {adding ? <AddAgency onDone={(id) => { setAdding(false); setSel(id); }} /> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card overflow-x-auto !p-0">
          <table className="tbl">
            <thead><tr><th>Agency</th><th className="hidden md:table-cell">Who you talk to</th><th>Provider list</th><th className="hidden lg:table-cell">Last call</th><th>Referrals</th></tr></thead>
            <tbody>
              {agencies.map((x) => {
                const n = state.placements.filter((p) => p.agencyId === x.id).length;
                const cws = caseworkers.filter((c) => c.agencyId === x.id).length;
                return (
                  <tr key={x.id} className={sel === x.id ? "sel" : ""}>
                    <td>
                      <button className="text-left font-semibold underline decoration-[#cfe0d8] underline-offset-4" onClick={() => pick(x.id)}>{x.name}</button>
                      <span className="faint block text-[12px]">{KIND_LABEL[x.kind]}{x.area ? ` · ${x.area}` : ""}</span>
                    </td>
                    <td className="hidden text-[13.5px] md:table-cell">{x.contactRole}<span className="faint block text-[12px]">{cws ? `${cws} caseworker${cws === 1 ? "" : "s"}` : "No caseworkers yet"}</span></td>
                    <td><span className={`chip ${LIST_LABEL[x.providerList].tone}`}>{LIST_LABEL[x.providerList].t}</span></td>
                    <td className="hidden text-[13px] lg:table-cell">{AGENCY_CALL_LABEL[x.call]}<span className="faint block text-[12px]">{x.lastCallAt ? ago(x.lastCallAt) : ""}</span></td>
                    <td className="text-[15px] font-bold">{n}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="faint px-4 py-3 text-[12.5px]">Government agencies are listed first. They refer more often, and their clients usually have steady income.</p>
        </section>

        <aside ref={panel} className="scroll-mt-16 xl:sticky xl:top-6 xl:self-start">
          {a ? <AgencyPanel a={a} onClose={() => setSel(null)} /> : (
            <div className="card flex flex-col gap-2">
              <h3>Pick an agency</h3>
              <p className="muted text-[14px]">See its caseworkers and referrals, add a caseworker, or change its provider-list status.</p>
            </div>
          )}
        </aside>
      </div>
      {toast.node}
    </div>
  );
}

function AddAgency({ onDone }: { onDone: (id: string) => void }) {
  const { act } = useStore();
  const [v, setV] = useState({ name: "", area: "", kind: "government" as AgencyKind, contactRole: "", phone: "" });
  return (
    <section className="card flex flex-col gap-4">
      <h3>Add agency</h3>
      <div className="grid gap-4 md:grid-cols-3">
        <TextField label="Agency name" value={v.name} onChange={(x) => setV({ ...v, name: x })} required />
        <label className="field">Type<select className="select" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as AgencyKind })}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <TextField label="Area" value={v.area} onChange={(x) => setV({ ...v, area: x })} />
        <TextField label="Who you talk to" value={v.contactRole} onChange={(x) => setV({ ...v, contactRole: x })} placeholder="Housing coordinator" />
        <TextField label="Main phone" type="tel" value={v.phone} onChange={(x) => setV({ ...v, phone: x })} />
      </div>
      <button className="btn pri self-start" disabled={!v.name.trim()} onClick={() => {
        let id = "";
        act((s, now) => { const r = addAgency(s, { ...v, name: v.name.trim(), area: v.area || undefined, phone: v.phone || undefined, contactRole: v.contactRole || "Front desk" }, now); id = r.agencyId; return r.state; });
        onDone(id);
      }}>Save agency</button>
    </section>
  );
}

function AgencyPanel({ a, onClose }: { a: Agency; onClose: () => void }) {
  const { state, act } = useStore();
  const [cw, setCw] = useState({ name: "", title: "", email: "", phone: "" });
  const people = state.people.filter((p) => p.roles.includes("caseworker") && p.agencyId === a.id);
  const refs = state.placements.filter((p) => p.agencyId === a.id);
  return (
    <div className="card flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[19px]">{a.name}</h3>
          <div className="muted text-[13px]">{KIND_LABEL[a.kind]} · {a.contactRole}{a.phone ? ` · ${a.phone}` : ""}</div>
        </div>
        <button className="btn sm ghost !px-2" onClick={onClose} aria-label="Close agency details"><Icon name="close" size={16} /></button>
      </div>
      <label className="field">
        Provider list
        <select className="select" value={a.providerList} onChange={(e) => act((s) => updateAgency(s, a.id, { providerList: e.target.value as Agency["providerList"] }))}>
          {Object.entries(LIST_LABEL).map(([k, l]) => <option key={k} value={k}>{l.t}</option>)}
        </select>
      </label>
      {a.notes ? <p className="whitespace-pre-line rounded-[12px] bg-[#f4f8f6] p-3 text-[13.5px]">{a.notes}</p> : null}
      <div className="flex flex-col gap-2">
        <b className="text-[14px]">Caseworkers</b>
        {people.length ? (
          <ul className="flex flex-col gap-1 text-[13.5px]">
            {people.map((p) => <li key={p.id}><PersonLink p={p} />{p.title ? <span className="faint"> · {p.title}</span> : null}{p.email ? <span className="faint"> · {p.email}</span> : null}</li>)}
          </ul>
        ) : <p className="faint text-[13px]">None yet.</p>}
        <div className="grid gap-2 rounded-[14px] border border-dashed border-[#cfdad5] p-3">
          <input className="input !min-h-[36px]" placeholder="Name" value={cw.name} onChange={(e) => setCw({ ...cw, name: e.target.value })} aria-label="Caseworker name" />
          <input className="input !min-h-[36px]" placeholder="Job title" value={cw.title} onChange={(e) => setCw({ ...cw, title: e.target.value })} aria-label="Job title" />
          <input className="input !min-h-[36px]" type="email" placeholder="Work email" value={cw.email} onChange={(e) => setCw({ ...cw, email: e.target.value })} aria-label="Work email" />
          <button className="btn sm self-start" disabled={!cw.name.trim()} onClick={() => { act((s, now) => addCaseworker(s, a.id, cw, now).state); setCw({ name: "", title: "", email: "", phone: "" }); }}>Add caseworker</button>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <b className="text-[14px]">Referrals</b>
        {refs.length ? refs.map((p) => <Link key={p.id} className="text-[13.5px] underline" href={`/placements/${p.id}`}>{state.people.find((x) => x.id === p.personId)?.name}</Link>) : <p className="faint text-[13px]">None yet.</p>}
      </div>
    </div>
  );
}
