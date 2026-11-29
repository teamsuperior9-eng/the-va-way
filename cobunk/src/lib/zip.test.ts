// The CoBunk helper download: a plain zip any unzip tool reads, with every file of the helper's folder.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HELPER_FILE, HELPER_ZIP, crc32, helperZip, makeZip } from "./zip";

/** Reads a stored zip back: names and contents, checked against each entry's CRC. */
function unzip(z: Uint8Array) {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const end = z.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out: { name: string; text: string }[] = [];
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(at, true)).toBe(0x02014b50);
    const crc = v.getUint32(at + 16, true);
    const size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(z.slice(at + 46, at + 46 + nameLen));
    const data = z.slice(local + 30 + v.getUint16(local + 26, true), local + 30 + v.getUint16(local + 26, true) + size);
    expect(crc32(data)).toBe(crc);
    out.push({ name, text: new TextDecoder().decode(data) });
    at += 46 + nameLen;
  }
  return out;
}

describe("the zip", () => {
  it("has the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("hello"))).toBe(0x3610a686);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("reads back file by file", () => {
    const enc = new TextEncoder();
    const z = makeZip([{ path: "cobunk-helper/manifest.json", bytes: enc.encode('{"version":"2.0.0"}') }, { path: "cobunk-helper/core.js", bytes: enc.encode("// ✓ unicode") }]);
    expect(unzip(z)).toEqual([{ name: "cobunk-helper/manifest.json", text: '{"version":"2.0.0"}' }, { name: "cobunk-helper/core.js", text: "// ✓ unicode" }]);
  });

  it("takes every file the helper's manifest needs", () => {
    const names = readdirSync(path.join(__dirname, "../../extension")).filter((n) => HELPER_FILE.test(n));
    for (const need of ["manifest.json", "background.js", "core.js", "actions.js", "arules.js", "postmenu.js", "popup.html", "popup.js", "bridge.js", "fill.js", "rules.js"]) expect(names).toContain(need);
  });

  it("the download in public/ matches the helper's folder (run `npm run pack:helper` after changing it)", () => {
    const dir = path.join(__dirname, "../../extension");
    const files = readdirSync(dir).map((name) => ({ name, bytes: new Uint8Array(readFileSync(path.join(dir, name))) }));
    const shipped = new Uint8Array(readFileSync(path.join(__dirname, "../..", HELPER_ZIP)));
    expect(unzip(shipped)).toEqual(unzip(helperZip(files)));
  });
});
