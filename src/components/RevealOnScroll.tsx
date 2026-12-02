"use client";

import { useEffect } from "react";

/** If the observer never reports, everything shows after this long. */
const FAILSAFE_MS = 3500;

/**
 * Fades the page's `.rv` elements in as they scroll into view. Elements start visible in the
 * server HTML and are only hidden ("armed") here, below the fold, so no JS, reduced motion or
 * an observer that never fires all leave the page readable.
 */
export function RevealOnScroll() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const armed = [...document.querySelectorAll<HTMLElement>(".rv")].filter(
      (el) => el.dataset.rv !== "in" && el.getBoundingClientRect().top > window.innerHeight,
    );
    for (const el of armed) el.dataset.rv = "armed";

    let fired = false;
    const observer = new IntersectionObserver(
      (entries) => {
        fired = true;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).dataset.rv = "in";
          observer.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    for (const el of armed) observer.observe(el);

    const failsafe = window.setTimeout(() => {
      if (!fired) for (const el of armed) el.dataset.rv = "in";
    }, FAILSAFE_MS);

    return () => {
      observer.disconnect();
      window.clearTimeout(failsafe);
      // Hidden by navigation (or unmounted): nothing may stay invisible.
      for (const el of armed) if (el.dataset.rv === "armed") el.dataset.rv = "in";
    };
  }, []);

  return null;
}
