// The emulator asks Google Secret Manager for each secret (Resend, Stripe, Twilio, Census) unless
// .secret.local has it, which takes about 20 seconds and fails. A placeholder skips that. The
// emulator never sends email or calls Stripe (see src/index.ts), so the values are never used.
// The ring finder (src/ring-zips.ts) reads the Census placeholder as "no key".
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const KEYS = ["RESEND_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_BILLING_WEBHOOK_SECRET", "TWILIO_CRED_KEY", "CENSUS_API_KEY"];
const file = new URL("../.secret.local", import.meta.url);
const have = existsSync(file) ? readFileSync(file, "utf8") : "";
const missing = KEYS.filter((k) => !new RegExp(`^${k}=`, "m").test(have));
if (missing.length) writeFileSync(file, `${have}${have && !have.endsWith("\n") ? "\n" : ""}${missing.map((k) => `${k}=emulator-only\n`).join("")}`);
