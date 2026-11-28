"use client";

import { useEffect, useRef, useState } from "react";
import { BRAND } from "@/content/site";

// The contact form lives in CoBunk (our CRM) and is embedded here in an iframe, so every message lands
// straight in CoBunk. NEXT_PUBLIC_CONTACT_FORM_URL is the form's address from CoBunk → Settings →
// Website contact form. The form posts its height to us ("cobunk-form-height") so the frame never scrolls.
// Without the setting, people still get text, call and email.

const FORM_URL = process.env.NEXT_PUBLIC_CONTACT_FORM_URL ?? "";

// Fortwell's colours, passed to the form so it looks like part of this site.
const THEME = { accent: "#1d4634", ink: "#17251d", bg: "#fffaf1", radius: "14" };

function formSrc(): string | null {
  if (!FORM_URL) return null;
  try {
    const u = new URL(FORM_URL);
    for (const [k, v] of Object.entries(THEME)) u.searchParams.set(k, v);
    return u.toString();
  } catch {
    return null;
  }
}

export default function ContactForm() {
  const src = formSrc();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(640);

  useEffect(() => {
    if (!src) return;
    const origin = new URL(src).origin;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const d = e.data as { type?: string; height?: number } | null;
      if (d?.type === "cobunk-form-height" && typeof d.height === "number" && d.height > 200 && d.height < 4000) setHeight(Math.ceil(d.height));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [src]);

  if (!src) {
    return (
      <div className="rounded-[24px] bg-card p-8 ring-1 ring-line">
        <p className="text-xl font-bold tracking-[-0.03em]">Reach us directly</p>
        <p className="mt-2 text-ink/70">{BRAND.replyPromise}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={BRAND.smsHref} className="rounded-full bg-forest px-6 py-3.5 font-semibold text-paper hover:bg-forest-2">
            Text us
          </a>
          <a href={BRAND.phoneHref} className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-line hover:bg-paper-2">
            Call {BRAND.phone}
          </a>
          <a href={`mailto:${BRAND.email}`} className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-line hover:bg-paper-2">
            Email us
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[24px] bg-card shadow-[0_30px_60px_-36px_rgba(23,37,29,.45)] ring-1 ring-line">
      <iframe
        ref={frame}
        src={src}
        title={`Send ${BRAND.name} a message`}
        loading="lazy"
        className="block w-full border-0 transition-[height] duration-300"
        style={{ height }}
      />
    </div>
  );
}
