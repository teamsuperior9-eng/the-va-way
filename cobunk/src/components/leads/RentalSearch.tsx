"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { postCheck } from "@/lib/grow";
import { addRentalFind, leadForFind } from "@/lib/leads";
import { PROPERTY_TYPES, useRentcast, type FindQuery, type PropertyType, type Search } from "@/lib/rentcast";
import { Icon } from "@/components/Icon";
import { Empty, fmtDate, money } from "@/components/ui";

type Form = { city: string; state: string; zip: string; minBeds: string; maxRent: string; maxDays: string; types: PropertyType[] };

const num = (v: string) => (v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);

/** Houses listed for rent in an area, from RentCast, with the deal check and one click to add each to Leads. */
export function RentalSearch({ onAdded }: { onAdded: (leadId: string, m: string) => void }) {
  const { state, act } = useStore();
  const rc = useRentcast();
  const [form, setForm] = useState<Form>({ city: state.org.city, state: "", zip: "", minBeds: "3", maxRent: "", maxDays: "30", types: ["Single Family", "Townhouse"] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Search | null>(null);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function run(e: React.FormEvent) {
    e.preventDefault();
    const q: FindQuery = { city: form.city, state: form.state, zip: form.zip.trim() || undefined, minBeds: num(form.minBeds), maxRent: num(form.maxRent), maxDays: num(form.maxDays), types: form.types };
    setBusy(true);
    setError(null);
    try {
      setResult(await rc.search(q));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function add(i: number) {
    const f = result?.finds[i];
    if (!f) return;
    let leadId = "";
    act((s, now) => {
      const r = addRentalFind(s, f, now, result?.sample);
      leadId = r.leadId;
      return r.state;
    });
    if (leadId) onAdded(leadId, f.contact ? `${f.address} is in your leads. Call ${f.contact.name ?? "the listing"} first.` : `${f.address} is in your leads. No one is named on the listing, so look up the owner.`);
  }

  const finds = result?.finds ?? [];
  const usage = result ? (result.sample ? "Sample results: made-up houses, so you can try it before RentCast is connected." : `${result.used} of ${result.limit} RentCast searches used this month.`) : null;

  return (
    <section className="card flex flex-col gap-4" aria-label="Houses for rent">
      <div>
        <h2>Houses listed for rent</h2>
        <p className="muted text-[14px]">Whole houses on the market now, from RentCast. Each one gets the same deal check as your other leads. Owners whose house has sat for a few weeks are often the most open to a 12-month company lease.</p>
      </div>
      <form className="grid gap-3 md:grid-cols-6" onSubmit={run}>
        <label className="field md:col-span-2">City<input className="input" value={form.city} onChange={set("city")} placeholder="Riverside" required /></label>
        <label className="field">State<input className="input" value={form.state} onChange={set("state")} placeholder="CA" maxLength={2} required /></label>
        <label className="field">ZIP<input className="input" value={form.zip} onChange={set("zip")} inputMode="numeric" maxLength={5} placeholder="Any" /></label>
        <label className="field">Bedrooms, at least<input className="input" value={form.minBeds} onChange={set("minBeds")} inputMode="numeric" /></label>
        <label className="field">Rent, at most<input className="input" value={form.maxRent} onChange={set("maxRent")} inputMode="numeric" placeholder="Any" /></label>
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 border-0 p-0 md:col-span-4">
          <legend className="field mb-1">Kind of house</legend>
          {PROPERTY_TYPES.map((t) => (
            <label key={t} className="check">
              <input type="checkbox" checked={form.types.includes(t)} onChange={(e) => setForm({ ...form, types: e.target.checked ? [...form.types, t] : form.types.filter((x) => x !== t) })} />
              <span>{t}</span>
            </label>
          ))}
        </fieldset>
        <label className="field">Listed in the last<span className="flex items-center gap-2"><input className="input" value={form.maxDays} onChange={set("maxDays")} inputMode="numeric" placeholder="Any" /><span className="muted">days</span></span></label>
        <div className="flex items-end">
          <button className="btn pri w-full" type="submit" disabled={busy}><Icon name="search" size={16} /> {busy ? "Searching…" : "Search"}</button>
        </div>
      </form>
      <p className="faint text-[12.5px]">Each search uses one of your company&apos;s RentCast searches this month, however many houses come back.{rc.mode === "local" ? " Sample mode shows made-up houses." : ""}</p>
      {error ? <p role="alert" className="font-semibold text-[#b42318]">{error}</p> : null}

      {result ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
            <b>{finds.length} {finds.length === 1 ? "house" : "houses"}</b>
            <span className={`chip ${result.sample ? "y" : ""}`}>{usage}</span>
          </div>
          {finds.length ? (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>House</th><th>Rent</th><th>Deal check</th><th>Listed by</th><th></th></tr></thead>
                <tbody>
                  {finds.map((f, i) => {
                    const ck = postCheck(state, { who: "owner", bedrooms: f.bedrooms, rent: f.rent });
                    const had = leadForFind(state, f);
                    return (
                      <tr key={f.id}>
                        <td>
                          <b>{f.address}</b>
                          <div className="muted text-[13px]">{[f.city, f.bedrooms !== undefined ? `${f.bedrooms} bd` : "", f.bathrooms ? `${f.bathrooms} ba` : "", f.sqft ? `${f.sqft.toLocaleString()} sq ft` : "", f.propertyType].filter(Boolean).join(" · ")}</div>
                        </td>
                        <td>
                          <b>{f.rent ? money(f.rent) : "—"}</b>
                          <div className="muted text-[12.5px]">{f.daysOnMarket !== undefined ? `${f.daysOnMarket} ${f.daysOnMarket === 1 ? "day" : "days"} listed` : f.listedOn ? `since ${fmtDate(f.listedOn)}` : ""}</div>
                        </td>
                        <td><span className={`chip ${ck.tone}`}>{ck.label}{ck.profit && ck.profit > 0 ? ` · ${money(ck.profit)}/mo` : ""}</span></td>
                        <td className="text-[13px]">
                          {f.contact ? <>{f.contact.name ?? f.office}<div className="muted">{f.contact.kind === "agent" ? "Agent" : "Office"}{f.contact.phone ? " · has a phone" : ""}</div></> : <span className="muted">No one named. Maybe the owner.</span>}
                        </td>
                        <td className="text-right">
                          {had ? <Link className="chip g" href={`/leads?sel=${had.id}`}>In your leads →</Link> : <button className="btn sm gold" onClick={() => add(i)}><Icon name="plus" size={14} strokeWidth={2.4} /> Add to leads</button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty title="No houses match">Try a nearby city, fewer bedrooms, or a higher rent.</Empty>}
        </>
      ) : null}
    </section>
  );
}
