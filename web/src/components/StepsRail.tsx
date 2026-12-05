"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";
import { STEPS } from "@/content/site";

gsap.registerPlugin(ScrollTrigger, useGSAP);

// "How it works" as a horizontal rail. Animation tool: GSAP + ScrollTrigger only.
// On larger screens the section pins and vertical scroll slides the four steps sideways,
// with a brass progress line underneath. Phones and reduced motion get a plain vertical list.

export default function StepsRail() {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        "(prefers-reduced-motion: no-preference) and (min-width: 768px)",
        () => {
          const distance = () =>
            track.current
              ? track.current.scrollWidth - window.innerWidth + 40
              : 0;
          const tl = gsap.timeline({
            defaults: { ease: "none" },
            scrollTrigger: {
              trigger: root.current,
              start: "top top+=72",
              end: () => `+=${distance()}`,
              pin: true,
              scrub: 0.6,
              invalidateOnRefresh: true,
            },
          });
          tl.to(track.current, { x: () => -distance(), duration: 1 }, 0)
            .fromTo(
              ".sr-bar",
              { scaleX: 0 },
              { scaleX: 1, duration: 1, transformOrigin: "0 50%" },
              0,
            )
            .fromTo(
              ".sr-num",
              { yPercent: 40, opacity: 0.2 },
              { yPercent: 0, opacity: 1, stagger: 0.2, duration: 0.3 },
              0,
            );
        },
      );
      // Next's router can reset the scroll after a cold /#how load; once hydration and the pin spacers have
      // settled, put the deep link back on the rail.
      if (window.location.hash === "#how") {
        const jump = () => document.getElementById("how")?.scrollIntoView({ block: "start" });
        // Images above the rail settle after the first jump and would leave it half a screen low.
        const timers = [window.setTimeout(jump, 900), window.setTimeout(jump, 3000)];
        const onLoad = () => window.setTimeout(jump, 300);
        window.addEventListener("load", onLoad, { once: true });
        return () => {
          timers.forEach((t) => window.clearTimeout(t));
          window.removeEventListener("load", onLoad);
          mm.revert();
        };
      }
      return () => mm.revert();
    },
    { scope: root },
  );

  // The anchor sits on this stable wrapper, not the pinned section: its pin spacer moves, and a cold
  // load of /#how would otherwise land at the top of the page.
  return (
    <div ref={root} id="how" className="mt-24 scroll-mt-28">
      <section
        className="relative overflow-hidden bg-ink text-paper"
      >
        <div className="flex flex-col justify-center py-20 md:min-h-[calc(100svh-72px)] md:py-10">
          <div className="wrap">
            <p className="eyebrow !bg-paper/10 text-paper">How it works</p>
            <h2 className="mt-4 max-w-3xl text-[clamp(2.6rem,5.5vw,4.6rem)] font-bold leading-[0.95] tracking-[-0.05em]">
              From &ldquo;hi&rdquo; to{" "}
              <span className="text-sun">your keys</span>, in about a week.
            </h2>
          </div>
          <ol
            ref={track}
            className="mt-12 flex flex-col gap-5 px-5 md:w-max md:flex-row md:gap-6 md:pl-[var(--gutter)] md:pr-10"
          >
            {STEPS.map((s, i) => (
              <li
                key={s.t}
                className="relative flex flex-col justify-between overflow-hidden rounded-[28px] bg-forest p-7 ring-1 ring-paper/10 md:h-[52vh] md:min-h-[340px] md:w-[min(560px,70vw)] md:p-10"
              >
                <span
                  className="sr-num block text-[5rem] font-bold leading-none tracking-[-0.06em] text-sun md:text-[8rem]"
                  aria-hidden="true"
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.16em] text-paper/60">
                    {s.when}
                  </p>
                  <h3 className="mt-2 text-3xl font-bold md:text-4xl">{s.t}</h3>
                  <p className="mt-2 max-w-md text-lg text-paper/75">{s.d}</p>
                </div>
                {i === STEPS.length - 1 && (
                  <svg
                    className="absolute right-6 top-6 h-16 w-16 text-brass md:h-24 md:w-24"
                    viewBox="0 0 32 32"
                    aria-hidden="true"
                  >
                    <path
                      d="M5 29V15a11 11 0 0 1 22 0v14z"
                      fill="currentColor"
                    />
                    <path d="M11 29V17.5a5 5 0 0 1 10 0V29z" fill="#1d4634" />
                  </svg>
                )}
              </li>
            ))}
          </ol>
          <div className="wrap mt-10 hidden md:block" aria-hidden="true">
            <div className="h-[3px] rounded-full bg-paper/15">
              <div className="sr-bar h-full rounded-full bg-brass" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
