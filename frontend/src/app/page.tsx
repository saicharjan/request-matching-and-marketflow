"use client";

import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BipartiteSandbox } from "@/components/BipartiteSandbox";
import { CityZoneMap } from "@/components/CityZoneMap";
import { ClosingManifestBand } from "@/components/ClosingManifestBand";
import { DrawnCorridorStage } from "@/components/DrawnCorridorStage";
import { ScrollReveal } from "@/components/MotionPrimitives";
import { NcrEditorialHero } from "@/components/NcrEditorialHero";
import { apiFetch } from "@/lib/api";
import type { SimulationRunResponse, ZoneInfo } from "@/lib/types";

const MODULE_ROWS = [
  {
    num: "01",
    title: "Buyer & Supplier Intelligence",
    meta: "100% slot extraction · 100% Recall@5 · 15.7 ms p95",
    metaColor: "text-[#166534]",
    desc: "Parses noisy English, Hindi, and Hinglish industrial RFQs with unit conversion and negation handling, clarifies missing fields, enforces MOQ and NCR hub serviceability, and ranks suppliers across seven tunable weights.",
    href: "/procurement",
    cta: "Open RFQ matcher",
  },
  {
    num: "02",
    title: "Real-Time 3D NCR Dispatch",
    meta: "-247.9s p95 surge wait · 6 NCR hubs · 7 scenarios",
    metaColor: "text-[#E0441A]",
    desc: "Discrete-event Python heapq simulation across Delhi NCR's true coordinates. Compares greedy nearest-partner dispatch against 8-second batched Kuhn-Munkres bipartite matching on identical seeds with physical bonus repositioning.",
    href: "/dispatch",
    cta: "Open dispatch map",
  },
  {
    num: "03",
    title: "Paired-Seed A/B Lab & Benchmarks",
    meta: "25 adversarial NCR profiles · Multi-seed variance",
    metaColor: "text-[#4A4945]",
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
    <div className="bg-[#EBE8E1] text-[#141413]">
      {/* Stage 1: Pinned 185svh Hasselblad Editorial Hero + Scroll Zoom & Hairline Trajectory */}
      <NcrEditorialHero />

      {/* Stage 2: Interactive Draggable Kuhn-Munkres vs Greedy Blueprint Sandbox */}
      <section
        id="solver-sandbox"
        className="mx-auto max-w-[1400px] space-y-6 px-4 py-20 sm:px-8"
      >
        <ScrollReveal className="grid gap-6 lg:grid-cols-12 lg:items-end">
          <div className="space-y-2 lg:col-span-7">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E0441A]">
              Live Algorithm Playground
            </p>
            <h2 className="font-display text-[clamp(28px,4.2vw,50px)] font-bold leading-[1.0] text-[#141413]">
              Grab a van. Break greedy matching yourself.
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#4A4945] lg:col-span-5">
            Drag any carbon delivery van or safety-orange order across the Delhi NCR schematic
            below. Toggle between <strong>Kuhn-Munkres Optimal</strong> and{" "}
            <strong>Greedy Nearest</strong> to see total fleet deadhead distance re-solve live at
            60fps.
          </p>
        </ScrollReveal>

        <ScrollReveal delay={0.06}>
          <BipartiteSandbox />
        </ScrollReveal>
      </section>

      {/* Stage 3: High-Contrast Matte Carbon Band — Live 3D Satellite Delhi NCR Map */}
      <section
        id="satellite-stage"
        className="border-t border-b border-[#2B2B28] bg-[#141413] py-20 text-[#EBE8E1]"
      >
        <div className="mx-auto max-w-[1400px] space-y-5 px-4 sm:px-8">
          <ScrollReveal className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E0441A]">
                Live Satellite Geospatial Layer
              </p>
              <h2 className="font-display text-[clamp(28px,4.2vw,50px)] font-bold leading-[1.0] text-[#EBE8E1]">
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
                className="rounded-full border border-[#EBE8E1]/25 px-4 py-2 text-xs font-medium text-[#EBE8E1] transition hover:border-[#EBE8E1] hover:bg-[#EBE8E1] hover:text-[#141413] disabled:opacity-50"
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs text-[#A9A396]">
            <p className="leading-relaxed">
              {previewRun ? (
                <>
                  Active overlay:{" "}
                  <strong className="font-semibold text-[#EBE8E1]">
                    {previewRun.algorithm === "batched"
                      ? "Batched Bipartite (8s)"
                      : "Greedy Nearest"}
                  </strong>{" "}
                  on Connaught Place surge ·{" "}
                  <span className="font-mono text-[#EBE8E1]">
                    {(previewRun.metrics.match_completion_rate * 100).toFixed(1)}% completion
                  </span>{" "}
                  ·{" "}
                  <span className="font-mono text-[#E0441A]">
                    {Math.round(previewRun.metrics.p95_pickup_wait_s)}s p95 wait
                  </span>
                </>
              ) : (
                <>
                  Real Esri World Imagery over Rohini, Connaught Place, Noida Sec-62, Mayapuri,
                  Udyog Vihar, and Okhla. Click any 3D extruded hub tower to fly in and inspect
                  telemetry.
                </>
              )}
            </p>
            <Link
              href="/dispatch"
              className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#E0441A] hover:text-[#EBE8E1] transition"
            >
              Full replay scrubber &amp; 7 scenarios <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Stage 4: Pinned 240svh Self-Drawing Blueprint Corridor (Zero Info Boxes) */}
      <DrawnCorridorStage />

      {/* Stage 5: Clean Editorial Module Index Rows (Zero Boxed Cards) */}
      <section className="mx-auto max-w-[1400px] space-y-6 px-4 py-24 sm:px-8">
        <ScrollReveal className="space-y-2">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#74716B]">
            Platform Modules
          </p>
          <h2 className="font-display text-[clamp(28px,4vw,46px)] font-bold leading-[1.04] text-[#141413]">
            Two separate engines, one architectural workbench
          </h2>
        </ScrollReveal>

        <div className="divide-y divide-[#CFCAC0] border-t border-b border-[#CFCAC0]">
          {MODULE_ROWS.map((row) => (
            <motion.div
              key={row.num}
              whileHover={{ x: 8 }}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
              className="group grid gap-4 py-8 lg:grid-cols-12 lg:items-baseline"
            >
              <div className="font-mono text-xs font-semibold text-[#74716B] lg:col-span-1">
                {row.num}
              </div>
              <div className="lg:col-span-4">
                <h3 className="font-display text-2xl font-bold text-[#141413] group-hover:text-[#E0441A] transition-colors">
                  {row.title}
                </h3>
                <p className={`mt-1.5 font-mono text-[11px] font-medium ${row.metaColor}`}>
                  {row.meta}
                </p>
              </div>
              <p className="text-sm leading-relaxed text-[#4A4945] lg:col-span-5">{row.desc}</p>
              <div className="lg:col-span-2 lg:text-right">
                <Link
                  href={row.href}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#141413] group-hover:text-[#E0441A] transition"
                >
                  {row.cta}
                  <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Stage 6: Matte Carbon Closing Manifest + Edge-to-Edge Measured MARKETFLOW */}
      <ClosingManifestBand />
    </div>
  );
}
