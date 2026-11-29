"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { useToast } from "@/components/ui";
import { FinderSearches } from "@/components/leads/FinderSearches";
import { CourseLinks } from "@/components/leads/CourseLinks";
import { AddListing } from "@/components/leads/AddPost";
import { ZillowHelper } from "@/components/zillow/ZillowHelper";
import { CraigslistLeads } from "@/components/craigslist/CraigslistLeads";

const FLOW = ["Search the sites", "Add a listing", "One room pays the rent?", "Private owners only", "Message 20 owners a day"];

export default function FindLeadsPage() {
  const { state } = useStore();
  const toast = useToast();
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
        <p className="text-[13.5px] text-[#bcd2cf]">Everything you add lands in one list in <Link className="underline" href="/leads">Leads</Link>, with where it came from. CoBunk never visits these sites by itself, and never calls, texts or messages anyone by itself.</p>
      </section>

      <ZillowHelper />
      <CraigslistLeads />

      <CourseLinks />

      <section className="card flex flex-col gap-3" aria-label="Add a listing">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto">Add a listing</h2>
          <span className="chip">Zillow · Craigslist · Facebook · HotPads · any site</span>
        </div>
        <p className="muted text-[14px]">Found an owner&apos;s listing, or a Facebook post? Paste its link and text. CoBunk reads it, runs the deal check and drafts your first message. It shows in Leads as <b>New finds</b>{newPosts ? <> (you have <Link className="underline" href="/leads">{newPosts}</Link>)</> : null}.</p>
        <AddListing onAdded={(_, m) => toast.show(/already/.test(m) ? m : `${m} It's in Leads under New finds.`)} />
      </section>

      <FinderSearches />
      {toast.node}
    </div>
  );
}
