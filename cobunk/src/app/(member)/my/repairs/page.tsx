"use client";

import { useState } from "react";
import { useMember } from "@/lib/member";
import { REPAIR_PLACES } from "@/lib/portal";
import { RepairItem } from "@/components/MemberParts";
import { PhotoPicker } from "@/components/Files";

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
    } catch (err) {
      const msg = (err as Error)?.message;
      setError(msg?.startsWith('"') ? msg : "That didn't send. Check your connection and try again, or call your house manager.");
    } finally {
      setBusy(false);
      setStep(null);
    }
  };

  return (
    <>
      <h1 className="text-[26px]">Repairs</h1>
      <section className="card flex flex-col gap-3">
        <h3 className="text-[16px]">Report a problem</h3>
        <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
          <label className="field">
            What&apos;s wrong?
            <input className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Example: bathroom sink drips" />
          </label>
          <label className="field">
            Where?
            <select className="input" value={where} onChange={(e) => setWhere(e.target.value)}>
              {REPAIR_PLACES.map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Anything else? <span className="faint font-semibold">(optional)</span></span>
            <textarea className="textarea" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="When it started, how bad it is, when someone can come in" />
          </label>
          <div className="field">
            <span>Photos <span className="faint font-semibold">(optional, up to 3)</span></span>
            <PhotoPicker files={photos} onChange={setPhotos} />
          </div>
          {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
          {sent ? <p role="status" className="text-[13.5px] font-semibold text-[var(--acc-ink)]">{sent}</p> : null}
          <button className="btn pri" type="submit" disabled={busy}>{busy ? step ?? "Sending…" : "Send request"}</button>
        </form>
        <p className="faint text-[12.5px]">Water pouring, no heat, a gas smell or anything unsafe? Call your house manager now, or 911 if anyone is in danger.</p>
      </section>
      <section className="card flex flex-col gap-1">
        <h3 className="text-[16px]">Your requests</h3>
        {repairs.length ? <ul>{repairs.map((r) => <RepairItem key={r.id} r={r} />)}</ul> : <p className="muted text-[14px]">Nothing sent yet.</p>}
      </section>
    </>
  );
}
