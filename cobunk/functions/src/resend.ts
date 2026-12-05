// Sends one email through Resend's HTTP API. Swap this file to use a different email service.

import type { Email } from "./compose";
import { textToHtml } from "./email-html";

export async function deliver(apiKey: string, e: Email, idempotencyKey: string): Promise<string> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      // If the function retries, Resend sends the email only once.
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ from: e.from, to: [e.to], reply_to: e.replyTo || undefined, subject: e.subject, text: e.text, html: textToHtml(e.text) }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = (await res.json()) as { id?: string };
  return body.id ?? "";
}
