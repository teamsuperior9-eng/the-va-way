"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { formOrigin, loadPublicForm, storePublicForm } from "@/lib/web-form-store";
import { formSettingsProblem, okHex, type PublicFormDoc } from "../../functions/src/webform";

/** The iframe and a few lines that let it grow with the form, for the company's own website. */
export function embedSnippet(origin: string, orgId: string, orgName: string) {
  const id = `cobunk-form-${orgId}`;
  const title = `Contact ${orgName || "us"}`.replace(/[<>"&]/g, "");
  return `<iframe id="${id}" src="${origin}/form/${orgId}" title="${title}" style="width:100%;height:760px;border:0" loading="lazy"></iframe>
<script>
  window.addEventListener("message", function (e) {
    if (e.origin !== "${origin}") return;
    var d = e.data, f = document.getElementById("${id}");
    if (!f || e.source !== f.contentWindow || !d || d.type !== "cobunk-form-height") return;
    var h = Number(d.height);
    if (h > 0 && h < 5000) f.style.height = Math.ceil(h) + "px";
  });
</script>`;
}

/** Settings → Integrations: the contact form a company puts on its own website. Owners set it up. */
export function WebFormSettings() {
  const { state, mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? state.org.id;
  const owner = mode === "local" || acc?.role === "owner";
  const [saved, setSaved] = useState<PublicFormDoc | null | undefined>(undefined);
  const [v, setV] = useState({ enabled: false, privacyUrl: "", termsUrl: "", accent: "" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    let live = true;
    loadPublicForm(orgId)
      .then((f) => {
        if (!live) return;
        setSaved(f);
        if (f) setV({ enabled: f.enabled, privacyUrl: f.privacyUrl, termsUrl: f.termsUrl, accent: f.accent });
      })
      .catch(() => live && setSaved(null));
    return () => { live = false; };
  }, [orgId]);
  // The address the form is served from is only known in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOrigin(formOrigin()), []);

  const set = (patch: Partial<typeof v>) => { setV((x) => ({ ...x, ...patch })); setNote(null); };
  const changed = !saved ? v.enabled || !!v.privacyUrl || !!v.termsUrl || !!v.accent
    : saved.enabled !== v.enabled || saved.privacyUrl !== v.privacyUrl.trim() || saved.termsUrl !== v.termsUrl.trim() || saved.accent !== v.accent.trim().toLowerCase() || saved.orgName !== state.org.name;

  const save = async () => {
    const next: PublicFormDoc = {
      orgId, orgName: state.org.name, enabled: v.enabled,
      privacyUrl: v.privacyUrl.trim(), termsUrl: v.termsUrl.trim(), accent: v.accent.trim().toLowerCase(),
      updatedAt: new Date().toISOString(),
    };
    const problem = formSettingsProblem(next);
    if (problem) { setNote({ text: problem, bad: true }); return; }
    setBusy(true);
    setNote(null);
    try {
      await storePublicForm(next);
      setSaved(next);
      setNote({ text: next.enabled ? "Saved. Your form is taking messages." : "Saved. Your form is off." });
    } catch (e) {
      const code = (e as { code?: string }).code;
      setNote({ text: code === "permission-denied" ? "Only an owner can change the website form." : "That didn't save. Try again in a minute.", bad: true });
    } finally {
      setBusy(false);
    }
  };

  const snippet = origin ? embedSnippet(origin, orgId, state.org.name) : "";
  const preview = origin ? `${origin}/form/${orgId}${okHex(v.accent.trim()) ? `?accent=${encodeURIComponent(v.accent.trim())}` : ""}` : "";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setNote({ text: "Copied. Paste it into your website where the form should go." });
    } catch {
      setNote({ text: "Your browser didn't allow copying. Select the code and copy it yourself.", bad: true });
    }
  };
  const status = saved === undefined ? { label: "Checking…", tone: "" } : saved?.enabled ? { label: "Taking messages", tone: "g" } : { label: "Off", tone: "" };

  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3>Website contact form</h3>
        <span className={`chip ${status.tone}`}>{status.label}</span>
      </div>
      <p className="text-[14px]">A short contact form for your own website. Each message lands here: room seekers on the waitlist, caseworkers, landlords and everyone else in Contacts, each with a task to reply.</p>
      <p className="muted text-[13px]">It asks only for a name, an email or phone, what brings them, and a message, so it stays within fair housing rules. Texts need the box they tick themselves.</p>

      {saved === undefined ? null : !owner ? (
        <p className="faint text-[13px]">An owner sets up the website form.</p>
      ) : (
        <>
          <label className="check">
            <input type="checkbox" checked={v.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
            <span><b>Take messages from my website</b><span className="muted block text-[13px]">When this is off, the form says it isn&apos;t taking messages right now.</span></span>
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="field">
              <span>Privacy policy link</span>
              <input className="input" type="url" inputMode="url" value={v.privacyUrl} placeholder="https://" onChange={(e) => set({ privacyUrl: e.target.value })} />
            </label>
            <label className="field">
              <span>Terms link</span>
              <input className="input" type="url" inputMode="url" value={v.termsUrl} placeholder="https://" onChange={(e) => set({ termsUrl: e.target.value })} />
            </label>
          </div>
          <div className="field">
            <label htmlFor="wf-accent">Button colour</label>
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Pick the button colour" type="color" className="h-[44px] w-[52px] cursor-pointer rounded-[10px] border border-[var(--line)] bg-white p-1" value={okHex(v.accent.trim()) ? v.accent.trim() : "#1d4634"} onChange={(e) => set({ accent: e.target.value })} />
              <input id="wf-accent" className="input max-w-[140px]" value={v.accent} placeholder="#1d4634" onChange={(e) => set({ accent: e.target.value })} />
              {v.accent ? <button className="btn ghost sm" onClick={() => set({ accent: "" })}>Use the default</button> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn pri" disabled={busy || !changed} onClick={save}>{busy ? "Saving…" : "Save"}</button>
            {preview ? <a className="btn" href={preview} target="_blank" rel="noreferrer">Preview</a> : null}
          </div>
        </>
      )}

      {snippet ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="text-[14px]">Put it on your website</b>
            <button className="btn sm" onClick={copy}>Copy code</button>
          </div>
          <textarea className="textarea font-mono text-[12px]" rows={12} readOnly value={snippet} aria-label="Code for your website" onFocus={(e) => e.currentTarget.select()} />
          <p className="faint text-[12.5px]">Paste it where the form should show. To match your site, add colours to the form&apos;s address, like <code>?accent=%231d4634&amp;ink=%2317251d&amp;bg=%23f5efe4&amp;radius=16</code> (hex colours, and a corner radius from 0 to 32).</p>
        </div>
      ) : null}
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0f6b4f]"}`}>{note.text}</p> : null}
    </section>
  );
}
