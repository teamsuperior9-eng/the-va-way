"use client";

// Settings › CoBunk helper: pair computers, see each one's dot, stop and resume, run a step now,
// follow the jobs, and download the helper. The server is functions/src/helper-fn.ts.

import Link from "next/link";
import { useEffect, useState } from "react";
import { askHelper, useHelperOffice } from "@/lib/helper-office";
import { DAY_LIMITS, HELPER_VERSION, JOB_LABEL, MAX_HELPERS, ONLINE_MS, countsToday, isNight, mayDo, versionAtLeast, type HelperDoc, type HelperJobDoc, type JobKind } from "@/lib/helper-core";
import { useToast } from "@/components/ui";

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");

const STATUS: Record<HelperJobDoc["status"], { text: string; chip: string }> = {
  queued: { text: "Waiting", chip: "" },
  leased: { text: "Working on it", chip: "b" },
  submitted: { text: "Pressing Post", chip: "b" },
  done: { text: "Done", chip: "g" },
  failed: { text: "Didn't work", chip: "y" },
  uncertain: { text: "Look on Facebook", chip: "r" },
  canceled: { text: "Taken back", chip: "" },
};

export function Dot({ tone, text }: { tone: string; text: string }) {
  return <span className={`hp-dot hp-${tone}`}><i aria-hidden="true" />{text}</span>;
}

export function HelperSettings() {
  const h = useHelperOffice();
  const toast = useToast();
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [here, setHere] = useState<{ installed: boolean; paired?: { deviceName?: string; businessName?: string } | null; version?: string } | null>(null);
  const owner = mayDo(h.role, "pair");
  const team = mayDo(h.role, "stop");

  // Is the helper in this Chrome, and is it paired?
  useEffect(() => {
    let live = true;
    askHelper({ type: "core-state" }, 2500).then((r) => {
      if (live) setHere(r ? { installed: true, paired: (r.paired as { deviceName?: string } | null) ?? null, version: String(r.version ?? "") } : { installed: false });
    });
    return () => { live = false; };
  }, [h.helpers.length]);

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try {
      await fn();
      if (ok) toast.show(ok);
    } catch (e) {
      toast.show((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const makeCode = () => run("code", async () => setCode(await h.office<{ code: string; expiresAt: string }>("code")));
  const pairHere = async () => {
    if (!code) return;
    setBusy("here");
    const r = await askHelper({ type: "core-pair", code: code.code, name: name.trim() || "This computer" }, 15000);
    setBusy(null);
    if (r && r.ok) { setCode(null); toast.show(`Paired ${String(r.deviceName ?? "this computer")}.`); setHere({ installed: true, paired: { deviceName: String(r.deviceName ?? "") }, version: here?.version }); }
    else toast.show(String(r?.message ?? "The helper in this Chrome didn't answer. Reload the page and try again."));
  };

  const st = h.state;
  const zone = st.zone ?? "America/New_York";
  const counts = countsToday(st, zone, new Date(h.now));
  const night = isNight(zone, new Date(h.now));
  const resting = !!st.restUntil && new Date(st.restUntil).getTime() > h.now;
  const recent = h.jobs.slice(0, 30);
  const look = h.jobs.filter((j) => j.status === "uncertain");

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-3" aria-labelledby="hp-title">
        <div className="flex flex-wrap items-center gap-3">
          <h3 id="hp-title" className="mr-auto">CoBunk helper</h3>
          {h.cloud ? <Dot {...h.dot} /> : null}
        </div>
        <p className="muted text-[13.5px]">
          A small Chrome extension that does your Facebook work on a computer you pair with your company: it posts the room ads your team approves, checks and joins groups, and reads comments and notifications. It goes slowly, as a person would: 5 to 10 minutes between actions, at most 6 an hour, and nothing from 10 at night to 7 in the morning in your business&apos;s time.
        </p>
        <p className="rounded-[10px] border border-[#c9dcf3] bg-[var(--blue-l)] px-3 py-2 text-[13px] font-semibold text-[var(--blue-ink)]">
          Posts you approve are posted by the helper: it presses Post on Facebook for you. Nothing goes up that someone on your team didn&apos;t approve in CoBunk.
        </p>
        {!h.cloud ? (
          <p className="text-[13.5px]">Pairing a computer needs your company&apos;s CoBunk account. Sign in to it, then come back here.</p>
        ) : null}
      </section>

      {h.cloud && st.halt ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[14px] border border-[#f3c9c4] bg-[#fdf1ef] p-3.5">
          <div className="min-w-0 flex-1 text-[13.5px]">
            <b className="text-[#9b2c1f]">The helper is stopped on every computer.</b> {st.halt.reason} ({when(st.halt.at)}).
            {st.halt.by === "warning" ? " Open Facebook on that computer and check the account before you go on. After Resume, for 24 hours the helper does only what your team asks for or approves." : ""}
          </div>
          {owner
            ? <button className="btn sm pri" disabled={busy === "resume"} onClick={() => run("resume", () => h.office("resume"), "Resumed. The helper keeps its slow pace.")}>Resume</button>
            : <span className="faint text-[12.5px]">An owner can resume it.</span>}
        </div>
      ) : null}

      {h.cloud ? (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="card flex flex-col gap-3" aria-labelledby="hp-computers">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="hp-computers" className="mr-auto">Computers</h3>
              {team && !st.halt && h.paired ? <button className="btn sm ghost" disabled={busy === "stop"} onClick={() => run("stop", () => h.office("stop"), "Stopped. Every computer stops within a minute.")}>Stop the helper</button> : null}
            </div>
            {h.helpers.length ? (
              <ul className="flex flex-col divide-y divide-[#eef2f0]">
                {h.helpers.map((c) => <Computer key={c.id} c={c} now={h.now} halted={!!st.halt} owner={owner} busy={busy === `rm-${c.id}`} onRemove={() => run(`rm-${c.id}`, () => h.office("remove", { helperId: c.id }), `${c.name} removed. Its helper stops at its next check-in.`)} />)}
              </ul>
            ) : <p className="muted text-[13.5px]">No computer is paired yet.</p>}

            {owner ? (
              h.helpers.length >= MAX_HELPERS ? <p className="faint text-[12.5px]">That&apos;s {MAX_HELPERS} computers, the most for one company. Remove one to pair another.</p> : code ? (
                <div className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] bg-[#f7f9f8] p-3.5">
                  <div className="text-[13px]">Pairing code, for one computer, until {new Date(code.expiresAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}:</div>
                  <div className="hp-code" aria-label={`Pairing code ${code.code.split("").join(" ")}`}>{code.code}</div>
                  <p className="faint text-[12.5px]">On the computer you&apos;re pairing: open the CoBunk helper from Chrome&apos;s toolbar, type this code and a name for the computer, and press Pair.</p>
                  {here?.installed && !here.paired ? (
                    <div className="flex flex-wrap items-end gap-2 border-t border-[#e3e9e7] pt-2">
                      <label className="field min-w-[200px] flex-1">Or pair this computer, named
                        <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Front desk laptop" />
                      </label>
                      <button className="btn sm pri" disabled={busy === "here"} onClick={pairHere}>{busy === "here" ? "Pairing…" : "Pair this computer"}</button>
                    </div>
                  ) : null}
                  <button className="btn sm ghost self-start" onClick={() => setCode(null)}>Done</button>
                </div>
              ) : <button className="btn sm pri self-start" disabled={busy === "code"} onClick={makeCode}>{busy === "code" ? "Making a code…" : "Pair a computer"}</button>
            ) : <p className="faint text-[12.5px]">An owner pairs computers.</p>}
            {here?.installed && here.paired ? <p className="faint text-[12.5px]">This Chrome is paired as {here.paired.deviceName || "a computer"}.</p> : null}
          </section>

          <section className="card flex flex-col gap-3" aria-labelledby="hp-today">
            <h3 id="hp-today">Today</h3>
            {night ? <p className="text-[13px] font-semibold">It&apos;s night in your business&apos;s time. Facebook work starts again at 7.</p> : null}
            {resting ? <p className="text-[13px] font-semibold">After the last warning, the helper does only what your team asks for or approves until {when(st.restUntil)}.</p> : null}
            <ul className="flex flex-col gap-1 text-[13px]">
              {(["post", "join", "check", "search", "reply"] as JobKind[]).map((k) => (
                <li key={k} className="flex justify-between gap-2"><span>{JOB_LABEL[k]}</span><span className="faint">{counts[k] ?? 0} of {k === "post" ? "your daily limit" : DAY_LIMITS[k]}</span></li>
              ))}
            </ul>
            {st.nextActionAt && new Date(st.nextActionAt).getTime() > h.now ? <p className="faint text-[12.5px]">Next action from {new Date(st.nextActionAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.</p> : null}
            {team && h.paired ? (
              <div className="flex flex-wrap gap-2 border-t border-[#eef2f0] pt-2">
                {(["notifs", "import"] as JobKind[]).map((k) => (
                  <button key={k} className="btn sm" disabled={!!busy || !!st.halt} onClick={() => run(`run-${k}`, () => h.office("runNow", { kind: k }), "The helper does it at its next check-in, within a minute.")}>Run now: {JOB_LABEL[k].toLowerCase()}</button>
                ))}
              </div>
            ) : null}
            <p className="faint text-[12px]">Times are in {zone.replace("America/", "").replace("_", " ")} time, from the state in <Link className="underline" href="/settings/business">your company profile</Link> when the code was made.</p>
          </section>
        </div>
      ) : null}

      {h.cloud && look.length ? (
        <section className="card flex flex-col gap-2 border-[#f3c9c4]" aria-labelledby="hp-look">
          <h3 id="hp-look">Look on Facebook</h3>
          <p className="muted text-[13px]">The helper pressed these, then lost track before it could see them go up. CoBunk never tries them again, so nothing is posted twice. Check the group, and post it yourself if it isn&apos;t there.</p>
          <ul className="flex flex-col gap-1.5 text-[13.5px]">
            {look.map((j) => <li key={j.id}><b>{JOB_LABEL[j.kind]}</b>{j.payload.url ? <> in <a className="underline" href={String(j.payload.url)} target="_blank" rel="noopener noreferrer">the group</a></> : null}: {j.detail} <span className="faint">({when(j.doneAt ?? j.createdAt)})</span></li>)}
          </ul>
        </section>
      ) : null}

      {h.cloud ? (
        <section className="card flex flex-col gap-2" aria-labelledby="hp-jobs">
          <h3 id="hp-jobs">What the helper did</h3>
          {recent.length ? (
            <ul className="flex flex-col divide-y divide-[#eef2f0]">
              {recent.map((j) => (
                <li key={j.id} className="flex flex-wrap items-center gap-2 py-2 text-[13.5px]">
                  <span className={`chip ${STATUS[j.status].chip}`}>{STATUS[j.status].text}</span>
                  <span className="min-w-0 flex-1"><b>{JOB_LABEL[j.kind]}</b>{j.by === "auto" ? <span className="faint"> (on its own)</span> : null}{j.detail ? <span className="muted"> · {j.detail}</span> : null}</span>
                  <span className="faint text-[12px]">{when(j.doneAt ?? j.createdAt)}</span>
                  {team && (j.status === "queued" || j.status === "leased") ? <button className="btn sm ghost" disabled={busy === `c-${j.id}`} onClick={() => run(`c-${j.id}`, () => h.office("cancel", { jobId: j.id }), "Taken back.")}>Take back</button> : null}
                </li>
              ))}
            </ul>
          ) : <p className="muted text-[13.5px]">Nothing yet.</p>}
        </section>
      ) : null}

      <section className="card flex flex-col gap-2 text-[13.5px]" aria-labelledby="hp-install">
        <h3 id="hp-install">Install the helper</h3>
        <ol className="ml-5 flex list-decimal flex-col gap-1">
          <li><a className="underline" href="/downloads/cobunk-helper.zip" download>Download the CoBunk helper</a> and unzip it.</li>
          <li>Open <code>chrome://extensions</code> and turn on <b>Developer mode</b>.</li>
          <li>Press <b>Load unpacked</b> and pick the <code>cobunk-helper</code> folder.</li>
          <li>Pin it in Chrome&apos;s toolbar, open it, and pair it with a code from this page.</li>
        </ol>
        <p className="muted">Moving from an older helper (before {HELPER_VERSION})? Remove the old one on <code>chrome://extensions</code> first, then load the new one and pair it. From {HELPER_VERSION} on, a paired helper loads newer files from its folder by itself within a minute.</p>
        {here && !here.installed ? <p className="faint">The helper isn&apos;t in this Chrome.</p> : here?.version && !versionAtLeast(here.version, HELPER_VERSION) ? <p className="font-semibold text-[#9b2c1f]">The helper in this Chrome is version {here.version}. Remove it and load the new one.</p> : null}
      </section>
      {toast.node}
    </div>
  );
}

function Computer({ c, now, halted, owner, busy, onRemove }: { c: HelperDoc; now: number; halted: boolean; owner: boolean; busy: boolean; onRemove: () => void }) {
  const online = !!c.lastSeenAt && now - new Date(c.lastSeenAt).getTime() < ONLINE_MS;
  const dot = halted || (online && c.running === false) ? { tone: "red", text: "Stopped" } : online ? { tone: "green", text: "Connected" } : { tone: "amber", text: "Offline" };
  const old = !versionAtLeast(c.version, HELPER_VERSION);
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><b className="text-[14px]">{c.name}</b><Dot {...dot} /></div>
        <div className="muted text-[12.5px]">
          {c.profile ? `Facebook: ${c.profile.name || c.profile.id}` : "Facebook profile not read yet"}
          {c.lastSeenAt ? ` · last check-in ${when(c.lastSeenAt)}` : ""}
          {c.version ? ` · version ${c.version}` : ""}
        </div>
        {old ? <div className="text-[12.5px] font-semibold text-[#9b2c1f]">This computer&apos;s helper is too old. Remove it there and load the new one.</div> : null}
      </div>
      {owner ? <button className="btn sm ghost" disabled={busy} aria-label={`Remove ${c.name}`} onClick={() => { if (window.confirm(`Remove ${c.name}? Its helper stops doing CoBunk work.`)) onRemove(); }}>Remove</button> : null}
    </li>
  );
}
