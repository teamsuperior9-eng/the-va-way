"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { addLead, logCall, OUTCOME_LABEL, startDeal, type NewLead } from "@/lib/ops";
import type { LeadSource, LeadStatus } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { ago, Empty, SOURCE_LABEL, LeadChip, money, NumberField, PersonLink, HouseLink, TextField, useToast } from "@/components/ui";

const FILTERS: { key: string; label: string; match: (s: LeadStatus) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "call", label: "To call", match: (s) => s === "new" || s === "no_answer" || s === "voicemail" || s === "call_back" },
  { key: "interested", label: "Interested", match: (s) => s === "interested" },
  { key: "deal", label: "In a deal", match: (s) => s === "deal" },
  { key: "no", label: "Not interested", match: (s) => s === "not_interested" },
];


const OUTCOMES: Exclude<LeadStatus, "new" | "deal">[] = ["interested", "call_back", "voicemail", "no_answer", "not_interested"];

const BLANK: NewLead = { address: "", city: "", bedrooms: 4, askingRent: 0, source: "listing", listingUrl: "", ownerName: "", phone: "", email: "", textOk: false };

export default function LeadsPage() {
  const { state, act } = useStore();
  const router = useRouter();
  const toast = useToast();
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<NewLead>({ ...BLANK, city: state.org.city });
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number] | "">("");
  const [note, setNote] = useState("");

  const rows = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    const needle = q.trim().toLowerCase();
    return state.leads
      .map((l) => ({ l, h: state.houses.find((h) => h.id === l.houseId), p: state.people.find((p) => p.id === l.personId), d: state.deals.find((d) => d.houseId === l.houseId && d.status !== "lost") }))
      .filter((r) => f.match(r.l.status))
      .filter((r) => !needle || `${r.h?.address} ${r.h?.city} ${r.p?.name} ${r.p?.phone}`.toLowerCase().includes(needle))
      .sort((a, b) => order(a.l.status) - order(b.l.status) || b.l.createdAt.localeCompare(a.l.createdAt));
  }, [state, filter, q]);

  const counts = FILTERS.map((f) => state.leads.filter((l) => f.match(l.status)).length);
  const selected = rows.find((r) => r.l.id === sel);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.address.trim() || !form.ownerName.trim()) return toast.show("Add the address and the owner's name.");
    if (!form.phone?.trim() && !form.email?.trim()) return toast.show("Add a phone number or an email so someone can reach the owner.");
    let result: { leadId: string; reused: { person: boolean; house: boolean } } | undefined;
    act((s, now) => {
      const r = addLead(s, { ...form, askingRent: form.askingRent || undefined }, now);
      result = r;
      return r.state;
    });
    setAdding(false);
    setForm({ ...BLANK, city: state.org.city });
    setFilter("all");
    if (!result) return;
    setSel(result.leadId);
    const bits = [result.reused.person && "this owner was already in People", result.reused.house && "this house was already a lead"].filter(Boolean);
    toast.show(bits.length ? `Saved. No duplicate: ${bits.join(" and ")}.` : "Lead saved. It's first in the call list.");
  }

  function saveCall() {
    if (!selected || !outcome) return;
    const id = selected.l.id;
    act((s, now) => logCall(s, id, outcome, note, now));
    toast.show(`Call logged on ${selected.p?.name}'s record.`);
    setNote("");
    setOutcome("");
  }

  function openDeal(leadId: string) {
    let dealId = "";
    act((s, now) => {
      const r = startDeal(s, leadId, now);
      dealId = r.dealId;
      return r.state;
    });
    if (dealId) router.push(`/deals/${dealId}`);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f, i) => (
          <button key={f.key} className={`btn sm ${filter === f.key ? "pri" : ""}`} onClick={() => setFilter(f.key)} aria-pressed={filter === f.key}>
            {f.label} <span className="opacity-70">{counts[i]}</span>
          </button>
        ))}
        <label className="relative ml-auto">
          <span className="sr-only">Search leads</span>
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7a888c]"><Icon name="search" size={16} /></span>
          <input className="input !min-h-[38px] !w-[240px] !pl-9" placeholder="Search leads" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className="btn gold" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
          <Icon name="plus" size={16} strokeWidth={2.4} /> Add a lead
        </button>
      </div>

      {adding ? (
        <form className="card grid gap-4" onSubmit={submit}>
          <div className="flex items-center justify-between">
            <h2>Add a lead</h2>
            <span className="muted text-sm">If the owner or house is already saved, CoBunk uses that record instead of making a copy.</span>
          </div>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="md:col-span-2"><TextField label="House address" required value={form.address} onChange={(v) => setForm({ ...form, address: v })} placeholder="14 Aspen Dr" /></div>
            <TextField label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} />
            <label className="field">
              Where you found it
              <select className="select" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value as LeadSource })}>
                {Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <NumberField label="Bedrooms" value={form.bedrooms} onChange={(n) => setForm({ ...form, bedrooms: n })} />
            <NumberField label="Asking rent" prefix="$" value={form.askingRent ?? 0} onChange={(n) => setForm({ ...form, askingRent: n })} step={50} />
            <div className="md:col-span-2"><TextField label="Listing link" value={form.listingUrl ?? ""} onChange={(v) => setForm({ ...form, listingUrl: v })} placeholder="https://" /></div>
            <TextField label="Owner name" required value={form.ownerName} onChange={(v) => setForm({ ...form, ownerName: v })} />
            <TextField label="Owner phone" type="tel" value={form.phone ?? ""} onChange={(v) => setForm({ ...form, phone: v })} />
            <TextField label="Owner email" type="email" value={form.email ?? ""} onChange={(v) => setForm({ ...form, email: v })} />
            <label className="check self-end pb-2">
              <input type="checkbox" checked={form.textOk} onChange={(e) => setForm({ ...form, textOk: e.target.checked })} />
              <span>The owner said it&apos;s OK to text them</span>
            </label>
          </div>
          <div className="flex gap-2">
            <button className="btn pri" type="submit">Save lead</button>
            <button className="btn" type="button" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="card !p-0 overflow-x-auto">
          {rows.length ? (
            <table className="tbl">
              <thead>
                <tr><th>House</th><th>Owner</th><th>Status</th><th>Calls</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map(({ l, h, p, d }) => (
                  <tr key={l.id} className={sel === l.id ? "sel" : ""}>
                    <td>
                      <HouseLink h={h} />
                      <div className="muted text-[13px]">{h?.bedrooms} bd · {h?.askingRent ? money(h.askingRent) + "/mo" : h?.askingPrice ? money(h.askingPrice) + " to buy" : "price not known"} · {h ? SOURCE_LABEL[h.source] : ""}</div>
                    </td>
                    <td>
                      <PersonLink p={p} />
                      <div className="muted text-[13px]">{p?.phone || p?.email || "no contact yet"}</div>
                    </td>
                    <td><LeadChip status={l.status} /></td>
                    <td className="text-[13px]">
                      <b>{l.attempts}</b> <span className="muted">· {l.lastCallAt ? ago(l.lastCallAt) : "not called"}</span>
                    </td>
                    <td className="text-right">
                      {d ? (
                        <Link className="btn sm pri" href={`/deals/${d.id}`}>Open deal</Link>
                      ) : (
                        <button className="btn sm" onClick={() => { setSel(l.id); setOutcome(""); setNote(""); }}>
                          <Icon name="phone" size={15} /> Log call
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-6"><Empty title="No leads here">Try another filter, or add a lead from a listing, a mailer reply or a Facebook post.</Empty></div>
          )}
        </div>

        <aside className="card flex flex-col gap-4 self-start xl:sticky xl:top-5">
          {selected ? (
            <>
              <div>
                <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">Calling</div>
                <h2 className="mt-1">{selected.p?.name}</h2>
                <div className="muted text-sm">{selected.h?.address}, {selected.h?.city}</div>
              </div>
              {selected.p?.phone ? (
                <a className="btn pri w-full" href={`tel:${selected.p.phone.replace(/[^\d+]/g, "")}`}>
                  <Icon name="phone" size={16} /> Call {selected.p.phone}
                </a>
              ) : (
                <div className="chip y self-start">No phone. Email {selected.p?.email}</div>
              )}
              <div className="rounded-[14px] bg-[#f4f8f6] p-3 text-[13.5px] leading-relaxed">
                <b>What to say:</b> &ldquo;Hi, I run a small company that leases whole houses for the long term and rents the rooms to working adults and veterans. We pay on time every month and handle the upkeep. Would you be open to that?&rdquo;
              </div>
              <fieldset className="flex flex-col gap-2 border-0 p-0">
                <legend className="field mb-2">How did it go?</legend>
                <div className="flex flex-wrap gap-2">
                  {OUTCOMES.map((o) => (
                    <button key={o} type="button" className={`btn sm ${outcome === o ? "pri" : ""}`} aria-pressed={outcome === o} onClick={() => setOutcome(o)}>
                      {OUTCOME_LABEL[o]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="field">
                Notes
                <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Best time to call back, what they asked, how many people they'd allow…" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button className="btn" disabled={!outcome} onClick={saveCall}>Save call</button>
                <button className="btn gold" onClick={() => openDeal(selected.l.id)}>
                  Start the deal <Icon name="arrow" size={15} strokeWidth={2.2} />
                </button>
              </div>
              <p className="faint text-[12.5px]">Starting the deal opens the guided steps. The owner&apos;s details carry over, so nobody types them twice. Texting stays off unless the owner said yes{selected.p?.textOk ? " (they did)" : ""}.</p>
            </>
          ) : (
            <Empty title="Pick a lead to call">Tap <b>Log call</b> on any row. You&apos;ll get the number, what to say, and one tap to save how it went.</Empty>
          )}
        </aside>
      </div>
      {toast.node}
    </div>
  );
}

function order(s: LeadStatus) {
  return ({ interested: 0, call_back: 1, new: 2, voicemail: 3, no_answer: 4, deal: 5, not_interested: 6 } as const)[s];
}
