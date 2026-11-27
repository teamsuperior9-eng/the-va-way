"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { POST_STATUS, postCheck, readPost } from "@/lib/grow";
import { addPastedPost, addSearch, markPostMessaged, removeSearch, savePost, updatePost, updateSearch } from "@/lib/ops-grow";
import type { FbPost, FinderSearch } from "@/lib/types";
import { Empty, TextField, fmtDate, money, useToast } from "@/components/ui";

const FLOW = ["Search Marketplace & groups", "Read the listing", "Owner or agent?", "Deal check", "Find a phone or email", "You send the first message"];
const SAFETY = [
  ["You send every message", "The finder drafts it. You read it and press send yourself. It never messages, comments, posts or friends anyone by itself."],
  ["You press Join", "It suggests local housing and landlord groups and reads each group's rules. You decide whether to join."],
  ["Slow and in its own window", "A few searches an hour, never at night, on a profile you choose. Stop if Facebook shows any warning."],
  ["Owners only, no cold texts", "Room-only posts are skipped. Phone numbers are for calling from House hunt; nobody gets an automatic text."],
];
type Tab = "owners" | "searches" | "add" | "safety";
type Filter = "new" | "messaged" | "saved" | "skipped" | "all";

export default function FacebookPage() {
  const { state } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("owners");
  const [filter, setFilter] = useState<Filter>("new");
  const [sel, setSel] = useState<string | null>(null);
  const posts = [...state.posts].sort((a, b) => b.foundOn.localeCompare(a.foundOn));
  const list = filter === "all" ? posts : posts.filter((p) => p.status === filter);
  const current = posts.find((p) => p.id === (sel ?? list[0]?.id));
  const count = (f: Filter) => (f === "all" ? posts.length : posts.filter((p) => p.status === f).length);
  const tabs: [Tab, string][] = [["owners", `New owners · ${count("new")}`], ["searches", "Searches"], ["add", "Add a post"], ["safety", "Safety"]];

  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-col gap-3 !border-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip y">Extension arrives with cloud accounts</span>
          <span className="text-[13px] text-[#bcd2cf]">Until then: run the searches yourself, paste what you find, and CoBunk does the rest.</span>
        </div>
        <h2 className="text-white">Owners renting on Facebook, added to your lists</h2>
        <ol className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-[#e7efee]">
          {FLOW.map((t, i) => (
            <li key={t} className="flex items-center gap-2"><span className="rounded-full bg-white/[.08] px-3 py-1.5">{t}</span>{i < FLOW.length - 1 ? <span aria-hidden="true" className="text-[#ffd45e]">→</span> : null}</li>
          ))}
        </ol>
      </section>

      <div className="flex flex-wrap gap-1.5" role="tablist">
        {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={`btn sm ${tab === k ? "pri" : ""}`} onClick={() => setTab(k)}>{label}</button>)}
      </div>

      {tab === "owners" ? (
        <div className="grid items-start gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
          <section className="card flex flex-col gap-2 !p-3" aria-label="Posts found">
            <div className="flex flex-wrap gap-1">
              {(["new", "messaged", "saved", "skipped", "all"] as Filter[]).map((f) => (
                <button key={f} className={`chip cursor-pointer ${filter === f ? "g" : ""}`} aria-pressed={filter === f} onClick={() => { setFilter(f); setSel(null); }}>{f === "all" ? "All" : POST_STATUS[f].text} {count(f)}</button>
              ))}
            </div>
            {list.map((p) => {
              const ck = postCheck(state, p);
              return (
                <button key={p.id} onClick={() => setSel(p.id)} aria-current={current?.id === p.id} className={`flex flex-col gap-1 rounded-[14px] p-3 text-left ${current?.id === p.id ? "bg-[#eef8f3]" : "hover:bg-[#f4f8f6]"} ${p.status === "skipped" ? "opacity-60" : ""}`}>
                  <span className="flex items-baseline gap-2"><b className="truncate text-[14.5px]">{p.title}</b><span className="ml-auto flex-none text-[13px] font-bold">{p.rent ? money(p.rent) : ""}</span></span>
                  <span className="muted truncate text-[12.5px]">{p.area ?? "—"} · {p.where} · found {fmtDate(p.foundOn)}</span>
                  <span className="flex flex-wrap gap-1.5">
                    <span className={`chip ${p.who === "owner" ? "g" : p.who === "agent" ? "b" : ""}`}>{p.who === "owner" ? "Owner" : p.who === "agent" ? "Agent" : "Not a house"}</span>
                    {p.who !== "not_house" ? <span className={`chip ${ck.tone}`}>{ck.label}{ck.profit && ck.profit > 0 ? ` · ${money(ck.profit)}/mo` : ""}</span> : null}
                    <span className={`chip ${POST_STATUS[p.status].tone}`}>{POST_STATUS[p.status].text}</span>
                  </span>
                </button>
              );
            })}
            {!list.length ? <p className="faint p-4 text-center text-[13px]">Nothing here.</p> : null}
          </section>
          {current ? <PostView key={current.id} p={current} onDone={toast.show} /> : <Empty title="No posts yet">Paste one in Add a post.</Empty>}
        </div>
      ) : null}
      {tab === "searches" ? <Searches /> : null}
      {tab === "add" ? <AddPost onAdded={(id, m) => { setTab("owners"); setFilter("all"); setSel(id); toast.show(m); }} /> : null}
      {tab === "safety" ? (
        <section className="card flex flex-col gap-3">
          <h3>Account safety</h3>
          <ul className="grid gap-3 md:grid-cols-2">
            {SAFETY.map(([t, d]) => <li key={t} className="rounded-[14px] border border-[var(--line)] p-4"><b>{t}</b><p className="muted mt-1 text-[13.5px]">{d}</p></li>)}
          </ul>
          <p className="faint text-[12.5px]">Facebook&apos;s terms limit automated tools. Run the finder on a profile you&apos;re willing to risk, keep the pace slow, and stop if Facebook shows any warning.</p>
          <p className="text-[14px]">Filling rooms instead? The room listing and the ad wording check are in <Link className="underline" href="/launch/listing">Photos &amp; listing</Link>.</p>
        </section>
      ) : null}
      {toast.node}
    </div>
  );
}

function PostView({ p, onDone }: { p: FbPost; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const ck = postCheck(state, p);
  const [draft, setDraft] = useState(p.draft ?? "");
  const [saving, setSaving] = useState(false);
  const [address, setAddress] = useState("");
  const [owner, setOwner] = useState(p.author);
  const [phone, setPhone] = useState(p.phone ?? "");
  const [email, setEmail] = useState(p.email ?? "");
  const lead = state.leads.find((l) => l.id === p.leadId);
  const house = state.houses.find((h) => h.id === lead?.houseId);
  return (
    <section className="card flex min-w-0 flex-col gap-4" aria-label={p.title}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="mr-auto">
          <h3>{p.title}</h3>
          <p className="muted text-[13.5px]">{[p.bedrooms ? `${p.bedrooms} bd` : "", p.bathrooms ? `${p.bathrooms} ba` : "", p.area, p.where].filter(Boolean).join(" · ")} · by {p.author} · found {fmtDate(p.foundOn)}</p>
        </div>
        <span className="h text-[22px]">{p.rent ? `${money(p.rent)}/mo` : "Rent?"}</span>
      </div>
      <blockquote className="rounded-[14px] bg-[#f6f8f7] p-3 text-[14px] italic">&ldquo;{p.text}&rdquo;</blockquote>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-[14px] border border-[var(--line)] p-3"><span className={`chip ${ck.tone}`}>{ck.label}{ck.profit && ck.profit > 0 ? ` · about ${money(ck.profit)}/mo` : ""}</span><p className="muted mt-1.5 text-[13px]">{ck.why}</p></div>
        <div className="rounded-[14px] border border-[var(--line)] p-3"><b className="text-[13.5px]">Contact</b><p className="muted mt-1 text-[13px]">{p.phone || p.email ? `${[p.phone, p.email].filter(Boolean).join(" · ")} from the post.` : "Facebook message only. Ask for a phone number in your first message."}</p></div>
      </div>

      {p.who !== "not_house" ? (
        <>
          <label className="field">First message (a template: read it and make it yours)
            <textarea className="input min-h-[110px] py-2" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== p.draft) act((s) => updatePost(s, p.id, { draft })); }} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={!draft.trim()} onClick={() => { navigator.clipboard?.writeText(draft); onDone("Copied. Paste it into Facebook Messenger and send it yourself."); }}>Copy for Facebook</button>
            {p.url ? <a className="btn" href={p.url} target="_blank" rel="noreferrer">Open the post</a> : <span className="faint self-center text-[12.5px]">{p.sample ? "Sample post: no link." : "No link saved."}</span>}
            {p.status !== "messaged" ? <button className="btn pri" onClick={() => { act((s, now) => markPostMessaged(s, p.id, now)); onDone("Marked as messaged."); }}>I sent it</button> : <span className="chip y self-center">Messaged</span>}
          </div>
        </>
      ) : <p className="muted text-[14px]">This post rents a single room, not a whole house, so it was skipped.</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
        {lead ? (
          <span className="text-[14px]">In <Link className="underline" href="/leads">House hunt</Link>{house ? <> as <b>{house.address}</b></> : null}. Seeing this post again won&apos;t make a copy.</span>
        ) : p.who !== "not_house" ? (
          <button className="btn sm pri" onClick={() => setSaving(!saving)}>Save to House hunt</button>
        ) : null}
        <span className="mr-auto" />
        {p.status === "skipped" ? <button className="btn sm ghost" onClick={() => act((s) => updatePost(s, p.id, { status: p.leadId ? "saved" : "new" }))}>Restore</button> : !lead ? <button className="btn sm ghost" onClick={() => { act((s) => updatePost(s, p.id, { status: "skipped" })); onDone("Skipped."); }}>Not a fit</button> : null}
      </div>
      {saving && !lead ? (
        <div className="grid gap-3 rounded-[14px] border border-[var(--acc)] p-3 md:grid-cols-2">
          <TextField label="Address or street" value={address} onChange={setAddress} placeholder="Ask them if the post doesn't say" required />
          <TextField label="Owner name" value={owner} onChange={setOwner} />
          <TextField label="Phone" value={phone} onChange={setPhone} />
          <TextField label="Email" value={email} onChange={setEmail} />
          <button className="btn pri self-end" disabled={!address.trim()} onClick={() => { act((s, now) => savePost(s, p.id, { address: address.trim(), ownerName: owner.trim(), phone: phone.trim(), email: email.trim() }, now)); setSaving(false); onDone("Saved to House hunt as a Facebook lead."); }}>Save lead</button>
        </div>
      ) : null}
    </section>
  );
}

function Searches() {
  const { state, act } = useStore();
  const [words, setWords] = useState("");
  const [where, setWhere] = useState<FinderSearch["where"]>("marketplace");
  const [area, setArea] = useState("");
  return (
    <section className="card flex flex-col gap-3">
      <h3>Searches the finder runs</h3>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Search</th><th>Where on Facebook</th><th>Area</th><th>On</th><th /></tr></thead>
          <tbody>
            {state.settings.finder.map((f) => (
              <tr key={f.id}>
                <td className="font-semibold">&ldquo;{f.words}&rdquo;</td>
                <td>{f.where === "marketplace" ? "Marketplace · Rentals" : "Posts in local groups"}</td>
                <td>{f.area}</td>
                <td><input type="checkbox" className="h-[18px] w-[18px] accent-[var(--acc)]" checked={f.on} onChange={(e) => act((s) => updateSearch(s, f.id, { on: e.target.checked }))} aria-label={`Run "${f.words}"`} /></td>
                <td className="text-right"><button className="btn sm ghost" onClick={() => act((s) => removeSearch(s, f.id))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 border-t border-[var(--line)] pt-3 md:grid-cols-[minmax(0,1fr)_220px_200px_auto]">
        <TextField label="Search words" value={words} onChange={setWords} placeholder="house for rent by owner" />
        <label className="field">Where<select className="input" value={where} onChange={(e) => setWhere(e.target.value as FinderSearch["where"])}><option value="marketplace">Marketplace · Rentals</option><option value="groups">Posts in local groups</option></select></label>
        <TextField label="Area" value={area} onChange={setArea} placeholder="Westgate" />
        <button className="btn self-end" disabled={!words.trim()} onClick={() => { act((s) => addSearch(s, { words: words.trim(), where, area: area.trim() || "All areas" })); setWords(""); setArea(""); }}>Add search</button>
      </div>
      <p className="faint text-[12.5px]">The finder runs these slowly in its own browser window once the extension arrives with cloud accounts. Until then, run them yourself on Facebook and paste anything good in Add a post.</p>
    </section>
  );
}

function AddPost({ onAdded }: { onAdded: (id: string, m: string) => void }) {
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
    <section className="card grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-3">
        <h3>Add a post you found</h3>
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
    </section>
  );
}
