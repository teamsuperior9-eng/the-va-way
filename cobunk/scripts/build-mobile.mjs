// Builds the screens of the CoBunk member app for iPhone and Android (Capacitor) into mobile/out/.
// See docs/MEMBER_APP.md.
//
// The website is one Next.js app served by Firebase Hosting (with a server for some pages). The phone
// app can't run a server, so it gets a static copy of only what members use:
//   /my/...                  every member screen in src/app/(member) (found here, so new screens come along)
//   /pay, /sign              the pay and signing link pages (the token comes as ?token=, src/lib/native-app.ts)
//   /, /signin, /start, /today, /partner
//                            the app's front door (src/components/native/AppGate.tsx)
// This script writes small files into mobile/app/ that point at the real pages in src/ (nothing is
// copied, so the app always has the same screens as the website), then runs `next build` there with
// `output: "export"` (mobile/next.config.ts). Data comes from the same Firebase project as the website.
//
//   npm run build:mobile         build mobile/out with the live project's settings (.env.production)
//   npm run mobile:sync          build, then copy into android/ and ios/ (npx cap sync)
//
// COBUNK_MOBILE_ENV=.env.local uses another settings file (for example the emulators, on a phone that
// can reach this computer). Never ship a build made with emulator or test settings.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src", "app");
const app = path.join(root, "mobile", "app");

// ---------- settings ----------

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
const envFile = path.join(root, process.env.COBUNK_MOBILE_ENV || ".env.production");
const env = { ...readEnv(envFile), ...process.env, NEXT_PUBLIC_NATIVE_APP: "1", NEXT_TELEMETRY_DISABLED: "1" };
if (!env.NEXT_PUBLIC_FIREBASE_API_KEY && env.NEXT_PUBLIC_FIREBASE_EMULATOR !== "1") {
  console.error(`[build:mobile] No Firebase settings in ${path.relative(root, envFile)}. The app would open on a "not connected" screen.`);
  process.exit(1);
}

// ---------- the app's routes ----------

const rel = (from, to) => {
  const r = path.relative(path.dirname(from), to).split(path.sep).join("/").replace(/\.tsx?$/, "");
  return r.startsWith(".") ? r : `./${r}`;
};
const exportsOf = (file) => {
  const text = fs.readFileSync(file, "utf8");
  return ["metadata", "viewport"].filter((n) => new RegExp(`export\\s+(const|async function|function)\\s+${n}\\b`).test(text));
};
const written = [];
function write(target, body) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `// Written by scripts/build-mobile.mjs for the member app. Don't edit: it is made again on every build.\n${body}`);
  written.push(path.relative(app, target));
}
/** A route file in the app that is the real one in src/app. */
function point(target, real) {
  const names = exportsOf(real);
  const from = rel(target, real);
  write(target, `export { default${names.map((n) => `, ${n}`).join("")} } from "${from}";\n`);
}

fs.rmSync(app, { recursive: true, force: true });

// The root layout: the website's, plus the app's shell (back button, links, notifications, notch).
const layout = path.join(app, "layout.tsx");
write(layout, `import type { Viewport } from "next";
import RootLayout from "${rel(layout, path.join(src, "layout.tsx"))}";
import { NativeAppShell } from "${rel(layout, path.join(root, "src", "components", "native", "NativeAppShell.tsx"))}";

export { metadata } from "${rel(layout, path.join(src, "layout.tsx"))}";
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f4f6f3" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <RootLayout><NativeAppShell />{children}</RootLayout>;
}
`);

// The front door, wherever the shared code sends someone who isn't on a member screen.
for (const r of ["", "signin", "start", "today", "partner"]) {
  const target = path.join(app, "(gate)", r, "page.tsx");
  write(target, `import { AppGate } from "${rel(target, path.join(root, "src", "components", "native", "AppGate.tsx"))}";\n\nexport default function Page() {\n  return <AppGate />;\n}\n`);
}

// Every member screen and layout, as they are.
function walk(dir, visit) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, visit);
    else visit(p);
  }
}
const ROUTE_FILE = /^(page|layout|loading|error|not-found|template)\.tsx$/;
walk(path.join(src, "(member)"), (file) => {
  if (!ROUTE_FILE.test(path.basename(file))) return;
  const sub = path.relative(src, file);
  if (/\[/.test(sub)) {
    console.warn(`[build:mobile] Skipped ${sub}: a screen with a changing address needs its own handling in the app.`);
    return;
  }
  point(path.join(app, sub), file);
});

// Pay and signing links: one fixed address each, the token in ?token=.
point(path.join(app, "(sign)", "layout.tsx"), path.join(src, "(sign)", "layout.tsx"));
point(path.join(app, "(sign)", "pay", "layout.tsx"), path.join(src, "(sign)", "pay", "layout.tsx"));
point(path.join(app, "(sign)", "pay", "page.tsx"), path.join(src, "(sign)", "pay", "[token]", "page.tsx"));
point(path.join(app, "(sign)", "sign", "page.tsx"), path.join(src, "(sign)", "sign", "[token]", "page.tsx"));

console.log(`[build:mobile] ${written.length} route files in mobile/app (member screens: ${written.filter((w) => w.includes("my")).length}).`);

// ---------- build ----------

const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
const r = spawnSync(process.execPath, [next, "build", "mobile"], { cwd: root, env, stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
const out = path.join(root, "mobile", "out");
if (!fs.existsSync(path.join(out, "index.html")) || !fs.existsSync(path.join(out, "my.html"))) {
  console.error("[build:mobile] The build finished but mobile/out has no index.html or my.html.");
  process.exit(1);
}
console.log(`[build:mobile] mobile/out is ready for Capacitor (Firebase project ${env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "emulator"}). Next: npx cap sync`);
