import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

let registered = false;

/** Register core GSAP plugins once on the client. */
export function initGsap(): void {
  if (typeof window === "undefined" || registered) return;
  gsap.registerPlugin(useGSAP, ScrollTrigger);
  gsap.defaults({
    duration: 0.65,
    ease: "power3.out",
  });
  registered = true;
}

/**
 * Create a GSAP matchMedia container pre-wired with project breakpoints
 * and a prefers-reduced-motion query for accessible animations.
 */
export function createMotionContext() {
  initGsap();
  return gsap.matchMedia();
}

export const MOTION_QUERIES = {
  mobile: "(max-width: 767px)",
  tablet: "(min-width: 768px) and (max-width: 1023px)",
  desktop: "(min-width: 1024px)",
  reduceMotion: "(prefers-reduced-motion: reduce)",
} as const;

export { gsap, ScrollTrigger, useGSAP };
