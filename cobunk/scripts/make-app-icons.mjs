// Draws the phone apps' icons and splash screens from CoBunk's mark (src/app/icon.svg: a roof and
// four lit windows on the dark ink square) and writes them into the Android and iOS projects.
// Pure Node (no image tools to install): the mark is a few rounded rectangles and a roof line, so
// it is drawn here directly, smoothed with 4x4 samples per pixel. Run after `npx cap add`:
//
//   node scripts/make-app-icons.mjs             the member app (android/, ios/): the mark on ink
//   node scripts/make-app-icons.mjs --partner   the partner app (partner-app/): the mark on deep green,
//                                               so the two apps are easy to tell apart on a phone
//
// Replacing the artwork later: change MARK below (same 40x40 grid as icon.svg) and run it again.
// Colors are CoBunk's (src/app/globals.css): ink #0B2229, gold #FFD45E, green #1FB47F.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INK = [0x0b, 0x22, 0x29];
const WHITE = [0xff, 0xff, 0xff];
const GOLD = [0xff, 0xd4, 0x5e];
const GREEN = [0x1f, 0xb4, 0x7f];
const DEEP_GREEN = [0x0f, 0x6b, 0x4f];

const PARTNER = process.argv.includes("--partner");
/** The square behind the mark: ink for the member app, deep green for the partner app. */
const BG = PARTNER ? DEEP_GREEN : INK;
/** Where this app's files go. */
const DIR = PARTNER ? "partner-app/" : "";
const ASSETS = PARTNER ? "assets/partner" : "assets";

// The mark on icon.svg's 40x40 grid.
const MARK = {
  roof: { points: [[5, 18], [20, 6], [35, 18]], width: 3.4, color: WHITE },
  windows: [
    { x: 10, y: 18, w: 9, h: 8, r: 1.6, color: GOLD },
    { x: 21, y: 18, w: 9, h: 8, r: 1.6, color: GOLD },
    { x: 10, y: 28, w: 9, h: 8, r: 1.6, color: GOLD },
    { x: 21, y: 28, w: 9, h: 8, r: 1.6, color: PARTNER ? WHITE : GREEN },
  ],
};

// ---------- drawing ----------

function inRoundRect(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}
function distToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * One image. `mark`: where the mark's 40x40 grid sits, as [left, top, size] in pixels.
 * `bg`: null (transparent), "square" (full bleed), "rounded" (icon.svg's square, rx 10/40) or "circle".
 */
function draw(size, { bg, bgColor = BG, mark }) {
  const px = Buffer.alloc(size * size * 4);
  const [mx, my, ms] = mark;
  const k = ms / 40;
  const S = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const fx = x + (sx + 0.5) / S, fy = y + (sy + 0.5) / S;
          let c = null;
          if (bg === "square") c = bgColor;
          else if (bg === "rounded" && inRoundRect(fx, fy, 0, 0, size, size, size * 0.25)) c = bgColor;
          else if (bg === "circle" && (fx - size / 2) ** 2 + (fy - size / 2) ** 2 <= (size / 2) ** 2) c = bgColor;
          // Mark coordinates.
          const gx = (fx - mx) / k, gy = (fy - my) / k;
          const pts = MARK.roof.points;
          if (Math.min(distToSegment(gx, gy, pts[0], pts[1]), distToSegment(gx, gy, pts[1], pts[2])) <= MARK.roof.width / 2) c = MARK.roof.color;
          for (const w of MARK.windows) if (inRoundRect(gx, gy, w.x, w.y, w.w, w.h, w.r)) c = w.color;
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 1; }
        }
      }
      const i = (y * size + x) * 4;
      if (a) { px[i] = Math.round(r / a); px[i + 1] = Math.round(g / a); px[i + 2] = Math.round(b / a); }
      px[i + 3] = Math.round((a / (S * S)) * 255);
    }
  }
  return px;
}

// ---------- PNG ----------

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba, opaque = false) {
  const ch = opaque ? 3 : 4;
  const raw = Buffer.alloc((w * ch + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * ch + 1)] = 0;
    for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) raw[y * (w * ch + 1) + 1 + x * ch + c] = rgba[(y * w + x) * 4 + c];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
/** An image with transparency (Android). */
const rgbaPng = (size, opts) => png(size, size, draw(size, opts));
/** The same without its alpha channel: iOS refuses app icons with transparency. */
const opaquePng = (size, opts) => png(size, size, draw(size, opts), true);

function save(rel, data) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  console.log(`  ${rel} (${Math.round(data.length / 1024)} KB)`);
}

// The mark inside a square of `size`, as icon.svg places it (translate 4,3.2 scale .8 of 40).
const iconMark = (size) => [size * 0.1, size * 0.08, size * 0.8];
// Android's adaptive foreground: only the middle 66 of 108 dp is always shown.
const adaptiveMark = (size) => [size * 0.22, size * 0.2, size * 0.56];
// The splash: the mark small in the middle of the ink.
const splashMark = (w) => [w / 2 - w * 0.11, w / 2 - w * 0.12, w * 0.22];

// ---------- the files ----------

console.log("[app icons] source artwork");
save(`${ASSETS}/icon-only.png`, opaquePng(1024, { bg: "square", mark: iconMark(1024) }));
save(`${ASSETS}/icon-foreground.png`, rgbaPng(1024, { bg: null, mark: adaptiveMark(1024) }));
save(`${ASSETS}/splash.png`, opaquePng(2732, { bg: "square", mark: splashMark(2732) }));

if (fs.existsSync(path.join(root, `${DIR}android`, "app", "src", "main", "res"))) {
  console.log("[app icons] Android");
  const res = `${DIR}android/app/src/main/res`;
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, f] of Object.entries(dens)) {
    const s = Math.round(48 * f), fg = Math.round(108 * f);
    save(`${res}/mipmap-${d}/ic_launcher.png`, rgbaPng(s, { bg: "rounded", mark: iconMark(s) }));
    save(`${res}/mipmap-${d}/ic_launcher_round.png`, rgbaPng(s, { bg: "circle", mark: [s * 0.16, s * 0.14, s * 0.68] }));
    save(`${res}/mipmap-${d}/ic_launcher_foreground.png`, rgbaPng(fg, { bg: null, mark: adaptiveMark(fg) }));
  }
  // Older Android's splash picture (Android 12+ shows the icon on windowSplashScreenBackground).
  const splashes = { "drawable": 480, "drawable-port-mdpi": 480, "drawable-port-hdpi": 800, "drawable-port-xhdpi": 1280, "drawable-port-xxhdpi": 1600, "drawable-port-xxxhdpi": 1920 };
  for (const [dir, s] of Object.entries(splashes)) {
    if (dir === "drawable" || fs.existsSync(path.join(root, res, dir))) save(`${res}/${dir}/splash.png`, opaquePng(s, { bg: "square", mark: splashMark(s) }));
  }
  for (const dir of fs.readdirSync(path.join(root, res)).filter((d) => /^drawable-land-/.test(d))) {
    fs.rmSync(path.join(root, res, dir, "splash.png"), { force: true });
  }
}

if (fs.existsSync(path.join(root, `${DIR}ios`, "App", "App", "Assets.xcassets"))) {
  console.log("[app icons] iOS");
  const xc = `${DIR}ios/App/App/Assets.xcassets`;
  save(`${xc}/AppIcon.appiconset/AppIcon-512@2x.png`, opaquePng(1024, { bg: "square", mark: iconMark(1024) }));
  const splash = opaquePng(2732, { bg: "square", mark: splashMark(2732) });
  for (const n of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) save(`${xc}/Splash.imageset/${n}`, splash);
}
