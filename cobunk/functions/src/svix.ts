// Checks that a webhook really came from Resend. Resend signs its webhooks with Svix:
//   https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests
//   https://docs.svix.com/receiving/verifying-payloads/how-manual
// The signed text is "{svix-id}.{svix-timestamp}.{raw body}", signed with HMAC-SHA256 using the
// base64 part of the signing secret (after "whsec_"). svix-signature is a space-separated list of
// "v1,{base64}"; any one matching is enough. The timestamp must be within the tolerance, so an
// old request can't be replayed. node:crypto only: no Svix or Resend SDK to load.

import { createHmac, timingSafeEqual } from "node:crypto";

export const SVIX_TOLERANCE_SECONDS = 5 * 60;

export type SvixHeaders = { id?: string | null; timestamp?: string | null; signature?: string | null };

export function svixSignature(secret: string, id: string, timestamp: string, body: string | Buffer): string {
  const key = Buffer.from(secret.trim().replace(/^whsec_/, ""), "base64");
  return createHmac("sha256", key).update(`${id}.${timestamp}.`).update(typeof body === "string" ? Buffer.from(body, "utf8") : body).digest("base64");
}

export function verifySvix(body: string | Buffer | undefined, h: SvixHeaders, secret: string, nowSeconds: number, tolerance = SVIX_TOLERANCE_SECONDS): boolean {
  const { id, timestamp, signature } = h;
  if (!body || !secret || !id || !timestamp || !signature) return false;
  if (id.length > 200 || signature.length > 2000 || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > tolerance) return false;
  const want = Buffer.from(svixSignature(secret, id, timestamp, body), "base64");
  return signature.split(" ").some((part) => {
    const [version, sig] = part.split(",", 2);
    if (version !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === want.length && timingSafeEqual(got, want);
  });
}
