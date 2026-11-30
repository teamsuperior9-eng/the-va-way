"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addDays, dayString } from "@/lib/ops";
import { addEvent } from "@/lib/ops-launch";
import { addRepair, addVendor, finishRepair, reopenRepair, scheduleRepair, setRepairWhose, setTurnoverPhotos, tickTurnover } from "@/lib/ops-run";
import { TURNOVER_CHECKS } from "@/lib/run-data";
import { monthOf } from "@/lib/money";
import type { Repair, Turnover } from "@/lib/types";
import { Empty, NumberField, TextField, fmtDate, money, useToast } from "@/components/ui";
import { AttachedFiles, StoredImage, UploadButton } from "@/components/Files";
import { filesFor } from "@/lib/attach";

const FROM_LABEL: Record<Repair["from"], string> = { member: "from a member", manager: "from the house manager", inspection: "found at a check", you: "added by you" };

/** First Saturday of the month on or after today. */
function nextFirstSaturday(today: string) {
  for (let i = 0; i < 2; i += 1) {
    const d = new Date(today.slice(0, 7) + "-01T12:00:00");
    d.setMonth(d.getMonth() + i);
    d.setDate(1 + ((6 - d.getDay() + 7) % 7));
    const s = dayString(d);
    if (s >= today) return s;
  }
  return today;
}

export default function UpkeepPage() {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const cols: { key: Repair["status"]; label: string; list: Repair[] }[] = [
    { key: "new", label: "New", list: state.repairs.filter((r) => r.status === "new") },
    { key: "scheduled", label: "Scheduled", list: state.repairs.filter((r) => r.status === "scheduled").sort((a, b) => (a.when ?? "").localeCompare(b.when ?? "")) },
    { key: "done", label: "Done this month", list: state.repairs.filter((r) => r.status === "done" && r.doneOn && monthOf(r.doneOn) === monthOf(today)) },
  ];
  const turnovers = state.turnovers.filter((t) => t.status === "active");
  const running = state.houses.filter((h) => h.status === "open" || h.status === "full");
  const clean = nextFirstSaturday(today);
  const cleanBooked = state.events.filter((e) => e.date === clean && e.title.startsWith("Deep clean")).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="muted mr-auto text-[14px]">Repairs, turnovers between members and the monthly deep clean.</p>
        <button className="btn sm pri" onClick={() => setAdding(!adding)}>New request</button>
      </div>
      {adding ? <NewRequest onDone={(m) => { setAdding(false); if (m) toast.show(m); }} /> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {cols.map((c) => (
          <section key={c.key} className="flex flex-col gap-3 rounded-[20px] bg-[#eef3f0] p-3" aria-label={c.label}>
            <div className="flex items-center justify-between px-1"><h3 className="text-[15px]">{c.label}</h3><span className="chip">{c.list.length}</span></div>
            {c.list.map((r) => <RepairCard key={r.id} r={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} onDone={toast.show} />)}
            {!c.list.length ? <p className="faint px-1 py-4 text-center text-[13px]">Nothing here.</p> : null}
          </section>
        ))}
      </div>

      {turnovers.map((t) => <TurnoverCard key={t.id} t={t} onDone={toast.show} />)}
      {!turnovers.length ? <Empty title="No turnovers right now">When a member moves out on Members › Beds, their bed&apos;s turnover checklist shows up here.</Empty> : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="card flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h3>Monthly deep clean</h3>
            <p className="muted text-[14px]">All houses on the first Saturday. Next: <b>{fmtDate(clean, { weekday: "short", month: "short", day: "numeric" })}</b> · {running.length} houses · photo proof required.</p>
          </div>
          <button className="btn" disabled={cleanBooked >= running.length} onClick={() => {
            act((s) => running.filter((h) => !s.events.some((e) => e.date === clean && e.houseId === h.id && e.title.startsWith("Deep clean"))).reduce((x, h) => addEvent(x, { date: clean, title: `Deep clean · ${h.address}`, kind: "care", houseId: h.id }), s));
            toast.show(`Deep clean for ${running.length} houses is on the calendar for ${fmtDate(clean)}.`);
          }}>{cleanBooked >= running.length ? "On the calendar" : "Put it on the calendar"}</button>
        </section>
        <Vendors />
      </div>
      <p className="faint text-[12.5px]">Members send repair requests from the member app (<Link className="underline" href="/settings/member-app">Settings › Member app</Link>), and they follow each one here until it&apos;s fixed. Add the ones that come by call or text with New request. Photos aren&apos;t supported yet.</p>
      {toast.node}
    </div>
  );
}

function RepairCard({ r, open, onToggle, onDone }: { r: Repair; open: boolean; onToggle: () => void; onDone: (m: string) => void }) {
  const { state, act, mode } = useStore();
  const ours = filesFor(state, { repairId: r.id });
  const today = dayString(new Date());
  const h = state.houses.find((x) => x.id === r.houseId);
  const v = state.vendors.find((x) => x.id === r.vendorId);
  const landlord = state.people.find((p) => p.id === h?.ownerId);
  const member = state.people.find((p) => p.id === r.memberId);
  const [vendorId, setVendorId] = useState(r.vendorId ?? state.vendors[0]?.id ?? "");
  const [when, setWhen] = useState(r.when ?? addDays(today, 1));
  const [quote, setQuote] = useState(r.quote ?? 0);
  const [cost, setCost] = useState(r.quote ?? 0);
  const job = r.whose === "landlord" ? <span className="chip b">Landlord&apos;s job</span> : <span className="chip y">Your job{r.quote ? ` · ${money(r.quote)} quote` : ""}</span>;
  return (
    <article className={`flex flex-col gap-2 rounded-[16px] border bg-white p-3 ${open ? "border-[var(--acc)]" : "border-[var(--line)]"}`}>
      <button className="flex flex-col gap-1 text-left" onClick={onToggle} aria-expanded={open}>
        <b className="text-[14.5px]">{r.title}</b>
        <span className="muted text-[12.5px]">{h?.address}{r.where ? ` · ${r.where}` : ""} · {member ? `from ${member.name}${r.reportedBy ? " in the member app" : ""}` : FROM_LABEL[r.from]}</span>
        {r.note ? <span className="text-[13px]">&ldquo;{r.note}&rdquo;</span> : null}
        <span className="flex flex-wrap items-center gap-1.5">
          {job}
          {r.status === "scheduled" ? <span className={`chip ${r.when && r.when < today ? "r" : ""}`}>{v?.name ?? "Scheduled"} · {fmtDate(r.when, { weekday: "short", month: "short", day: "numeric" })}</span> : null}
          {r.status === "done" ? <span className="chip g">Done {fmtDate(r.doneOn)}{r.cost ? ` · ${money(r.cost)}` : r.whose === "landlord" ? " · landlord paid" : ""}</span> : null}
        </span>
      </button>
      {r.photos?.length || ours.length ? (
        <div className="flex flex-wrap items-start gap-2">
          {r.photos?.map((p, i) => <StoredImage key={p} mode={mode} path={p} alt={`Photo ${i + 1} from ${member?.name ?? "the member"}`} size={64} />)}
          <AttachedFiles files={ours} />
        </div>
      ) : null}
      {open ? (
        <div className="flex items-center gap-2">
          <UploadButton target={{ repairId: r.id, houseId: r.houseId }} photosOnly label={r.status === "done" ? "Add an after photo" : "Add a photo"} onDone={(n) => { if (n) onDone(n === 1 ? "Photo added to the repair." : `${n} photos added to the repair.`); }} />
        </div>
      ) : null}
      {open && r.status === "new" && r.whose === "landlord" ? (
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-2">
          <p className="text-[13px]">Under the company lease this is usually the landlord&apos;s to fix. Send them the request, then mark it done when it&apos;s fixed.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(`Hi ${landlord?.name.split(" ")[0] ?? "there"}, this is ${state.org.name}. At ${h?.address}: ${r.title.toLowerCase()}${r.where ? ` (${r.where.toLowerCase()})` : ""}. Could you or your repair person take a look this week? I can let them in. Thank you!`); onDone(`Request copied${landlord ? ` for ${landlord.name}` : ""}. Send it from your phone or email.`); }}>Copy request for the landlord</button>
            <button className="btn sm" onClick={() => { act((s, now) => finishRepair(s, r.id, 0, now)); onDone("Marked fixed by the landlord."); }}>Landlord fixed it</button>
            <button className="btn sm ghost" onClick={() => act((s) => setRepairWhose(s, r.id, "ours"))}>We&apos;ll fix it</button>
          </div>
        </div>
      ) : null}
      {open && r.status === "new" && r.whose === "ours" ? (
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-2">
          <label className="field">Who<select className="input" value={vendorId} onChange={(e) => setVendorId(e.target.value)}><option value="">The house manager</option>{state.vendors.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.trade}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2">
            <TextField label="When" type="date" value={when} onChange={setWhen} />
            <NumberField label="Quote" prefix="$" value={quote} onChange={setQuote} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn sm pri" disabled={!when} onClick={() => { act((s, now) => scheduleRepair(s, r.id, { vendorId: vendorId || undefined, when, quote: quote || undefined }, now)); onDone(`Scheduled for ${fmtDate(when)}. It's on the calendar.`); }}>Schedule</button>
            {h?.lease ? <button className="btn sm" onClick={() => act((s) => setRepairWhose(s, r.id, "landlord"))}>It&apos;s the landlord&apos;s job</button> : null}
          </div>
        </div>
      ) : null}
      {open && r.status === "scheduled" ? (
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-2">
          <NumberField label="What it cost" prefix="$" value={cost} onChange={setCost} hint={r.whose === "ours" ? "Goes into Money as a paid repair bill." : undefined} />
          <button className="btn sm pri self-start" onClick={() => { act((s, now) => finishRepair(s, r.id, r.whose === "ours" ? cost : 0, now)); onDone(r.whose === "ours" && cost ? `Done. ${money(cost)} added to this month's bills.` : "Marked done."); }}>Mark done</button>
        </div>
      ) : null}
      {open && r.status === "done" ? (
        <div className="border-t border-[var(--line)] pt-2">
          <button className="btn sm" onClick={() => act((s) => reopenRepair(s, r.id))}>Not fixed after all: reopen</button>
        </div>
      ) : null}
    </article>
  );
}

function TurnoverCard({ t, onDone }: { t: Turnover; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const h = state.houses.find((x) => x.id === t.houseId);
  const bed = h?.rooms.flatMap((r) => r.beds).find((b) => b.id === t.bedId);
  const who = state.people.find((p) => p.id === t.fromPersonId);
  const deposit = state.deposits.find((d) => d.personId === t.fromPersonId && d.status === "held");
  const waiting = state.placements.filter((p) => p.status === "active" && !p.bedId).length;
  const done = TURNOVER_CHECKS.filter((c) => t.checks[c.key]).length;
  return (
    <section className="card flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <h3>Turnover · {h?.address}, {bed?.label}</h3>
          <p className="muted text-[14px]">{who ? `${who.name} moved out ${fmtDate(t.startedOn)}. ` : ""}When this is done, the bed reopens on Members › Beds and goes to the top of your waitlist.</p>
        </div>
        <span className={`chip ${t.readyOn < today ? "r" : "y"}`}>Ready {fmtDate(t.readyOn)}</span>
        <span className="chip">{done} of {TURNOVER_CHECKS.length}</span>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {TURNOVER_CHECKS.map((c) => {
          const on = !!t.checks[c.key];
          const extra =
            c.key === "inspection" ? (
              <span className="mt-1 flex items-center gap-2 text-[12.5px]">
                <button className="btn sm !min-h-[26px] !px-2" onClick={() => act((s) => setTurnoverPhotos(s, t.id, t.photos - 1))} aria-label="One fewer photo">−</button>
                {t.photos} photos
                <button className="btn sm !min-h-[26px] !px-2" onClick={() => act((s) => setTurnoverPhotos(s, t.id, t.photos + 1))} aria-label="One more photo">+</button>
                <span className="faint">(or upload them below)</span>
              </span>
            ) : c.key === "deposit" ? (
              deposit ? <span className="mt-1 block text-[12.5px]">{money(deposit.amount)} held · due back {fmtDate(deposit.returnBy)} · <Link className="underline" href="/money">Settle in Money › Deposits</Link></span> : who ? <span className="faint mt-1 block text-[12.5px]">No deposit held for {who.name}.</span> : null
            ) : c.key === "reopen" ? (
              <span className="faint mt-1 block text-[12.5px]">{waiting} {waiting === 1 ? "person" : "people"} on the waitlist without a bed. <Link className="underline" href="/placements">Waitlist</Link></span>
            ) : c.hint ? <span className="faint mt-1 block text-[12.5px]">{c.hint}</span> : null;
          return (
            <li key={c.key} className={`rounded-[14px] border p-3 ${on ? "border-[#bfe7d4] bg-[#f2fbf7]" : "border-[var(--line)]"}`}>
              <label className="check">
                <input type="checkbox" checked={on} onChange={(e) => {
                  if (c.key === "reopen" && e.target.checked && !confirm(`Reopen ${bed?.label ?? "this bed"} at ${h?.address}? It shows as open on Members › Beds and in the caseworker portal.`)) return;
                  act((s, now) => tickTurnover(s, t.id, c.key, e.target.checked, now));
                  if (c.key === "reopen" && e.target.checked) onDone(`Bed ${bed?.label} is open again.`);
                }} />
                <span><b className="text-[14px] font-semibold">{c.label}</b>{extra}</span>
              </label>
              {c.key === "inspection" ? (
                <div className="mt-2 flex flex-col gap-2 pl-7">
                  <AttachedFiles target={{ turnoverId: t.id }} />
                  <UploadButton target={{ turnoverId: t.id, houseId: t.houseId }} photosOnly label="Upload photos" onDone={(n) => { if (n) onDone(`${n} ${n === 1 ? "photo" : "photos"} saved with the move-out inspection.`); }} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NewRequest({ onDone }: { onDone: (m?: string) => void }) {
  const { state, act } = useStore();
  const houses = state.houses.filter((h) => ["open", "full", "launching"].includes(h.status));
  const [houseId, setHouseId] = useState(houses[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [where, setWhere] = useState("");
  const [from, setFrom] = useState<Repair["from"]>("member");
  const [whose, setWhose] = useState<Repair["whose"]>("ours");
  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label="New repair request">
      <h3>New repair request</h3>
      <div className="grid gap-3 md:grid-cols-4">
        <label className="field">House<select className="input" value={houseId} onChange={(e) => setHouseId(e.target.value)}>{houses.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select></label>
        <TextField label="What's wrong" value={title} onChange={setTitle} placeholder="Kitchen sink leaking" required />
        <TextField label="Where" value={where} onChange={setWhere} placeholder="Kitchen, Room 2…" />
        <label className="field">Who told you<select className="input" value={from} onChange={(e) => setFrom(e.target.value as Repair["from"])}><option value="member">A member</option><option value="manager">House manager</option><option value="inspection">Found at a check</option><option value="you">Me</option></select></label>
      </div>
      <fieldset className="flex flex-wrap items-center gap-2 border-0 p-0">
        <legend className="mb-1 text-[13px] font-bold">Whose job is it?</legend>
        <button className={`btn sm ${whose === "ours" ? "pri" : ""}`} aria-pressed={whose === "ours"} onClick={() => setWhose("ours")}>Ours</button>
        <button className={`btn sm ${whose === "landlord" ? "pri" : ""}`} aria-pressed={whose === "landlord"} onClick={() => setWhose("landlord")}>The landlord&apos;s</button>
        <span className="faint text-[12.5px]">Check the lease: big systems (roof, plumbing, heating) are usually the landlord&apos;s.</span>
      </fieldset>
      <div className="flex gap-2">
        <button className="btn pri" disabled={!title.trim() || !houseId} onClick={() => { act((s, now) => addRepair(s, { houseId, title: title.trim(), where: where.trim() || undefined, from, whose }, now).state); onDone("Request added to New."); }}>Add request</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </section>
  );
}

function Vendors() {
  const { state, act } = useStore();
  const [name, setName] = useState("");
  const [trade, setTrade] = useState("");
  const [phone, setPhone] = useState("");
  return (
    <section className="card flex flex-col gap-3">
      <h3>Vendors</h3>
      <ul className="flex flex-col gap-2 text-[14px]">
        {state.vendors.map((v) => (
          <li key={v.id} className="flex items-center justify-between gap-2">
            <span><b>{v.name}</b> <span className="muted">· {v.trade}</span></span>
            {v.phone ? <a className="text-[13px] font-semibold text-[var(--acc-ink)]" href={`tel:${v.phone.replace(/[^\d+]/g, "")}`}>{v.phone}</a> : null}
          </li>
        ))}
      </ul>
      <div className="grid gap-2 border-t border-[var(--line)] pt-3 sm:grid-cols-3">
        <TextField label="Name" value={name} onChange={setName} />
        <TextField label="Trade" value={trade} onChange={setTrade} placeholder="Plumber" />
        <TextField label="Phone" value={phone} onChange={setPhone} />
      </div>
      <button className="btn sm self-start" disabled={!name.trim() || !trade.trim()} onClick={() => { act((s, now) => addVendor(s, { name: name.trim(), trade: trade.trim(), phone: phone.trim() || undefined }, now).state); setName(""); setTrade(""); setPhone(""); }}>Add vendor</button>
    </section>
  );
}
