"use client";

import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CityZoneMap } from "@/components/CityZoneMap";
import { ClosingShaderBand } from "@/components/ClosingShaderBand";
import { DrawnCorridorStage } from "@/components/DrawnCorridorStage";
import { ScrollReveal } from "@/components/MotionPrimitives";
import { NcrHeroStage3D } from "@/components/NcrHeroStage3D";
import { apiFetch } from "@/lib/api";
import type { SimulationRunResponse, ZoneInfo } from "@/lib/types";

const MODULE_ROWS = [
  {
    num: "01",
    title: "Buyer & Supplier Intelligence",
    meta: "100% slot extraction · 100% Recall@5 · 15.7 ms p95",
    metaColor: "text-emerald-400",
    desc: "Parses noisy English, Hindi, and Hinglish industrial RFQs with unit conversion and negation handling, clarifies missing fields, enforces MOQ and NCR hub serviceability, and ranks suppliers across seven tunable weights.",
    href: "/procurement",
    cta: "Open RFQ matcher",
  },
  {
    num: "02",
    title: "Real-Time 3D NCR Dispatch",
    meta: "-247.9s p95 surge wait · 6 NCR hubs · 7 scenarios",
    metaColor: "text-sky-400",
    desc: "Discrete-event Python heapq simulation across Delhi NCR's true coordinates. Compares greedy nearest-partner dispatch against 8-second batched Kuhn-Munkres bipartite matching on identical seeds with physical bonus repositioning.",
    href: "/dispatch",
    cta: "Open dispatch map",
  },
  {
    num: "03",
    title: "Paired-Seed A/B Lab & Benchmarks",
    meta: "25 adversarial NCR profiles · Multi-seed variance",
    metaColor: "text-amber-400",
    desc: "Feeds identical partner fleets and arrival streams into both algorithms across multiple random seeds to isolate allocation gains from variance, alongside the 25-case multilingual procurement suite.",
    href: "/experiments",
    cta: "Open A/B lab",
  },
];

export default function OverviewPage() {
  const [zones, setZones] = useState<ZoneInfo[]>([]);
  const [previewRun, setPreviewRun] = useState<SimulationRunResponse | null>(null);
  const [simulating, setSimulating] = useState(false);

  useEffect(() => {
    apiFetch<{ zones: ZoneInfo[] }>("/api/v1/simulator/zones")
      .then((res) => setZones(res.zones))
      .catch(() => {});
  }, []);

  async function runQuickPreview(algo: "batched" | "nearest") {
    setSimulating(true);
    try {
      const res = await apiFetch<SimulationRunResponse>("/api/v1/simulator/run", {
        method: "POST",
        body: JSON.stringify({
          scenario_id: "demand_spike",
          algorithm: algo,
          seed: 42,
          batch_window_seconds: 8,
          incentive_enabled: false,
          incentive_bonus: 0,
        }),
      });
      setPreviewRun(res);
    } catch {
      // keep interactive satellite map operational
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="bg-[#05070C] text-[#F8FAFC]">
      {/* Stage 1: Pinned 220svh Full-Bleed Three.js 3D WebGL Camera Flight & Solver Morph */}
      <NcrHeroStage3D />

      {/* Stage 2: Full-Width Real 3D Satellite Delhi NCR Corridor Map */}
      <section
        id="satellite-stage"
        className="mx-auto max-w-[1380px] space-y-5 px-4 py-20 sm:px-8"
      >
        <ScrollReveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#60A5FA]">
              Live Satellite Geospatial Layer
            </p>
            <h2 className="font-display text-[clamp(28px,4.2vw,50px)] font-semibold leading-[1.02] text-white">
              Delhi NCR in 3D satellite perspective
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void runQuickPreview("batched")}
              disabled={simulating}
              className="mf-btn-accent px-4 py-2 text-xs disabled:opacity-50"
            >
              {simulating ? "Simulating 60m NCR..." : "Overlay Batched Surge"}
            </button>
            <button
              type="button"
              onClick={() => void runQuickPreview("nearest")}
              disabled={simulating}
              className="mf-btn-secondary px-4 py-2 text-xs disabled:opacity-50"
            >
              Compare Greedy
            </button>
          </div>
        </ScrollReveal>

        <ScrollReveal delay={0.08}>
          <CityZoneMap
            zones={previewRun?.zones ?? zones}
            zoneMetrics={previewRun?.metrics.zone_metrics ?? []}
            partners={previewRun?.partners ?? []}
            segments={previewRun?.segments ?? []}
            requests={previewRun?.requests_sample ?? []}
            algorithm={previewRun?.algorithm ?? "batched"}
            spikeZone="Z2"
            heightClass="h-[500px] sm:h-[620px]"
          />
        </ScrollReveal>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-5 text-xs text-[#94A3B8]">
          <p className="leading-relaxed">
            {previewRun ? (
              <>
                Active overlay:{" "}
                <strong className="font-semibold text-white">
                  {previewRun.algorithm === "batched" ? "Batched Bipartite (8s)" : "Greedy Nearest"}
                </strong>{" "}
                on Connaught Place surge ·{" "}
                <span className="font-mono text-white">
                  {(previewRun.metrics.match_completion_rate * 100).toFixed(1)}% completion
                </span>{" "}
                ·{" "}
                <span className="font-mono text-emerald-400">
                  {Math.round(previewRun.metrics.p95_pickup_wait_s)}s p95 wait
                </span>
              </>
            ) : (
              <>
                Real Esri World Imagery over Rohini, Connaught Place, Noida Sec-62, Mayapuri, Udyog
                Vihar, and Okhla. Click any 3D extruded hub tower to fly in and inspect telemetry.
              </>
            )}
          </p>
          <Link
            href="/dispatch"
            className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#60A5FA] hover:text-white transition"
          >
            Full replay scrubber &amp; 7 scenarios <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </section>

      {/* Stage 3: Pinned 260svh Self-Drawing Corridor Trajectory (Zero Info Boxes) */}
      <DrawnCorridorStage />

      {/* Stage 4: Clean Editorial Index Rows (Zero Boxed Cards) */}
      <section className="mx-auto max-w-[1380px] space-y-6 px-4 py-24 sm:px-8">
        <ScrollReveal className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#64748B]">
            Platform Modules
          </p>
          <h2 className="font-display text-[clamp(28px,4vw,46px)] font-semibold leading-[1.04] text-white">
            Two separate engines, one unified command surface
          </h2>
        </ScrollReveal>

        <div className="divide-y divide-white/[0.08] border-t border-b border-white/[0.08]">
          {MODULE_ROWS.map((row) => (
            <motion.div
              key={row.num}
              whileHover={{ x: 8 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="group grid gap-4 py-8 lg:grid-cols-12 lg:items-baseline"
            >
              <div className="font-mono text-xs text-[#64748B] lg:col-span-1">{row.num}</div>
              <div className="lg:col-span-4">
                <h3 className="font-display text-2xl font-semibold text-white group-hover:text-[#60A5FA] transition-colors">
                  {row.title}
                </h3>
                <p className={`mt-1.5 font-mono text-[11px] ${row.metaColor}`}>{row.meta}</p>
              </div>
              <p className="text-sm leading-relaxed text-[#94A3B8] lg:col-span-5">{row.desc}</p>
              <div className="lg:col-span-2 lg:text-right">
                <Link
                  href={row.href}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-white group-hover:text-[#60A5FA] transition"
                >
                  {row.cta}
                  <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Stage 5: WebGL2 Drifting Shader Panel + Edge-to-Edge Measured Giant Wordmark */}
      <ClosingShaderBand />
    </div>
  );
}
