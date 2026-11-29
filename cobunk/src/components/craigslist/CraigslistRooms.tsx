"use client";

import { useCallback, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { fileUrl } from "@/lib/files";
import { photoForHelper } from "@/lib/fb-helper";
import { housePhotos } from "@/lib/fb-posting";
import { useZillowHelper, type ZillowResult } from "@/lib/zillow-bridge";
import { craigslistPostJob, craigslistRooms, helperNewer, recordCraigslistPost, type ClPostJob, type ClRoom } from "@/lib/craigslist-helper";
import { dayString } from "../../../functions/src/rent";

const NEEDS = "1.2.0";
const jobId = () => `cj-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const POST_URL = "https://post.craigslist.org/";

/**
 * Open beds › Post on Facebook › Craigslist. The Open Door, Chapter 5.5 step 5: post each open room in Craigslist's
 * housing › rooms & shares. The CoBunk helper opens the form and fills it from the real room (title, rent, text,
 * photos). You add your contact details, check the map, and press publish yourself.
 */
export function CraigslistRooms() {
  const { state, act, mode } = useStore();
  const [rows, setRows] = useState<Record<string, { text: string; err?: boolean; busy?: boolean }>>({});
  const pending = useRef(new Map<string, ClRoom>());
  const onResult = useCallback((r: ZillowResult) => {
    const room = pending.current.get(r.jobId);
    if (!room) return;
    const err = ["refused", "failed", "blocked"].includes(r.outcome);
    const done = err || r.stage === "watch";
    if (done) pending.current.delete(r.jobId);
    if (r.outcome === "posted") act((s, at) => recordCraigslistPost(s, { houseId: room.houseId, title: room.draft.title, url: r.url }, at));
    const text = r.outcome === "ready" ? "Filled in on Craigslist. Add your contact details, check it, and press continue. On the last page, you press publish."
      : r.outcome === "posted" ? "Published on Craigslist. A note is on the house."
      : r.outcome === "pending" ? "Craigslist sent you an email to finish posting. Open it and follow the link."
      : r.outcome === "closed" ? "The helper window was closed. If you published it, you're done."
      : r.detail || r.outcome;
    setRows((x) => ({ ...x, [room.houseId]: { text, err, busy: !done } }));
  }, [act]);
  const { helper, job, resume } = useZillowHelper(onResult, "cj-", "craigslist");

  const today = dayString(new Date());
  const rooms = craigslistRooms(state, today);
  const installed = helper.ready;
  const current = installed && !!helper.craigslist && helperNewer(helper.version, NEEDS);
  const halted = helper.craigslist?.halted ?? null;
  const busy = !!helper.craigslist?.busy || Object.values(rows).some((r) => r.busy);
  const usable = current && !halted;

  const fill = async (room: ClRoom) => {
    const id = jobId();
    const base = craigslistPostJob(state, room, id);
    if (!base || !usable || busy) return;
    pending.current.set(id, room);
    setRows((x) => ({ ...x, [room.houseId]: { text: "Opening Craigslist's posting form in the helper's window…", busy: true } }));
    let images: ClPostJob["images"] = [];
    try {
      images = await Promise.all(housePhotos(state, room.houseId).slice(0, 12).map(async (f) => photoForHelper(await fileUrl(mode === "cloud" ? "cloud" : "local", f.path!), f.name)));
    } catch {
      images = [];
    }
    job({ ...base, images } satisfies ClPostJob);
  };
  const copy = (room: ClRoom) => {
    navigator.clipboard?.writeText(`${room.draft.title}\n\n${room.draft.text}`).catch(() => undefined);
    window.open(POST_URL, "_blank", "noopener,noreferrer");
    setRows((x) => ({ ...x, [room.houseId]: { text: "Copied. Pick housing offered › rooms & shares, paste it, add the photos, then press publish." } }));
  };

  return (
    <section className="card zh" aria-label="Post on Craigslist">
      <div className="zh-head">
        <h2>Craigslist: post your open rooms</h2>
        <span className={!installed ? "chip" : !current ? "chip y" : halted ? "chip r" : "chip g"} role="status">
          {!installed ? "Helper not installed" : !current ? "Helper needs a reload" : halted ? "Helper stopped" : "Helper ready"}
        </span>
      </div>
      <p className="muted zh-p">
        The book&apos;s Chapter 5.5, step 5. The helper opens Craigslist&apos;s housing offered › rooms &amp; shares form and fills it in from the real room: title, rent, the post and its photos. You add your contact details, check the map and press publish yourself. Up to 3 posts a day, 30 minutes apart.
      </p>
      {current && halted ? (
        <div className="zh-box zh-stop" role="alert">
          <span>Stopped: {halted}. Check Craigslist in your browser. When it looks normal again, press Resume.</span>
          <button type="button" className="btn sm" onClick={resume}>Resume</button>
        </div>
      ) : installed && !current ? (
        <div className="zh-box"><b>The helper needs a reload for Craigslist.</b> Open <code>chrome://extensions</code>, press Reload on CoBunk helper, then reload this page.</div>
      ) : null}

      {rooms.length ? (
        <ul className="zh-list">
          {rooms.map((r) => {
            const row = rows[r.houseId];
            return (
              <li key={r.houseId} className="zh-room">
                <span className="zh-addr">
                  <b>{r.draft.title}</b>
                  <span className="faint">{r.label}{r.draft.price ? ` · $${r.draft.price.toLocaleString("en-US")}/mo` : ""} · {r.photos ? `${Math.min(r.photos, 12)} photos` : "no photos yet"}{r.site ? ` · ${r.site}.craigslist.org` : ""}</span>
                  {r.problem ? <span className="zh-warn">{r.problem}{r.flags.length ? ` (${r.flags.join(", ")})` : ""}</span> : null}
                  {row ? <span className={row.err ? "zh-err" : "faint"} role="status">{row.text}</span> : null}
                </span>
                {usable && !r.problem
                  ? <button type="button" className="btn sm pri" disabled={busy} onClick={() => void fill(r)}>{row?.busy ? "Filling in…" : "Fill in on Craigslist"}</button>
                  : <button type="button" className="btn sm" disabled={!!r.problem && r.flags.length > 0} onClick={() => copy(r)}>Copy and open</button>}
              </li>
            );
          })}
        </ul>
      ) : <p className="faint zh-small">No open rooms today. When a bed opens, it shows here.</p>}
    </section>
  );
}
