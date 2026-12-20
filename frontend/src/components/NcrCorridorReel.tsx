"use client";

import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { clamp, drive, range } from "@/lib/scroll-engine";

const REEL_FRAMES = [
  {
    code: "01",
    hub: "Noida Sec-62 · Polymer & Resin",
    title: "Hinglish intake with zero wasted broker calls",
    detail:
      "Normalizes '1.5 ton foodgrade PP granuels Noida' to 1,500 kg, verifies MOQ and stock availability before ranking.",
    stat: "100% Slot Accuracy",
    img: "/images/reel-noida.jpg",
    alt: "Sunlit Noida polymer warehouse with neat rows of white resin bulk sacks and a safety-orange pallet jack",
    href: "/procurement",
    tip: "Jump directly to the B2B RFQ Matcher to test Hinglish extraction and MOQ eligibility.",
  },
  {
    code: "02",
    hub: "Okhla Estate · Corrugated & Steel",
    title: "Fulfilment reliability separated from reply speed",
    detail:
      "Fast-replying traders with weak stock certainty never outrank reliable Okhla manufacturers on balanced weights.",
    stat: "7 Tunable Weights",
    img: "/images/reel-okhla.jpg",
    alt: "Brutalist concrete factory hall in Okhla with stacked kraft paperboard rolls, steel coils, and an orange crane hook",
    href: "/procurement",
    tip: "Open the B2B RFQ Matcher and slide the Reliability vs. Response weights live.",
  },
  {
    code: "03",
    hub: "Connaught Place · Radial Surge Core",
    title: "8-second Kuhn-Munkres batching absorbs spikes",
    detail:
      "During midday commercial surges, global bipartite matching cuts p95 tail wait by 247.9s compared to greedy nearest.",
    stat: "-247.9s p95 Wait",
    img: "/images/reel-cp.jpg",
    alt: "Overhead daylight photograph of Connaught Place circular colonnade roundabout with orderly white delivery vans",
    href: "/dispatch",
    tip: "Launch the Connaught Place Surge scenario inside the 3D Satellite Dispatch Simulator.",
  },
  {
    code: "04",
    hub: "Udyog Vihar · NH-48 Express Corridor",
    title: "Paired-seed experiments expose hub-level equity",
    detail:
      "Evaluates both dispatch solvers on identical arrival seeds and tracks p90/p95 wait per hub so peripheral zones never starve.",
    stat: "6 NCR Hubs · 7 Scenarios",
    img: "/images/reel-udyog.jpg",
    alt: "Concrete expressway interchange beside a sunlit Udyog Vihar logistics depot with geometrically parked cargo vans",
    href: "/experiments",
    tip: "Open the Paired-Seed A/B Lab to compare Greedy vs. Batched variance across multiple seeds.",
  },
];

export function NcrCorridorReel() {
  const stageRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLOListElement | null>(null);
  const cardRefs = useRef<(HTMLLIElement | null)[]>([]);
  const imgWrapRefs = useRef<(HTMLDivElement | null)[]>([]);
  const barRef = useRef<HTMLSpanElement | null>(null);
  const numRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const track = trackRef.current;
    if (!stage || !track) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const FOCUS = 0.62;

    return drive(stage, (p) => {
      const vw = window.innerWidth || 1280;
      const k = range(p, 0.04, 0.96);
      const travel = Math.max(0, track.offsetLeft + track.scrollWidth - vw * 0.92);
      track.style.transform = `translate3d(${-k * travel}px, 0, 0)`;

      // Read all layout rects first, then write styles (zero layout thrash)
      const rects = cardRefs.current.map((c) => c?.getBoundingClientRect() ?? null);
      let nearest = 0;
      let best = Infinity;

      rects.forEach((r, i) => {
        if (!r) return;
        const off = (r.left + r.width / 2 - vw * FOCUS) / vw;
        const dist = clamp(Math.abs(off) * 1.55);
        const card = cardRefs.current[i];
        const imgWrap = imgWrapRefs.current[i];
        if (card) {
          card.style.opacity = String(1 - dist * 0.45);
          card.style.transform = `scale(${1 - dist * 0.06})`;
        }
        if (imgWrap && !reduced) {
          imgWrap.style.transform = `translate3d(${off * -48}px, 0, 0) scale(1.14)`;
        }
        if (Math.abs(off) < best) {
          best = Math.abs(off);
          nearest = i;
        }
      });

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${k})`;
      }
      if (numRef.current) {
        numRef.current.textContent = String(nearest + 1).padStart(2, "0");
      }
    });
  }, []);

  return (
    <section
      ref={stageRef}
      aria-labelledby="ncr-reel-heading"
      className="relative h-[300svh] w-full border-t border-[#CFCAC0] bg-[#E2DED5]"
    >
      <div className="sticky top-[52px] flex h-[calc(100svh-52px)] w-full flex-col justify-center overflow-hidden md:flex-row md:items-center">
        {/* Left Sticky Editorial Intro Column */}
        <div className="relative z-10 flex-none px-4 pb-5 pt-4 md:w-[32vw] md:max-w-[440px] md:py-0 md:pl-10 md:pr-8">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E0441A]">
            Field Dispatches · Delhi NCR
          </p>
          <h2
            id="ncr-reel-heading"
            className="mt-2 font-display text-[clamp(28px,3.6vw,48px)] font-bold leading-[0.98] text-[#141413]"
          >
            Four industrial zones in four frames
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#4A4945]">
            Scroll vertically to glide horizontally across the real industrial supply and freight
            corridors modeled inside MarketFlow.
          </p>

          <div
            aria-hidden="true"
            className="mt-6 flex items-center gap-3 font-mono text-xs text-[#4A4945]"
          >
            <span ref={numRef} className="font-bold text-[#141413]">
              01
            </span>
            <span className="text-[#74716B]">/ 04</span>
            <span className="relative inline-block h-[2px] w-28 bg-[#CFCAC0]">
              <span
                ref={barRef}
                className="absolute inset-0 origin-left bg-[#E0441A]"
                style={{ transform: "scaleX(0)" }}
              />
            </span>
          </div>
        </div>

        {/* Sideways Gliding Portrait Reel Track */}
        <ol
          ref={trackRef}
          className="flex list-none gap-5 px-4 will-change-transform md:gap-7 md:px-0"
        >
          {REEL_FRAMES.map((frame, i) => (
            <li
              key={frame.code}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              className="w-[74vw] flex-none origin-bottom sm:w-[46vw] md:w-[clamp(17rem,25vw,23.5rem)]"
            >
              <figure className="group border border-[#CFCAC0] bg-[#F5F3EE] p-3">
                <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[3px] bg-[#141413]">
                  <div
                    ref={(el) => {
                      imgWrapRefs.current[i] = el;
                    }}
                    className="relative h-full w-full will-change-transform"
                  >
                    <Image
                      src={frame.img}
                      alt={frame.alt}
                      fill
                      sizes="(max-width: 768px) 74vw, 25vw"
                      className="object-cover"
                    />
                  </div>
                  <div className="absolute left-2.5 top-2.5 rounded-[2px] bg-[#141413]/88 px-2 py-1 font-mono text-[10px] font-semibold text-[#EBE8E1]">
                    {frame.code} · {frame.stat}
                  </div>
                </div>

                <figcaption className="mt-3 space-y-1.5">
                  <div className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#74716B]">
                    {frame.hub}
                  </div>
                  <h3 className="font-display text-lg font-bold leading-snug text-[#141413]">
                    {frame.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#4A4945]">{frame.detail}</p>
                  <div className="pt-1.5">
                    <InspectorTooltip
                      title={`Explore ${frame.hub}`}
                      description={frame.tip}
                      meta={`Open ${frame.href}`}
                    >
                      <Link
                        href={frame.href}
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#E0441A] transition hover:text-[#141413]"
                      >
                        Inspect module <ArrowUpRight className="size-3.5" />
                      </Link>
                    </InspectorTooltip>
                  </div>
                </figcaption>
              </figure>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
