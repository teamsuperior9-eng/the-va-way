"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { addRentalFind, leadForFind } from "@/lib/leads";
import { applyPreset, asOwner, blankForm, byFit, findAddress, formQuery, isPreset, keptOwner, ownersToLookUp, removeRentSearch, roomPays, saveRentSearch, typicalRoom } from "@/lib/find-leads";
import { companyOwned, PROPERTY_TYPES, useRentcast, type RentalFind } from "@/lib/rentcast";
import type { FindForm } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { Empty, fmtDate, money } from "@/components/ui";

const AREAS: { key: FindForm["area"]; label: string }[] = [
  { key: "city", label: "City" },
  { key: "zip", label: "ZIP" },
  { key: "near", label: "Near an address" },
];
const ROOM_FROM = { search: "the price you typed", houses: "your open houses", deals: "your deals", default: "a typical room" } as const;

type Result = { finds: RentalFind[]; sample: boolean };

/**
 * Houses listed for rent in an area, from RentCast: filtered the way the course teaches, checked
 * against one room's rent, with the owner from public records and one click to add each to Leads.
 */
export function RentalSearch({ onAdded }: { onAdded: (leadId: string, m: string) => void }) {
  const { state, act } = useStore();
  const rc = useRentcast();
  const [form, setForm] = useState<FindForm>(() => blankForm(state.org.city));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);
  const [looking, setLooking] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<string | null>(null);
  const set = (k: keyof FindForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const room = typicalRoom(state, form.roomPrice);
  const finds = useMemo(() => (result ? byFit(result.finds, room.price) : []), [result, room.price]);
  const left = usage ? Math.max(0, usage.limit - usage.used) : 0;
  const toLookUp = ownersToLookUp(state, finds, result?.sample ? finds.length : left);
  const saved = state.settings.rentSearches ?? [];

  async function run(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await rc.search(formQuery(form));
      setResult({ finds: r.finds, sample: r.sample });
      setUsage({ used: r.used, limit: r.limit });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function lookUp(f: RentalFind) {
    setLooking((x) => new Set(x).add(f.id));
    try {
      const r = await rc.owner(findAddress(f));
      if (r.used !== undefined && r.limit !== undefined) setUsage({ used: r.used, limit: r.limit });
      return r;
    } finally {
      setLooking((x) => {
        const n = new Set(x);
        n.delete(f.id);
        return n;
      });
    }
  }

  async function showOwner(f: RentalFind) {
    setError(null);
    try {
      await lookUp(f);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function lookUpAll() {
    const list = toLookUp;
    setError(null);
    let done = 0;
    for (const f of list) {
      setBulk(`Looking up ${done + 1} of ${list.length}…`);
      try {
        await lookUp(f);
        done++;
      } catch (err) {
        setError((err as Error).message);
        break;
      }
    }
    setBulk(null);
  }

  function add(f: RentalFind) {
    const k = keptOwner(state, findAddress(f));
    let leadId = "";
    act((s, now) => {
      const r = addRentalFind(s, f, now, result?.sample, k ? asOwner(k) : undefined);
      leadId = r.leadId;
      return r.state;
    });
    if (!leadId) return;
    const who = f.contact?.name ?? f.office;
    onAdded(leadId, who ? `${f.address} is in your leads. Reach ${who} first.` : k?.names.length ? `${f.address} is in your leads, with ${k.names[0]} as the owner.` : `${f.address} is in your leads. No one is named on the listing, so look up the owner.`);
  }

  const kinds = (
    <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 border-0 p-0">
      <legend className="field mb-1">Kind of house</legend>
      {PROPERTY_TYPES.map((t) => (
        <label key={t} className="check">
          <input type="checkbox" checked={form.types.includes(t)} onChange={(e) => setForm({ ...form, types: e.target.checked ? [...form.types, t] : form.types.filter((x) => x !== t) })} />
          <span>{t}</span>
        </label>
      ))}
    </fieldset>
  );

  return (
    <section className="card flex flex-col gap-4" aria-label="Houses for rent">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0 flex-1">
          <h2>Houses listed for rent</h2>
          <p className="muted text-[14px]">Whole houses on the market now, from RentCast. The test for each one: does one room&apos;s rent cover the house&apos;s rent?</p>
        </div>
        <button type="button" className={`btn ${isPreset(form) ? "pri" : "gold"}`} onClick={() => setForm(applyPreset(form))} aria-pressed={isPreset(form)}>
          <Icon name="check" size={15} strokeWidth={2.4} /> Course preset
        </button>
      </div>

      {saved.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="faint text-[12.5px]">Saved:</span>
          {saved.map((x) => (
            <span key={x.id} className="chip !pr-1">
              <button type="button" className="hover:underline" onClick={() => setForm({ ...blankForm(state.org.city), ...x.form })}>{x.name}</button>
              <button type="button" className="rounded-full px-1.5 opacity-60 hover:opacity-100" aria-label={`Remove saved search ${x.name}`} onClick={() => act((s) => removeRentSearch(s, x.id))}>×</button>
            </span>
          ))}
        </div>
      ) : null}

      <form className="flex flex-col gap-4" onSubmit={run}>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Where to search">
          {AREAS.map((a) => (
            <button key={a.key} type="button" role="radio" aria-checked={form.area === a.key} className={`btn sm ${form.area === a.key ? "pri" : ""}`} onClick={() => setForm({ ...form, area: a.key })}>{a.label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          {form.area === "city" ? (
            <>
              <label className="field col-span-2 md:col-span-3">City<input className="input" value={form.city} onChange={set("city")} placeholder="Riverside" required /></label>
              <label className="field">State<input className="input" value={form.state} onChange={set("state")} placeholder="CA" maxLength={2} required /></label>
              <label className="field md:col-span-2">ZIP<input className="input" value={form.zip} onChange={set("zip")} inputMode="numeric" maxLength={5} placeholder="Any" /></label>
            </>
          ) : form.area === "zip" ? (
            <label className="field col-span-2">ZIP<input className="input" value={form.zip} onChange={set("zip")} inputMode="numeric" maxLength={5} placeholder="92501" required /></label>
          ) : (
            <>
              <label className="field col-span-2 md:col-span-4">Address<input className="input" value={form.address} onChange={set("address")} placeholder="Street, City, State, ZIP" required /></label>
              <label className="field col-span-2">Within<span className="flex items-center gap-2"><input className="input" value={form.radius} onChange={set("radius")} inputMode="decimal" /><span className="muted">miles</span></span></label>
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <label className="field">Bedrooms, at least<input className="input" value={form.minBeds} onChange={set("minBeds")} inputMode="numeric" placeholder="Any" /></label>
          <label className="field">Bedrooms, at most<input className="input" value={form.maxBeds} onChange={set("maxBeds")} inputMode="numeric" placeholder="Any" /></label>
          <label className="field">Bathrooms, at least<input className="input" value={form.minBaths} onChange={set("minBaths")} inputMode="decimal" placeholder="Any" /></label>
          <label className="field">Sq ft, at least<input className="input" value={form.minSqft} onChange={set("minSqft")} inputMode="numeric" placeholder="Any" /></label>
          <label className="field">Rent, at most<input className="input" value={form.maxRent} onChange={set("maxRent")} inputMode="numeric" placeholder="Any" /></label>
          <label className="field">Listed in the last<span className="flex items-center gap-2"><input className="input" value={form.maxDays} onChange={set("maxDays")} inputMode="numeric" placeholder="Any" /><span className="muted">days</span></span></label>
        </div>
        {kinds}
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px_auto_auto] md:items-end">
          <label className="check">
            <input type="checkbox" checked={form.ownerListed} onChange={(e) => setForm({ ...form, ownerListed: e.target.checked })} />
            <span>Likely listed by the owner<span className="faint block text-[12.5px]">Keeps listings with no agency or property manager named on them. A best guess, not a promise.</span></span>
          </label>
          <label className="field">One room rents for<input className="input" value={form.roomPrice} onChange={set("roomPrice")} inputMode="numeric" placeholder={`${money(room.price)}`} /></label>
          <button type="button" className="btn" onClick={() => act((s) => saveRentSearch(s, form))}>Save search</button>
          <button className="btn pri" type="submit" disabled={busy}><Icon name="search" size={16} /> {busy ? "Searching…" : "Search"}</button>
        </div>
      </form>
      <p className="faint text-[12.5px]">
        Room price {form.roomPrice.trim() ? "as typed" : <>from {ROOM_FROM[room.from]}: {money(room.price)}</>}. Each search uses one of your company&apos;s RentCast searches this month, however many houses come back.{rc.mode === "local" ? " Sample mode shows made-up houses." : ""}
      </p>
      {error ? <p role="alert" className="font-semibold text-[#b42318]">{error}</p> : null}

      {result ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
            <b>{finds.length} {finds.length === 1 ? "house" : "houses"}</b>
            <span className="muted">best fit first</span>
            <span className={`chip !whitespace-normal ${result.sample ? "y" : ""}`}>{result.sample ? "Sample results: made-up houses until RentCast is connected" : `${usage?.used ?? 0} of ${usage?.limit ?? 0} RentCast searches used this month`}</span>
          </div>
          {finds.length && toLookUp.length ? (
            <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-[var(--line)] p-3">
              <button type="button" className="btn sm" disabled={!!bulk} onClick={lookUpAll}>
                {bulk ?? (result.sample ? `Look up owners for these results (${toLookUp.length} sample ${toLookUp.length === 1 ? "owner" : "owners"}, uses none of your searches)` : `Look up owners for these results (uses ${toLookUp.length} of your ${left} left this month)`)}
              </button>
              {!result.sample && toLookUp.length < finds.filter((f) => !keptOwner(state, findAddress(f))).length ? <span className="faint text-[12.5px]">Only {left} left this month, so the rest wait.</span> : null}
            </div>
          ) : null}
          {finds.length ? (
            <ul className="grid gap-3 lg:grid-cols-2">
              {finds.map((f) => <FindCard key={f.id} f={f} room={room.price} looking={looking.has(f.id)} onOwner={() => showOwner(f)} onAdd={() => add(f)} />)}
            </ul>
          ) : <Empty title="No houses match">Try a nearby city, a wider distance, fewer bedrooms or a higher rent.{form.ownerListed ? " Or turn off Likely listed by the owner." : ""}</Empty>}
        </>
      ) : null}
    </section>
  );
}

function FindCard({ f, room, looking, onOwner, onAdd }: { f: RentalFind; room: number; looking: boolean; onOwner: () => void; onAdd: () => void }) {
  const { state } = useStore();
  const ck = roomPays(f.rent, room);
  const had = leadForFind(state, f);
  const kept = keptOwner(state, findAddress(f));
  const who = f.contact?.name ?? f.office;
  const phone = f.contact?.phone ?? f.officePhone;
  const email = f.contact?.email ?? f.officeEmail;
  const facts = [f.bedrooms !== undefined ? `${f.bedrooms} bd` : "", f.bathrooms ? `${f.bathrooms} ba` : "", f.sqft ? `${f.sqft.toLocaleString("en-US")} sq ft` : "", f.propertyType].filter(Boolean).join(" · ");

  return (
    <li className="flex flex-col gap-3 rounded-[16px] border border-[var(--line)] p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="mr-auto min-w-0">
          <b className="text-[15px]">{f.address}</b>
          <div className="muted text-[13px]">{[f.city, f.state].filter(Boolean).join(", ")}{facts ? ` · ${facts}` : ""}</div>
        </div>
        <div className="text-right">
          <b className="text-[16px]">{f.rent ? `${money(f.rent)}/mo` : "Rent not listed"}</b>
          <div className="muted text-[12.5px]">{f.daysOnMarket !== undefined ? `${f.daysOnMarket} ${f.daysOnMarket === 1 ? "day" : "days"} on market` : f.listedOn ? `since ${fmtDate(f.listedOn)}` : ""}</div>
        </div>
      </div>

      <div className="rounded-[12px] bg-[#f4f8f6] p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13px] font-semibold">One room pays the rent?</span>
          <span className={`chip ${ck.tone}`}>{ck.label}</span>
        </div>
        <p className="muted mt-1 text-[12.5px]">{ck.text}</p>
      </div>

      <div className="grid gap-3 text-[13px] sm:grid-cols-2">
        <div>
          <div className="faint text-[12px] font-semibold uppercase tracking-wide">Listed by</div>
          {who ? <b>{who}</b> : <span className="muted">No one named</span>}
          {f.contact?.kind === "agent" && f.office && f.office !== who ? <div className="muted">{f.office}</div> : null}
          {phone ? <div><a className="underline" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a></div> : null}
          {email ? <div className="truncate"><a className="underline" href={`mailto:${email}`}>{email}</a></div> : null}
          <div className="mt-1">
            {f.byOwner ? <span className="chip g">Likely listed by the owner</span> : <span className="chip">Agency or manager</span>}
          </div>
          {f.byWhy ? <div className="faint mt-0.5 text-[12px]">{f.byWhy}</div> : null}
        </div>
        <div>
          <div className="faint text-[12px] font-semibold uppercase tracking-wide">Owner</div>
          {kept ? (
            kept.names.length ? (
              <>
                <b>{kept.names.join(" & ")}</b>
                <div className="mt-0.5"><span className={`chip ${companyOwned(kept) ? "y" : "g"}`}>{companyOwned(kept) ? "Company-owned" : "Individual"}</span>{kept.sample ? <span className="chip y ml-1">Sample</span> : null}</div>
                {kept.mailing ? <div className="muted mt-0.5">Mail: {kept.mailing}</div> : null}
                {kept.occupied === false ? <div className="faint text-[12px]">Doesn&apos;t live there</div> : kept.occupied ? <div className="faint text-[12px]">Lives there</div> : null}
              </>
            ) : <span className="muted">No owner on record</span>
          ) : (
            <button type="button" className="btn sm mt-0.5" disabled={looking} onClick={onOwner}>{looking ? "Looking…" : "Show owner"}</button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {had ? <Link className="chip g" href={`/leads?sel=${had.id}`}>In your leads →</Link> : <button type="button" className="btn sm gold" onClick={onAdd}><Icon name="plus" size={14} strokeWidth={2.4} /> Add to leads</button>}
      </div>
    </li>
  );
}
