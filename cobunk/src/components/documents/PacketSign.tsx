"use client";

// A packet on the signing page: one link that takes the signer through several documents in order
// (doc-flow.ts packetLink). A row of steps across the top shows each document and whether it's
// signed; the first one not signed yet is open below. Once it's signed, "Next" opens the next one.

import { useEffect, useState } from "react";
import { watchSignRequest } from "@/lib/signing-store";
import type { SignRequest } from "@/lib/signing";
import { SignDocument } from "@/components/SignDocument";
import { PacketArt, SealArt } from "./DocArt";

const state = (r: SignRequest | null | undefined) => (!r ? "next" : r.signedAt ? "done" : r.declinedAt ? "stop" : "next");

export function PacketSign({ tokens, viewer }: { tokens: string[]; viewer: "signer" | "team" }) {
  const [reqs, setReqs] = useState<Record<string, SignRequest | null>>({});
  const [open, setOpen] = useState<string | null>(null);
  const key = tokens.join(",");
  useEffect(() => {
    const offs = key.split(",").map((t) => watchSignRequest(t, (r) => setReqs((c) => ({ ...c, [t]: r })), () => setReqs((c) => ({ ...c, [t]: null }))));
    return () => offs.forEach((o) => o());
  }, [key]);

  const loaded = tokens.every((t) => t in reqs);
  const firstOpen = tokens.find((t) => reqs[t] && !reqs[t]!.signedAt && !reqs[t]!.declinedAt);
  // The one they start on stays open once it's signed, so they see it went through, then press Next.
  if (open === null && loaded && firstOpen) setOpen(firstOpen);
  const current = open ?? firstOpen ?? tokens[tokens.length - 1];
  const i = tokens.indexOf(current);
  const signed = tokens.filter((t) => reqs[t]?.signedAt).length;
  const all = loaded && signed === tokens.length;
  const title = (t: string) => reqs[t]?.title ?? "Document";
  const nextUp = tokens.slice(i + 1).find((t) => reqs[t] && !reqs[t]!.signedAt && !reqs[t]!.declinedAt);
  const org = Object.values(reqs).find(Boolean)?.orgName ?? "";

  const nextCard = nextUp ? (
    <div className="sg-nextdoc">
      <p className="text-[14px]"><b>{signed} of {tokens.length} signed.</b> Next: {title(nextUp)}.</p>
      <button className="btn pri sg-big" onClick={() => { setOpen(nextUp); window.scrollTo({ top: 0 }); }}>Next document</button>
    </div>
  ) : all ? <p className="text-[14px] font-semibold">That&apos;s all {tokens.length}. Nothing more to sign.</p> : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="card sg-packet" aria-label="Documents in this packet">
        <div className="flex items-center gap-3">
          {all ? <SealArt size={44} /> : <PacketArt size={44} />}
          <div className="min-w-0 flex-1">
            <span className="muted text-[12px] font-semibold uppercase tracking-[0.08em]">{org}</span>
            <p className="text-[15px] font-bold">{all ? `All ${tokens.length} documents signed` : `${tokens.length} documents to sign, one after the other`}</p>
          </div>
          <span className="chip g">{signed} of {tokens.length}</span>
        </div>
        <ol className="sg-steps">
          {tokens.map((t, n) => (
            <li key={t} className={`${state(reqs[t])} ${t === current ? "here" : ""}`}>
              <button type="button" onClick={() => setOpen(t)} aria-current={t === current ? "step" : undefined}>
                <span className="sg-sn">{reqs[t]?.signedAt ? "✓" : reqs[t]?.declinedAt ? "✕" : n + 1}</span>
                <span className="min-w-0 truncate">{reqs[t] === null ? "Not available" : title(t)}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
      {reqs[current] === undefined ? <p className="card muted text-center text-[14px]" role="status">Opening the documents…</p> : <SignDocument key={current} token={current} viewer={viewer} next={nextCard} />}
    </div>
  );
}
