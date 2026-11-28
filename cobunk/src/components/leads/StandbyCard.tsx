"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { addStandby, canAskStandby, standbyFrom, type LeadRow } from "@/lib/leads";
import { fmtDate } from "@/components/ui";

/**
 * The standby trick: when an owner answers (most say no), ask whether they have another house coming free in
 * the next 3 months. Each one becomes its own lead on Standby, with a call on the calendar.
 */
export function StandbyCard({ row, onDone, onOpen }: { row: LeadRow; onDone: (m: string) => void; onOpen: (leadId: string) => void }) {
  const { state, act } = useStore();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [freeOn, setFreeOn] = useState("");
  const [notes, setNotes] = useState("");
  const lead = row.lead;
  if (!lead) return null;

  // A standby lead: say where it came from and when it's free.
  if (lead.standby) {
    const from = state.leads.find((l) => l.id === lead.standby!.fromLeadId);
    const fromHouse = state.houses.find((h) => h.id === from?.houseId);
    return (
      <aside className="card flex flex-col gap-1.5 text-[13.5px]">
        <div className="flex items-center gap-2"><span className="chip b">Standby</span><b>Coming free {lead.standby.freeOn ? `about ${fmtDate(lead.standby.freeOn, { month: "short", day: "numeric", year: "numeric" })}` : "soon"}</b></div>
        {fromHouse ? <p className="muted">The owner of <button type="button" className="underline" onClick={() => onOpen(from!.id)}>{fromHouse.address}</button> told you about it.</p> : null}
        {lead.standby.notes ? <p>{lead.standby.notes}</p> : null}
        <p className="faint text-[12.5px]">There&apos;s a task to call them two weeks before. Log the call above when you talk.</p>
      </aside>
    );
  }

  if (!canAskStandby(row.stage)) return null;
  const linked = standbyFrom(state, lead.id);
  const owner = row.person?.name.split(" ")[0] ?? "the owner";

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!freeOn) return onDone("Add about when it comes free.");
    let id = "";
    act((s, now) => {
      const r = addStandby(s, lead.id, { address, freeOn, notes }, now);
      if (!r) return s;
      id = r.leadId;
      return r.state;
    });
    if (!id) return;
    setOpen(false);
    setAddress("");
    setFreeOn("");
    setNotes("");
    onDone("Saved on Standby, with a task to call two weeks before.");
  };

  return (
    <aside className="card flex flex-col gap-3 text-[13.5px]" aria-label="Standby">
      <div>
        <h3 className="text-[15px]">Another house coming?</h3>
        <p className="muted">{row.stage === "closed" ? "They said no to this house. " : ""}{owner === "the owner" ? "Ask the owner" : `Ask ${owner}`} if they have another house coming free in the next 3 months{row.stage === "closed" ? " (the message is drafted above)" : ""}. Save it here so it&apos;s waiting for you.</p>
      </div>
      {linked.length ? (
        <ul className="flex flex-col gap-1">
          {linked.map((l) => {
            const h = state.houses.find((x) => x.id === l.houseId);
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-2">
                <span className="chip b">Standby</span>
                <button type="button" className="font-semibold hover:underline" onClick={() => onOpen(l.id)}>{h?.address ?? "House"}</button>
                {l.standby?.freeOn ? <span className="muted">free about {fmtDate(l.standby.freeOn)}</span> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {open ? (
        <form className="flex flex-col gap-2" onSubmit={save}>
          <label className="field">Address, if they said<input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="22 Cedar St" /></label>
          <label className="field">Free about<input className="input" type="date" value={freeOn} onChange={(e) => setFreeOn(e.target.value)} required /></label>
          <label className="field">Notes<textarea className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Bedrooms, rent, why it's coming free…" /></label>
          <div className="flex gap-2">
            <button className="btn sm pri" type="submit">Save on Standby</button>
            <button className="btn sm ghost" type="button" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn sm self-start" onClick={() => setOpen(true)}>Owner has another house coming</button>
      )}
    </aside>
  );
}
