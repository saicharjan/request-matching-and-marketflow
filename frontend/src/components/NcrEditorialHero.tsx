"use client";

import { ChevronDown } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef } from "react";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { MagneticButton } from "@/components/MagneticButton";
import {
  clamp,
  drive,
  easeOutCubic,
  lerp,
  range,
  scrollToTarget,
  smoothstep,
} from "@/lib/scroll-engine";

export function NcrEditorialHero() {
  const stageRef = useRef<HTMLElement | null>(null);
  const photoRef = useRef<HTMLDivElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const schematicRef = useRef<SVGSVGElement | null>(null);
  const routePathRef = useRef<SVGPathElement | null>(null);
  const beatRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    return drive(stage, (p) => {
      // 0.00 -> 1.00: Subtle architectural slow zoom & parallax on the Hasselblad photograph
      if (photoRef.current) {
        const zoom = lerp(1.0, 1.13, smoothstep(p));
        const shiftY = lerp(0, -3.5, p);
        photoRef.current.style.transform = `translate3d(0, ${shiftY}%, 0) scale(${zoom})`;
      }

      // 0.04 -> 0.38: Headline glides upward smoothly out of frame
      const copyOut = smoothstep(range(p, 0.04, 0.38));
      if (heroCopyRef.current) {
        heroCopyRef.current.style.opacity = String(1 - copyOut);
        heroCopyRef.current.style.transform = `translate3d(0, ${-copyOut * 48}px, 0)`;
        heroCopyRef.current.style.pointerEvents = copyOut > 0.65 ? "none" : "auto";
      }

      // 0.22 -> 0.86: Crisp 1px technical corridor schematic draws over the highway flyovers
      const drawT = easeOutCubic(range(p, 0.22, 0.82));
      if (schematicRef.current) {
        schematicRef.current.style.opacity = String(smoothstep(range(p, 0.16, 0.34)));
      }
      if (routePathRef.current) {
        routePathRef.current.style.strokeDashoffset = String(1 - drawT);
      }

      // 0.34 -> 0.90: Architectural engineering readout settles cleanly on lower-left
      const beatIn = easeOutCubic(range(p, 0.34, 0.52));
      const beatOut = smoothstep(range(p, 0.86, 0.98));
      if (beatRef.current) {
        beatRef.current.style.opacity = String(beatIn * (1 - beatOut));
        beatRef.current.style.transform = `translate3d(0, ${(1 - beatIn) * 28}px, 0)`;
      }

      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${clamp(p)})`;
      }
    });
  }, []);

  return (
    <section
      ref={stageRef}
      className="relative h-[185svh] w-full bg-[#EBE8E1]"
      aria-label="MarketFlow Delhi NCR Architectural Opening"
    >
      <div className="sticky top-[52px] h-[calc(100svh-52px)] w-full overflow-hidden border-b border-[#CFCAC0]">
        {/* Full-bleed Hasselblad Editorial Industrial Photograph */}
        <div ref={photoRef} className="absolute inset-0 h-full w-full will-change-transform">
          <Image
            src="/images/ncr-freight-hero.jpg"
            alt="Early morning concrete freight interchange, parked commercial cargo vans, and steel intermodal containers"
            fill
            priority
            sizes="100vw"
            className="object-cover object-right"
          />
        </div>

        {/* Calm Warm-Limestone Atmospheric Veil on Left Side Only (zero dark box, zero neon) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(102deg,rgba(235,232,225,0.96)_0%,rgba(235,232,225,0.88)_36%,rgba(235,232,225,0.34)_62%,rgba(235,232,225,0.06)_100%)]"
        />

        {/* Subtle Top/Bottom Architectural Framing Scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#141413]/75 via-[#141413]/25 to-transparent"
        />

        {/* Scroll-Drawn Hairline Drafting Schematic Tracing Over the Flyover */}
        <svg
          ref={schematicRef}
          style={{ opacity: 0 }}
          viewBox="0 0 1440 820"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {/* Technical crosshairs aligned with freight yard & flyover */}
          <g stroke="#141413" strokeOpacity="0.45" strokeWidth="1">
            <path d="M 640 310 H 664 M 652 298 V 322" />
            <path d="M 1030 430 H 1054 M 1042 418 V 442" />
            <path d="M 880 610 H 904 M 892 598 V 622" />
          </g>
          {/* Precision Safety-Orange trajectory tracing the concrete overpass curve */}
          <path
            ref={routePathRef}
            d="M 120 740 C 440 640, 740 530, 960 405 C 1100 325, 1020 275, 815 275"
            fill="none"
            stroke="#E0441A"
            strokeWidth="2.5"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset="1"
          />
        </svg>

        {/* Top Registration Metadata Strip */}
        <div className="relative z-10 mx-auto flex max-w-[1400px] items-center justify-between px-4 pt-5 font-mono text-[11px] uppercase tracking-[0.12em] text-[#4A4945] sm:px-8 sm:pt-7">
          <div className="flex items-center gap-3">
            <span className="inline-block h-2 w-2 bg-[#E0441A]" />
            <span>DELHI NCR · 28.6315° N, 77.2167° E</span>
          </div>
          <span className="hidden sm:inline text-[#141413]/75">
            SIX INDUSTRIAL HUBS · TWO MATCHING ENGINES
          </span>
        </div>

        {/* Hero Architectural Typography on Calm Limestone Space */}
        <div
          ref={heroCopyRef}
          className="relative z-10 mx-auto flex h-[calc(100%-108px)] max-w-[1400px] flex-col justify-center px-4 sm:px-8"
        >
          <div className="w-full max-w-[660px] space-y-5 sm:space-y-6">
            <h1 className="font-display text-[clamp(34px,5.8vw,78px)] font-bold leading-[0.95] text-[#141413]">
              Qualify messy demand.
              <br />
              <span className="text-[#E0441A]">Allocate scarce supply.</span>
            </h1>

            <p className="max-w-[50ch] text-[16px] leading-[1.65] text-[#353431] sm:text-[17px]">
              MarketFlow tests two distinct marketplace problems across Delhi NCR — multilingual
              Hinglish B2B supplier discovery and real-time 8-second Kuhn-Munkres batched dispatch
              across Rohini, Connaught Place, Noida, Mayapuri, Udyog Vihar, and Okhla.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <InspectorTooltip
                title="Module 1 · B2B RFQ Matcher"
                description="Type an English, Hindi, or Hinglish industrial requirement and inspect live slot extraction, MOQ eligibility filtering, and 7-weight supplier ranking."
                meta="Route: /procurement"
              >
                <MagneticButton href="/procurement" variant="primary">
                  Launch B2B RFQ Matcher
                </MagneticButton>
              </InspectorTooltip>
              <InspectorTooltip
                title="Module 2 · 3D NCR Dispatch Simulator"
                description="Simulate 60 minutes of Delhi NCR delivery demand across 6 hubs comparing Greedy Nearest vs. 8-second Kuhn-Munkres batching on real satellite imagery."
                meta="Route: /dispatch"
              >
                <MagneticButton href="/dispatch" variant="ghost">
                  Open 3D NCR Dispatch
                </MagneticButton>
              </InspectorTooltip>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#141413]/20 pt-5 font-mono text-xs text-[#353431]">
              <span>
                <strong className="font-semibold text-[#141413]">100%</strong> slot accuracy (25
                NCR cases)
              </span>
              <span className="text-[#141413]/30">/</span>
              <span>
                <strong className="font-semibold text-[#166534]">-247.9s</strong> p95 surge wait
              </span>
              <span className="text-[#141413]/30">/</span>
              <span>
                <strong className="font-semibold text-[#141413]">15.7ms</strong> deterministic NLU
              </span>
            </div>
          </div>
        </div>

        {/* Mid-Scroll Architectural Beat (appears cleanly over lower-left as photo zooms) */}
        <div
          ref={beatRef}
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-x-0 bottom-20 z-10 mx-auto max-w-[1400px] px-4 sm:px-8"
        >
          <div className="max-w-[540px] border-l-2 border-[#E0441A] bg-[#EBE8E1]/92 px-5 py-4 backdrop-blur-sm">
            <div className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#E0441A]">
              Corridor Optimization Principle
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold leading-tight text-[#141413] sm:text-3xl">
              Why the closest van is often the wrong dispatch
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4A4945]">
              Immediate greedy matching locks adjacent vans onto early requests and forces later
              orders across the Yamuna. Drag the nodes below to test the math yourself.
            </p>
          </div>
        </div>

        {/* Bottom Matte Carbon Instrument Strip */}
        <div className="absolute inset-x-0 bottom-0 z-20 border-t border-white/15 bg-[#141413]/92 text-[#EBE8E1]">
          <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-4 py-3 font-mono text-[11px] sm:px-8">
            <span className="truncate tracking-[0.08em] text-[#CFCAC0]">
              <span className="sm:hidden">DELHI NCR · TWO ENGINES</span>
              <span className="hidden sm:inline">
                SYS · B2B RFQ ENGINE + KUHN-MUNKRES DISPATCHER
              </span>
            </span>
            <InspectorTooltip
              title="Jump to 3D Maquette"
              description="Smoothly scroll down to inspect the interactive 3D daylight architectural scale model of Delhi NCR with moving delivery vans and exploded cutaway."
              meta="3D PBR Studio"
            >
              <button
                type="button"
                onClick={() => scrollToTarget("#maquette-3d")}
                className="inline-flex shrink-0 items-center gap-1.5 text-[#EBE8E1] transition hover:text-[#E0441A]"
              >
                <span>Inspect 3D Maquette</span>
                <ChevronDown className="size-3.5" />
              </button>
            </InspectorTooltip>
          </div>
          <div className="h-[2px] w-full bg-white/10">
            <div
              ref={progressRef}
              className="h-full w-full origin-left bg-[#E0441A]"
              style={{ transform: "scaleX(0)" }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
