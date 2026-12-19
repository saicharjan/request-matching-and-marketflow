"use client";

import { useEffect, useRef, useState } from "react";
import { clamp, drive, easeOutCubic, range } from "@/lib/scroll-engine";

const LEGS = [
  {
    code: "01",
    hub: "Noida Sec-62 → Intake",
    title: "Multilingual Hinglish & Hindi RFQ parsing",
    body: "Extracts product, grade, negation-aware revisions ('500 kg nahi 2 ton'), and metric unit conversions in 15.7 ms deterministic p95 with zero per-query LLM cost.",
    metricLabel: "Slot Accuracy",
    metricVal: "100.0%",
    stroke: "#60A5FA",
    d: "M 90 420 C 190 380, 260 220, 380 245",
  },
  {
    code: "02",
    hub: "Mayapuri → Operational Gate",
    title: "Hard MOQ, capacity & Delhi NCR eligibility",
    body: "Filters out under-MOQ traders, over-capacity mills, and out-of-region brokers before ranking—returning exact root-cause diagnostics when no eligible supplier exists.",
    metricLabel: "Recall@5",
    metricVal: "100.0%",
    stroke: "#34D399",
    d: "M 380 245 C 500 270, 540 120, 680 155",
  },
  {
    code: "03",
    hub: "Okhla → Trust Ranking",
    title: "Response probability decoupled from reliability",
    body: "Fast-replying brokers with weak fulfilment never outrank dependable manufacturers. Seven tunable weights expose every single point of supplier score math.",
    metricLabel: "Tunable Factors",
    metricVal: "7 Weights",
    stroke: "#F59E0B",
    d: "M 680 155 C 790 185, 830 330, 935 280",
  },
  {
    code: "04",
    hub: "Connaught Place → Dispatch",
    title: "8-second Kuhn-Munkres global fleet matching",
    body: "Solves rectangular minimum-cost maximum-cardinality bipartite assignment across Delhi NCR's six hubs, cutting surge p95 pickup waits by 247.9s on identical seeds.",
    metricLabel: "p95 Wait Saved",
    metricVal: "-247.9s",
    stroke: "#3B82F6",
    d: "M 935 280 C 1015 240, 1055 150, 1125 130",
  },
];

export function DrawnCorridorStage() {
  const stageRef = useRef<HTMLElement | null>(null);
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const riderRef = useRef<SVGGElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let current = -1;

    return drive(stage, (p) => {
      const u = range(p, 0.05, 0.92) * LEGS.length;
      const active = clamp(Math.floor(u), 0, LEGS.length - 1);

      pathRefs.current.forEach((path, i) => {
        if (!path) return;
        const k = easeOutCubic(clamp(u - i));
        path.style.strokeDashoffset = String(1 - k);
        if (i === active && riderRef.current) {
          const total = path.getTotalLength();
          const pt = path.getPointAtLength(total * k);
          riderRef.current.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
        }
      });

      if (readoutRef.current) {
        const km = Math.round(easeOutCubic(range(p, 0.05, 0.92)) * 48.6 * 10) / 10;
        readoutRef.current.textContent = `${km.toFixed(1)} km`;
      }

      if (active !== current) {
        current = active;
        setActiveIndex(active);
      }
    });
  }, []);

  const currentLeg = LEGS[activeIndex];

  return (
    <section
      ref={stageRef}
      className="relative h-[260svh] w-full border-t border-white/[0.08] bg-[#05070C]"
      aria-label="End-to-end Delhi NCR matching trajectory"
    >
      <div className="sticky top-0 flex h-[100svh] w-full flex-col justify-between overflow-hidden px-4 pt-20 pb-8 sm:px-8 sm:pt-24 sm:pb-10">
        <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#60A5FA]">
              Four Stages · One Drawn Corridor
            </p>
            <h2 className="font-display text-[clamp(28px,4.2vw,52px)] font-semibold leading-[1.02] text-white">
              From raw Hinglish enquiry to dispatched van
            </h2>
          </div>

          <div className="flex items-center gap-6 font-mono text-xs text-[#94A3B8]">
            <div>
              <span className="text-[#64748B]">NCR CORRIDOR SPAN </span>
              <span ref={readoutRef} className="font-semibold tabular-nums text-white">
                0.0 km
              </span>
            </div>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {LEGS.map((leg, i) => (
                <span
                  key={leg.code}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    i <= activeIndex ? "w-8 bg-[#3B82F6]" : "w-3 bg-white/15"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Full-Width Self-Drawing Vector Corridor */}
        <div className="mx-auto w-full max-w-[1380px]">
          <svg
            viewBox="0 0 1200 500"
            className="h-auto max-h-[46svh] w-full overflow-visible"
            role="img"
            aria-label="Four-stage Delhi NCR procurement and dispatch corridor drawn by scroll"
          >
            {/* Subtle architectural latitude/longitude guides */}
            <g stroke="#ffffff" strokeOpacity="0.05" strokeWidth="1">
              <line x1="0" y1="130" x2="1200" y2="130" />
              <line x1="0" y1="260" x2="1200" y2="260" />
              <line x1="0" y1="390" x2="1200" y2="390" />
              <line x1="380" y1="40" x2="380" y2="460" />
              <line x1="680" y1="40" x2="680" y2="460" />
              <line x1="935" y1="40" x2="935" y2="460" />
            </g>

            {/* Ghost dashed trajectory */}
            <g fill="none" stroke="#ffffff" strokeOpacity="0.12" strokeWidth="2" strokeDasharray="4 8">
              {LEGS.map((leg) => (
                <path key={`ghost-${leg.code}`} d={leg.d} />
              ))}
            </g>

            {/* Scroll-drawn luminous legs */}
            <g fill="none" strokeWidth="3.5" strokeLinecap="round">
              {LEGS.map((leg, i) => (
                <path
                  key={`live-${leg.code}`}
                  ref={(el) => {
                    pathRefs.current[i] = el;
                  }}
                  d={leg.d}
                  pathLength={1}
                  stroke={leg.stroke}
                  strokeDasharray="1 1"
                  strokeDashoffset="1"
                />
              ))}
            </g>

            {/* Waypoint nodes */}
            {[
              { x: 90, y: 420, label: "01 INTAKE" },
              { x: 380, y: 245, label: "02 ELIGIBILITY" },
              { x: 680, y: 155, label: "03 RANKING" },
              { x: 935, y: 280, label: "04 BATCHING" },
              { x: 1125, y: 130, label: "DISPATCHED" },
            ].map((node, i) => {
              const reached = i <= activeIndex + 1;
              return (
                <g key={node.label} transform={`translate(${node.x} ${node.y})`}>
                  <circle
                    r="6"
                    fill={reached ? "#3B82F6" : "#0B101C"}
                    stroke={reached ? "#F8FAFC" : "rgba(255,255,255,0.25)"}
                    strokeWidth="2"
                  />
                  <text
                    y={i % 2 === 0 ? 24 : -16}
                    textAnchor="middle"
                    fill={reached ? "#E2E8F0" : "#64748B"}
                    fontSize="11"
                    fontFamily="var(--font-ibm-plex-mono), monospace"
                    letterSpacing="0.1em"
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}

            {/* Glowing animated rider dot following the active drawn tip */}
            <g ref={riderRef} transform="translate(90 420)">
              <circle r="16" fill="#3B82F6" opacity="0.28" />
              <circle r="7" fill="#60A5FA" opacity="0.7" />
              <circle r="3.5" fill="#FFFFFF" />
            </g>
          </svg>
        </div>

        {/* Active Step Narrative — Pure Typographic Row, Zero Boxed Cards */}
        <div
          aria-live="polite"
          className="mx-auto grid w-full max-w-[1380px] gap-6 border-t border-white/[0.08] pt-6 lg:grid-cols-12 lg:items-baseline"
        >
          <div className="font-mono text-xs text-[#60A5FA] lg:col-span-2">
            STAGE {currentLeg.code} · {currentLeg.hub}
          </div>
          <div className="lg:col-span-4">
            <h3 className="font-display text-2xl font-semibold text-white">{currentLeg.title}</h3>
          </div>
          <p className="text-sm leading-relaxed text-[#94A3B8] lg:col-span-4">{currentLeg.body}</p>
          <div className="font-mono lg:col-span-2 lg:text-right">
            <div className="text-[11px] uppercase tracking-wider text-[#64748B]">
              {currentLeg.metricLabel}
            </div>
            <div className="mt-0.5 text-2xl font-semibold tabular-nums text-white">
              {currentLeg.metricVal}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
