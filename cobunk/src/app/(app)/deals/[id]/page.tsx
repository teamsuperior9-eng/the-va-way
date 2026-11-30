"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addNote, completeStep, goToStep, loseDeal, toggleTask, updateDeal, updateHouse, updatePerson } from "@/lib/ops";
import { DEAL_STEPS, TOUR_ITEMS, dealBeds, stepTitle, tourScore } from "@/lib/deal-steps";
import { buyDeal } from "@/lib/deal-math";
import type { Deal, House, Person } from "@/lib/types";
import { BuyCalc, LeaseCalc } from "@/components/DealCalc";
import { Icon } from "@/components/Icon";
import { useRailScroll } from "@/components/Guided";
import { DocsFor } from "@/components/documents/DocStatus";
import { ago, Choice, dueLabel, Empty, money, NumberField, PersonLink, TextField, useToast } from "@/components/ui";
import { CallButton } from "@/components/calls/ScriptPanel";
import { ResearchLine } from "@/components/plan/Research";
import { BookChecks } from "@/components/steps/BookChecks";
import { useSkipAsk } from "@/components/steps/SkipDialog";
import { bookChecks } from "@/lib/book-checks";
import { jumpSkips, skipAhead } from "@/lib/step-tracker";

const SRC_LABEL = { record: "From records", needed: "You add", calculated: "Worked out" } as const;

export default function DealWorkspace() {
  const { id } = useParams<{ id: string }>();
  const { state, act, savedAt } = useStore();
  const router = useRouter();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const skip = useSkipAsk();

  const d = state.deals.find((x) => x.id === id);
  const h = d && state.houses.find((x) => x.id === d.houseId);
  const p = d && state.people.find((x) => x.id === d.ownerId);
  const rail = useRailScroll(d ? Math.min(d.step, DEAL_STEPS.length - 1) : 0);
  if (!d || !h || !p) {
    return <Empty title="We couldn't find that deal">It may have been removed. <Link className="underline" href="/deals">Back to the pipeline</Link></Empty>;
  }

  const signed = d.status === "signed";
  const lost = d.status === "lost";
  const stepIdx = Math.min(d.step, DEAL_STEPS.length - 1);
  const step = DEAL_STEPS[stepIdx];
  const needs = step.needs(d, h, p);
  const missing = needs.filter((n) => !n.ok);
  const revisiting = d.completed.includes(stepIdx);
  const tasks = state.tasks.filter((t) => t.dealId === d.id || t.houseId === h.id);
  const log = state.activities.filter((a) => a.dealId === d.id || a.houseId === h.id).slice(0, 8);

  const patch = (fn: (x: Deal) => Deal) => act((s, now) => updateDeal(s, d.id, fn, now));
  const setField = (k: string, v: string) => patch((x) => ({ ...x, fields: { ...x.fields, [k]: v } }));

  async function finish() {
    setTried(true);
    if (revisiting) {
      // Changes are already saved; go back to where the deal really is.
      const all = d!.completed.length >= DEAL_STEPS.length;
      act((s, now) => (all ? updateDeal(s, d!.id, (x) => ({ ...x, step: DEAL_STEPS.length }), now) : goToStep(s, d!.id, firstOpen(d!), now)));
      setTried(false);
      return;
    }
    // Unfinished items: "Skip it? Why?" The skip and the reason are saved on the deal.
    let reason: string | undefined;
    if (missing.length) {
      const r = await skip.ask({ steps: [{ title: stepTitle(stepIdx, d), missing: missing.map((n) => n.label) }] });
      if (!r) return;
      reason = r;
    }
    let miss: string[] = [];
    act((s, now) => {
      const r = completeStep(s, d!.id, now, reason);
      miss = r.missing;
      return r.state;
    });
    if (miss.length) return toast.show(`Still needed: ${miss.join(", ")}.`);
    setTried(false);
    if (reason) return toast.show(`${stepTitle(stepIdx, d)} skipped. It's on Today until it's done.`);
    toast.show(stepIdx === DEAL_STEPS.length - 1 ? "Signed. The house is launching and the house manager has their tasks." : `${step.title} done. Next: ${stepTitle(stepIdx + 1, d)}.`);
  }

  function close() {
    const reason = prompt("Why is this deal closing? (optional)");
    if (reason === null) return;
    act((s, now) => loseDeal(s, d!.id, reason, now));
    toast.show("Deal closed. The lead stays in Leads as Not a fit.");
  }

  return (
    <div className="flex flex-col gap-5">
      {/* header */}
      <section className="card flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[26px]">{h.address}</h2>
            {signed ? <span className="chip dark">Signed</span> : lost ? <span className="chip r">Closed</span> : <span className="chip g">Step {stepIdx + 1} of {DEAL_STEPS.length}</span>}
            <span className="chip b">{d.mode === "buy" ? "Buying" : "Leasing"}</span>
          </div>
          <div className="muted mt-1 text-sm">
            Owner <PersonLink p={p} /> · {h.bedrooms} bedrooms · <Link className="underline" href={`/houses/${h.id}`}>House record</Link>
          </div>
          <div className="mt-2"><ResearchLine h={h} /></div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className="faint flex items-center gap-2 text-[12.5px]" aria-live="polite">
            <span className="win lit" style={{ width: 9 }} aria-hidden="true" /> {savedAt ? `Saved ${ago(d.savedAt)}` : `Last saved ${ago(d.savedAt)}`}
          </span>
          <div className="flex gap-2">
            <CallButton person={p} ctx={{ dealId: d.id, houseId: h.id }} label={`Call ${p.name.split(" ")[0]}`} onSaved={toast.show} />
            {!signed && !lost ? <button className="btn sm ghost danger" onClick={close}>Close deal</button> : null}
            <button className="btn sm" onClick={() => { toast.show("Saved. It's on Today under Pick up where you left off."); setTimeout(() => router.push("/today"), 700); }}>
              Save &amp; finish later
            </button>
          </div>
        </div>
      </section>

      {/* step rail */}
      <ol ref={rail} className="rail grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="Deal steps">
        {DEAL_STEPS.map((s, i) => {
          const done = d.completed.includes(i);
          const cur = d.step < DEAL_STEPS.length && i === stepIdx;
          return (
            <li key={s.key}>
              <button
                className={`flex w-full items-center gap-3 rounded-[16px] border p-3 text-left transition ${cur ? "border-[var(--acc)] bg-white shadow-[0_8px_20px_-12px_rgba(11,122,85,.6)]" : "border-[var(--line)] bg-white/60 hover:bg-white"}`}
                onClick={async () => {
                  // Jumping ahead past unfinished steps asks why, and logs a skip for each.
                  const passed = jumpSkips(state, "deal", d.id, i);
                  if (!passed.length) return act((st, now) => goToStep(st, d.id, i, now));
                  const why = await skip.ask({ steps: passed });
                  if (why) act((st, now) => skipAhead(st, "deal", d.id, i, why, now));
                }}
                disabled={lost}
                aria-current={cur ? "step" : undefined}
              >
                <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-[10px] text-[13px] font-extrabold ${done ? "bg-[var(--acc)] text-white" : cur ? "bg-[var(--gold)] text-[#4a3300]" : "bg-[#eef2f0] text-[#7a888c]"}`}>
                  {done ? <Icon name="check" size={16} strokeWidth={3} /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-2 block text-[13.5px] font-bold leading-tight" title={stepTitle(i, d)}>{stepTitle(i, d)}</span>
                  <span className="faint block text-[11.5px] font-semibold">{s.owner}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {signed && d.step >= DEAL_STEPS.length ? (
        <Signed d={d} h={h} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="card flex flex-col gap-5">
            <div>
              <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">Step {stepIdx + 1} · {step.owner}</div>
              <h2 className="mt-1 text-[24px]">{stepTitle(stepIdx, d)}</h2>
              <p className="muted mt-1 max-w-[70ch] text-[15px]">{step.what}</p>
            </div>
            <StepForm d={d} h={h} p={p} setField={setField} patch={patch} />
            <BookChecks
              checks={bookChecks("deal", step.key, { d, h, p })}
              values={d.checks}
              onChange={(k, v) => patch((x) => ({ ...x, checks: { ...(x.checks ?? {}), [k]: v } }))}
              skipped={[...(d.skips ?? [])].reverse().find((k) => k.step === stepIdx)}
            />
          </section>

          <aside className="flex flex-col gap-4">
            <div className="card flex flex-col gap-3">
              <h3>What this step needs</h3>
              <ul className="flex flex-col gap-2">
                {needs.map((n) => (
                  <li key={n.label} className={`flex items-center gap-3 rounded-[12px] p-2 ${tried && !n.ok ? "bg-[#fff4f2] ring-1 ring-[#f3c2bb]" : ""}`}>
                    <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full ${n.ok ? "bg-[var(--acc)] text-white" : "border-2 border-dashed border-[#c6d3ce]"}`} aria-hidden="true">
                      {n.ok ? <Icon name="check" size={13} strokeWidth={3} /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold">{n.label}</span>
                      <span className="faint block truncate text-[12.5px]">{n.value || "Not yet"}</span>
                    </span>
                    <span className={`src ${n.source}`}>{SRC_LABEL[n.source]}</span>
                  </li>
                ))}
              </ul>
              <div className="rounded-[14px] bg-[#f4f8f6] p-3">
                <div className="text-[12px] font-bold uppercase tracking-[.08em] text-[#7a888c]">When you finish, CoBunk will</div>
                <ul className="mt-2 flex flex-col gap-1 text-[13.5px]">
                  {step.automatic.map((a) => <li key={a} className="flex gap-2"><span className="text-[var(--acc)]">✓</span>{a}</li>)}
                </ul>
              </div>
              {lost ? (
                <div className="chip r self-start">This deal is closed</div>
              ) : (
                <button className="btn pri w-full" onClick={finish}>
                  {revisiting ? (signed ? "Save & back to signed" : "Save & back to the current step") : missing.length ? `Finish step (${missing.length} left)` : stepIdx === DEAL_STEPS.length - 1 ? (d.mode === "buy" ? "Finish: purchase signed" : "Finish: lease signed") : "Finish step"}
                  <Icon name="arrow" size={16} strokeWidth={2.2} />
                </button>
              )}
            </div>

            <div className="card flex flex-col gap-3">
              <h3>Tasks for this house</h3>
              {tasks.length ? (
                <ul className="flex flex-col gap-2">
                  {tasks.slice(-6).map((t) => (
                    <li key={t.id}>
                      <label className="check">
                        <input type="checkbox" checked={t.done} onChange={() => act((s) => toggleTask(s, t.id))} />
                        <span className={t.done ? "faint line-through" : ""}>
                          {t.title}
                          <span className="faint block text-[12px]">{t.owner} · {dueLabel(t.due).text}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : <p className="faint text-sm">Tasks appear here as you finish steps.</p>}
            </div>
          </aside>
        </div>
      )}

      <DocsFor dealId={d.id} />
      <section className="card grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3>Notes</h3>
          <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the next person should know…" aria-label="New note" />
          <button className="btn self-start" disabled={!note.trim()} onClick={() => { act((s, now) => addNote(s, note, { dealId: d.id, houseId: h.id, personId: p.id }, now)); setNote(""); toast.show("Note saved on the deal, the house and the owner."); }}>
            Save note
          </button>
        </div>
        <div className="flex flex-col gap-3">
          <h3>History</h3>
          <ul className="flex flex-col gap-2">
            {log.map((a) => (
              <li key={a.id} className="text-[13.5px]"><span className="faint">{ago(a.at)} ·</span> {a.text}</li>
            ))}
          </ul>
        </div>
      </section>
      {toast.node}
      {skip.node}
    </div>
  );
}

function firstOpen(d: Deal) {
  for (let i = 0; i < DEAL_STEPS.length; i++) if (!d.completed.includes(i)) return i;
  return DEAL_STEPS.length - 1;
}

function StepForm({ d, h, p, setField, patch }: { d: Deal; h: House; p: Person; setField: (k: string, v: string) => void; patch: (fn: (x: Deal) => Deal) => void }) {
  const { act } = useStore();
  const key = DEAL_STEPS[Math.min(d.step, DEAL_STEPS.length - 1)].key;

  if (key === "found") {
    const setRent = (n: number) => {
      act((s) => updateHouse(s, h.id, { askingRent: n || undefined }));
      patch((x) => ({ ...x, lease: { ...x.lease, rent: n, deposit: x.lease.deposit === x.lease.rent ? n : x.lease.deposit }, offer: { ...x.offer, monthlyRent: x.offer.monthlyRent === x.lease.rent ? n : x.offer.monthlyRent } }));
    };
    return (
      <div className="flex flex-col gap-4">
        <div className="chip g self-start">Changes here save to the house and person records</div>
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label="Address" value={h.address} onChange={(v) => act((s) => updateHouse(s, h.id, { address: v }))} />
          <TextField label="Owner name" value={p.name} onChange={(v) => act((s) => updatePerson(s, p.id, { name: v }))} />
          <TextField label="Owner phone" type="tel" value={p.phone ?? ""} onChange={(v) => act((s) => updatePerson(s, p.id, { phone: v }))} />
          <TextField label="Owner email" type="email" value={p.email ?? ""} onChange={(v) => act((s) => updatePerson(s, p.id, { email: v }))} />
          <NumberField label="Bedrooms" value={h.bedrooms} onChange={(n) => act((s) => updateHouse(s, h.id, { bedrooms: n }))} />
          {d.mode === "buy" ? (
            <NumberField label="Asking price" prefix="$" step={1000} value={h.askingPrice ?? 0} onChange={(n) => { act((s) => updateHouse(s, h.id, { askingPrice: n })); patch((x) => ({ ...x, buy: { ...x.buy, askingPrice: n } })); }} />
          ) : (
            <NumberField label="Asking rent" prefix="$" step={50} value={h.askingRent ?? 0} onChange={setRent} />
          )}
        </div>
      </div>
    );
  }

  if (key === "call") {
    return (
      <div className="flex flex-col gap-5">
        {p.phone ? <a className="btn pri self-start" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={16} /> Call {p.name} · {p.phone}</a> : <span className="chip y self-start">No phone on file. Email {p.email}</span>}
        <div className="rounded-[14px] bg-[#f4f8f6] p-4 text-[14px] leading-relaxed">
          <b>Say it simply:</b> &ldquo;My company leases whole houses for two years or more. We pay the full rent every month, on time, and rent the rooms to working adults and veterans. We take care of the upkeep. Would you be open to that?&rdquo;
        </div>
        <Choice label="How did the call go?" value={(d.fields.callOutcome ?? "") as string} options={["Interested", "Call back", "Left voicemail", "No answer", "Not interested"].map((v) => ({ value: v, label: v }))} onChange={(v) => setField("callOutcome", v)} />
        <Choice label="Open to renting by the room?" value={(d.fields.openToRooms ?? "") as string} options={["Yes", "Not sure", "No"].map((v) => ({ value: v, label: v }))} onChange={(v) => setField("openToRooms", v)} />
        <TextField label="Best time to tour" value={d.fields.tourTime ?? ""} onChange={(v) => setField("tourTime", v)} placeholder="Saturday morning" />
        <label className="field">Call notes<textarea className="textarea" value={d.fields.callNotes ?? ""} onChange={(e) => setField("callNotes", e.target.value)} placeholder="Why they're renting, what worries them, what they asked…" /></label>
      </div>
    );
  }

  if (key === "numbers") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex gap-2" role="group" aria-label="Lease or buy">
          <button className={`btn sm ${d.mode === "lease" ? "pri" : ""}`} aria-pressed={d.mode === "lease"} onClick={() => patch((x) => ({ ...x, mode: "lease" }))}>Lease the house</button>
          <button className={`btn sm ${d.mode === "buy" ? "pri" : ""}`} aria-pressed={d.mode === "buy"} onClick={() => patch((x) => ({ ...x, mode: "buy", buy: { ...x.buy, askingPrice: x.buy.askingPrice || h.askingPrice || 0 } }))}>Buy with seller financing</button>
          <Link href="/leads/market" className="btn sm ghost ml-auto">Check room prices nearby</Link>
        </div>
        {d.mode === "buy" ? (
          <BuyCalc value={d.buy} onChange={(v) => patch((x) => ({ ...x, buy: v }))} />
        ) : (
          <LeaseCalc value={d.lease} onChange={(v) => patch((x) => ({ ...x, lease: v }))} />
        )}
      </div>
    );
  }

  if (key === "tour") {
    const t = tourScore(d);
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="bar flex-1"><span style={{ width: `${(t.done / t.total) * 100}%` }} /></div>
          <b className="text-sm">{t.done} of {t.total}</b>
        </div>
        <ul className="grid gap-2 md:grid-cols-2">
          {TOUR_ITEMS.map((item) => (
            <li key={item.key} className={`rounded-[14px] border p-3 ${d.tour[item.key] ? "border-[#bfe5d3] bg-[#f1faf5]" : "border-[var(--line)] bg-white"}`}>
              <label className="check">
                <input type="checkbox" checked={!!d.tour[item.key]} onChange={(e) => patch((x) => ({ ...x, tour: { ...x.tour, [item.key]: e.target.checked } }))} />
                <span>
                  {item.label}
                  {item.must ? <span className="chip y ml-2 !py-0 !text-[11px]">Must-have</span> : null}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (key === "offer") {
    const sent = !!d.offer.sentAt;
    const letter = d.mode === "buy"
      ? `Hi ${p.name.split(" ")[0]},\n\nThank you for showing me ${h.address}. I'd like to offer ${money(Number(d.fields.offerPrice) || 0)} for the house, with ${money(d.buy.down)} down and the rest paid to you monthly over ${d.buy.years} years${d.buy.ratePct ? ` at ${d.buy.ratePct}%` : " with no interest"}.\n\nI'd keep the house in great shape and rent the rooms to working adults and veterans.\n\nThank you,`
      : `Hi ${p.name.split(" ")[0]},\n\nThank you for showing me ${h.address}. My company would like to lease it for ${d.offer.termMonths} months at ${money(d.offer.monthlyRent)} a month${d.offer.startDate ? `, starting ${d.offer.startDate}` : ""}.\n\nWe'll rent the rooms to working adults and veterans, so the lease includes written permission to rent by the room. We pay on time every month and handle day-to-day upkeep.\n\nThank you,`;
    return (
      <div className="flex flex-col gap-4">
        {d.mode === "buy" ? (
          <div className="grid gap-4 md:grid-cols-3">
            <NumberField label="Offer price" prefix="$" step={1000} value={Number(d.fields.offerPrice) || 0} onChange={(n) => setField("offerPrice", String(n))} hint={`Your max offer: ${money(buyDeal(d.buy).maxOffer)}`} />
            <NumberField label="Down payment" prefix="$" step={500} value={d.buy.down} onChange={(n) => patch((x) => ({ ...x, buy: { ...x.buy, down: n } }))} />
            <NumberField label="Years to pay the seller" value={d.buy.years} onChange={(n) => patch((x) => ({ ...x, buy: { ...x.buy, years: n } }))} />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            <NumberField label="Monthly rent offered" prefix="$" step={25} value={d.offer.monthlyRent} onChange={(n) => patch((x) => ({ ...x, offer: { ...x.offer, monthlyRent: n } }))} hint={`They asked ${money(h.askingRent ?? 0)}`} />
            <NumberField label="Lease length (months)" value={d.offer.termMonths} onChange={(n) => patch((x) => ({ ...x, offer: { ...x.offer, termMonths: n } }))} />
            <TextField label="Start date" type="date" value={d.offer.startDate} onChange={(v) => patch((x) => ({ ...x, offer: { ...x.offer, startDate: v } }))} />
            <div className="md:col-span-3">
              <label className="check">
                <input type="checkbox" checked={d.offer.permissionToRentRooms} onChange={(e) => patch((x) => ({ ...x, offer: { ...x.offer, permissionToRentRooms: e.target.checked } }))} />
                <span><b>Written permission to rent by the room</b> is part of the offer. Don&apos;t lease without it.</span>
              </label>
            </div>
          </div>
        )}
        <label className="field">
          Offer message (edit it, copy it, send it yourself)
          <textarea className="textarea !min-h-[170px] font-[inherit]" readOnly value={letter} />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn" onClick={() => navigator.clipboard?.writeText(letter)}>Copy message</button>
          {sent ? (
            <>
              <span className="chip g">Sent {ago(d.offer.sentAt)}</span>
              <label className="field !flex-row items-center gap-2">
                Their answer
                <select className="select !w-auto" value={d.offer.response ?? "waiting"} onChange={(e) => patch((x) => ({ ...x, offer: { ...x.offer, response: e.target.value as Deal["offer"]["response"] } }))}>
                  <option value="waiting">Waiting</option>
                  <option value="accepted">Accepted</option>
                  <option value="countered">Countered</option>
                  <option value="declined">Declined</option>
                </select>
              </label>
              <button className="btn sm ghost" onClick={() => patch((x) => ({ ...x, offer: { ...x.offer, sentAt: undefined } }))}>Undo sent</button>
            </>
          ) : (
            <button className="btn gold" onClick={() => patch((x) => ({ ...x, offer: { ...x.offer, sentAt: new Date().toISOString() } }))}>I sent the offer</button>
          )}
        </div>
      </div>
    );
  }

  // sign
  const buy = d.mode === "buy";
  const plan = dealBeds(d);
  return (
    <div className="flex flex-col gap-5">
      {buy ? (
        <>
          <Choice label="Purchase agreement signed?" value={(d.fields.purchaseSigned ?? "") as string} options={[{ value: "Yes", label: "Yes, signed" }, { value: "No", label: "Not yet" }]} onChange={(v) => setField("purchaseSigned", v)} />
          <TextField label="Closing date" type="date" value={d.fields.closingDate ?? ""} onChange={(v) => setField("closingDate", v)} />
        </>
      ) : (
        <>
          <Choice label="Company lease signed?" value={(d.fields.leaseSigned ?? "") as string} options={[{ value: "Yes", label: "Yes, signed" }, { value: "No", label: "Not yet" }]} onChange={(v) => setField("leaseSigned", v)} />
          <Choice label="Room-rental permission signed?" value={(d.fields.permissionSigned ?? "") as string} options={[{ value: "Yes", label: "Yes, signed" }, { value: "No", label: "Not yet" }]} onChange={(v) => setField("permissionSigned", v)} />
          <TextField label="Lease start date" type="date" value={d.fields.leaseStart ?? ""} onChange={(v) => setField("leaseStart", v)} />
        </>
      )}
      <div className="rounded-[14px] bg-[#f4f8f6] p-4 text-[14px]">
        Finishing creates <b>{plan.rooms * plan.perRoom} beds</b> ({plan.rooms} rooms × {plan.perRoom}) at {money(plan.price)} on the house record and hands the house to the house manager to launch. Send the lease and the permission letter for e-signing from Documents: when the landlord signs them there, the answers above tick themselves. A paper lease, or one signed in the landlord&apos;s own system? Tick them yourself. The rent goes into Money as a bill.
      </div>
    </div>
  );
}

function Signed({ d, h }: { d: Deal; h: House }) {
  const beds = h.rooms.flatMap((r) => r.beds);
  return (
    <section className="card dusk flex flex-col items-start gap-4 !border-0 !p-8">
      <span className="chip y">Signed {ago(d.signedAt)}</span>
      <h2 className="text-[30px] text-white">{h.address} is yours to launch.</h2>
      <div className="flex flex-wrap gap-2" aria-label={`${beds.length} beds`}>
        {beds.map((b, i) => (
          <span key={b.id} className={`win ${b.status === "filled" ? "lit" : "open"}`} style={{ width: 30, animationDelay: `${i * 0.12}s` }} title={`Bed ${b.label}`} />
        ))}
      </div>
      <p className="max-w-[60ch] text-[15px] text-[#bcd2cf]">
        {beds.length} beds are on the house record, waiting for open day. The guided launch takes it from here: city rules, utilities, furniture, the safety check, the house rules poster, photos and the listing, then open beds.
      </p>
      <div className="flex flex-wrap gap-2">
        {h.launchId ? <Link className="btn gold" href={`/launch/${h.launchId}`}>Open the launch steps</Link> : null}
        <Link className="btn" href={`/houses/${h.id}`}>Open the house record</Link>
        <Link className="btn" href="/today">See today&apos;s tasks</Link>
      </div>
    </section>
  );
}
