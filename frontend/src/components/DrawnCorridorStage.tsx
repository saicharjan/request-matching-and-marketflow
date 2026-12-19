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
    stroke: "#141413",
    d: "M 90 420 C 190 380, 260 220, 380 245",
  },
  {
    code: "02",
    hub: "Mayapuri → Operational Gate",
    title: "Hard MOQ, capacity & Delhi NCR eligibility",
    body: "Filters out under-MOQ traders, over-capacity mills, and out-of-region brokers before ranking—returning exact root-cause diagnostics when no eligible supplier exists.",
    metricLabel: "Recall@5",
    metricVal: "100.0%",
    stroke: "#166534",
    d: "M 380 245 C 500 270, 540 120, 680 155",
  },
  {
    code: "03",
    hub: "Okhla → Trust Ranking",
    title: "Response probability decoupled from reliability",
    body: "Fast-replying brokers with weak fulfilment never outrank dependable manufacturers. Seven tunable weights expose every single point of supplier score math.",
    metricLabel: "Tunable Factors",
    metricVal: "7 Weights",
    stroke: "#4A4945",
    d: "M 680 155 C 790 185, 830 330, 935 280",
  },
  {
    code: "04",
    hub: "Connaught Place → Dispatch",
    title: "8-second Kuhn-Munkres global fleet matching",
    body: "Solves rectangular minimum-cost maximum-cardinality bipartite assignment across Delhi NCR's six hubs, cutting surge p95 pickup waits by 247.9s on identical seeds.",
    metricLabel: "p95 Wait Saved",
    metricVal: "-247.9s",
    stroke: "#E0441A",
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
          riderRef.current.setAttribute(
            "transform",
            `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`
          );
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
      className="mf-drafting-grid relative h-[240svh] w-full border-t border-[#CFCAC0] bg-[#EBE8E1]"
      aria-label="End-to-end Delhi NCR matching blueprint"
    >
      <div className="sticky top-[52px] flex h-[calc(100svh-52px)] w-full flex-col justify-between overflow-hidden px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E0441A]">
              Four Stages · Technical Corridor Blueprint
            </p>
            <h2 className="font-display text-[clamp(28px,4.2vw,52px)] font-bold leading-[1.0] text-[#141413]">
              From raw Hinglish enquiry to dispatched van
            </h2>
          </div>

          <div className="flex items-center gap-6 font-mono text-xs text-[#4A4945]">
            <div>
              <span className="text-[#74716B]">CORRIDOR SPAN </span>
              <span ref={readoutRef} className="font-semibold tabular-nums text-[#141413]">
                0.0 km
              </span>
            </div>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {LEGS.map((leg, i) => (
                <span
                  key={leg.code}
                  className={`h-1.5 transition-all duration-300 ${
                    i <= activeIndex ? "w-8 bg-[#E0441A]" : "w-3 bg-[#CFCAC0]"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Crisp Technical Drafting Vector */}
        <div className="mx-auto w-full max-w-[1400px]">
          <svg
            viewBox="0 0 1200 500"
            className="h-auto max-h-[45svh] w-full overflow-visible"
            role="img"
            aria-label="Four-stage Delhi NCR procurement and dispatch corridor drawn by scroll"
          >
            {/* Technical drafting axes */}
            <g stroke="#141413" strokeOpacity="0.1" strokeWidth="1">
              <line x1="0" y1="130" x2="1200" y2="130" />
              <line x1="0" y1="260" x2="1200" y2="260" />
              <line x1="0" y1="390" x2="1200" y2="390" />
              <line x1="380" y1="40" x2="380" y2="460" />
              <line x1="680" y1="40" x2="680" y2="460" />
              <line x1="935" y1="40" x2="935" y2="460" />
            </g>

            {/* Ghost hairline blueprint */}
            <g
              fill="none"
              stroke="#141413"
              strokeOpacity="0.2"
              strokeWidth="1.5"
              strokeDasharray="4 7"
            >
              {LEGS.map((leg) => (
                <path key={`ghost-${leg.code}`} d={leg.d} />
              ))}
            </g>

            {/* Scroll-drawn architectural ink legs */}
            <g fill="none" strokeWidth="3" strokeLinecap="square">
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

            {/* Crosshair waypoints */}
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
                  <rect
                    x="-5"
                    y="-5"
                    width="10"
                    height="10"
                    fill={reached ? "#E0441A" : "#EBE8E1"}
                    stroke="#141413"
                    strokeWidth="1.5"
                  />
                  <text
                    y={i % 2 === 0 ? 24 : -15}
                    textAnchor="middle"
                    fill={reached ? "#141413" : "#74716B"}
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="var(--font-ibm-plex-mono), monospace"
                    letterSpacing="0.08em"
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}

            {/* Technical rider crosshair */}
            <g ref={riderRef} transform="translate(90 420)">
              <circle r="13" fill="none" stroke="#E0441A" strokeWidth="1.5" />
              <circle r="4" fill="#E0441A" />
            </g>
          </svg>
        </div>

        {/* Active Step Narrative — Pure Architectural Row */}
        <div
          aria-live="polite"
          className="mx-auto grid w-full max-w-[1400px] gap-6 border-t border-[#141413]/25 pt-6 lg:grid-cols-12 lg:items-baseline"
        >
          <div className="font-mono text-xs font-semibold text-[#E0441A] lg:col-span-2">
            STAGE {currentLeg.code} · {currentLeg.hub}
          </div>
          <div className="lg:col-span-4">
            <h3 className="font-display text-2xl font-bold text-[#141413]">{currentLeg.title}</h3>
          </div>
          <p className="text-sm leading-relaxed text-[#4A4945] lg:col-span-4">{currentLeg.body}</p>
          <div className="font-mono lg:col-span-2 lg:text-right">
            <div className="text-[11px] uppercase tracking-wider text-[#74716B]">
              {currentLeg.metricLabel}
            </div>
            <div className="mt-0.5 text-2xl font-bold tabular-nums text-[#141413]">
              {currentLeg.metricVal}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
