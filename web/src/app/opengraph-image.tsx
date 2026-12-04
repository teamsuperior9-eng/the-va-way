import { ImageResponse } from "next/og";
import { BRAND } from "@/content/site";

// The doorway mark, the same drawing as app/icon.svg. Inlined (not read from disk) so the image is built once,
// as a static file.
const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1d4634"/><g transform="translate(2 5)"><path d="M10 50V20a10 10 0 0 1 20 0v30z" fill="#f2b33d"/><path d="M19 50h11l29 5.5H34z" fill="#f2b33d" opacity=".85"/><path d="M20.5 50v-6h3v-6h3v-6h3v18z" fill="#17251d"/><path d="M10 50V20.5c0-4 2.4-6.8 6-7.3l4 2.2V54z" fill="#d9623f"/><path d="M5 50V20a15 15 0 0 1 30 0v30h-5V20a10 10 0 0 0-20 0v30z" fill="#f5efe4"/></g></svg>`;

// The picture shown when a page is shared (Open Graph and Twitter). Made once at build time, in the site's colours.

export const alt = `${BRAND.name}: furnished rooms in ${BRAND.area}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  const src = `data:image/svg+xml;base64,${Buffer.from(MARK).toString("base64")}`;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "#1d4634",
          color: "#f5efe4",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- rendered by ImageResponse, not the browser */}
          <img src={src} width={96} height={96} alt="" />
          <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: -1 }}>{BRAND.name}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 112, fontWeight: 700, letterSpacing: -5, lineHeight: 1 }}>
            <span>A place to</span>
            <span style={{ color: "#f2b33d", marginLeft: 28 }}>land.</span>
          </div>
          <div style={{ marginTop: 28, fontSize: 32, color: "rgba(245,239,228,.8)" }}>
            {`Furnished rooms in ${BRAND.area} · weekly rent, bills included`}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
