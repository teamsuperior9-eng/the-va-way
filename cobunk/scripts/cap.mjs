// Runs the Capacitor command line for one of CoBunk's two phone apps (docs/MEMBER_APP.md).
//
//   node scripts/cap.mjs member sync          the member app      (android/, ios/)
//   node scripts/cap.mjs partner sync         the partner app     (partner-app/android, partner-app/ios)
//   node scripts/cap.mjs partner open android
//
// capacitor.config.ts reads COBUNK_APP to know which app; this sets it the same way on Windows, macOS
// and Linux (and on Codemagic).

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [kind, ...args] = process.argv.slice(2);
if (kind !== "member" && kind !== "partner") {
  console.error("Usage: node scripts/cap.mjs member|partner <cap command> [...]");
  process.exit(1);
}
const cli = path.join(root, "node_modules", "@capacitor", "cli", "bin", "capacitor");
const r = spawnSync(process.execPath, [cli, ...args], { cwd: root, stdio: "inherit", env: { ...process.env, COBUNK_APP: kind } });
process.exit(r.status ?? 1);
