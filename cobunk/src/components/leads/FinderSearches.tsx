"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { addSearch, removeSearch, updateSearch } from "@/lib/ops-grow";
import type { FinderSearch } from "@/lib/types";
import { TextField } from "@/components/ui";

const SAFETY = [
  ["You send every message", "The finder drafts it. You read it and press send yourself. It never messages, comments, posts or friends anyone by itself."],
  ["You press Join", "It suggests local housing and landlord groups and reads each group's rules. You decide whether to join."],
  ["Slow and in its own window", "A few searches an hour, never at night, on a profile you choose. Stop if Facebook shows any warning."],
  ["Owners only, no cold texts", "Room-only posts are skipped. Phone numbers are for calling from Leads; nobody gets an automatic text."],
];

/** The searches the Facebook finder runs, and the rules that keep your account safe. */
export function FinderSearches() {
  const { state, act } = useStore();
  const [words, setWords] = useState("");
  const [where, setWhere] = useState<FinderSearch["where"]>("marketplace");
  const [area, setArea] = useState("");
  return (
    <section className="card flex flex-col gap-3">
      <h3>Facebook searches</h3>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Search</th><th>Where on Facebook</th><th>Area</th><th>On</th><th /></tr></thead>
          <tbody>
            {state.settings.finder.map((f) => (
              <tr key={f.id}>
                <td className="font-semibold">&ldquo;{f.words}&rdquo;</td>
                <td>{f.where === "marketplace" ? "Marketplace · Rentals" : "Posts in local groups"}</td>
                <td>{f.area}</td>
                <td><input type="checkbox" className="h-[18px] w-[18px] accent-[var(--acc)]" checked={f.on} onChange={(e) => act((s) => updateSearch(s, f.id, { on: e.target.checked }))} aria-label={`Run "${f.words}"`} /></td>
                <td className="text-right"><button className="btn sm ghost" onClick={() => act((s) => removeSearch(s, f.id))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 border-t border-[var(--line)] pt-3 md:grid-cols-[minmax(0,1fr)_220px_200px_auto]">
        <TextField label="Search words" value={words} onChange={setWords} placeholder="house for rent by owner" />
        <label className="field">Where<select className="input" value={where} onChange={(e) => setWhere(e.target.value as FinderSearch["where"])}><option value="marketplace">Marketplace · Rentals</option><option value="groups">Posts in local groups</option></select></label>
        <TextField label="Area" value={area} onChange={setArea} placeholder="Westgate" />
        <button className="btn self-end" disabled={!words.trim()} onClick={() => { act((s) => addSearch(s, { words: words.trim(), where, area: area.trim() || "All areas" })); setWords(""); setArea(""); }}>Add search</button>
      </div>
      <p className="faint text-[12.5px]">The finder extension will run these slowly in its own browser window. Until it arrives, run them yourself on Facebook and paste anything good with Paste a Facebook post.</p>
      <h4 className="mt-2 font-bold">Account safety</h4>
      <ul className="grid gap-3 md:grid-cols-2">
        {SAFETY.map(([t, d]) => <li key={t} className="rounded-[14px] border border-[var(--line)] p-4"><b>{t}</b><p className="muted mt-1 text-[13.5px]">{d}</p></li>)}
      </ul>
      <p className="faint text-[12.5px]">Facebook&apos;s terms limit automated tools. Run the finder on a profile you&apos;re willing to risk, keep the pace slow, and stop if Facebook shows any warning.</p>
    </section>
  );
}
