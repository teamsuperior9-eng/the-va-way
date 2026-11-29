"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import type { AutoScope } from "@/lib/auto-scope";
import { AutomationsHub, SECTIONS, type SectionKey } from "./Hub";

function WithSection({ scope }: { scope: AutoScope }) {
  const s = useSearchParams().get("s");
  const start = SECTIONS.some((x) => x.key === s) ? (s as SectionKey) : undefined;
  return <AutomationsHub key={start ?? "default"} start={start} scope={scope} />;
}

/** Automations & AI inside one stage: Find houses, Find members or Applicants. */
export function StageAutomations({ scope }: { scope: AutoScope }) {
  return <Suspense fallback={null}><WithSection scope={scope} /></Suspense>;
}
