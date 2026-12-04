"use client";

import { useState } from "react";
import { useMember } from "@/lib/member";
import { REPAIR_PLACES } from "@/lib/portal";
import { RepairItem } from "@/components/MemberParts";
import { PhotoPicker } from "@/components/Files";
import { SpotArt } from "@/components/member/art";
import { EmptyState, MIcon, PageHeader, Segmented, type MIconName } from "@/components/member/kit";

const PLACE_ICON: Record<string, MIconName> = {
  "My room": "key",
  Kitchen: "box",
  Bathroom: "sparkle",
  "Living room": "house",
  Laundry: "broom",
  Outside: "home",
  "Somewhere else": "info",
};

export default function MemberRepairs() {
  const { portal, repairs, sendRepair, savePhoto } = useMember();
  const [photos, setPhotos] = useState<File[]>([]);
  const [step, setStep] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [where, setWhere] = useState(REPAIR_PLACES[0]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [show, setShow] = useState<"open" | "done">("open");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSent(null);
    if (!title.trim()) return setError("Say what's wrong, in a few words.");
    if (!portal.house) return setError("You're not linked to a house yet. Call your house manager.");
    setError(null);
    setBusy(true);
    try {
      const paths: string[] = [];
      for (const [i, f] of photos.entries()) {
        setStep(photos.length > 1 ? `Adding photo ${i + 1} of ${photos.length}…` : "Adding your photo…");
        paths.push(await savePhoto(f));
      }
      setStep("Sending…");
      await sendRepair({ title, where, note, photos: paths });
      setSent(`Sent to ${portal.orgName}. You'll see it change here when it's scheduled and fixed.`);
      setTitle("");
      setNote("");
      setPhotos([]);
      setShow("open");
    } catch (err) {
      const msg = (err as Error)?.message;
      setError(msg?.startsWith('"') ? msg : "That didn't send. Check your connection and try again, or call your house manager.");
    } finally {
      setBusy(false);
      setStep(null);
    }
  };

  const open = repairs.filter((r) => r.status !== "done");
  const done = repairs.filter((r) => r.status === "done");
  const list = show === "open" ? open : done;

  return (
    <>
      <PageHeader title="Repairs" subtitle="Tell us what's broken, and follow it until it's fixed." />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="mp-card mp-rise flex flex-col overflow-hidden" aria-label="Report a problem">
          <div className="flex items-center gap-4 bg-[linear-gradient(120deg,#e8f7ef,#f7fbf9)] px-5 py-4">
            <SpotArt kind="fix" size={72} />
            <div>
              <h2 className="mp-title text-[19px]">Report a problem</h2>
              <p className="text-[13px] text-[var(--muted)]">It goes straight to {portal.orgName}.</p>
            </div>
          </div>
          <form className="flex flex-col gap-4 p-5" onSubmit={submit} noValidate>
            <label className="field">
              What&apos;s wrong?
              <input className="input !min-h-[48px] !rounded-[14px]" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Like: the bathroom sink drips" />
            </label>
            <fieldset className="field">
              <legend className="mb-1.5">Where?</legend>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {REPAIR_PLACES.map((p, i) => {
                  const on = where === p;
                  return (
                    <button
                      key={p} type="button" aria-pressed={on} onClick={() => setWhere(p)}
                      className={`mp-tap mp-pop flex flex-col items-center gap-1 rounded-[14px] border px-1 py-2.5 text-[11.5px] font-bold ${on ? "border-[var(--acc)] bg-[var(--mint)] text-[var(--acc-ink)] shadow-[0_0_0_3px_rgba(17,154,108,.12)]" : "border-[var(--line)] bg-white text-[#3e4f54]"}`}
                      style={{ ["--i" as string]: i }}
                    >
                      <MIcon name={PLACE_ICON[p] ?? "info"} size={18} />
                      {p}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <label className="field">
              <span>Anything else? <span className="font-semibold text-[var(--faint)]">(optional)</span></span>
              <textarea className="textarea !rounded-[14px]" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="When it started, how bad it is, when someone can come in" />
            </label>
            <div className="field">
              <span className="flex items-center gap-1.5"><MIcon name="camera" size={15} /> Photos <span className="font-semibold text-[var(--faint)]">(optional, up to 3)</span></span>
              <PhotoPicker files={photos} onChange={setPhotos} />
            </div>
            {error ? <p role="alert" className="rounded-[12px] bg-[var(--red-l)] px-3 py-2 text-[13.5px] font-semibold text-[#9b1c1c]">{error}</p> : null}
            {sent ? <p role="status" className="mp-pop flex items-start gap-2 rounded-[12px] bg-[var(--mint)] px-3 py-2 text-[13.5px] font-semibold text-[var(--acc-ink)]"><MIcon name="checkCircle" size={17} /> {sent}</p> : null}
            <button className="mp-big mp-tap" type="submit" disabled={busy}><MIcon name="send" size={17} /> {busy ? step ?? "Sending…" : "Send request"}</button>
            <p className="flex items-start gap-2 rounded-[12px] bg-[#fff4f3] px-3 py-2 text-[12.5px] text-[#7a1717]"><MIcon name="alert" size={15} /> Water pouring, no heat, a gas smell or anything unsafe? Call your house manager now, or 911 if anyone is in danger.</p>
          </form>
        </section>

        <section className="flex min-w-0 flex-col gap-3" aria-label="Your requests">
          <Segmented label="Show requests" value={show} onChange={setShow} options={[{ id: "open", label: "Open", count: open.length }, { id: "done", label: "Fixed", count: done.length }]} />
          {list.length ? (
            <ul key={show} className="mp-card mp-rise flex flex-col divide-y divide-[var(--line)] overflow-hidden">{list.map((r, i) => <RepairItem key={r.id} r={r} i={i} />)}</ul>
          ) : show === "open" ? (
            <EmptyState icon="checkCircle" title={repairs.length ? "Nothing open" : "Nothing sent yet"} text={repairs.length ? "Everything you reported is fixed." : "When you report a problem, you can follow it here: sent, scheduled, fixed."} />
          ) : (
            <EmptyState icon="wrench" tone="b" title="Nothing fixed yet" text="Requests move here once they're fixed." />
          )}
        </section>
      </div>
    </>
  );
}
