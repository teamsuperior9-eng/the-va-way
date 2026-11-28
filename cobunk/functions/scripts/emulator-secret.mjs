// The emulator asks Google Secret Manager for each secret (Resend, RentCast, Stripe) unless
// .secret.local has it, which takes about 20 seconds and fails. A placeholder skips that. The
// emulator never sends email or calls RentCast or Stripe (see src/index.ts), so the values are never used.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const KEYS = ["RESEND_API_KEY", "RENTCAST_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_BILLING_WEBHOOK_SECRET", "ANTHROPIC_API_KEY", "TWILIO_CRED_KEY"];
const file = new URL("../.secret.local", import.meta.url);
const have = existsSync(file) ? readFileSync(file, "utf8") : "";
const missing = KEYS.filter((k) => !new RegExp(`^${k}=`, "m").test(have));
if (missing.length) writeFileSync(file, `${have}${have && !have.endsWith("\n") ? "\n" : ""}${missing.map((k) => `${k}=emulator-only\n`).join("")}`);
