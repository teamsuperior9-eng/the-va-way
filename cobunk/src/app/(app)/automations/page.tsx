"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AutomationsHub } from "@/components/automations/Hub";
import type { SectionKey } from "@/components/automations/Hub";
import { SECTIONS } from "@/components/automations/Hub";

function WithSection() {
  const s = useSearchParams().get("s");
  const start = SECTIONS.some((x) => x.key === s) ? (s as SectionKey) : undefined;
  return <AutomationsHub key={start ?? "default"} start={start} />;
}

export default function AutomationsPage() {
  return <Suspense fallback={null}><WithSection /></Suspense>;
}
