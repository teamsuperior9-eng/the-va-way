import { ImageResponse } from "next/og";
import { BRAND } from "@/content/site";

// The logo mark (doorway, doorknob and sunlit step), the same drawing as app/icon.svg. Inlined (not read from disk) so the image is built once,
// as a static file.
const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1d4634"/><g transform="translate(12.5 7.3) scale(1.3)" fill="none"><path d="M2 35.6V17C2 9.3 7.8 2 15 2s13 7.3 13 15v18.6" stroke="#f5efe4" stroke-width="3.6"/><path d="M9.5 35.6V21c0-4 2.4-7 5.5-7s5.5 3 5.5 7v14.6" stroke="#d9623f" stroke-width="3.6"/><circle cx="16.4" cy="28" r="1.5" fill="#f2b33d"/><rect x=".2" y="35.6" width="29.6" height="2.4" fill="#f2b33d"/></g></svg>`;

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
