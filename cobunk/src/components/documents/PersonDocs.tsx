"use client";

// A person's documents on their record: everything sent to them to sign (on its own or in a
// packet), each with its small track: Sent → Opened → Signed by them → Signed by you → Copies sent.

import Link from "next/link";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { docTrack, docsFor } from "@/lib/doc-flow";
import type { Person } from "@/lib/types";
import { DocList } from "./DocStatus";
import { PaperArt } from "./DocArt";

export function PersonDocs({ p }: { p: Person }) {
  const { state } = useStore();
  const docs = docsFor(state, { personId: p.id });
  const on = dayString(new Date());
  const open = docs.filter((d) => docTrack(d, on).waiting.length).length;
  const first = p.name.split(" ")[0];
  return (
    <section className="card flex flex-col gap-3" aria-label={`${first}'s documents`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Documents</h3>
        {open ? <span className="chip y">{open} waiting</span> : null}
        <Link className="btn sm" href="/documents">Send one</Link>
      </div>
      {docs.length ? <DocList docs={docs} /> : (
        <div className="dc-empty"><PaperArt size={34} /><p className="muted text-[13.5px]">Nothing sent to {first} to sign yet.</p></div>
      )}
    </section>
  );
}
