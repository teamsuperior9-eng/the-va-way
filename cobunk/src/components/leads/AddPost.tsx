"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { postCheck, readPost } from "@/lib/grow";
import { addPastedPost } from "@/lib/ops-grow";
import { TextField, money } from "@/components/ui";

/** Paste a Facebook post: CoBunk reads it, checks the deal and drafts your first message. */
export function AddPost({ onAdded }: { onAdded: (id: string, m: string) => void }) {
  const { state, act } = useStore();
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [author, setAuthor] = useState("");
  const [where, setWhere] = useState("Marketplace");
  const [area, setArea] = useState("");
  const [title, setTitle] = useState("");
  const r = readPost(text);
  const ck = postCheck(state, r);
  const okUrl = !url || /^https:\/\/(www\.|m\.)?facebook\.com\//.test(url);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-3">
        <label className="field">Paste the post text<textarea className="input min-h-[130px] py-2" value={text} onChange={(e) => setText(e.target.value)} placeholder="4 bed 2 bath house, no agents, owner managed. $1,850…" /></label>
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Link to the post" value={url} onChange={setUrl} placeholder="https://facebook.com/…" hint={okUrl ? undefined : "Use the facebook.com link to the post"} />
          <TextField label="Who posted it" value={author} onChange={setAuthor} />
          <TextField label="Group or Marketplace" value={where} onChange={setWhere} />
          <TextField label="Area" value={area} onChange={setArea} placeholder="Riverside" />
          <TextField label="Title (optional)" value={title} onChange={setTitle} />
        </div>
        <button className="btn pri self-start" disabled={!text.trim() || !okUrl} onClick={() => {
          let id = "";
          let dup = false;
          act((s, now) => { const x = addPastedPost(s, { text, url: url.trim(), author, where, area, title }, now); id = x.postId; dup = x.duplicate; return x.state; });
          onAdded(id, dup ? "You already have this post. Opened it." : r.who === "not_house" ? "Added and skipped: it's a single room." : "Added with a first message ready.");
        }}>Add post</button>
      </div>
      <aside className="flex flex-col gap-2 rounded-[16px] bg-[#f6f8f7] p-4 text-[14px]">
        <h4 className="font-bold">What CoBunk read</h4>
        <div>Bedrooms: <b>{r.bedrooms ?? "—"}</b> · Baths: <b>{r.bathrooms ?? "—"}</b></div>
        <div>Rent: <b>{r.rent ? money(r.rent) : "—"}</b></div>
        <div>Contact: <b>{[r.phone, r.email].filter(Boolean).join(" · ") || "—"}</b></div>
        <div>Posted by: <b>{r.who === "owner" ? "Owner" : r.who === "agent" ? "Agent or office" : "Single room, not a house"}</b></div>
        {text.trim() ? <div><span className={`chip ${ck.tone}`}>{ck.label}</span> <span className="muted text-[13px]">{ck.why}</span></div> : null}
        <p className="faint mt-auto text-[12.5px]">Read as you type. Fix anything it got wrong after you add it.</p>
      </aside>
    </div>
  );
}
