"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { addDays, dayString, updatePerson } from "@/lib/ops";
import { addIncident, addPolicy, assignSafetyChecks, logSafety, setIncident, updatePolicy } from "@/lib/ops-run";
import { SAFETY_ITEMS, lastSafety, renewalNote, renewals, safetyCell, safetyDue, safetyHouses } from "@/lib/run-data";
import type { Policy, SafetyItem } from "@/lib/types";
import { Empty, HouseLink, TextField, fmtDate, money, useToast } from "@/components/ui";

const INCIDENT_KINDS = ["Noise complaint", "House rule broken", "Damage", "Police called", "Fire or smoke", "Fall or injury", "Other"];

export default function SafetyPage() {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const toast = useToast();
  const [logFor, setLogFor] = useState<string | null>(null);
  const [incident, setIncidentOpen] = useState(false);
  const houses = safetyHouses(state);
  const due = safetyDue(state, today);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="muted mr-auto text-[14px]">Monthly safety checks, lease renewals, insurance and the incident log.</p>
        <button className="btn sm" onClick={() => setIncidentOpen(!incident)}>Log an incident</button>
        <button className="btn sm pri" disabled={!due.length} onClick={() => {
          let made = 0;
          act((s, now) => { const r = assignSafetyChecks(s, due.map((h) => h.id), addDays(today, 3), now); made = r.made; return r.state; });
          toast.show(made ? `${made} safety check ${made === 1 ? "task" : "tasks"} for the house manager, due ${fmtDate(addDays(today, 3))}.` : "Every house with a check due already has a task waiting.");
        }}>Assign safety checks{due.length ? ` (${due.length})` : ""}</button>
      </div>
      {incident ? <IncidentForm onDone={(m) => { setIncidentOpen(false); if (m) toast.show(m); }} /> : null}

      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-2"><h3 className="mr-auto">Monthly safety checks</h3><span className="muted text-[13px]">Done by the house manager, with a photo of each. Click a house to log one.</span></div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>House</th>{SAFETY_ITEMS.map((i) => <th key={i.key}>{i.label}</th>)}<th>Last done</th><th /></tr></thead>
            <tbody>
              {houses.map((h) => (
                <tr key={h.id} className={logFor === h.id ? "sel" : ""}>
                  <td><HouseLink h={h} /></td>
                  {SAFETY_ITEMS.map((i) => { const c = safetyCell(state, h.id, i.key, today); return <td key={i.key}><span className={`chip ${c.tone}`}>{c.text}</span></td>; })}
                  <td className="muted">{fmtDate(lastSafety(state, h.id)) || "Never"}</td>
                  <td className="text-right"><button className="btn sm" onClick={() => setLogFor(logFor === h.id ? null : h.id)}>Log a check</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {logFor ? <LogCheck houseId={logFor} onDone={(m) => { setLogFor(null); if (m) toast.show(m); }} /> : null}
        {!houses.length ? <Empty title="No running houses yet">Safety checks start when a house launches.</Empty> : null}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Renewals onDone={toast.show} />
        <Insurance />
      </div>

      <Incidents />

      <section className="card flex flex-wrap items-center gap-3 border-[#f3c9c2] bg-[#fff8f6]">
        <span className="chip r">Crisis card</span>
        <p className="text-[14px]">In every house: <b>911</b> for emergencies. <b>Veterans Crisis Line: dial 988, then press 1.</b> Shown in the member app too, once cloud accounts arrive.</p>
      </section>
      {toast.node}
    </div>
  );
}

function LogCheck({ houseId, onDone }: { houseId: string; onDone: (m?: string) => void }) {
  const { state, act } = useStore();
  const h = state.houses.find((x) => x.id === houseId);
  const log = state.safety.find((x) => x.houseId === houseId);
  const [items, setItems] = useState<SafetyItem[]>(SAFETY_ITEMS.map((i) => i.key));
  const [on, setOn] = useState(dayString(new Date()));
  const [expires, setExpires] = useState(log?.extinguisherExpires ?? "");
  return (
    <div className="flex flex-col gap-3 rounded-[16px] border border-[var(--acc)] p-4">
      <h4 className="text-[15px] font-bold">Log a check · {h?.address}</h4>
      <div className="flex flex-wrap gap-4">
        {SAFETY_ITEMS.map((i) => (
          <label key={i.key} className="check"><input type="checkbox" checked={items.includes(i.key)} onChange={(e) => setItems(e.target.checked ? [...items, i.key] : items.filter((x) => x !== i.key))} />{i.label} OK</label>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Checked on" type="date" value={on} onChange={setOn} />
        <TextField label="Extinguisher good until" type="date" value={expires} onChange={setExpires} hint="The date on its tag. Replace or recharge it after." />
      </div>
      <p className="faint text-[12.5px]">Something failed? Leave it unticked and add a repair in Repairs &amp; turnover.</p>
      <div className="flex gap-2">
        <button className="btn sm pri" disabled={!on || (!items.length && expires === (log?.extinguisherExpires ?? ""))} onClick={() => {
          act((s, now) => logSafety(s, houseId, items, on, now, expires && expires !== log?.extinguisherExpires ? expires : undefined));
          onDone(`Safety check logged for ${h?.address}.`);
        }}>Save check</button>
        <button className="btn sm ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </div>
  );
}

function Renewals({ onDone }: { onDone: (m: string) => void }) {
  const { state } = useStore();
  const today = dayString(new Date());
  const list = renewals(state, today);
  return (
    <section className="card flex flex-col gap-1">
      <h3 className="mb-2">Lease renewals</h3>
      {list.map(({ house: h, end, days, lease }) => {
        const owner = state.people.find((p) => p.id === h.ownerId);
        const soon = days <= 60;
        return (
          <div key={h.id} className="flex items-center gap-3 border-b border-[#f0f2f1] py-2.5 text-[14px] last:border-0">
            <span className="min-w-0 flex-1"><HouseLink h={h} /> <span className="muted">· Ends {fmtDate(end)} · {renewalNote(days, lease.increase)} · {money(lease.rent)}/mo</span></span>
            {soon && days >= 0 ? <button className="btn sm flex-none" onClick={() => {
              navigator.clipboard?.writeText(`Hi ${owner?.name.split(" ")[0] ?? "there"}, this is ${state.org.name}. Our lease at ${h.address} ends ${fmtDate(end, { month: "long", day: "numeric" })}. Everything is running well and we'd like to renew. Could we talk about the next term this week?`);
              onDone(`Renewal ask copied${owner ? ` for ${owner.name}` : ""}. Send it yourself.`);
            }}>Copy renewal ask</button> : null}
            <span className={`chip flex-none ${days < 0 ? "r" : soon ? "y" : ""}`}>{days < 0 ? "Ended" : `${days} days`}</span>
          </div>
        );
      })}
      {!list.length ? <p className="muted text-[14px]">Leases show up here when you sign one in a deal.</p> : null}
    </section>
  );
}

function Insurance() {
  const { state, act } = useStore();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<Policy["kind"]>("liability");
  const [name, setName] = useState("");
  const [houseId, setHouseId] = useState("");
  const [renews, setRenews] = useState("");
  const [showMembers, setShowMembers] = useState(false);
  const memberIds = new Set(state.houses.flatMap((h) => h.rooms.flatMap((r) => r.beds)).filter((b) => b.status === "filled" && b.memberId).map((b) => b.memberId!));
  const members = state.people.filter((p) => memberIds.has(p.id));
  const covered = members.filter((p) => p.rentersInsurance).length;
  const pct = members.length ? Math.round((covered / members.length) * 100) : 0;
  return (
    <section className="card flex flex-col gap-1">
      <div className="mb-2 flex items-center justify-between"><h3>Insurance</h3><button className="btn sm ghost" onClick={() => setAdding(!adding)}>Add a policy</button></div>
      {state.policies.map((p) => {
        const h = state.houses.find((x) => x.id === p.houseId);
        return (
          <div key={p.id} className="flex items-center gap-3 border-b border-[#f0f2f1] py-2.5 text-[14px]">
            <span className="min-w-0 flex-1"><b>{p.name}</b><span className="muted block text-[12.5px]">{p.note ?? (h ? h.address : "All houses")}</span></span>
            <label className="muted flex flex-none items-center gap-1.5 text-[12.5px]">Renews <input className="input !min-h-[32px] !w-[150px] !py-0" type="date" value={p.renews} onChange={(e) => act((s) => updatePolicy(s, p.id, { renews: e.target.value }))} /></label>
          </div>
        );
      })}
      <div className="flex items-center gap-3 py-2.5 text-[14px]">
        <span className="min-w-0 flex-1"><b>Members&apos; renters insurance</b><span className="muted block text-[12.5px]">Optional, never required · {covered} of {members.length} have it</span></span>
        <button className="btn sm ghost" onClick={() => setShowMembers(!showMembers)}>{showMembers ? "Done" : "Update"}</button>
        <span className="chip">{pct}%</span>
      </div>
      {showMembers ? (
        <ul className="grid gap-1.5 rounded-[14px] bg-[#f6f8f7] p-3 sm:grid-cols-2">
          {members.map((p) => <li key={p.id}><label className="check"><input type="checkbox" checked={!!p.rentersInsurance} onChange={(e) => act((s) => updatePerson(s, p.id, { rentersInsurance: e.target.checked }))} />{p.name}</label></li>)}
        </ul>
      ) : null}
      {adding ? (
        <div className="mt-2 flex flex-col gap-3 rounded-[16px] border border-[var(--acc)] p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field">Kind<select className="input" value={kind} onChange={(e) => setKind(e.target.value as Policy["kind"])}><option value="liability">Liability (your business)</option><option value="property">Property (a house you own)</option></select></label>
            <TextField label="Name" value={name} onChange={setName} placeholder="Business liability" />
            <label className="field">House<select className="input" value={houseId} onChange={(e) => setHouseId(e.target.value)}><option value="">All houses</option>{state.houses.filter((h) => h.status !== "lead").map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select></label>
            <TextField label="Renews" type="date" value={renews} onChange={setRenews} />
          </div>
          <button className="btn sm pri self-start" disabled={!name.trim() || !renews} onClick={() => { act((s) => addPolicy(s, { kind, name: name.trim(), houseId: houseId || undefined, renews })); setAdding(false); setName(""); setRenews(""); }}>Save policy</button>
        </div>
      ) : null}
    </section>
  );
}

function IncidentForm({ onDone }: { onDone: (m?: string) => void }) {
  const { state, act } = useStore();
  const houses = safetyHouses(state);
  const [houseId, setHouseId] = useState(houses[0]?.id ?? "");
  const [kind, setKind] = useState(INCIDENT_KINDS[0]);
  const [on, setOn] = useState(dayString(new Date()));
  const [summary, setSummary] = useState("");
  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label="Log an incident">
      <h3>Log an incident</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="field">House<select className="input" value={houseId} onChange={(e) => setHouseId(e.target.value)}>{houses.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select></label>
        <label className="field">What happened<select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{INCIDENT_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
        <TextField label="When" type="date" value={on} onChange={setOn} />
      </div>
      <label className="field">What you did
        <textarea className="input min-h-[80px] py-2" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Talked to both members; quiet hours reminder posted." />
      </label>
      <p className="faint text-[12.5px]">Facts and what you did only. Leave out medical or mental-health details: they don&apos;t belong in a business log.</p>
      <div className="flex gap-2">
        <button className="btn pri" disabled={!houseId || !summary.trim()} onClick={() => { act((s, now) => addIncident(s, { houseId, kind, on, summary: summary.trim() }, now)); onDone("Incident logged."); }}>Save</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </section>
  );
}

function Incidents() {
  const { state, act } = useStore();
  const list = [...state.incidents].sort((a, b) => b.on.localeCompare(a.on));
  return (
    <section className="card flex flex-col gap-1">
      <h3 className="mb-2">Incident log</h3>
      {list.map((i) => {
        const h = state.houses.find((x) => x.id === i.houseId);
        return (
          <div key={i.id} className="flex flex-wrap items-center gap-2 border-b border-[#f0f2f1] py-2.5 text-[14px] last:border-0">
            <span className="mr-auto"><b>{i.kind}</b> <span className="muted">· {h?.address} · {fmtDate(i.on)} · {i.summary}</span></span>
            <button className={`chip ${i.status === "closed" ? "g" : "y"}`} onClick={() => act((s) => setIncident(s, i.id, i.status === "closed" ? "open" : "closed"))} title="Click to change">{i.status === "closed" ? "Closed" : "Open"}</button>
          </div>
        );
      })}
      {!list.length ? <p className="muted text-[14px]">Nothing logged. Good.</p> : null}
    </section>
  );
}
