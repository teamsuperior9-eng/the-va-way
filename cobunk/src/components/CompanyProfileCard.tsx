"use client";

// Settings → Business setup: the company profile every document, email and message pulls from.
// The logo is resized in the browser to a small PNG (or JPEG for photos) before it's saved.

import { useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { DEFAULT_ACCENT, LOGO_MAX_BYTES, profileOf, profileProblem, setProfile, type CompanyLogo, type CompanyProfile } from "@/lib/company-profile";
import { Letterhead } from "@/components/Letterhead";

const MAX_W = 600;
const MAX_H = 240;

/** Reads an image file and returns a small data URL that keeps its shape and transparency. */
async function shrinkLogo(file: File): Promise<CompanyLogo> {
  if (!/^image\/(png|jpeg|webp|svg\+xml|gif)$/.test(file.type)) throw new Error("Pick a PNG, JPG, WebP or SVG image.");
  if (file.size > 8_000_000) throw new Error("That image is over 8 MB. Pick a smaller one.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error("That image didn't open. Try a PNG or JPG."));
      i.src = url;
    });
    const w0 = img.naturalWidth || 600;
    const h0 = img.naturalHeight || 240;
    const scale = Math.min(1, MAX_W / w0, MAX_H / h0);
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (!g) throw new Error("This browser can't resize images.");
    g.drawImage(img, 0, 0, w, h);
    let dataUrl = c.toDataURL("image/png");
    if (dataUrl.length > LOGO_MAX_BYTES * 1.3) {
      // A photo-like logo: JPEG on white is much smaller.
      g.globalCompositeOperation = "destination-over";
      g.fillStyle = "#fff";
      g.fillRect(0, 0, w, h);
      dataUrl = c.toDataURL("image/jpeg", 0.85);
    }
    if (dataUrl.length > LOGO_MAX_BYTES * 1.3) throw new Error("That logo is too detailed to keep. Try a simpler PNG.");
    return { dataUrl, width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Key = Exclude<keyof CompanyProfile, "logo">;
const FIELDS: { key: Key; label: string; hint?: string; wide?: boolean; group: string }[] = [
  { key: "displayName", label: "Company name", hint: "On letterheads and messages", group: "Company" },
  { key: "legalName", label: "Legal name", hint: "For agreements, like Sunrise Co-Living LLC", group: "Company" },
  { key: "street", label: "Street address", wide: true, group: "Address" },
  { key: "unit", label: "Suite or unit", group: "Address" },
  { key: "city", label: "City", group: "Address" },
  { key: "state", label: "State", hint: "SC", group: "Address" },
  { key: "zip", label: "ZIP", group: "Address" },
  { key: "phone", label: "Phone", hint: "(803) 555-0142", group: "Contact" },
  { key: "email", label: "Email", hint: "hello@yourcompany.com", group: "Contact" },
  { key: "website", label: "Website", hint: "yourcompany.com", group: "Contact" },
  { key: "signerName", label: "Signs for the company", hint: "Full name", group: "Signer" },
  { key: "signerTitle", label: "Their title", hint: "Owner, Manager…", group: "Signer" },
  { key: "applicationLink", label: "Link to apply", hint: "https://…", wide: true, group: "Links in messages" },
  { key: "payLink", label: "Link to pay", hint: "https://…", group: "Links in messages" },
  { key: "tourLink", label: "Video tour link", hint: "https://…", group: "Links in messages" },
];

export function CompanyProfileCard() {
  const { state, act, mode } = useStore();
  const acc = useAccount();
  const canEdit = mode === "local" || acc?.role === "owner";
  const saved = state.settings.profile ?? {};
  const [v, setV] = useState<CompanyProfile>(() => ({ ...saved, displayName: saved.displayName ?? state.org.name, signerName: saved.signerName ?? state.org.ownerName }));
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = profileOf({ org: state.org, settings: { ...state.settings, profile: v } });
  const changed = JSON.stringify(v) !== JSON.stringify({ ...saved, displayName: saved.displayName ?? state.org.name, signerName: saved.signerName ?? state.org.ownerName });

  const pickLogo = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setNote(null);
    try {
      setV({ ...v, logo: await shrinkLogo(f) });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const problem = profileProblem(v);
    if (problem) return setNote({ text: problem, bad: true });
    act((s) => setProfile(s, v));
    setNote({ text: "Saved. Every new document, email and message uses it." });
  };

  const groups = [...new Set(FIELDS.map((f) => f.group))];
  return (
    <section className="card flex flex-col gap-4" id="company-profile">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="mr-auto">Company profile</h3>
        <span className="muted text-[13px]">Documents, emails and CoBunk&apos;s messages fill these in for you</span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-[72px] w-[180px] items-center justify-center overflow-hidden rounded-[14px] border border-dashed border-[#c9d4d0] bg-[#f7f9f8]">
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL */}
              {v.logo ? <img src={v.logo.dataUrl} alt="Your logo" className="max-h-[60px] max-w-[160px] object-contain" /> : <span className="faint text-[12.5px]">No logo yet</span>}
            </div>
            <div className="flex flex-col gap-1.5">
              <label className={`btn sm ${canEdit ? "" : "pointer-events-none opacity-50"}`}>
                {busy ? "Loading…" : v.logo ? "Change logo" : "Upload logo"}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={!canEdit || busy} onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {v.logo ? <button className="btn sm ghost danger" disabled={!canEdit} onClick={() => setV({ ...v, logo: undefined })}>Remove</button> : null}
            </div>
            <p className="faint w-full text-[12px]">A wide PNG with a clear background looks best. It&apos;s kept at up to {MAX_W}×{MAX_H} pixels.</p>
          </div>

          <label className="field max-w-[260px]">Brand colour <span className="faint text-[12px]">for letterhead lines and headings</span>
            <span className="flex items-center gap-2">
              <input type="color" className="h-10 w-12 cursor-pointer rounded-[10px] border border-[#d3dcd8] bg-white p-1" value={v.accent || DEFAULT_ACCENT} disabled={!canEdit} onChange={(e) => setV({ ...v, accent: e.target.value })} aria-label="Brand colour" />
              <input className="input" value={v.accent ?? ""} placeholder={DEFAULT_ACCENT} maxLength={7} disabled={!canEdit} onChange={(e) => setV({ ...v, accent: e.target.value })} />
            </span>
          </label>

          {groups.map((g) => (
            <fieldset key={g} className="flex flex-col gap-2">
              <legend className="mb-1 text-[11.5px] font-bold uppercase tracking-[.1em] text-[#7a888c]">{g}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {FIELDS.filter((f) => f.group === g).map((f) => (
                  <label key={f.key} className={`field ${f.wide ? "sm:col-span-2" : ""}`}>{f.label}
                    <input className="input" value={(v[f.key] as string | undefined) ?? ""} placeholder={f.hint} maxLength={300} disabled={!canEdit}
                      onChange={(e) => { setV({ ...v, [f.key]: e.target.value }); setNote(null); }} />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}

          <div className="flex flex-wrap items-center gap-3">
            {canEdit ? <button className="btn pri" disabled={!changed} onClick={save}>Save profile</button> : <span className="faint text-[13px]">An owner edits the company profile.</span>}
            {note ? <span role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0f6b4f]"}`}>{note.text}</span> : null}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <div className="text-[11.5px] font-bold uppercase tracking-[.1em] text-[#7a888c]">How it looks on a document</div>
          <div className="rounded-[6px] border border-[var(--line)] bg-white p-8 shadow-[0_18px_40px_-28px_rgba(20,37,46,0.5)]">
            <Letterhead p={preview} />
            <div className="mt-6 flex flex-col gap-2" aria-hidden>
              <div className="h-[10px] w-2/3 rounded bg-[#eef2f0]" />
              <div className="h-[8px] w-full rounded bg-[#f3f6f4]" />
              <div className="h-[8px] w-full rounded bg-[#f3f6f4]" />
              <div className="h-[8px] w-5/6 rounded bg-[#f3f6f4]" />
            </div>
          </div>
          <p className="faint text-[12px]">Every document starts with this letterhead. Fields like the company&apos;s name, address and who signs fill in from here.</p>
        </div>
      </div>
    </section>
  );
}
