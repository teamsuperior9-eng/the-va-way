"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { FIELDS, guessColumns, guessKind, importPayouts, importRooms, parseCsv, planPayouts, planRooms, type Columns, type ImportKind } from "@/lib/padsplit";
import { fmtDate, money, useToast } from "@/components/ui";

const MAX_BYTES = 2 * 1024 * 1024;
/** Payouts to the cent: they should match the bank deposit. */
const cents = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Money › Import PadSplit: payouts and room lists from a PadSplit CSV report. */
export default function ImportPadSplit() {
  const { state, act } = useStore();
  const toast = useToast();
  const [file, setFile] = useState<{ name: string; rows: string[][] } | null>(null);
  const [kind, setKind] = useState<ImportKind>("payouts");
  const [cols, setCols] = useState<Columns>({});
  const [houseId, setHouseId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const houses = [...state.houses.filter((h) => h.status !== "lead")].sort((a, b) => Number(b.channel === "padsplit") - Number(a.channel === "padsplit") || a.address.localeCompare(b.address));
  const head = file?.rows[0] ?? [];
  const body = file?.rows.slice(1) ?? [];
  const hid = houseId || houses.find((h) => h.channel === "padsplit")?.id || houses[0]?.id || "";
  const needsHouse = cols.property === undefined;

  const payouts = file && kind === "payouts" ? planPayouts(state, body, cols, needsHouse ? hid : undefined) : null;
  const rooms = file && kind === "rooms" ? planRooms(state, body, cols, needsHouse ? hid : undefined) : null;
  const missing = FIELDS[kind].filter((f) => f.required && cols[f.key] === undefined);
  const fresh = payouts ? payouts.rows.filter((r) => !r.dupe) : [];
  const house = (id: string) => state.houses.find((h) => h.id === id)?.address ?? "";

  const pick = async (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (f.size > MAX_BYTES) return setError("That file is over 2 MB. Download a shorter date range from PadSplit.");
    const rows = parseCsv(await f.text());
    if (rows.length < 2) return setError("That file has no rows to import. Pick the CSV you downloaded from PadSplit.");
    const k = guessKind(rows[0]);
    setFile({ name: f.name, rows });
    setKind(k);
    setCols(guessColumns(rows[0], k));
  };

  const switchKind = (k: ImportKind) => {
    setKind(k);
    if (file) setCols(guessColumns(file.rows[0], k));
  };

  const run = () => {
    if (payouts) {
      let n = 0;
      let sum = 0;
      act((s, now) => { const r = importPayouts(s, planPayouts(s, body, cols, needsHouse ? hid : undefined), now); n = r.added; sum = r.total; return r.state; });
      toast.show(n ? `Imported ${n} ${n === 1 ? "payout" : "payouts"} (${cents(sum)}). They're in Rent & bills, and in each house's profit.` : "Nothing new to import.");
    } else if (rooms) {
      let a = 0;
      let u = 0;
      act((s, now) => { const r = importRooms(s, planRooms(s, body, cols, needsHouse ? hid : undefined), now); a = r.added; u = r.updated; return r.state; });
      toast.show(a + u ? `Rooms imported: ${a} added, ${u} updated.` : "Nothing new to import: the rooms already match.");
    }
    setFile(null);
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-3">
        <div>
          <h3>Import from PadSplit</h3>
          <p className="muted text-[14px]">
            For houses PadSplit fills. Download a payout report or your room list from your PadSplit host account as a CSV, then pick it here. Payouts go into Money as PadSplit payments, so every house sits in the same profit report. Importing the same file twice doesn&apos;t count anything twice.
          </p>
        </div>
        <label className="field max-w-[420px]">
          CSV file
          <input className="input" type="file" accept=".csv,text/csv" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
        <p className="faint text-[12.5px]">The file is read in your browser. Only the rows you import are saved, as payments or rooms.</p>
      </section>

      {file ? (
        <section className="card flex flex-col gap-4" aria-label="Check the import">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="mr-auto">{file.name} <span className="muted text-[13px] font-normal">· {body.length} rows</span></h3>
            <div className="flex gap-1.5" role="group" aria-label="What's in the file">
              <button className={`btn sm ${kind === "payouts" ? "pri" : ""}`} aria-pressed={kind === "payouts"} onClick={() => switchKind("payouts")}>Payouts</button>
              <button className={`btn sm ${kind === "rooms" ? "pri" : ""}`} aria-pressed={kind === "rooms"} onClick={() => switchKind("rooms")}>Rooms</button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {FIELDS[kind].map((f) => (
              <label key={f.key} className="field">
                {f.label}{f.required ? " *" : ""}
                <select className="input" value={cols[f.key] ?? ""} onChange={(e) => setCols({ ...cols, [f.key]: e.target.value === "" ? undefined : Number(e.target.value) })}>
                  <option value="">{f.required ? "Choose a column…" : "Not in this file"}</option>
                  {head.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
          {needsHouse ? (
            <label className="field max-w-[420px]">
              Which house is this for?
              <select className="input" value={hid} onChange={(e) => setHouseId(e.target.value)}>{houses.map((h) => <option key={h.id} value={h.id}>{h.address}{h.channel === "padsplit" ? " · PadSplit" : ""}</option>)}</select>
              <span className="faint text-[12.5px] font-normal">The file has no property column, so every row goes to this house.</span>
            </label>
          ) : <p className="muted text-[13px]">Each row goes to the house whose address matches its property. Rows that match none are left out.</p>}

          {missing.length ? (
            <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">Choose the {missing.map((f) => f.label.toLowerCase()).join(" and ")} column{missing.length > 1 ? "s" : ""}.</p>
          ) : payouts ? (
            <>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Row</th><th>House</th><th>Paid</th><th>Room</th><th className="text-right">Amount</th><th /></tr></thead>
                  <tbody>
                    {payouts.rows.slice(0, 200).map((r) => (
                      <tr key={r.id}>
                        <td className="faint">{r.line}</td>
                        <td>{house(r.houseId)}</td>
                        <td>{fmtDate(r.on)}</td>
                        <td className="muted">{[r.room, r.reference].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="text-right font-semibold">{cents(r.amount)}</td>
                        <td>{r.dupe ? <span className="chip">Already imported</span> : <span className="chip g">New</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {payouts.rows.length > 200 ? <p className="faint text-[12.5px]">Showing the first 200 of {payouts.rows.length}.</p> : null}
              <Skipped list={payouts.skipped} />
              <div className="flex flex-wrap items-center gap-3">
                <button className="btn pri" disabled={!fresh.length} onClick={run}>{fresh.length ? `Import ${fresh.length} ${fresh.length === 1 ? "payout" : "payouts"} · ${cents(fresh.reduce((t, r) => t + r.amount, 0))}` : "Nothing new to import"}</button>
                <button className="btn ghost" onClick={() => setFile(null)}>Cancel</button>
              </div>
            </>
          ) : rooms ? (
            <>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Row</th><th>House</th><th>Room</th><th className="text-right">Weekly price</th><th>Status</th></tr></thead>
                  <tbody>
                    {rooms.rows.slice(0, 200).map((r) => (
                      <tr key={r.line}>
                        <td className="faint">{r.line}</td>
                        <td>{house(r.houseId)}</td>
                        <td>{r.room}</td>
                        <td className="text-right">{r.price !== undefined ? money(r.price) : "—"}</td>
                        <td>{r.filled === true ? <span className="chip g">Filled</span> : r.filled === false ? <span className="chip y">Open</span> : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Skipped list={rooms.skipped} />
              <p className="faint text-[12.5px]">New rooms are added with one bed each. Rooms you already have keep their beds and members; their price and open or filled state follow the file.</p>
              <div className="flex flex-wrap items-center gap-3">
                <button className="btn pri" disabled={!rooms.rows.length} onClick={run}>Import {rooms.rows.length} {rooms.rows.length === 1 ? "room" : "rooms"}</button>
                <button className="btn ghost" onClick={() => setFile(null)}>Cancel</button>
              </div>
            </>
          ) : null}
        </section>
      ) : null}

      <p className="muted text-[13px]">Imported payouts show in <Link className="underline" href="/money">Rent &amp; bills</Link> under each PadSplit house.</p>
      {toast.node}
    </div>
  );
}

function Skipped({ list }: { list: { line: number; why: string }[] }) {
  if (!list.length) return null;
  return (
    <details className="rounded-[12px] bg-[#fff8e6] p-3 text-[13.5px]">
      <summary className="cursor-pointer font-semibold">{list.length} {list.length === 1 ? "row" : "rows"} left out</summary>
      <ul className="mt-2 flex flex-col gap-1">{list.slice(0, 100).map((x) => <li key={x.line}><span className="faint">Row {x.line}:</span> {x.why}</li>)}</ul>
    </details>
  );
}
