"use client";

import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, ArrowUpRight, BarChart3, RefreshCw, Shield } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { MetricCard } from "@/components/MetricCard";
import { isAdminAuthenticated } from "@/lib/admin";
import { apiFetch } from "@/lib/api";
import type { SimulationMetrics } from "@/lib/types";

type ProcurementAnalytics = {
  notice: string;
  benchmark: {
    cases_evaluated: number;
    extraction_accuracy: number;
    recall_at_5: number;
    unsuccessful_match_rate: number;
    p95_latency_ms: number;
    avg_cost_per_query_usd: number;
  };
  live: {
    mode?: string;
    total_requests: number;
    eligible_sessions: number;
    feedback_count: number;
    match_acceptance_rate: number;
    buyer_conversion_rate: number;
    unsuccessful_match_rate: number;
    simulated_time_to_first_response_min: number;
    simulated_supplier_response_rate: number;
    avg_price_competitiveness: number;
    p95_latency_ms: number;
  };
};

type RunSummary = {
  run_id: string;
  scenario_name: string;
  algorithm: string;
  seed: number;
  incentive_enabled: boolean;
  source?: string;
  metrics: SimulationMetrics;
};

const EASE = [0.22, 1, 0.36, 1] as const;

function subscribeAdmin(onStoreChange: () => void) {
  window.addEventListener("marketflow-admin-changed", onStoreChange);
  return () => window.removeEventListener("marketflow-admin-changed", onStoreChange);
}

function getAdminSnapshot() {
  return isAdminAuthenticated();
}

function getAdminServerSnapshot() {
  return false;
}

function mergeRuns(serverRuns: RunSummary[]): RunSummary[] {
  let clientRuns: RunSummary[] = [];
  try {
    const raw = sessionStorage.getItem("marketflow_live_runs");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        clientRuns = parsed;
      }
    }
  } catch {
    // ignore storage errors
  }

  const seen = new Set<string>();
  const combined: RunSummary[] = [];
  for (const r of [...clientRuns, ...serverRuns]) {
    if (!seen.has(r.run_id)) {
      seen.add(r.run_id);
      combined.push(r);
    }
  }
  return combined;
}

export default function AnalyticsPage() {
  const [proc, setProc] = useState<ProcurementAnalytics | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = useSyncExternalStore(
    subscribeAdmin,
    getAdminSnapshot,
    getAdminServerSnapshot
  );

  async function refreshAll() {
    setRefreshing(true);
    setError(null);
    try {
      const [pRes, rRes] = await Promise.all([
        apiFetch<ProcurementAnalytics>("/api/v1/procurement/analytics"),
        apiFetch<{ runs: RunSummary[] }>("/api/v1/simulator/runs"),
      ]);
      setProc(pRes);
      setRuns(mergeRuns(rRes.runs));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load benchmarks.");
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<ProcurementAnalytics>("/api/v1/procurement/analytics"),
      apiFetch<{ runs: RunSummary[] }>("/api/v1/simulator/runs"),
    ])
      .then(([pRes, rRes]) => {
        if (!active) return;
        setProc(pRes);
        setRuns(mergeRuns(rRes.runs));
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load benchmarks.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="space-y-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] pb-6">
        <div>
          <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
            <BarChart3 className="size-3.5 text-[#E0441A]" strokeWidth={1.75} />
            <span>Public NCR Benchmarks</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold text-[#141413] sm:text-4xl">
            Marketplace Performance Benchmarks
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#4A4945]">
            Aggregate quality, latency, and dispatch efficiency benchmarks across Delhi NCR. Raw customer logs and data exports are restricted to the Admin Console.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <InspectorTooltip
            title="Refresh Public Benchmarks"
            description="Re-fetches aggregate Delhi NCR procurement benchmark metrics and baseline plus session-local dispatch runs with zero customer PII."
            meta="GET /procurement/analytics + /simulator/runs"
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={refreshing}
              className="mf-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} strokeWidth={1.75} />
              <span>{refreshing ? "Refreshing..." : "Refresh Benchmarks"}</span>
            </button>
          </InspectorTooltip>
          <InspectorTooltip
            title="Owner Telemetry Console"
            description="Opens the restricted administrator console where verified platform owners view buyer logs and export signed telemetry JSON or CSV."
            meta="Protected Route · /admin"
            preferredSide="bottom"
          >
            <Link
              href="/admin"
              className="mf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs"
            >
              <Shield className="size-3.5" strokeWidth={1.75} />
              <span>{isAdmin ? "Open Admin Console" : "Admin Sign-In for Export"}</span>
              <ArrowRight className="size-3.5" strokeWidth={1.75} />
            </Link>
          </InspectorTooltip>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-[6px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-xs font-medium text-[#B91C1C]"
        >
          <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      ) : null}

      {loading && !proc ? (
        <section className="space-y-4">
          <div className="h-5 w-72 rounded-[4px] bg-[#E2DED5]" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="mf-panel h-28" />
            ))}
          </div>
        </section>
      ) : proc ? (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.05, ease: EASE }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#141413]">
              Engine 01 · B2B RFQ Qualification &amp; Supplier Ranking
            </h2>
            <span className="rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
              25 Delhi NCR Evaluation Profiles
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Slot Extraction Accuracy"
              value={<AnimatedNumber value={proc.benchmark.extraction_accuracy * 100} decimals={1} suffix="%" />}
              subtext={`${proc.benchmark.cases_evaluated} adversarial NCR profiles`}
              accent="teal"
            />
            <MetricCard
              label="Shortlist Recall@5"
              value={<AnimatedNumber value={proc.benchmark.recall_at_5 * 100} decimals={1} suffix="%" />}
              subtext="Relevant manufacturers in top 5"
              accent="teal"
            />
            <MetricCard
              label="Price Competitiveness"
              value={<AnimatedNumber value={proc.live.avg_price_competitiveness * 100} decimals={0} suffix="%" />}
              subtext="Normalized within eligible shortlist"
              accent="sky"
            />
            <MetricCard
              label="p95 Parse Latency"
              value={`${proc.live.p95_latency_ms} ms`}
              subtext={`$${proc.benchmark.avg_cost_per_query_usd} / query deterministic path`}
              accent="amber"
            />
          </div>
        </motion.section>
      ) : null}

      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.1, ease: EASE }}
        className="mf-panel space-y-5 p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#141413]">
              Engine 02 · Delhi NCR Dispatch Simulation Runs ({runs.length})
            </h2>
            <p className="mt-1 text-xs text-[#4A4945]">
              Baseline seed-42 benchmarks plus any simulations run in your current browser session.
            </p>
          </div>
          <InspectorTooltip
            title="Launch Dispatch Simulator"
            description="Opens the 60-minute Delhi NCR simulator; any runs you execute appear immediately in this public benchmark table for your browser session."
            meta="Route · /dispatch"
          >
            <Link
              href="/dispatch"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E0441A]/35 bg-[#E0441A]/10 px-3.5 py-1.5 text-xs font-semibold text-[#E0441A] transition-colors hover:border-[#E0441A] hover:bg-[#E0441A] hover:text-white"
            >
              <span>Run New NCR Scenario</span>
              <ArrowUpRight className="size-3.5" strokeWidth={1.75} />
            </Link>
          </InspectorTooltip>
        </div>

        {loading && runs.length === 0 ? (
          <div className="h-44 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5]/60" />
        ) : runs.length === 0 ? (
          <div className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 py-10 text-center text-xs text-[#74716B]">
            No dispatch simulation benchmarks recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#CFCAC0] font-mono text-[11px] text-[#74716B]">
                  <th className="py-3 pr-4 font-medium">Run ID</th>
                  <th className="py-3 pr-4 font-medium">Origin</th>
                  <th className="py-3 pr-4 font-medium">NCR Scenario</th>
                  <th className="py-3 pr-4 font-medium">Strategy</th>
                  <th className="py-3 pr-4 font-medium">Seed</th>
                  <th className="py-3 pr-4 font-medium">Completion</th>
                  <th className="py-3 pr-4 font-medium">Mean ETA</th>
                  <th className="py-3 pr-4 font-medium">p95 Wait</th>
                  <th className="py-3 font-medium">Fleet Util.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CFCAC0]/75">
                {runs.map((r) => (
                  <tr key={r.run_id} className="transition-colors hover:bg-[#E2DED5]/55">
                    <td className="py-3 pr-4 font-mono font-semibold text-[#141413]">{r.run_id}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                          r.source === "live"
                            ? "border-[#166534]/25 bg-[#166534]/10 text-[#166534]"
                            : "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]"
                        }`}
                      >
                        {r.source ?? "baseline"}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-medium text-[#141413]">{r.scenario_name}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold capitalize ${
                          r.algorithm === "batched"
                            ? "border-[#141413]/25 bg-[#141413]/10 text-[#141413]"
                            : "border-[#E0441A]/25 bg-[#E0441A]/10 text-[#E0441A]"
                        }`}
                      >
                        {r.algorithm}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-[#74716B]">{r.seed}</td>
                    <td className="py-3 pr-4 font-mono font-semibold tabular-nums text-[#166534]">
                      {(r.metrics.match_completion_rate * 100).toFixed(1)}%
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-[#4A4945]">
                      {r.metrics.avg_pickup_eta_s}s
                    </td>
                    <td className="py-3 pr-4 font-mono font-semibold tabular-nums text-[#B45309]">
                      {r.metrics.p95_pickup_wait_s}s
                    </td>
                    <td className="py-3 font-mono tabular-nums text-[#4A4945]">
                      {(r.metrics.driver_utilisation * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </motion.section>
    </motion.div>
  );
}
