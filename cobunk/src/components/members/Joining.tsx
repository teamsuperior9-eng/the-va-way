"use client";

// The book's steps that live inside a member's stages (joining.ts): the pre-screen and the tour, the
// caseworker release, the hold payment, the Room Inventory Form item by item, the move-out inspection,
// and who gets the next open bed.

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import {
  INVENTORY, RELEASE_HOW, bedsOpening, holdProblem, holdSuggested, inventoryLeft, logHold, moveOutInspection, movedInPlacement, nextForBed, recordRelease, setInventoryItem, setPrescreen, signInventory, tourSentOn, worse,
  type IncomeAnswer, type Intent, type InventoryOut, type ReleaseHow,
} from "@/lib/joining";
import { MEMBER_METHODS, METHOD_LABEL, todayString } from "@/lib/money";
import { bedName, type PlacementCtx } from "@/lib/placement-steps";
import { STAGE } from "@/lib/stages";
import { dayString } from "@/lib/ops";
import type { PayMethod } from "@/lib/types";
import { SendTemplate } from "@/components/SendTemplate";
import { fmtDate, money, useToast } from "@/components/ui";

const today = todayString;

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value?: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[13px] font-bold">{label}</span>
      <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
        {options.map(([v, t]) => <button key={v} type="button" className={`btn sm ${value === v ? "pri" : ""}`} aria-pressed={value === v} onClick={() => onChange(v)}>{t}</button>)}
      </div>
    </div>
  );
}

/** Interested: the two quick questions, serious or just asking, and the video tour (LP 22 Day 3-5). */
export function Prescreen({ c }: { c: PlacementCtx }) {
  const { state, act } = useStore();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const { p, person } = c;
  const set = (x: Parameters<typeof setPrescreen>[2]) => act((s, now) => setPrescreen(s, p.id, x, now));
  const sent = tourSentOn(state, p);
  const tourLink = state.settings.automations?.details?.tour_link;
  return (
    <div className="flex flex-col gap-3 rounded-[16px] bg-[#f4f8f6] p-4">
      <div>
        <b className="text-[15px]">Pre-screen</b>
        <p className="muted text-[13px]">The book&apos;s two quick questions, before you share the area or send the tour. Write down the answers; they never turn anyone away on their own.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-bold">“When do you need to move in?”</span>
          <span className="text-[13.5px]">{p.fields.wantsBy ? fmtDate(p.fields.wantsBy) : <span className="faint">Fill in “Wants to move by” above</span>}</span>
        </div>
        <Choice<IncomeAnswer> label="“Do you have stable income?”" value={p.prescreen?.income} options={[["yes", "Yes"], ["unsure", "Not sure"], ["no", "Not yet"]]} onChange={(v) => set({ income: v })} />
        <Choice<Intent> label="Serious or just asking?" value={p.prescreen?.intent} options={[["serious", "Serious"], ["asking", "Just asking"]]} onChange={(v) => set({ intent: v })} />
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-bold">Two-minute video tour</span>
          {sent ? (
            <span className="text-[13.5px]">Sent {fmtDate(sent)}</span>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button className="btn sm" onClick={() => setSending((v) => !v)} aria-expanded={sending}>Send the tour</button>
              <button className="btn sm ghost" onClick={() => set({ tourSentOn: today() })}>I sent it myself</button>
            </div>
          )}
          {!tourLink && !sent ? <span className="faint text-[12px]">Add your tour video link in <Link className="underline" href="/settings/business">Business setup</Link> so it fills in.</span> : null}
        </div>
      </div>
      {sending ? <SendTemplate person={person} template="video-tour" placementId={p.id} onDone={(m) => { setSending(false); act((s, now) => setPrescreen(s, p.id, { tourSentOn: today() }, now)); toast.show(m); }} onCancel={() => setSending(false)} /> : null}
      {toast.node}
    </div>
  );
}

/** A referral's written OK to update their caseworker. Nothing about them goes to the caseworker before it. */
export function ReleaseBox({ c }: { c: PlacementCtx }) {
  const { act } = useStore();
  const [how, setHow] = useState<ReleaseHow>("application");
  const { p, person, caseworker } = c;
  if (!caseworker) return null;
  if (p.release) {
    return <p className="chip g self-start">{person.name.split(" ")[0]} said yes to updates for {caseworker.name} · {RELEASE_HOW[p.release.how]} · {fmtDate(dayString(new Date(p.release.at)))}</p>;
  }
  return (
    <div className="flex flex-col gap-2 rounded-[16px] border border-[#f1d9a3] bg-[#fffaf0] p-4">
      <b className="text-[14px]">Their OK to update {caseworker.name}</b>
      <p className="muted text-[13px]">Until {person.name.split(" ")[0]} says yes in writing, {caseworker.name} sees only that they&apos;re on your waitlist: no steps, documents, house or move-in date.</p>
      <div className="flex flex-wrap items-center gap-2">
        <select className="select !w-auto" value={how} onChange={(e) => setHow(e.target.value as ReleaseHow)} aria-label="How they said yes">
          {(Object.keys(RELEASE_HOW) as ReleaseHow[]).map((k) => <option key={k} value={k}>{RELEASE_HOW[k]}</option>)}
        </select>
        <button className="btn sm pri" onClick={() => act((s, now) => recordRelease(s, p.id, how, now))}>They said yes</button>
      </div>
    </div>
  );
}

/** Ready to move in: the payment that holds the bed (Ch 5.3). It counts toward the first payment. */
export function HoldPayment({ c }: { c: PlacementCtx }) {
  const { state, act } = useStore();
  const { p } = c;
  const [amount, setAmount] = useState(() => String(holdSuggested(state, p) || ""));
  const [on, setOn] = useState(today);
  const [method, setMethod] = useState<PayMethod>("cash");
  if (p.hold) {
    return <p className="chip g self-start">Hold payment {money(p.hold.amount)} · {METHOD_LABEL[p.hold.method]} · {fmtDate(p.hold.paidOn)} · counts toward the first payment</p>;
  }
  if (p.checks.hold) return <p className="chip g self-start">Hold payment received</p>;
  const problem = holdProblem(state, p, Number(amount));
  return (
    <div className="flex flex-col gap-2 rounded-[16px] bg-[#f4f8f6] p-4">
      <b className="text-[14px]">Hold payment</b>
      <p className="muted text-[13px]">What locks the bed in. It&apos;s logged in Rent &amp; bills and counts toward their first payment when they move in.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="field w-[130px] text-[12.5px]">Amount<input className="input !min-h-[36px]" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field w-[160px] text-[12.5px]">Paid on<input className="input !min-h-[36px]" type="date" value={on} onChange={(e) => setOn(e.target.value)} /></label>
        <label className="field w-[170px] text-[12.5px]">How
          <select className="select !min-h-[36px] !py-1" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {MEMBER_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
          </select>
        </label>
        <button className="btn sm pri" disabled={!!problem} title={problem ?? undefined} onClick={() => act((s, now) => logHold(s, p.id, { amount: Number(amount), on, method }, now))}>Log the hold payment</button>
      </div>
      {problem && Number(amount) > 0 ? <p className="faint text-[12.5px]">{problem}</p> : null}
    </div>
  );
}

/** Move-in day: the Room Inventory Form, item by item, then signed by both of you (LP 40). */
export function RoomInventory({ c }: { c: PlacementCtx }) {
  const { act } = useStore();
  const { p } = c;
  const inv = p.inventory;
  const left = inventoryLeft(inv);
  const signed = !!inv?.signedOn;
  const groups = ["Furniture and Fixtures", "Room Condition"] as const;
  return (
    <div className="flex flex-col gap-3 rounded-[16px] bg-[#f4f8f6] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <b className="text-[15px]">Room Inventory Form</b>
          <p className="muted text-[13px]">Go over it together, item by item. At move-out the same list is checked again, so the deposit has its reasons.</p>
        </div>
        {signed ? <span className="chip g">Signed {fmtDate(inv!.signedOn!)}</span> : <span className="chip">{INVENTORY.length - left.length} of {INVENTORY.length}</span>}
      </div>
      {groups.map((g) => (
        <div key={g} className="flex flex-col gap-1">
          <div className="text-[11.5px] font-bold uppercase tracking-[.08em] text-[#7a888c]">{g}</div>
          <ul className="flex flex-col">
            {INVENTORY.filter((i) => i.group === g).map((i) => {
              const e = inv?.items[i.key];
              return (
                <li key={i.key} className="grid items-center gap-2 border-t border-[#e6ece9] py-2 first:border-t-0 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                  <span className="text-[13.5px] font-semibold">{i.item}</span>
                  <span className="flex flex-wrap gap-1" role="group" aria-label={i.item}>
                    {i.options.map((o, n) => <button key={o} type="button" disabled={signed} className={`btn sm ${e?.condition === o ? (n === 0 ? "pri" : n === i.options.length - 1 ? "danger" : "pri") : ""}`} aria-pressed={e?.condition === o} onClick={() => act((s, now) => setInventoryItem(s, p.id, i.key, { condition: o }, now))}>{o}</button>)}
                  </span>
                  <input className="input !min-h-[32px] text-[13px]" disabled={signed} value={e?.note ?? ""} placeholder="Notes" aria-label={`${i.item} notes`} onChange={(ev) => act((s, now) => setInventoryItem(s, p.id, i.key, { note: ev.target.value }, now))} />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {!signed ? (
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn sm pri" disabled={!!left.length} onClick={() => act((s, now) => signInventory(s, p.id, now))}>We both signed it</button>
          {left.length ? <span className="faint text-[12.5px]">Still to check: {left.slice(0, 3).map((i) => i.item).join(", ")}{left.length > 3 ? ` and ${left.length - 3} more` : ""}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Leaving or moved out: the same list checked again, with any charge going onto the deposit. */
export function MoveOutInspection({ personId }: { personId: string }) {
  const { state, act } = useStore();
  const toast = useToast();
  const p = movedInPlacement(state, personId);
  const done = p?.inventory?.out;
  const [items, setItems] = useState<InventoryOut["items"]>(() => done?.items ?? {});
  const dep = state.deposits.filter((d) => d.personId === personId).at(-1);
  if (!p) return null;
  const before = p.inventory?.items ?? {};
  const set = (k: string, x: Partial<InventoryOut["items"][string]>) => setItems((o) => ({ ...o, [k]: { ...o[k], ...x } }));
  const total = Object.values(items).reduce((n, x) => n + (x.charge ?? 0), 0);
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3>Move-out inspection</h3>
          <p className="muted text-[13.5px]">{p.inventory?.signedOn ? `Against the Room Inventory Form signed ${fmtDate(p.inventory.signedOn)}.` : "No Room Inventory Form was signed at move-in, so there's nothing to compare against."} Charges go onto their deposit with the reason.</p>
        </div>
        {done ? <span className="chip g">Done {fmtDate(done.on)}</span> : null}
      </div>
      <ul className="flex flex-col">
        {INVENTORY.map((i) => {
          const was = before[i.key]?.condition;
          const now = items[i.key]?.condition;
          const bad = worse(i, was, now);
          return (
            <li key={i.key} className="grid items-center gap-2 border-t border-[#eef2f0] py-2 first:border-t-0 md:grid-cols-[minmax(0,1fr)_auto_110px]">
              <span className="text-[13.5px]"><b>{i.item}</b><span className="faint block text-[12px]">At move-in: {was ?? "not written down"}</span></span>
              <span className="flex flex-wrap gap-1" role="group" aria-label={`${i.item} now`}>
                {i.options.map((o) => <button key={o} type="button" className={`btn sm ${now === o ? (worse(i, was, o) ? "danger" : "pri") : ""}`} aria-pressed={now === o} onClick={() => set(i.key, { condition: o })}>{o}</button>)}
              </span>
              {bad ? <label className="flex items-center gap-1 text-[12.5px]">$<input className="input !min-h-[32px]" type="number" min={0} value={items[i.key]?.charge ?? ""} aria-label={`Charge for ${i.item}`} onChange={(e) => set(i.key, { charge: Math.max(0, Number(e.target.value) || 0) })} /></label> : <span />}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn pri" onClick={() => { act((s, now) => moveOutInspection(s, personId, items, now)); toast.show(total ? `Saved. ${money(total)} in charges on the deposit.` : "Saved. Nothing to charge."); }}>Save the inspection</button>
        <span className="muted text-[13px]">{total ? `${money(total)} in charges` : "No charges"}{dep ? ` · deposit ${money(dep.amount)}` : ""}</span>
        <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/money">Settle the deposit in Rent &amp; bills →</Link>
      </div>
      {toast.node}
    </section>
  );
}

/** Members › Flow: beds opening, and who's best placed for them (Ch 6.5), with "Tour today?" (LP 20). */
export function NextForBed() {
  const { state } = useStore();
  const toast = useToast();
  const [asking, setAsking] = useState<string | null>(null);
  const now = useMemo(() => new Date().toISOString(), []);
  const beds = bedsOpening(state, now);
  const first = beds[0];
  const ranked = useMemo(() => nextForBed(state, now, first?.on), [state, now, first?.on]).slice(0, 5);
  if (!first || !ranked.length) return null;
  const h = state.houses.find((x) => x.id === first.houseId);
  const b = h?.rooms.flatMap((r) => r.beds).find((x) => x.id === first.bedId);
  // They don't live anywhere yet, so the record can't say which house: the opening bed's house does.
  const area = (t: string) => t.replaceAll("{house_area}", h?.city || state.org.city || "{house_area}").replaceAll("{house_address}", h?.address ?? "{house_address}");
  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-[#0e2a30] p-5 text-white">
      <div className="flex flex-wrap items-center gap-3">
        <span className="win open" style={{ width: 20 }} aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] text-white">Who&apos;s next for a bed</h2>
          <p className="text-[13px] text-[#bcd2cf]">{bedName(h, b)} · {first.why}{first.why === "Open now" ? "" : `, ${fmtDate(first.on)}`}{beds.length > 1 ? ` · ${beds.length - 1} more opening in 30 days` : ""}</p>
        </div>
      </div>
      <ol className="flex flex-col gap-1">
        {ranked.map((r, i) => (
          <li key={r.personId} className="flex flex-col gap-2 rounded-[12px] bg-white/5 px-3 py-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="w-5 text-[15px] font-extrabold text-[#ffd45e]">{i + 1}</span>
              <Link href={r.href} className="min-w-0 flex-1 text-white no-underline">
                <b className="text-[14.5px]">{r.name}</b>
                <span className="block text-[12.5px] text-[#bcd2cf]">{STAGE[r.stage].label}{r.why.length ? ` · ${r.why.join(" · ")}` : ""}</span>
              </Link>
              <button className="btn sm" onClick={() => setAsking(asking === r.personId ? null : r.personId)} aria-expanded={asking === r.personId}>Tour today?</button>
            </div>
            {asking === r.personId ? <div className="rounded-[12px] bg-white p-3 text-[#0e2a30]"><SendTemplate person={r.person} template="tour-today" houseId={first.houseId} placementId={r.placementId} words={(d) => ({ subject: area(d.subject), body: area(d.body) })} onDone={(m) => { setAsking(null); toast.show(m); }} onCancel={() => setAsking(null)} /></div> : null}
          </li>
        ))}
      </ol>
      <p className="text-[12px] text-[#8fb3b0]">Ordered by when they need a room, serious or not, documents in and time waiting. Same order for everyone; it doesn&apos;t screen anyone out.</p>
      {toast.node}
    </section>
  );
}

/** Living here, the first 30 days: the book's welcome, the caseworker's thank-you, the mid-month check-in and the referral ask. */
export function FirstMonth({ personId }: { personId: string }) {
  const { state } = useStore();
  const p = movedInPlacement(state, personId);
  const house = state.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === personId)));
  const ym = new Date().toISOString().slice(0, 7);
  const referral = state.workflows.find((w) => w.id === "bi-referral-ask");
  const asked = state.workflowRuns.some((r) => r.workflowId === "bi-referral-ask" && r.subject.personId === personId);
  const items: { label: string; done: boolean; note?: string }[] = [
    { label: "Welcome and house expectations sent the evening they moved in", done: !!p?.checks.bk_expectations },
    ...(p?.caseworkerId ? [{ label: "A thank-you sent to their caseworker", done: !!p.checks.bk_thankCaseworker, note: p.release ? undefined : "Only with their OK" }] : []),
    { label: "Mid-month check-in around the 15th", done: !!house?.rhythm?.[ym]?.done?.checkin, note: "On the house's monthly rhythm" },
    { label: "Asked if they know someone looking for a room, at 30 days", done: asked, note: asked ? undefined : referral ? "The Referral ask automation sends it" : "Turn on Referral ask in Automations & AI" },
  ];
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center gap-2"><h3>First 30 days</h3><span className="chip g">{items.filter((x) => x.done).length} of {items.length}</span></div>
      <ul className="flex flex-col gap-2">
        {items.map((x) => (
          <li key={x.label} className="flex items-start gap-2 text-[13.5px]">
            <span className={`mt-[3px] flex h-4 w-4 flex-none items-center justify-center rounded-full text-[10px] font-extrabold ${x.done ? "bg-[var(--acc)] text-white" : "border-2 border-[#cfd8d5]"}`} aria-hidden>{x.done ? "✓" : ""}</span>
            <span>{x.label}{x.note && !x.done ? <span className="faint block text-[12px]">{x.note}</span> : null}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
