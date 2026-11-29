"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { EmailInbox } from "@/components/EmailInbox";

export default function EmailPage() {
  return (
    <Suspense fallback={null}>
      <Mailbox />
    </Suspense>
  );
}

function Mailbox() {
  const params = useSearchParams();
  return (
    <div className="flex flex-col gap-3">
      <p className="muted max-w-[75ch] text-[14px]">Email to your company&apos;s address. Mail from a contact also shows on their conversation, and the AI answers routine questions from people already working with you.</p>
      <EmailInbox compose={params.get("compose") ?? undefined} />
    </div>
  );
}
