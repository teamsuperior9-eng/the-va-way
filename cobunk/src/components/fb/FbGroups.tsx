"use client";

// Post on Facebook › Your groups: the company's Facebook groups, each with its own rules and how often it takes a post.

import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { GROUP_DAYS_DEFAULT, addGroup, groupNextDay, groupProblem, postingOf, removeGroup, updateGroup, type GroupInput } from "@/lib/fb-posting";
import { fmtDate } from "@/components/ui";

const blank = (): GroupInput => ({ name: "", url: "", area: "", rules: "", everyDays: GROUP_DAYS_DEFAULT, photos: true, links: false });

export function FbGroups({ onToast }: { onToast: (m: string) => void }) {
  const { state, act } = useStore();
  const p = postingOf(state);
  const today = dayString(new Date());
  const [adding, setAdding] = useState(p.groups.length === 0);
  const [g, setG] = useState<GroupInput>(blank);
  const [editId, setEditId] = useState<string | null>(null);
  const problem = groupProblem(p, g, editId ?? undefined);
  const set = (patch: Partial<GroupInput>) => setG((x) => ({ ...x, ...patch }));

  const save = () => {
    if (problem) return;
    if (editId) {
      act((s) => updateGroup(s, editId, g));
      onToast(`${g.name.trim()} saved.`);
    } else {
      act((s, now) => addGroup(s, g, now).state);
      onToast(`${g.name.trim()} added. It's on today's list.`);
    }
    setG(blank());
    setEditId(null);
    setAdding(false);
  };

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="fb-groups">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="fb-groups" className="mr-auto">Your groups</h3>
        {!adding ? <button className="btn sm pri" onClick={() => { setG(blank()); setEditId(null); setAdding(true); }}>Add a group</button> : null}
      </div>
      <p className="muted text-[13px]">The housing and community groups you&apos;re a member of. Join them yourself first. Each group gets a post only as often as its rules allow.</p>

      {p.groups.length ? (
        <ul className="flex flex-col divide-y divide-[#eef2f0]">
          {p.groups.map((x) => {
            const next = groupNextDay(p, x);
            const last = p.log.filter((l) => l.groupId === x.id && l.status !== "removed").sort((a, b) => b.postedAt.localeCompare(a.postedAt))[0];
            return (
              <li key={x.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <a className="text-[14px] font-bold underline-offset-2 hover:underline" href={x.url} target="_blank" rel="noopener noreferrer">{x.name}</a>
                  <div className="muted text-[12.5px]">
                    Every {x.everyDays} {x.everyDays === 1 ? "day" : "days"}{x.area ? ` · ${x.area}` : ""}{x.photos ? "" : " · no photos"}{x.links ? "" : " · no links"}
                    {" · "}{last ? `last post ${fmtDate(dayString(new Date(last.postedAt)))}${last.status === "pending" ? " (waiting for an admin)" : ""}` : "no post yet"}
                    {next && next > today ? ` · next ${fmtDate(next)}` : x.on ? " · due" : ""}
                  </div>
                  {x.rules ? <div className="faint mt-0.5 line-clamp-1 text-[12px]" title={x.rules}>Rules: {x.rules}</div> : null}
                </div>
                <label className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                  <input type="checkbox" checked={x.on} onChange={(e) => act((s) => updateGroup(s, x.id, { on: e.target.checked }))} />
                  Posting on
                </label>
                <button className="btn sm ghost" onClick={() => { setG({ name: x.name, url: x.url, area: x.area ?? "", rules: x.rules ?? "", everyDays: x.everyDays, photos: x.photos, links: x.links }); setEditId(x.id); setAdding(true); }}>Edit</button>
                <button className="btn sm ghost" aria-label={`Remove ${x.name}`} onClick={() => { act((s) => removeGroup(s, x.id)); onToast(`${x.name} taken off the list. Its posts stay in the record.`); }}>Remove</button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {adding ? (
        <form className="grid gap-3 rounded-[14px] border border-[var(--line)] bg-[#f7f9f8] p-3.5 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="field">Group name<input className="input" value={g.name} onChange={(e) => set({ name: e.target.value })} placeholder="Riverside Rooms for Rent" /></label>
          <label className="field">Group link<input className="input" value={g.url} onChange={(e) => set({ url: e.target.value })} placeholder="facebook.com/groups/…" inputMode="url" /></label>
          <label className="field">City it covers (optional)<input className="input" value={g.area ?? ""} onChange={(e) => set({ area: e.target.value })} placeholder="Riverside" /></label>
          <label className="field">Post here every
            <span className="flex items-center gap-2"><input className="input !w-[90px]" type="number" min={1} max={60} value={g.everyDays ?? GROUP_DAYS_DEFAULT} onChange={(e) => set({ everyDays: Number(e.target.value) || 1 })} /> days</span>
          </label>
          <label className="field md:col-span-2">The group&apos;s posting rules (optional)
            <textarea className="textarea" style={{ minHeight: 64 }} value={g.rules ?? ""} onChange={(e) => set({ rules: e.target.value })} placeholder="Paste the group's rules: one post a week, no links, price in the first line…" />
          </label>
          <div className="flex flex-wrap items-center gap-4 md:col-span-2">
            <label className="flex items-center gap-1.5 text-[13px] font-semibold"><input type="checkbox" checked={g.photos ?? true} onChange={(e) => set({ photos: e.target.checked })} />Photos allowed</label>
            <label className="flex items-center gap-1.5 text-[13px] font-semibold"><input type="checkbox" checked={g.links ?? false} onChange={(e) => set({ links: e.target.checked })} />Links allowed</label>
            <span className="ml-auto flex gap-2">
              {p.groups.length ? <button type="button" className="btn sm ghost" onClick={() => { setAdding(false); setEditId(null); }}>Cancel</button> : null}
              <button type="submit" className="btn sm pri" disabled={!!problem}>{editId ? "Save group" : "Add group"}</button>
            </span>
          </div>
          {problem && (g.name || g.url) ? <p className="faint text-[12.5px] md:col-span-2" role="status">{problem}</p> : null}
        </form>
      ) : null}
      {!p.groups.length && !adding ? <p className="muted text-[13px]">No groups yet.</p> : null}
    </section>
  );
}
