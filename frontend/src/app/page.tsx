"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";

const CASE_INSIGHTS = [
  {
    tag: "Lead Quality",
    title: "Why raw keyword search breaks B2B marketplaces",
    body: "When a buyer types '500 kg nahi 2 ton foodgrade PP Noida', naive search surfaces 50-kg traders or unverified stockists. Enforcing MOQ, capacity, and NCR serviceability first eliminates wasted enquiries.",
  },
  {
    tag: "Trust vs. Speed",
    title: "Responsiveness is not fulfilment reliability",
    body: "Brokers often reply to 95% of enquiries within minutes yet fail on grade consistency. Modeling response probability separately from historical reliability keeps dependable manufacturers ranked ahead.",
  },
  {
    tag: "Global vs. Greedy",
    title: "Why the closest vehicle can be the wrong match",
    body: "During a Connaught Place or Okhla surge, greedy nearest-driver assignment strands adjacent orders across the Yamuna. Short 8-second bipartite batching cuts p95 tail waits by over 3.5 minutes.",
  },
  {
    tag: "Corridor Equity",
    title: "City-wide averages hide starved industrial hubs",
    body: "An algorithm can improve mean pickup ETA across Delhi NCR while letting Okhla or Gurugram NH-48 degrade past cancellation thresholds. Tracking p90/p95 per hub exposes localized bottlenecks.",
  },
];

export default function OverviewPage() {
  const [previewMode, setPreviewMode] = useState<"rfq" | "dispatch">("dispatch");

  return (
    <div className="space-y-12">
      {/* Hero Section: Editorial Thesis + Interactive Live Delhi NCR Preview */}
      <section className="grid gap-8 lg:grid-cols-12 lg:items-center">
        <div className="space-y-6 lg:col-span-6 mf-fade-up">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-medium text-[#475569] shadow-2xs">
            <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
            Delhi NCR Industrial Marketplace Workbench
          </div>

          <h1 className="font-serif text-[42px] leading-[1.06] tracking-tight text-[#0B1120] sm:text-[52px]">
            Qualify messy demand.{" "}
            <span className="italic text-[#2563EB]">Allocate scarce supply.</span>
          </h1>

          <p className="max-w-xl text-[15.5px] leading-relaxed text-[#475569]">
            MarketFlow models two distinct marketplace engines across{" "}
            <strong className="font-semibold text-[#0B1120]">Delhi NCR&apos;s six industrial corridors</strong>{" "}
            (Bawana, Connaught Place, Noida, Mayapuri, Gurugram, and Okhla): asynchronous{" "}
            <strong className="font-semibold text-[#0B1120]">B2B supplier matching</strong> and{" "}
            <strong className="font-semibold text-[#0B1120]">real-time batched dispatch</strong>.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/procurement"
              className="mf-btn-accent inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
            >
              Try B2B RFQ Matcher
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              href="/dispatch"
              className="mf-btn-secondary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
            >
              Open NCR Dispatch Sim
            </Link>
            <Link
              href="/experiments"
              className="px-2.5 py-2 text-sm font-medium text-[#475569] transition hover:text-[#2563EB]"
            >
              A/B Lab →
            </Link>
          </div>

          {/* Live Verified Benchmark Strip */}
          <div className="grid grid-cols-3 gap-4 border-t border-[#E3E8EF] pt-5">
            <div>
              <div className="font-mono text-2xl font-bold text-[#0B1120]">
                <AnimatedNumber value={100} suffix="%" />
              </div>
              <div className="mt-0.5 text-xs text-[#64748B]">
                Slot accuracy (25 NCR cases)
              </div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-[#059669]">
                <AnimatedNumber value={-215.5} decimals={1} suffix="s" />
              </div>
              <div className="mt-0.5 text-xs text-[#64748B]">
                p95 surge wait via batching
              </div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-[#2563EB]">
                <AnimatedNumber value={15.7} decimals={1} suffix="ms" />
              </div>
              <div className="mt-0.5 text-xs text-[#64748B]">
                Deterministic NLU p95
              </div>
            </div>
          </div>
        </div>

        {/* Right: Interactive Animated Obsidian NCR Command Preview */}
        <div className="mf-obsidian p-5 lg:col-span-6 mf-fade-up mf-stagger-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-mono text-[11px] font-medium tracking-wider text-slate-300">
                LIVE NCR ENGINE PREVIEW
              </span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900/90 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPreviewMode("dispatch")}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  previewMode === "dispatch"
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                02 · Batched Dispatch
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode("rfq")}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  previewMode === "rfq"
                    ? "bg-blue-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                01 · B2B RFQ Match
              </button>
            </div>
          </div>

          {previewMode === "dispatch" ? (
            <div className="space-y-4">
              <svg
                viewBox="0 0 500 250"
                className="h-auto w-full rounded-xl border border-slate-800 bg-[#080d19]"
              >
                <defs>
                  <pattern id="heroGrid" width="25" height="25" patternUnits="userSpaceOnUse">
                    <path d="M 25 0 L 0 0 0 25" fill="none" stroke="#131d31" strokeWidth="0.8" />
                  </pattern>
                </defs>
                <rect width="500" height="250" fill="url(#heroGrid)" />

                {/* Yamuna curve */}
                <path
                  d="M 310 0 C 318 75, 326 140, 344 250"
                  fill="none"
                  stroke="#38bdf8"
                  strokeOpacity="0.22"
                  strokeWidth="14"
                />
                <text x="326" y="28" fill="#38bdf8" fillOpacity="0.55" fontSize="8" fontFamily="monospace">
                  YAMUNA
                </text>

                {/* NCR Corridor Links */}
                <line x1="150" y1="56" x2="255" y2="112" stroke="#1e293b" strokeWidth="2.5" />
                <line x1="255" y1="112" x2="405" y2="124" stroke="#1e293b" strokeWidth="2.5" />
                <line x1="115" y1="130" x2="255" y2="112" stroke="#1e293b" strokeWidth="2.5" />
                <line x1="145" y1="198" x2="255" y2="112" stroke="#1e293b" strokeWidth="2.5" />
                <line x1="315" y1="196" x2="255" y2="112" stroke="#1e293b" strokeWidth="2.5" />
                <line x1="315" y1="196" x2="405" y2="124" stroke="#1e293b" strokeWidth="2.5" />

                {/* Animated Bipartite Assignment Vectors */}
                <path
                  id="vec1"
                  d="M 150 56 L 255 112"
                  fill="none"
                  stroke="#60a5fa"
                  strokeWidth="2.2"
                  className="mf-flow-line"
                />
                <circle r="3.2" fill="#60a5fa">
                  <animateMotion dur="2.1s" repeatCount="indefinite" path="M 150 56 L 255 112" />
                </circle>

                <path
                  id="vec2"
                  d="M 405 124 L 315 196"
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="2.2"
                  className="mf-flow-line"
                />
                <circle r="3.2" fill="#34d399">
                  <animateMotion dur="2.5s" repeatCount="indefinite" path="M 405 124 L 315 196" />
                </circle>

                <path
                  id="vec3"
                  d="M 115 130 L 145 198"
                  fill="none"
                  stroke="#60a5fa"
                  strokeWidth="2"
                  className="mf-flow-line"
                />
                <circle r="3" fill="#60a5fa">
                  <animateMotion dur="1.9s" repeatCount="indefinite" path="M 115 130 L 145 198" />
                </circle>

                {/* Surge Pulse at Connaught Place */}
                <circle cx="255" cy="112" r="20" fill="none" stroke="#fb7185" strokeWidth="1.4" className="mf-radar-ring" />

                {/* Hub Nodes */}
                {[
                  { id: "Z1", name: "Bawana", x: 150, y: 56, c: "#34d399" },
                  { id: "Z2", name: "Connaught Pl.", x: 255, y: 112, c: "#fb7185" },
                  { id: "Z3", name: "Noida Sec-62", x: 405, y: 124, c: "#60a5fa" },
                  { id: "Z4", name: "Mayapuri", x: 115, y: 130, c: "#34d399" },
                  { id: "Z5", name: "Gurugram", x: 145, y: 198, c: "#60a5fa" },
                  { id: "Z6", name: "Okhla · FBD", x: 315, y: 196, c: "#fbbf24" },
                ].map((n) => (
                  <g key={n.id}>
                    <circle cx={n.x} cy={n.y} r="15" fill="#0f172a" stroke={n.c} strokeWidth="1.8" />
                    <text x={n.x} y={n.y + 3} textAnchor="middle" fill="#ffffff" fontSize="8.5" fontWeight="700">
                      {n.id}
                    </text>
                    <text x={n.x} y={n.y + 27} textAnchor="middle" fill="#cbd5e1" fontSize="8.5" fontWeight="500">
                      {n.name}
                    </text>
                  </g>
                ))}
              </svg>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs">
                <span className="text-slate-300">
                  Kuhn-Munkres 8s batch solver across 6 NCR hubs
                </span>
                <Link href="/dispatch" className="font-mono font-semibold text-blue-400 hover:text-blue-300">
                  Run Interactive Sim →
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-800 bg-[#080d19] p-4 text-xs">
              <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3">
                <div className="font-mono text-[10px] uppercase text-slate-400">Buyer Hinglish Input</div>
                <div className="mt-1 font-mono text-sm text-white">
                  &ldquo;Bhai 1.5 ton foodgrade PP granuels Noida mein chahiye&rdquo;
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 font-mono">
                {[
                  ["Product", "PP granules"],
                  ["Spec", "food-grade"],
                  ["Normalized", "1,500 kg"],
                  ["NCR Hub", "Noida"],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
                    <div className="text-[10px] text-slate-400">{k}</div>
                    <div className="mt-0.5 font-semibold text-emerald-400">{v}</div>
                  </div>
                ))}
              </div>
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-950/25 px-3 py-2">
                  <div>
                    <span className="font-semibold text-white">01 · Manesar Precision Polymers</span>
                    <span className="ml-2 text-slate-400">Gurugram → Noida · 2d lead</span>
                  </div>
                  <span className="font-mono font-bold text-emerald-400">91.4 / 100</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
                  <div>
                    <span className="font-semibold text-slate-200">02 · Bawana Apex Polymers</span>
                    <span className="ml-2 text-slate-400">Bawana → Noida · 1d lead</span>
                  </div>
                  <span className="font-mono font-semibold text-blue-400">89.8 / 100</span>
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <Link href="/procurement" className="font-mono font-semibold text-blue-400 hover:text-blue-300">
                  Test Your Own RFQ →
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Two Distinct Marketplace Environments */}
      <section className="grid gap-6 md:grid-cols-2">
        <Link
          href="/procurement"
          className="group mf-panel mf-panel-interactive flex flex-col justify-between p-6"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="rounded-md bg-[#EFF6FF] px-2.5 py-1 font-mono text-xs font-semibold text-[#2563EB]">
                Engine 01 · Asynchronous B2B
              </span>
              <span className="font-mono text-xs text-[#64748B] transition-transform group-hover:translate-x-1">
                Open Workbench →
              </span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-[#0B1120]">
              Buyer &amp; Supplier Intelligence
            </h2>
            <p className="text-sm leading-relaxed text-[#475569]">
              Parses English, Hindi, and Hinglish industrial enquiries, handles mid-session mind changes, gates ineligible MOQ/capacity/hub mismatches, and ranks 22 Delhi NCR manufacturers across 7 transparent weights.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 border-t border-[#E3E8EF] pt-4 font-mono text-[11px] text-[#64748B]">
            <span>Bawana</span>·<span>Okhla</span>·<span>Noida</span>·<span>Mayapuri</span>·<span>Gurugram</span>·<span>Faridabad</span>
          </div>
        </Link>

        <Link
          href="/dispatch"
          className="group mf-panel mf-panel-interactive flex flex-col justify-between p-6"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="rounded-md bg-[#ECFDF5] px-2.5 py-1 font-mono text-xs font-semibold text-[#059669]">
                Engine 02 · Synchronous Dispatch
              </span>
              <span className="font-mono text-xs text-[#64748B] transition-transform group-hover:translate-x-1">
                Open Simulator →
              </span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-[#0B1120]">
              Delhi NCR Supply-Demand Simulator
            </h2>
            <p className="text-sm leading-relaxed text-[#475569]">
              Discrete-event priority-queue simulation comparing Greedy Nearest-Partner dispatch against Batched Kuhn-Munkres Bipartite Matching across 7 NCR traffic, monsoon, and surge scenarios.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 border-t border-[#E3E8EF] pt-4 font-mono text-[11px] text-[#64748B]">
            <span>Animated NCR Map</span>·<span>Playback Scrubber</span>·<span>Zone p95 Equity</span>·<span>Deficit Bonuses</span>
          </div>
        </Link>
      </section>

      {/* Product Management & Algorithmic Insights */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight text-[#0B1120]">
            Core Marketplace Decisions Modeled
          </h2>
          <Link href="/experiments" className="text-xs font-semibold text-[#2563EB] hover:underline">
            Verify in Paired-Seed A/B Lab →
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {CASE_INSIGHTS.map((item, idx) => (
            <div
              key={item.title}
              className={`mf-panel mf-panel-interactive p-5 mf-fade-up mf-stagger-${idx + 1}`}
            >
              <div className="inline-block rounded bg-[#F1F5F9] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                {item.tag}
              </div>
              <h3 className="mt-2.5 text-sm font-bold leading-snug text-[#0B1120]">
                {item.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#475569]">{item.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
