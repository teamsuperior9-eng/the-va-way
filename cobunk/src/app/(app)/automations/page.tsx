"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AutomationsHub, MOVED, sectionFor } from "@/components/automations/Hub";

function WithSection() {
  const s = useSearchParams().get("s");
  const router = useRouter();
  const moved = s ? MOVED[s] : undefined;
  // Templates moved to the Message center and lead sources to House leads: old links go there.
  useEffect(() => {
    if (moved) router.replace(moved);
  }, [moved, router]);
  if (moved) return null;
  const start = sectionFor(s);
  return <AutomationsHub key={start ?? "default"} start={start} />;
}

export default function AutomationsPage() {
  return <Suspense fallback={null}><WithSection /></Suspense>;
}
