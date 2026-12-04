"use client";

// List the rooms, part A: the listing shot list and the ad, with its fair housing wording check. Saved on the
// house's launch (moved here from /launch/listing).

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { updateLaunch } from "@/lib/ops-launch";
import { shotsDone } from "@/lib/launch-steps";
import { checkAd, EVERY_SHOT, fixAd, SHOTS } from "@/lib/listing";
import { Icon } from "@/components/Icon";
import { Empty, useToast } from "@/components/ui";
import { AttachedFiles, UploadButton } from "@/components/Files";
import { filesFor } from "@/lib/attach";

/** Needs a Suspense boundary above it (it reads ?launch=). */
export function PhotosAndAd() {
  const { state, act } = useStore();
  const params = useSearchParams();
  const toast = useToast();
  const launches = state.launches;
  const [id, setId] = useState(params.get("launch") ?? launches.find((l) => l.status === "active")?.id ?? launches[0]?.id ?? "");
  const [shot, setShot] = useState(0);
  const l = launches.find((x) => x.id === id);
  if (!l) return <Empty title="No house to list yet">Photos and the ad are made while a house launches. <Link className="underline" href="/launch">Go to step 1: Launch the house</Link></Empty>;
  const h = state.houses.find((x) => x.id === l.houseId);
  const done = shotsDone(l);
  const cur = SHOTS[shot];
  const ad = l.fields.ad ?? "";
  const flags = checkAd(ad);

  const photoCount = (key: string) => filesFor(state, { launchId: l.id, shot: key }).length;
  const setShotDone = (key: string, v: boolean) => act((s, now) => updateLaunch(s, l.id, (x) => ({ ...x, shots: { ...x.shots, [key]: v } }), now));
  const setAd = (v: string) => act((s, now) => updateLaunch(s, l.id, (x) => ({ ...x, fields: { ...x.fields, ad: v } }), now));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="field !flex-row items-center gap-2">
          House
          <select className="select !w-auto" value={id} onChange={(e) => setId(e.target.value)}>
            {launches.map((x) => <option key={x.id} value={x.id}>{state.houses.find((y) => y.id === x.houseId)?.address}</option>)}
          </select>
        </label>
        <span className="chip g">{done} of {SHOTS.length} shots</span>
        <Link className="ml-auto text-sm font-bold text-[var(--acc-ink)]" href={`/launch/${l.id}`}>Back to this house&apos;s launch →</Link>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section id="photos" className="card flex flex-col gap-4 scroll-mt-6">
          <div>
            <h3>Shot list</h3>
            <p className="muted mt-1 text-[14px]">Tap a shot to see how to take it. A phone camera is fine: hold it sideways at chest height.</p>
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {SHOTS.map((s, i) => {
              const ok = !!l.shots[s.key];
              return (
                <li key={s.key}>
                  <button
                    onClick={() => setShot(i)}
                    aria-pressed={i === shot}
                    className={`flex h-full w-full flex-col gap-2 rounded-[14px] border-2 p-3 text-left transition ${i === shot ? "border-[var(--acc)]" : "border-transparent"} ${ok ? "bg-[linear-gradient(135deg,#F7E3B5,#D9B98A)]" : "bg-[#f4f6f5] outline-1 outline-dashed outline-[#c6d3ce] -outline-offset-4"}`}
                  >
                    <span className={`chip self-start ${ok ? "g" : "y"}`}>{ok ? (photoCount(s.key) ? `${photoCount(s.key)} ${photoCount(s.key) === 1 ? "photo" : "photos"}` : "Done") : "Needed"}</span>
                    <span className="text-[11.5px] font-bold uppercase tracking-[.08em] text-[#5e6e73]">{s.area}</span>
                    <span className="text-[14px] font-bold leading-tight">{s.t}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="rounded-[16px] bg-[#f4f8f6] p-4">
            <div className="text-[12px] font-bold uppercase tracking-[.08em] text-[#7a888c]">{cur.area} · how to shoot it</div>
            <h3 className="mt-1">{cur.t}</h3>
            <p className="mt-1 text-[14.5px]">{cur.tip}</p>
            <div className="mt-3 flex flex-col gap-3">
              <AttachedFiles target={{ launchId: l.id, shot: cur.key }} />
              <div className="flex flex-wrap items-center gap-3">
                <UploadButton target={{ launchId: l.id, houseId: l.houseId, shot: cur.key }} photosOnly label={photoCount(cur.key) ? "Add another" : "Upload this photo"} onDone={(n) => { if (n) toast.show(n === 1 ? "Photo saved. Shot ticked." : `${n} photos saved. Shot ticked.`); }} />
                <label className="check">
                  <input type="checkbox" checked={!!l.shots[cur.key]} onChange={(e) => setShotDone(cur.key, e.target.checked)} />
                  <span>I took this photo</span>
                </label>
              </div>
            </div>
          </div>
          <p className="faint text-[13px]"><b>Every shot:</b> {EVERY_SHOT}</p>
          <p className="faint text-[12.5px]">Upload each shot here and it&apos;s ticked for you. The photos are kept with the house, ready for your listing.</p>
        </section>

        <section id="ad" className="card flex flex-col gap-4 scroll-mt-6">
          <div className="flex items-center justify-between gap-2">
            <h3>Ad wording check</h3>
            <span className={`chip ${flags.length ? "y" : "g"}`}>{flags.length ? `${flags.length} to fix` : "Passes"}</span>
          </div>
          <p className="muted text-[14px]">Fair housing law covers ads too. CoBunk flags words that show a preference for or against a group of people.</p>
          <label className="field">
            Furnished room in a shared home · {h?.address}
            <textarea className="textarea !min-h-[150px]" value={ad} onChange={(e) => setAd(e.target.value)} />
          </label>
          {flags.length ? (
            <ul className="flex flex-col gap-2">
              {flags.map((f) => (
                <li key={f.text} className="rounded-[14px] border border-[#f2d56b] bg-[#fffbeb] p-3 text-[14px]">
                  <b>&ldquo;{f.text}&rdquo;</b>
                  <span className="muted block">{f.why}</span>
                  <span className="block text-[13px] text-[var(--acc-ink)]">Try: {f.fix}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[14px] font-semibold text-[var(--acc-ink)]"><Icon name="check" size={15} strokeWidth={3} className="mr-1 inline" />No flagged wording.</p>}
          <div className="flex flex-wrap gap-2">
            {flags.length ? (
              <button className="btn pri" onClick={() => { const fixed = fixAd(ad); setAd(fixed); navigator.clipboard?.writeText(fixed); toast.show(`Fixed ${flags.length} and copied the ad.`); }}>Fix all {flags.length} and copy the ad</button>
            ) : (
              <button className="btn pri" onClick={() => { navigator.clipboard?.writeText(ad); toast.show("Ad copied. Paste it into your listing sites."); }}>Copy the ad</button>
            )}
          </div>
          <p className="faint text-[12.5px]">A wording check helps, but it isn&apos;t legal advice. You post the listing yourself.</p>
        </section>
      </div>
      {toast.node}
    </div>
  );
}
