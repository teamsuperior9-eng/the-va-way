// Makes the CoBunk helper download (public/downloads/cobunk-helper.zip) from the extension folder.
// Run it after changing anything in extension/:   npm run pack:helper
// It's a plain file in public/ because the hosted site's server bundle doesn't carry the extension folder.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HELPER_ZIP, helperZip } from "../src/lib/zip.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "extension");
const files = readdirSync(dir).map((name) => ({ name, bytes: new Uint8Array(readFileSync(path.join(dir, name))) }));
const zip = helperZip(files);
const out = path.join(root, HELPER_ZIP);
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, zip);
const version = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8")).version;
console.log(`CoBunk helper ${version}: ${HELPER_ZIP} (${zip.length} bytes)`);
