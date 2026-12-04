"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { SignDocument } from "@/components/SignDocument";
import { PacketSign } from "@/components/documents/PacketSign";
import { packetTokens } from "@/lib/doc-flow";
import { useLinkToken } from "@/lib/native-app";

function SignPage() {
  const token = useLinkToken();
  const params = useSearchParams();
  const team = params.get("view") === "team";
  // A packet: this document's link names the signer's others (?packet=t2.t3), signed in order.
  const packet = packetTokens(token, params.get("packet"));
  // The signer's signed copy, once everyone has signed (?copy=key).
  const copy = params.get("copy") ?? undefined;
  if (packet.length > 1) return <PacketSign tokens={packet} viewer={team ? "team" : "signer"} />;
  return <SignDocument token={token} viewer={team ? "team" : "signer"} copy={copy} />;
}

export default function Page() {
  return (
    <Suspense fallback={<p className="card muted text-center text-[14px]" role="status">Opening the document…</p>}>
      <SignPage />
    </Suspense>
  );
}
