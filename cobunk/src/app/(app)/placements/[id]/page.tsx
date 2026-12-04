"use client";

// Older links (tasks, alerts, the calendar) point at a placement. Its work is on the person's member record now.

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useStore } from "@/lib/store";
import { Empty } from "@/components/ui";

export default function PlacementRedirect() {
  const { id } = useParams<{ id: string }>();
  const { state } = useStore();
  const router = useRouter();
  const personId = state.placements.find((p) => p.id === id)?.personId;
  useEffect(() => {
    if (personId) router.replace(`/members/${personId}`);
  }, [personId, router]);
  if (personId) return null;
  return <Empty title="We couldn't find that placement">It may have been removed. <Link className="underline" href="/members">Open Members</Link></Empty>;
}
