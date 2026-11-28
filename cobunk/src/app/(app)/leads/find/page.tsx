"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/ui";
import { RentalSearch } from "@/components/leads/RentalSearch";
import { FinderSearches } from "@/components/leads/FinderSearches";
import { AddPost } from "@/components/leads/AddPost";

const FLOW = ["Search", "One room pays the rent?", "Show owner", "Add to leads", "Message 20 owners a day"];

export default function FindLeadsPage() {
  const { state } = useStore();
  const toast = useToast();
  const [pasting, setPasting] = useState(false);
  const newPosts = state.posts.filter((p) => p.status === "new" && !p.leadId).length;

  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-col gap-3 !border-0">
        <h2 className="text-white">Find houses to lease, and add them to your leads</h2>
        <ol className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-[#e7efee]">
          {FLOW.map((t, i) => (
            <li key={t} className="flex items-center gap-2"><span className="rounded-full bg-white/[.08] px-3 py-1.5">{t}</span>{i < FLOW.length - 1 ? <span aria-hidden="true" className="text-[#ffd45e]">→</span> : null}</li>
          ))}
        </ol>
        <p className="text-[13.5px] text-[#bcd2cf]">Everything you add lands in one list in <Link className="underline" href="/leads">Leads</Link>, with where it came from. CoBunk never calls, texts or messages anyone by itself.</p>
      </section>

      <RentalSearch onAdded={(_, m) => toast.show(m)} />

      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto">Owners renting on Facebook</h2>
          <span className="chip y">Finder extension arrives with cloud accounts</span>
        </div>
        <p className="muted text-[14px]">Until then, run these searches yourself and paste anything good. CoBunk reads the post, runs the deal check and drafts your first message. New posts show in Leads as <b>New finds</b>{newPosts ? <> (you have <Link className="underline" href="/leads">{newPosts}</Link>)</> : null}.</p>
        {pasting ? (
          <AddPost onAdded={(_, m) => { setPasting(false); toast.show(`${m} It's in Leads under New finds.`); }} />
        ) : (
          <button className="btn self-start" onClick={() => setPasting(true)}><Icon name="plus" size={15} strokeWidth={2.4} /> Paste a Facebook post</button>
        )}
      </section>

      <FinderSearches />
      {toast.node}
    </div>
  );
}
