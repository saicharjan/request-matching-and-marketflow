"use client";

import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BipartiteSandbox } from "@/components/BipartiteSandbox";
import { CityZoneMap } from "@/components/CityZoneMap";
import { ClosingManifestBand } from "@/components/ClosingManifestBand";
import { DrawnCorridorStage } from "@/components/DrawnCorridorStage";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { MarketFlowCinemaStage } from "@/components/MarketFlowCinemaStage";
import { ScrollReveal } from "@/components/MotionPrimitives";
import { NcrCorridorReel } from "@/components/NcrCorridorReel";
import { NcrDiorama3D } from "@/components/NcrDiorama3D";
import { apiFetch } from "@/lib/api";
import type { SimulationRunResponse, ZoneInfo } from "@/lib/types";

const MODULE_ROWS = [
  {
    num: "01",
    title: "Buyer RFQ Intelligence & Masked Deal Rooms",
    meta: "100% slot extraction · 100% Recall@5 · Anti-Leakage Guard",
    metaColor: "text-[#166534]",
    desc: "Parses noisy English, Hindi, and Hinglish industrial RFQs with unit conversion and negation handling, enforces MOQ & hub eligibility, masks supplier identities until Escrow locks, and scrubs off-platform phone/WhatsApp/UPI leakage server-side.",
    href: "/procurement",
    cta: "Open Buyer RFQ",
    tip: "Open Module 1 to test Hinglish/Hindi extraction, compare masked suppliers, and lock Escrow-protected orders.",
  },
  {
    num: "02",
    title: "Seller Hub · Live Listings & Quote Inbox",
    meta: "Live Supabase SKU publishing · 1.5% Escrow Lock · Observed Telemetry",
    metaColor: "text-[#E0441A]",
    desc: "Lets Delhi NCR factories publish live industrial SKUs, toggle inventory stock in one click, quote incoming masked buyer RFQs with binding ₹ offers, and trigger verified Gate-Pass pickup dispatch—keeping 100% of trade on-platform.",
    href: "/seller",
    cta: "Open Seller Hub",
    tip: "Open the Seller Workbench to list a live Delhi NCR product, reply to incoming buyer RFQs, and dispatch Escrow-locked orders.",
  },
  {
    num: "03",
    title: "Real-Time 3D NCR Dispatch Simulator",
    meta: "-247.9s p95 surge wait · 6 NCR hubs · 7 scenarios",
    metaColor: "text-[#E0441A]",
    desc: "Discrete-event Python heapq simulation across Delhi NCR's true coordinates. Compares greedy nearest-partner dispatch against 8-second batched Kuhn-Munkres bipartite matching on identical seeds with physical bonus repositioning.",
    href: "/dispatch",
    cta: "Open dispatch map",
    tip: "Open Module 2 to run 60-minute Delhi NCR fleet simulations, scrub vehicle playback, and inspect per-hub p95 wait equity.",
  },
  {
    num: "04",
    title: "Paired-Seed A/B Lab & Benchmarks",
    meta: "25 adversarial NCR profiles · Multi-seed variance",
    metaColor: "text-[#4A4945]",
    desc: "Feeds identical partner fleets and arrival streams into both algorithms across multiple random seeds to isolate allocation gains from variance, alongside the 25-case multilingual procurement suite.",
    href: "/experiments",
    cta: "Open A/B lab",
    tip: "Open the Experiment Lab to run 3-to-10 seed paired comparisons and execute the 25-case regression suite.",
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
      {/* Stage 1: Pinned 500svh 4-Act Scroll-Driven 3D Logistics Cinema (Reach-Stacker -> Horizon Split Semi-Truck -> 90° Vertical Expressway -> Rippling Water Carrier) */}
      <MarketFlowCinemaStage />

      {/* Stage 2: KeyShot Daylight 3D PBR Architectural Scale Maquette of Delhi NCR */}
      <section
        id="maquette-3d"
        className="mx-auto max-w-[1400px] space-y-6 px-4 py-20 sm:px-8"
      >
        <ScrollReveal className="grid gap-6 lg:grid-cols-12 lg:items-end">
          <div className="space-y-2 lg:col-span-7">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E0441A]">
              3D Physical Architecture Model · PBR Daylight CAD
            </p>
            <h2 className="font-display text-[clamp(28px,4.2vw,50px)] font-bold leading-[1.0] text-[#141413]">
              Inspect Delhi NCR&apos;s freight corridors in 3D
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#4A4945] lg:col-span-5">
            Drag to rotate 360°, hover any sculpted industrial compound for live p95 specs, lift the
            elevated bridges in <strong>Exploded Cutaway</strong>, and toggle between{" "}
            <strong>Kuhn-Munkres 8s</strong> and <strong>Greedy Nearest</strong> to watch physical
            vans re-route in real time.
          </p>
        </ScrollReveal>

        <ScrollReveal delay={0.06}>
          <NcrDiorama3D />
        </ScrollReveal>
      </section>

      {/* Stage 3: Interactive Draggable 2D Kuhn-Munkres vs Greedy Blueprint Sandbox */}
      <section
        id="solver-sandbox"
        className="mx-auto max-w-[1400px] space-y-6 border-t border-[#CFCAC0] px-4 py-20 sm:px-8"
      >
        <ScrollReveal className="grid gap-6 lg:grid-cols-12 lg:items-end">
          <div className="space-y-2 lg:col-span-7">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E0441A]">
              2D Live Algorithm Playground
            </p>
            <h2 className="font-display text-[clamp(28px,4.2vw,50px)] font-bold leading-[1.0] text-[#141413]">
              Grab a van. Break greedy matching yourself.
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#4A4945] lg:col-span-5">
            Drag any carbon delivery van or safety-orange order across the Delhi NCR schematic
            below. Every drag re-solves the exact Hungarian matrix and Greedy baseline at 60fps.
          </p>
        </ScrollReveal>

        <ScrollReveal delay={0.06}>
          <BipartiteSandbox />
        </ScrollReveal>
      </section>

      {/* Stage 4: Scrolltide Pinned 300svh Horizontal Sideways Editorial Reel */}
      <NcrCorridorReel />

      {/* Stage 5: High-Contrast Matte Carbon Band — Real 3D Satellite Delhi NCR Map */}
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
              <InspectorTooltip
                title="Overlay Batched Surge on Satellite Map"
                description="Executes a real 60-minute Connaught Place surge simulation (seed #42, 8s Kuhn-Munkres batching) via FastAPI and draws all matched vehicle routes over Delhi NCR satellite imagery."
                meta="POST /api/v1/simulator/run"
              >
                <button
                  type="button"
                  onClick={() => void runQuickPreview("batched")}
                  disabled={simulating}
                  className="mf-btn-accent px-4 py-2 text-xs disabled:opacity-50"
                >
                  {simulating ? "Simulating 60m NCR..." : "Overlay Batched Surge"}
                </button>
              </InspectorTooltip>
              <InspectorTooltip
                title="Overlay Greedy Nearest Counterfactual"
                description="Runs the identical seed #42 surge stream using immediate Greedy Nearest dispatch so you can visually compare cross-corridor route sprawl directly on the satellite map."
                meta="Identical-Seed Counterfactual"
              >
                <button
                  type="button"
                  onClick={() => void runQuickPreview("nearest")}
                  disabled={simulating}
                  className="rounded-full border border-[#EBE8E1]/25 px-4 py-2 text-xs font-medium text-[#EBE8E1] transition hover:border-[#EBE8E1] hover:bg-[#EBE8E1] hover:text-[#141413] disabled:opacity-50"
                >
                  Compare Greedy
                </button>
              </InspectorTooltip>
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
            <InspectorTooltip
              title="Open Full Replay Scrubber"
              description="Jump to the dedicated Dispatch Simulator with all 7 Delhi NCR scenarios, timeline event logs, bonus incentives, and minute-by-minute vehicle replay."
              meta="Route: /dispatch"
            >
              <Link
                href="/dispatch"
                className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#E0441A] hover:text-[#EBE8E1] transition"
              >
                Full replay scrubber &amp; 7 scenarios <ArrowUpRight className="size-3.5" />
              </Link>
            </InspectorTooltip>
          </div>
        </div>
      </section>

      {/* Stage 6: Pinned 240svh Self-Drawing Blueprint Corridor (Zero Info Boxes) */}
      <DrawnCorridorStage />

      {/* Stage 7: Clean Editorial Module Index Rows (Zero Boxed Cards) */}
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
                <InspectorTooltip title={row.title} description={row.tip} meta={`Open ${row.href}`}>
                  <Link
                    href={row.href}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#141413] group-hover:text-[#E0441A] transition"
                  >
                    {row.cta}
                    <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </Link>
                </InspectorTooltip>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Stage 8: Matte Carbon Closing Manifest + Edge-to-Edge Measured MARKETFLOW */}
      <ClosingManifestBand />
    </div>
  );
}
