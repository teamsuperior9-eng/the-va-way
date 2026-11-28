"use client";

import { useEffect, useRef, useState } from "react";
import type { HeroClip } from "@/content/site";

// The hero's video, the same way vividspacesolutions.com does it: muted, looping, plays inline on phones.
// - The file is attached only after the page has loaded, so it never slows the first paint. On phones and
//   tablets it waits for the visitor's first scroll or tap; until then the still shows.
// - Visitors who ask for less motion, or for data saving, keep the still.
// - It pauses while it's off screen.
// Layout: the clip fills the whole hero behind the headline on every screen size.
// Animation tools: plain <video>; the still's drift is CSS only (.hero-drift).

const SMALL = "(max-width: 1023.98px)";
const LARGE = "(min-width: 1024px)";
const INTERACTIONS = [
  "scroll",
  "touchstart",
  "pointerdown",
  "keydown",
] as const;

/** True once the video for `query`'s screen size may load: right after page load on big screens,
 *  after the first interaction on small ones. Never, when `query` doesn't match or motion/data is limited. */
function useDeferredStart(query: string | null) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!query || !window.matchMedia(query).matches) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const saveData =
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData === true;
    if (reduce || saveData) return;
    const small = window.matchMedia(SMALL).matches;
    let done = false;
    const start = () => {
      if (done) return;
      done = true;
      INTERACTIONS.forEach((ev) => window.removeEventListener(ev, start));
      setReady(true);
    };
    const afterLoad = () => {
      if (!small) return start();
      INTERACTIONS.forEach((ev) =>
        window.addEventListener(ev, start, { passive: true, once: true }),
      );
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (document.readyState === "complete") timer = setTimeout(afterLoad, 0);
    else window.addEventListener("load", afterLoad, { once: true });
    return () => {
      done = true;
      clearTimeout(timer);
      window.removeEventListener("load", afterLoad);
      INTERACTIONS.forEach((ev) => window.removeEventListener(ev, start));
    };
  }, [query]);
  return ready;
}

/** Loads and plays the video once `ready`, and pauses it while it's off screen. */
function usePlayWhenVisible(ready: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v || !ready) return;
    v.muted = true;
    v.load();
    v.play().catch(() => {});
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => {});
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, [ready]);
  return video;
}

/** The full-bleed background: the photo, with the video playing over it. The photo is the fallback: it shows
 *  until the video plays, and stays if the video can't load (error, Data Saver, reduced motion). */
export default function HeroVideo({ clip }: { clip: HeroClip | null }) {
  // which screen sizes play a video: phones (small clip), big screens (large clip)
  const query = !clip
    ? null
    : clip.small && clip.large
      ? "all"
      : clip.small
        ? SMALL
        : clip.large
          ? LARGE
          : null;
  const ready = useDeferredStart(query);
  const video = usePlayWhenVisible(ready);
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);

  if (!clip) {
    // No clip chosen yet: a warm, softly lit backdrop in the brand colors.
    return (
      <div
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_30%,rgba(242,179,61,.45),transparent_55%),radial-gradient(ellipse_at_15%_90%,rgba(194,85,59,.35),transparent_50%),linear-gradient(160deg,#2b5d46,#17251d)]"
        aria-hidden="true"
      />
    );
  }

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setPaused(false);
    } else {
      v.pause();
      setPaused(true);
    }
  };
  const playing = ready && !failed;
  // once it may load (client only), pick the one file for this screen size
  const src = ready
    ? window.matchMedia(SMALL).matches
      ? clip.small
      : clip.large
    : undefined;
  // on phones the photo is framed on the open door (right of center), which is where the clip starts
  const frame = "object-cover object-[72%_50%] lg:object-center";
  return (
    <>
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain full-bleed background photo */}
        <img
          src={clip.poster}
          alt=""
          fetchPriority="high"
          className={`absolute inset-0 h-full w-full ${frame} ${clip.large ? "" : "hero-drift"}`}
        />
        {query && !failed && (
          <video
            ref={video}
            className={`absolute inset-0 h-full w-full [filter:saturate(1.08)_contrast(1.04)] ${frame} ${clip.large ? "" : "lg:hidden"} ${clip.small ? "" : "max-lg:hidden"}`}
            autoPlay
            muted
            loop
            playsInline
            preload="none"
            poster={clip.poster}
            src={src}
            onError={() => setFailed(true)}
          />
        )}
        {/* fine film grain: makes the picture feel shot, not rendered */}
        <div className="grain absolute inset-0" />
      </div>
      {playing && (
        <button
          type="button"
          onClick={toggle}
          aria-label={
            paused ? "Play the background video" : "Pause the background video"
          }
          className="absolute bottom-5 right-[var(--pad)] z-20 grid h-11 w-11 place-items-center rounded-full bg-paper/10 text-paper ring-1 ring-paper/30 backdrop-blur-md transition hover:bg-paper/20"
        >
          {paused ? (
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M3 1.5v11l9-5.5z" fill="currentColor" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path
                d="M3 1.5h2.8v11H3zM8.2 1.5H11v11H8.2z"
                fill="currentColor"
              />
            </svg>
          )}
        </button>
      )}
    </>
  );
}
