"use client";

import { MotionConfig, motion } from "motion/react";
import type { ReactNode } from "react";

// Interface animations. Animation tool: Motion only. Nothing here is also animated by GSAP or R3F.
// MotionConfig reducedMotion="user" turns movement off for visitors who ask for less motion.

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Fades and rises into place the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -80px 0px" }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** A card that reveals on scroll and lifts on hover or keyboard focus. */
export function LiftCard({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.article
      className={className}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      whileHover={{ y: -6, boxShadow: "0 24px 48px -28px rgba(19,35,58,.55)" }}
      whileFocus={{ y: -6 }}
      transition={{ type: "spring", stiffness: 260, damping: 24, delay }}
    >
      {children}
    </motion.article>
  );
}
