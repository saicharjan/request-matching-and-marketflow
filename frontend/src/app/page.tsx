"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CityZoneMap } from "@/components/CityZoneMap";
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
    body: "During a Connaught Place or Okhla surge, greedy nearest-driver assignment strands nearby orders into long cross-corridor pickups. Holding requests for an 8-second Kuhn-Munkres bipartite batch cuts p95 tail wait by over 3.5 minutes on the same fleet.",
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
    <div className="space-y-16 pb-8">
      {/* Editorial Masthead — Pure typography, zero boxed cards */}
      <section className="grid gap-8 pt-2 lg:grid-cols-12 lg:items-end mf-fade-up">
        <div className="space-y-5 lg:col-span-8">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#64748B]">
            Delhi NCR · Procurement &amp; Dispatch Intelligence
          </p>
          <h1 className="font-serif text-[44px] leading-[1.04] tracking-tight text-[#0B1120] sm:text-[58px]">
            Qualify messy demand.{" "}
            <span className="italic text-[#2563EB]">Allocate scarce supply.</span>
          </h1>
          <p className="max-w-[60ch] text-[16px] leading-[1.65] text-[#475569]">
            MarketFlow studies two distinct marketplace matching problems across Delhi NCR&apos;s
            six industrial hubs — Rohini, Connaught Place, Noida Sec-62, Mayapuri, Udyog Vihar,
            and Okhla — inside one modular platform: asynchronous B2B supplier discovery and
            real-time batched fleet dispatch.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
          <Link
            href="/procurement"
            className="mf-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
          >
            B2B RFQ Matcher
            <span aria-hidden="true">→</span>
          </Link>
          <Link
            href="/dispatch"
            className="mf-btn-secondary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
          >
            NCR Dispatch Sim
          </Link>
        </div>
      </section>

      {/* Live Satellite Delhi NCR Map Canvas */}
      <section className="space-y-3 mf-fade-up mf-stagger-2">
        <CityZoneMap
          zones={previewRun?.zones ?? zones}
          zoneMetrics={previewRun?.metrics.zone_metrics ?? []}
          partners={previewRun?.partners ?? []}
          segments={previewRun?.segments ?? []}
          requests={previewRun?.requests_sample ?? []}
          algorithm={previewRun?.algorithm ?? "batched"}
          spikeZone="Z2"
          heightClass="h-[460px] sm:h-[540px]"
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
                Real satellite imagery of Delhi NCR&apos;s six industrial catchments. Click any hub
                to inspect or overlay a live 60-minute surge dispatch directly on the map.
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
      </section>

      {/* Two Engines — Clean Horizontal Typographic Lines (Zero Boxes) */}
      <section className="space-y-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#64748B]">
          Two Separate Matching Engines
        </p>

        <div className="divide-y divide-[#E3E8EF] border-t border-b border-[#E3E8EF]">
          <div className="grid gap-4 py-7 lg:grid-cols-12 lg:items-baseline">
            <div className="font-mono text-xs text-[#64748B] lg:col-span-1">01</div>
            <div className="lg:col-span-4">
              <h2 className="font-serif text-2xl tracking-tight text-[#0B1120]">
                Buyer &amp; Supplier Intelligence
              </h2>
              <p className="mt-1 font-mono text-[11px] text-[#059669]">
                100% slot extraction · 100% Recall@5 · 15.7 ms p95
              </p>
            </div>
            <p className="text-sm leading-relaxed text-[#475569] lg:col-span-5">
              Parses noisy English, Hindi, and Hinglish industrial RFQs with unit conversion and
              negation handling, asks targeted clarifications when fields are missing, filters
              strictly on MOQ and NCR serviceability, and ranks eligible suppliers across seven
              tunable weights.
            </p>
            <div className="lg:col-span-2 lg:text-right">
              <Link
                href="/procurement"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline"
              >
                Open module →
              </Link>
            </div>
          </div>

          <div className="grid gap-4 py-7 lg:grid-cols-12 lg:items-baseline">
            <div className="font-mono text-xs text-[#64748B] lg:col-span-1">02</div>
            <div className="lg:col-span-4">
              <h2 className="font-serif text-2xl tracking-tight text-[#0B1120]">
                Real-Time NCR Dispatch Simulator
              </h2>
              <p className="mt-1 font-mono text-[11px] text-[#2563EB]">
                -235s p95 surge wait · 6 NCR hubs · 7 scenarios
              </p>
            </div>
            <p className="text-sm leading-relaxed text-[#475569] lg:col-span-5">
              Discrete-event Python heapq simulation across Delhi NCR&apos;s real coordinates.
              Compares greedy nearest-partner dispatch against 8-second batched Kuhn-Munkres
              bipartite matching on identical seeds, including driver rejections, cancellations, and
              deficit repositioning bonuses.
            </p>
            <div className="lg:col-span-2 lg:text-right">
              <Link
                href="/dispatch"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline"
              >
                Open module →
              </Link>
            </div>
          </div>

          <div className="grid gap-4 py-7 lg:grid-cols-12 lg:items-baseline">
            <div className="font-mono text-xs text-[#64748B] lg:col-span-1">03</div>
            <div className="lg:col-span-4">
              <h2 className="font-serif text-2xl tracking-tight text-[#0B1120]">
                Paired-Seed A/B Lab &amp; Benchmarks
              </h2>
              <p className="mt-1 font-mono text-[11px] text-[#64748B]">
                25 adversarial RFQ profiles · Multi-seed variance
              </p>
            </div>
            <p className="text-sm leading-relaxed text-[#475569] lg:col-span-5">
              Runs both dispatch algorithms on identical random arrival streams across multiple
              seeds so gains reflect allocation quality rather than random luck, alongside the
              25-case multilingual procurement evaluation suite.
            </p>
            <div className="lg:col-span-2 lg:text-right">
              <Link
                href="/experiments"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline"
              >
                Open A/B lab →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Marketplace Principles — Stacked Text Lines, No Cards */}
      <section className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#64748B]">
            Product Thesis
          </p>
          <h2 className="font-serif text-3xl leading-tight tracking-tight text-[#0B1120]">
            Four marketplace failure modes this platform isolates.
          </h2>
          <p className="text-sm leading-relaxed text-[#64748B]">
            Every feature exists to test a measurable hypothesis rather than decorate a dashboard.
          </p>
        </div>

        <div className="divide-y divide-[#E3E8EF] border-t border-[#E3E8EF] lg:col-span-8">
          {PRINCIPLES.map((item) => (
            <div key={item.num} className="grid gap-2 py-5 sm:grid-cols-12 sm:gap-4">
              <div className="font-mono text-xs text-[#64748B] sm:col-span-1 pt-0.5">
                {item.num}
              </div>
              <div className="space-y-1.5 sm:col-span-11">
                <h3 className="text-[15px] font-semibold tracking-tight text-[#0B1120]">
                  {item.heading}
                </h3>
                <p className="text-sm leading-relaxed text-[#475569]">{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
