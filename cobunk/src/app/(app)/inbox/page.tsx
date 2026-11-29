"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { EmailInbox } from "@/components/EmailInbox";
import { MessageCenter } from "@/components/messages/MessageCenter";

export default function InboxPage() {
  return (
    <Suspense fallback={null}>
      <Conversations />
    </Suspense>
  );
}

function Conversations() {
  const params = useSearchParams();
  // Older links opened the mailbox with ?view=email; it has its own tab now.
  if (params.get("view") === "email") return <EmailInbox compose={params.get("compose") ?? undefined} />;
  return <MessageCenter />;
}
