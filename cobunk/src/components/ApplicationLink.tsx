"use client";

// The Member Application link, on the waitlist: turn it on or off, pick the houses it's offered
// for, and copy it (for every house, or one house with its name and address filled in at the
// top). Applicants or their caseworkers fill it in on a phone; each one lands on the waitlist at
// the Application step (member-application.ts).

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { formOrigin } from "@/lib/web-form-store";
import { storePublicApplication, usePublicApplication } from "@/lib/application-store";
import { applicationUrl, offerableHouses } from "@/lib/member-application";
import { profileOf, setProfile } from "@/lib/company-profile";
import type { PublicApplicationDoc } from "../../functions/src/member-application";

export function ApplicationLink() {
  const { state, act, mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? state.org.id;
  const canEdit = mode === "local" || acc?.role === "owner" || acc?.role === "va";
  const [saved, reload] = usePublicApplication(orgId);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [origin, setOrigin] = useState("");
  const [open, setOpen] = useState(false);
  // The address the page is served from is only known in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOrigin(formOrigin()), []);

  const houses = offerableHouses(state);
  const offered = new Set((saved?.houses ?? houses).map((h) => h.id));
  const url = origin ? applicationUrl(origin, orgId) : "";
  const profileLink = profileOf(state).applicationLink;

  const save = async (patch: { enabled?: boolean; houseIds?: string[] }) => {
    const ids = patch.houseIds ?? [...offered];
    const next: PublicApplicationDoc = {
      orgId, orgName: state.org.name, enabled: patch.enabled ?? !!saved?.enabled,
      houses: houses.filter((h) => ids.includes(h.id)), updatedAt: new Date().toISOString(),
    };
    setBusy(true);
    setNote(null);
    try {
      await storePublicApplication(next);
      reload();
      if (patch.enabled !== undefined) setNote({ text: next.enabled ? "The application link is on." : "The application link is off. It says it isn't taking applications." });
    } catch (e) {
      const code = (e as { code?: string }).code;
      setNote({ text: code === "permission-denied" ? "Only an owner or VA can change the application link." : "That didn't save. Try again in a minute.", bad: true });
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNote({ text: `${what} copied.` });
    } catch {
      setNote({ text: "Your browser didn't allow copying. Select the link and copy it yourself.", bad: true });
    }
  };

  const on = !!saved?.enabled;
  return (
    <section className="card flex flex-col gap-3" aria-label="Member Application link">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Member Application link</h3>
        <span className={`chip ${saved === undefined ? "" : on ? "g" : ""}`}>{saved === undefined ? "Checking…" : on ? "Taking applications" : "Off"}</span>
      </div>
      <p className="text-[14px]">Send this link by email or text. Applicants, or their caseworker, fill in the Member Application on their phone. Each one lands here on the waitlist at the Application step, with every answer saved, and shows in the Message center.</p>
      {saved === undefined ? null : (
        <>
          {canEdit ? (
            <label className="check">
              <input type="checkbox" checked={on} disabled={busy} onChange={(e) => save({ enabled: e.target.checked })} />
              <span><b>Take applications through the link</b><span className="muted block text-[13px]">When this is off, the page says it isn&apos;t taking applications right now.</span></span>
            </label>
          ) : (
            <p className="faint text-[13px]">An owner or VA turns the link on or off.</p>
          )}
          {url ? (
            <div className="flex flex-wrap items-center gap-2">
              <input className="input min-w-[240px] flex-1 font-mono text-[12.5px]" readOnly value={url} aria-label="Application link" onFocus={(e) => e.currentTarget.select()} />
              <button className="btn sm" onClick={() => copy(url, "Link")}>Copy link</button>
              <a className="btn sm" href={url} target="_blank" rel="noreferrer">Open</a>
              {canEdit && profileLink !== url ? (
                <button className="btn sm ghost" onClick={() => { act((s) => setProfile(s, { ...s.settings.profile, applicationLink: url })); setNote({ text: "Saved as your link to apply. Templates with {application_link} use it." }); }}>Use in my templates</button>
              ) : null}
            </div>
          ) : null}
          <button className="btn sm ghost self-start" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Hide houses" : `Houses on the application (${houses.filter((h) => offered.has(h.id)).length})`}</button>
          {open ? (
            houses.length ? (
              <ul className="flex flex-col gap-2">
                {houses.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center gap-2">
                    <label className="check mr-auto">
                      <input type="checkbox" checked={offered.has(h.id)} disabled={!canEdit || busy} onChange={(e) => save({ houseIds: e.target.checked ? [...offered, h.id] : [...offered].filter((x) => x !== h.id) })} />
                      <span>{h.address}</span>
                    </label>
                    {url && offered.has(h.id) ? <button className="btn sm" onClick={() => copy(applicationUrl(origin, orgId, h.id), `Link for ${h.name}`)}>Copy link for this house</button> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="faint text-[13px]">Houses show here once they&apos;re being launched or open.</p>
            )
          ) : null}
        </>
      )}
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0f6b4f]"}`}>{note.text}</p> : null}
    </section>
  );
}
