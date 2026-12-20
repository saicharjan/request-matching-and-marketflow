"use client";

import Lenis from "lenis";

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const range = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
export const smoothstep = (t: number) => t * t * (3 - 2 * t);
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export function pinProgress(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || 1;
  return {
    p: clamp(-rect.top / Math.max(1, rect.height - vh)),
    rect,
    vh,
  };
}

type FrameCallback = (time: number) => void;

const subscribers = new Set<FrameCallback>();
let lenisInstance: Lenis | null = null;
let rafId = 0;
let activeCount = 0;

/** Start the shared single-rAF + Lenis smooth-scroll loop once at app root. */
export function startScroll(): () => void {
  activeCount += 1;
  if (activeCount === 1 && typeof window !== "undefined") {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) {
      lenisInstance = new Lenis({
        lerp: 0.09,
        smoothWheel: true,
        wheelMultiplier: 0.95,
      });
    }

    const loop = (time: number) => {
      lenisInstance?.raf(time);
      subscribers.forEach((fn) => fn(time));
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  return () => {
    activeCount = Math.max(0, activeCount - 1);
    if (activeCount === 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lenisInstance?.destroy();
      lenisInstance = null;
    }
  };
}

export function onFrame(fn: FrameCallback): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

/** Drive a pinned sticky stage directly in DOM without React re-renders. */
export function drive(
  section: HTMLElement,
  render: (p: number, rect: DOMRect, vh: number) => void
): () => void {
  let last = -1;
  const tick = () => {
    const { p, rect, vh } = pinProgress(section);
    if (rect.bottom < -120 || rect.top > vh + 120) {
      // Emit exact 0 or 1 boundary once on fast scroll flicks past the section
      const edge = rect.bottom < -120 ? 1 : 0;
      if (last !== edge) {
        last = edge;
        render(edge, rect, vh);
      }
      return;
    }
    if (Math.abs(p - last) < 0.00008) return;
    last = p;
    render(p, rect, vh);
  };
  // Paint initial frame immediately
  const init = pinProgress(section);
  render(init.p, init.rect, init.vh);
  last = init.p;
  return onFrame(tick);
}

export function resetScrollForRoute() {
  if (typeof window === "undefined") return;
  if (window.location.hash) {
    lenisInstance?.resize();
    return;
  }
  if (lenisInstance) {
    lenisInstance.scrollTo(0, { immediate: true });
    lenisInstance.resize();
  } else {
    window.scrollTo({ top: 0, behavior: "auto" });
  }
}

export function scrollToTarget(hashOrY: string | number) {
  if (typeof window === "undefined") return;
  const target =
    typeof hashOrY === "number" ? hashOrY : document.querySelector<HTMLElement>(hashOrY);
  if (target == null) return;
  if (lenisInstance) {
    lenisInstance.scrollTo(target, { duration: 1.35 });
  } else if (typeof target === "number") {
    window.scrollTo({ top: target, behavior: "smooth" });
  } else {
    target.scrollIntoView({ behavior: "smooth" });
  }
}

/** Fit a single-line wordmark cleanly edge-to-edge using measured probe width. */
export function fitText(el: HTMLElement): () => void {
  const parent = el.parentElement;
  if (!parent) return () => {};
  const PROBE = 100;
  const fit = () => {
    el.style.fontSize = `${PROBE}px`;
    const cs = getComputedStyle(parent);
    const available =
      parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const natural = el.offsetWidth;
    if (natural > 0 && available > 0) {
      el.style.fontSize = `${(PROBE * available) / natural}px`;
    }
  };
  let alive = true;
  fit();
  document.fonts?.ready.then(() => {
    if (alive) fit();
  });
  const ro = new ResizeObserver(fit);
  ro.observe(parent);
  return () => {
    alive = false;
    ro.disconnect();
  };
}
