"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { SignDocument } from "@/components/SignDocument";

function SignPage() {
  const { token } = useParams<{ token: string }>();
  const team = useSearchParams().get("view") === "team";
  return <SignDocument token={token} viewer={team ? "team" : "signer"} />;
}

export default function Page() {
  return (
    <Suspense fallback={<p className="card muted text-center text-[14px]" role="status">Opening the document…</p>}>
      <SignPage />
    </Suspense>
  );
}
