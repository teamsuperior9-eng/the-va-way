// The emulator asks Google Secret Manager for RESEND_API_KEY unless .secret.local has one, which
// takes about 20 seconds and fails. A placeholder skips that. The emulator never sends email
// anyway (see src/index.ts), so the value is never used.
import { existsSync, writeFileSync } from "node:fs";

const file = new URL("../.secret.local", import.meta.url);
if (!existsSync(file)) writeFileSync(file, "RESEND_API_KEY=emulator-only\n");
