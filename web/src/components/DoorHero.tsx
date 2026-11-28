"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRef, useState } from "react";
import type { TourPhoto } from "@/content/site";
import { use3D } from "@/lib/use-3d";
import type { DoorInput } from "@/components/three/DoorScene";

gsap.registerPlugin(ScrollTrigger, useGSAP);

// The hero's door tile: an arched front door that opens onto a real room. Animation tool: GSAP + ScrollTrigger only
// (the 3D door runs its own frame loop). On larger screens, scrolling past swings the door open;
// hovering cracks it open, clicking opens it. Nothing is pinned or covered.
// Phones, reduced motion and no-WebGL see the room photo with the door already open.

const DoorScene = dynamic(() => import("@/components/three/DoorScene"), {
  ssr: false,
  loading: () => null,
});

function RoomBehind({ photo }: { photo?: TourPhoto }) {
  if (photo?.src) {
    return (
      <Image
        src={photo.src}
        alt={`${photo.house}: ${photo.space}. ${photo.caption}.`}
        fill
        priority
        sizes="(max-width: 768px) 90vw, 460px"
        className="object-cover object-[64%_50%]"
      />
    );
  }
  // Until the real photo is added: warm light through a window, and a label saying what goes here.
  return (
    <div className="absolute inset-0 bg-[linear-gradient(180deg,#f7e6c4_0%,#f1d7a6_55%,#d9b57c_100%)]">
      <div
        className="absolute inset-0 bg-[linear-gradient(115deg,transparent_30%,rgba(255,248,226,.75)_42%,transparent_52%,rgba(255,248,226,.5)_60%,transparent_68%)]"
        aria-hidden="true"
      />
      <div className="absolute inset-x-0 bottom-[16%] text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink/50">
          Room photo goes here
        </p>
        <p className="mt-1 text-sm text-ink/60">
          {photo ? `${photo.house} · ${photo.space}` : "A furnished bedroom"}
        </p>
      </div>
    </div>
  );
}

export default function DoorHero({ photo }: { photo?: TourPhoto }) {
  const root = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const input = useRef<DoorInput>({ hover: false, open: false });
  const [open, setOpen] = useState(false);
  const three = use3D();

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(
        "(prefers-reduced-motion: no-preference) and (min-width: 768px)",
        () => {
          ScrollTrigger.create({
            trigger: root.current,
            // opens as it scrolls up into view, fully open by the middle of the screen
            start: "top 85%",
            end: "center 50%",
            scrub: 0.7,
            onUpdate: (self) => {
              progress.current = self.progress;
            },
          });
          gsap.to(".dh-hint", {
            autoAlpha: 0,
            scrollTrigger: {
              trigger: root.current,
              start: "top 85%",
              end: "top 60%",
              scrub: true,
            },
          });
        },
      );
      return () => mm.revert();
    },
    { scope: root },
  );

  const toggle = () => {
    const next = !open;
    setOpen(next);
    input.current.open = next;
  };

  return (
    <div ref={root} className="relative mx-auto w-full max-w-[400px]">
      {/* the door frame in the wall */}
      <div className="arch bg-card p-2.5 shadow-[0_40px_80px_-40px_rgba(23,37,29,.55)]">
        <div
          className="arch relative aspect-[4/5] overflow-hidden"
          onPointerEnter={() => (input.current.hover = true)}
          onPointerLeave={() => (input.current.hover = false)}
        >
          <RoomBehind photo={photo} />
          {three && (
            <>
              <div className="absolute inset-0 cursor-pointer" onClick={toggle}>
                <DoorScene progress={progress} input={input} />
              </div>
              <button
                type="button"
                onClick={toggle}
                aria-pressed={open}
                className="dh-hint absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-paper/90 px-4 py-2 text-xs font-semibold text-ink shadow-md backdrop-blur transition hover:bg-sun"
              >
                {open ? "Close the door" : "Open the door"}
              </button>
            </>
          )}
        </div>
      </div>
      {/* light spilling out onto the step */}
      <div
        className="mx-auto h-8 w-[70%] bg-[radial-gradient(ellipse_at_top,rgba(242,179,61,.55),transparent_70%)]"
        aria-hidden="true"
      />
    </div>
  );
}
