"use client";

// Whether the company's email and Twilio are connected, for the "can't go out by itself" warnings
// (lib/provider-gaps.ts). Sample companies send nothing for real, so they never warn.

import { useStore } from "@/lib/store";
import { useResend } from "@/lib/resend-store";
import { useTwilio } from "@/lib/contact";
import type { Connected } from "@/lib/provider-gaps";

export function useConnected(): Connected {
  const { mode } = useStore();
  const resend = useResend();
  const twilio = useTwilio();
  if (mode === "local") return {};
  return {
    email: resend.status === undefined ? undefined : !!resend.status?.connected,
    text: twilio.status === undefined ? undefined : !!twilio.status?.connected,
  };
}
