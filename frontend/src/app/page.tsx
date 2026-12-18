"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CityZoneMap } from "@/components/CityZoneMap";
import { ScrollReveal } from "@/components/MotionPrimitives";
import { NcrFlow3D } from "@/components/NcrFlow3D";
import { apiFetch } from "@/lib/api";
import type { SimulationRunResponse, ZoneInfo } from "@/lib/types";

const PRINCIPLES = [
  {
    num: "01",
    heading: "Hard operational eligibility before semantic ranking",
    body: "When a buyer types '500 kg nahi 2 ton foodgrade PP Noida', keyword similarity alone surfaces 50-kg traders and out-of-region brokers. Enforcing MOQ, capacity, specification match, and Delhi NCR serviceability first eliminates dead enquiries before scoring even begins.",
  },
  {
    num: "02",
    heading: "Enquiry responsiveness is not fulfilment reliability",
    body: "Traders frequently reply to 95% of RFQs within minutes while missing grade consistency or dispatch dates; specialized manufacturers reply slower but deliver on spec. Modeling response probability separately from reliability keeps dependable suppliers ahead.",
  },
  {
    num: "03",
    heading: "The closest vehicle is not always the best match",
    body: "During a Connaught Place or Okhla surge, greedy nearest-driver assignment strands nearby orders into long cross-corridor pickups. Holding requests for an 8-second Kuhn-Munkres bipartite batch cuts p95 tail wait by over 4 minutes on the same fleet.",
  },
  {
    num: "04",
    heading: "City-wide averages mask starved industrial hubs",
    body: "A dispatch policy can lower mean pickup ETA across Delhi NCR while letting Udyog Vihar or Okhla degrade past cancellation thresholds. Measuring p90 and p95 wait per hub makes geographic trade-offs explicit.",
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
      // keep map interactive even if preview request fails
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="space-y-20 pb-12">
      {/* Hero: Architectural Space Grotesk Typography + Interactive 3D WebGL Lattice */}
      <section className="grid gap-10 pt-4 lg:grid-cols-12 lg:items-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-6 lg:col-span-6"
        >
          <p className="font-mono text-xs text-[#64748B]">
            Delhi NCR · Industrial Procurement &amp; Dispatch Workbench
          </p>

          <h1 className="font-display text-[42px] font-semibold leading-[1.03] text-[#0B1120] sm:text-[56px]">
            Qualify messy demand.{" "}
            <span className="text-[#2563EB]">Allocate scarce supply.</span>
          </h1>

          <p className="max-w-[54ch] text-[16px] leading-[1.68] text-[#475569]">
            MarketFlow models two separate two-sided matching engines across Delhi NCR&apos;s six
            industrial hubs — Rohini, Connaught Place, Noida Sec-62, Mayapuri, Udyog Vihar, and
            Okhla — pairing multilingual B2B supplier discovery with real-time Kuhn-Munkres batched
            dispatch.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
              <Link
                href="/procurement"
                className="mf-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
              >
                B2B RFQ Matcher
                <span aria-hidden="true">→</span>
              </Link>
            </motion.div>
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
              <Link
                href="/dispatch"
                className="mf-btn-secondary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
              >
                NCR Dispatch Sim
              </Link>
            </motion.div>
            <Link
              href="/experiments"
              className="px-2 py-2 text-sm font-medium text-[#475569] transition hover:text-[#2563EB]"
            >
              A/B Lab →
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[#E3E8EF] pt-5 font-mono text-xs text-[#475569]">
            <span>
              <strong className="font-semibold text-[#0B1120]">100%</strong> slot accuracy (25 NCR
              cases)
            </span>
            <span className="text-[#CBD5E1]">·</span>
            <span>
              <strong className="font-semibold text-[#059669]">-247.9s</strong> p95 surge wait
            </span>
            <span className="text-[#CBD5E1]">·</span>
            <span>
              <strong className="font-semibold text-[#2563EB]">15.7ms</strong> NLU p95
            </span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-6"
        >
          <NcrFlow3D />
        </motion.div>
      </section>

      {/* Live 3D Satellite Delhi NCR Map Canvas */}
      <ScrollReveal className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold text-[#0B1120]">
            Delhi NCR 3D Satellite Corridor View
          </h2>
          <span className="font-mono text-xs text-[#64748B]">
            Real Esri imagery · Click any hub to fly in
          </span>
        </div>

        <CityZoneMap
          zones={previewRun?.zones ?? zones}
          zoneMetrics={previewRun?.metrics.zone_metrics ?? []}
          partners={previewRun?.partners ?? []}
          segments={previewRun?.segments ?? []}
          requests={previewRun?.requests_sample ?? []}
          algorithm={previewRun?.algorithm ?? "batched"}
          spikeZone="Z2"
          heightClass="h-[460px] sm:h-[560px]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E8EF] pb-4 text-xs text-[#475569]">
          <p className="leading-relaxed">
            {previewRun ? (
              <>
                Live preview:{" "}
                <strong className="font-semibold text-[#0B1120]">
                  {previewRun.algorithm === "batched" ? "Batched Bipartite (8s)" : "Greedy Nearest"}
                </strong>{" "}
                on Connaught Place surge ·{" "}
                <span className="font-mono text-[#0B1120]">
                  {(previewRun.metrics.match_completion_rate * 100).toFixed(1)}% completion
                </span>{" "}
                ·{" "}
                <span className="font-mono text-[#059669]">
                  {Math.round(previewRun.metrics.p95_pickup_wait_s)}s p95 wait
                </span>
              </>
            ) : (
              <>
                Six real Delhi NCR industrial catchments with extruded 3D load towers. Overlay a
                60-minute surge directly on the satellite map below.
              </>
            )}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void runQuickPreview("batched")}
              disabled={simulating}
              className="font-mono text-xs font-semibold text-[#2563EB] hover:underline disabled:opacity-50"
            >
              {simulating ? "Simulating..." : "Overlay Batched Surge →"}
            </button>
            <span className="text-[#CBD5E1]">|</span>
            <button
              type="button"
              onClick={() => void runQuickPreview("nearest")}
              disabled={simulating}
              className="font-mono text-xs font-medium text-[#64748B] hover:text-[#0B1120] hover:underline disabled:opacity-50"
            >
              Compare Greedy
            </button>
          </div>
        </div>
      </ScrollReveal>

      {/* Two Engines — Horizontal Typographic Lines, Zero Boxes */}
      <ScrollReveal className="space-y-3">
        <p className="font-mono text-xs text-[#64748B]">Platform Architecture</p>

        <div className="divide-y divide-[#E3E8EF] border-t border-b border-[#E3E8EF]">
          {[
            {
              num: "01",
              title: "Buyer & Supplier Intelligence",
              meta: "100% slot extraction · 100% Recall@5 · 15.7 ms p95",
              metaColor: "text-[#059669]",
              desc: "Parses noisy English, Hindi, and Hinglish industrial RFQs with unit conversion and negation handling, asks targeted clarifications when fields are missing, filters strictly on MOQ and NCR serviceability, and ranks eligible suppliers across seven tunable weights.",
              href: "/procurement",
              cta: "Open RFQ matcher →",
            },
            {
              num: "02",
              title: "Real-Time NCR Dispatch Simulator",
              meta: "-247.9s p95 surge wait · 6 NCR hubs · 7 scenarios",
              metaColor: "text-[#2563EB]",
              desc: "Discrete-event Python heapq simulation across Delhi NCR's real coordinates. Compares greedy nearest-partner dispatch against 8-second batched Kuhn-Munkres bipartite matching on identical seeds, including driver rejections, cancellations, and physical deficit repositioning.",
              href: "/dispatch",
              cta: "Open dispatch map →",
            },
            {
              num: "03",
              title: "Paired-Seed A/B Lab & Benchmarks",
              meta: "25 adversarial RFQ profiles · Multi-seed variance",
              metaColor: "text-[#64748B]",
              desc: "Runs both dispatch algorithms on identical random arrival streams across multiple seeds so gains reflect allocation quality rather than random luck, alongside the 25-case multilingual procurement evaluation suite.",
              href: "/experiments",
              cta: "Open A/B lab →",
            },
          ].map((row) => (
            <motion.div
              key={row.num}
              whileHover={{ x: 6 }}
              transition={{ type: "spring", stiffness: 400, damping: 32 }}
              className="grid gap-4 py-7 lg:grid-cols-12 lg:items-baseline"
            >
              <div className="font-mono text-xs text-[#64748B] lg:col-span-1">{row.num}</div>
              <div className="lg:col-span-4">
                <h2 className="font-display text-2xl font-semibold text-[#0B1120]">{row.title}</h2>
                <p className={`mt-1 font-mono text-[11px] ${row.metaColor}`}>{row.meta}</p>
              </div>
              <p className="text-sm leading-relaxed text-[#475569] lg:col-span-5">{row.desc}</p>
              <div className="lg:col-span-2 lg:text-right">
                <Link
                  href={row.href}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline"
                >
                  {row.cta}
                </Link>
              </div>
            </motion.div>
          ))}
        </div>
      </ScrollReveal>

      {/* Marketplace Principles — Stacked Text Lines, Zero Cards */}
      <ScrollReveal className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-4">
          <p className="font-mono text-xs text-[#64748B]">Product Thesis</p>
          <h2 className="font-display text-3xl font-semibold leading-tight text-[#0B1120]">
            Four marketplace failure modes this platform isolates
          </h2>
          <p className="text-sm leading-relaxed text-[#64748B]">
            Every feature exists to test a measurable operational hypothesis across Delhi NCR.
          </p>
        </div>

        <div className="divide-y divide-[#E3E8EF] border-t border-[#E3E8EF] lg:col-span-8">
          {PRINCIPLES.map((item, idx) => (
            <ScrollReveal
              key={item.num}
              delay={idx * 0.06}
              y={12}
              className="grid gap-2 py-5 sm:grid-cols-12 sm:gap-4"
            >
              <div className="pt-0.5 font-mono text-xs text-[#64748B] sm:col-span-1">
                {item.num}
              </div>
              <div className="space-y-1.5 sm:col-span-11">
                <h3 className="font-display text-[17px] font-semibold text-[#0B1120]">
                  {item.heading}
                </h3>
                <p className="text-sm leading-relaxed text-[#475569]">{item.body}</p>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </ScrollReveal>
    </div>
  );
}
