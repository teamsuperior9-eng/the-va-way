"use client";

import { useState } from "react";
import { LANDLORD_ANSWERS } from "@/lib/landlord-answers";

/** The questions owners ask on a first call, with an answer to each, beside every lead. */
export function LandlordAnswers() {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = LANDLORD_ANSWERS.filter((x) => words.every((w) => `${x.q} ${x.a}`.toLowerCase().includes(w)));
  return (
    <details className="rounded-[14px] border border-[var(--line)] bg-white p-3 text-[13.5px]">
      <summary className="cursor-pointer font-semibold">Landlord answers ({LANDLORD_ANSWERS.length})</summary>
      <div className="mt-2 flex flex-col gap-2">
        <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="What did they ask? (insurance, repairs, HOA…)" aria-label="Find an answer" />
        {shown.length ? shown.map((x) => (
          <details key={x.q} className="rounded-[10px] bg-[#f4f8f6] px-3 py-2">
            <summary className="cursor-pointer font-semibold">{x.q}</summary>
            <p className="mt-1 leading-relaxed">{x.a}</p>
          </details>
        )) : <p className="faint">No answer matches. Write down what they asked in the notes.</p>}
      </div>
    </details>
  );
}
