"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addNote, bedsOf, dayString, toggleTask, updateHouse } from "@/lib/ops";
import { DEAL_STEPS, stepTitle } from "@/lib/deal-steps";
import { monthOf, profitByHouse } from "@/lib/money";
import { SAFETY_ITEMS, safetyCell } from "@/lib/run-data";
import { HouseMessage } from "@/components/HouseMessage";
import { MonthRhythm } from "@/components/steps/MonthRhythm";
import { HouseNotices } from "@/components/HouseNotices";
import { OpeningTimeline } from "@/components/OpeningTimeline";
import { HousePlan } from "@/components/plan/HousePlan";
import { HouseCleaning } from "@/components/cleaning/HouseCleaning";
import { houseMembers } from "@/lib/house-message";
import { ago, dueLabel, Empty, HouseChip, money, NumberField, PersonLink, SOURCE_LABEL, Stat, TextField, useToast } from "@/components/ui";

export default function HouseRecord() {
  const { id } = useParams<{ id: string }>();
  const { state, act } = useStore();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [edit, setEdit] = useState(false);
  const [writing, setWriting] = useState(false);
  const h = state.houses.find((x) => x.id === id);
  if (!h) return <Empty title="We couldn't find that house"><Link className="underline" href="/houses">Back to all houses</Link></Empty>;

  const b = bedsOf(h);
  const owner = state.people.find((p) => p.id === h.ownerId);
  const manager = state.people.find((p) => p.id === h.managerId);
  const deal = state.deals.find((d) => d.id === h.dealId) ?? state.deals.find((d) => d.houseId === h.id && d.status !== "lost");
  const tasks = state.tasks.filter((t) => t.houseId === h.id);
  const log = state.activities.filter((a) => a.houseId === h.id);
  const today = dayString(new Date());
  const hp = profitByHouse(state, monthOf(today), today).find((x) => x.house?.id === h.id);
  const repairs = state.repairs.filter((r) => r.houseId === h.id && r.status !== "done").length;
  const safetyOk = SAFETY_ITEMS.every((i) => safetyCell(state, h.id, i.key, today).tone === "g");
  const docs = state.docs.filter((d) => d.houseId === h.id);
  const files = state.files.filter((f) => f.houseId === h.id).length;
  const run = [
    { label: "Money", href: "/money", text: hp ? `${money(hp.collected)} collected of ${money(hp.income)} this month · ${money(hp.profit)} profit` : "No rent or bills this month yet" },
    { label: "Repairs & safety", href: "/upkeep", text: `${repairs ? `${repairs} open ${repairs === 1 ? "repair" : "repairs"}` : "No open repairs"} · safety checks ${safetyOk ? "up to date" : "due"}${h.lease ? ` · lease ends ${new Date(h.lease.end + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""}` },
    { label: "Documents", href: "/documents", text: `${docs.filter((d) => d.status === "signed" || d.status === "signed_both").length} signed · ${docs.filter((d) => d.status === "sent" || d.status === "opened").length} waiting · ${files} ${files === 1 ? "file" : "files"}` },
  ];

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[26px]">{h.address}</h2>
            <HouseChip status={h.status} />
          </div>
          <div className="muted mt-1 text-sm">
            {h.city} · {h.bedrooms} bedrooms{h.bathrooms ? ` · ${h.bathrooms} baths` : ""} · found via {SOURCE_LABEL[h.source]}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <span>Owner: <PersonLink p={owner} /></span>
            <span>House manager: <PersonLink p={manager} /></span>
            {h.listingUrl ? <a className="underline" href={h.listingUrl} target="_blank" rel="noreferrer">Listing</a> : null}
          </div>
        </div>
        <div className="flex gap-2">
          {deal ? <Link className="btn pri" href={`/deals/${deal.id}`}>{deal.status === "signed" ? "Open the signed deal" : `Deal: ${stepTitle(deal.step, deal)}`}</Link> : null}
          {h.launchId && h.status === "launching" ? <Link className="btn gold" href={`/launch/${h.launchId}`}>Launch steps</Link> : null}
          {houseMembers(state, h.id).length ? <button className="btn" onClick={() => setWriting((v) => !v)} aria-expanded={writing}>Message the house</button> : null}
          <button className="btn" onClick={() => setEdit((v) => !v)} aria-expanded={edit}>{edit ? "Done" : "Edit details"}</button>
        </div>
      </section>

      {writing ? <HouseMessage h={h} onDone={(m) => { setWriting(false); if (m) toast.show(m); }} /> : null}

      {edit ? (
        <section className="card grid gap-4 md:grid-cols-3">
          <TextField label="Address" value={h.address} onChange={(v) => act((s) => updateHouse(s, h.id, { address: v }))} />
          <TextField label="City" value={h.city} onChange={(v) => act((s) => updateHouse(s, h.id, { city: v }))} />
          <TextField label="Listing link" value={h.listingUrl ?? ""} onChange={(v) => act((s) => updateHouse(s, h.id, { listingUrl: v }))} />
          <NumberField label="Bedrooms" value={h.bedrooms} onChange={(n) => act((s) => updateHouse(s, h.id, { bedrooms: n }))} />
          <NumberField label="Bathrooms" value={h.bathrooms ?? 0} onChange={(n) => act((s) => updateHouse(s, h.id, { bathrooms: n }))} />
          <NumberField label="Asking rent" prefix="$" step={50} value={h.askingRent ?? 0} onChange={(n) => act((s) => updateHouse(s, h.id, { askingRent: n || undefined }))} />
          <label className="field">
            House manager
            <select className="select" value={h.managerId ?? ""} onChange={(e) => act((s) => updateHouse(s, h.id, { managerId: e.target.value || undefined }))}>
              <option value="">No one yet</option>
              {state.people.filter((p) => p.roles.includes("team")).map((p) => <option key={p.id} value={p.id}>{p.name}{p.title ? ` (${p.title})` : ""}</option>)}
            </select>
          </label>
        </section>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Beds filled" value={b.total ? `${b.filled}/${b.total}` : "—"} sub={b.open ? `${b.open} open` : b.total ? "Full house" : "Beds are made when the lease is signed"} />
        <Stat label="Rent from beds" value={money(b.rent)} sub="Each month" tone="g" />
        <Stat label="Profit" value={h.monthlyProfit ? money(h.monthlyProfit) : "—"} sub="From the deal check" tone="y" />
        <Stat label="Late rent" value={b.late} tone={b.late ? "r" : undefined} sub={b.late ? "Reminder task on Today" : "All paid"} />
      </div>

      <OpeningTimeline house={h} />

      <MonthRhythm house={h} />

      <HousePlan h={h} />

      {h.status === "open" || h.status === "full" || h.status === "launching" ? <HouseCleaning h={h} /> : null}

      <HouseNotices house={h} />

      <section className="card flex flex-col gap-4">
        <h3>Rooms & members</h3>
        {h.rooms.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {h.rooms.map((r) => (
              <div key={r.id} className="rounded-[16px] border border-[var(--line)] bg-white p-3">
                <b className="text-[14px]">{r.name}</b>
                <ul className="mt-2 flex flex-col gap-2">
                  {r.beds.map((bed) => {
                    const m = state.people.find((p) => p.id === bed.memberId);
                    const matched = state.people.find((p) => p.id === bed.matchedId);
                    return (
                      <li key={bed.id} className="flex items-center gap-3 text-[13.5px]">
                        <span className={`win num ${bed.status === "filled" ? "lit" : bed.status === "open" ? "open" : "turn"} ${bed.late ? "late" : ""}`}>{bed.label}</span>
                        <span className="min-w-0 flex-1">
                          {m ? <PersonLink p={m} /> : matched ? <span>Matched: <PersonLink p={matched} /></span> : <span className="font-semibold text-[var(--acc-ink)]">Open bed</span>}
                          <span className="faint block text-[12px]">{money(bed.price)}/mo{bed.late ? " · rent late" : ""}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="No rooms yet">Rooms and beds are created from the deal&apos;s numbers when the lease is signed.</Empty>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card flex flex-col gap-3">
          <h3>Tasks</h3>
          {tasks.length ? (
            <ul className="flex flex-col gap-2">
              {tasks.map((t) => (
                <li key={t.id}>
                  <label className="check">
                    <input type="checkbox" checked={t.done} onChange={() => act((s) => toggleTask(s, t.id))} />
                    <span className={t.done ? "faint line-through" : ""}>{t.title}<span className="faint block text-[12px]">{t.owner} · {dueLabel(t.due).text}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="faint text-sm">No tasks for this house.</p>}
        </section>
        <section className="card flex flex-col gap-3">
          <h3>Notes & history</h3>
          <div className="flex gap-2">
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note to this house" aria-label="New note" />
            <button className="btn" disabled={!note.trim()} onClick={() => { act((s, now) => addNote(s, note, { houseId: h.id }, now)); setNote(""); toast.show("Note saved."); }}>Save</button>
          </div>
          <ul className="flex flex-col gap-2">
            {log.slice(0, 10).map((a) => <li key={a.id} className="text-[13.5px]"><span className="faint">{ago(a.at)} ·</span> {a.text}</li>)}
            {!log.length ? <li className="faint text-sm">Nothing yet.</li> : null}
          </ul>
        </section>
      </div>

      <section className="card flex flex-col gap-3">
        <h3>Running this house</h3>
        <div className="grid gap-3 md:grid-cols-3">
          {run.map((m) => (
            <Link key={m.label} href={m.href} className="rounded-[16px] border border-[var(--line)] p-4 no-underline hover:border-[var(--acc)]">
              <div className="flex items-center justify-between"><b>{m.label}</b><span aria-hidden="true">→</span></div>
              <p className="muted mt-1 text-[13px]">{m.text}</p>
            </Link>
          ))}
        </div>
        {deal ? <p className="faint text-[12.5px]">Deal progress: {deal.completed.length} of {DEAL_STEPS.length} steps.</p> : null}
      </section>
      {toast.node}
    </div>
  );
}
