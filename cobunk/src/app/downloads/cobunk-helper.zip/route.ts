// The CoBunk helper as a zip (Settings › CoBunk helper › Download). Made from the extension folder
// when someone asks for it, so it's always the version in this build. Nothing in it is secret: the
// key that lets a computer work for a company comes later, from pairing.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { HELPER_FILE, makeZip } from "@/lib/zip";

export const dynamic = "force-dynamic";

export async function GET() {
  const dir = path.join(process.cwd(), "extension");
  const names = (await readdir(dir)).filter((n) => HELPER_FILE.test(n)).sort();
  const files = await Promise.all(names.map(async (n) => ({ path: `cobunk-helper/${n}`, bytes: new Uint8Array(await readFile(path.join(dir, n))) })));
  const manifest = JSON.parse(new TextDecoder().decode(files.find((f) => f.path.endsWith("/manifest.json"))?.bytes ?? new Uint8Array())) as { version?: string };
  const zip = makeZip(files);
  return new Response(new Blob([zip as Uint8Array<ArrayBuffer>]), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="cobunk-helper-${manifest.version ?? "latest"}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
