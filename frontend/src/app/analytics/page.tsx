"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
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
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refreshAll() {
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
    }
  }

  useEffect(() => {
    const sync = () => setIsAdmin(isAdminAuthenticated());
    sync();
    window.addEventListener("marketflow-admin-changed", sync);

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
      });
    return () => {
      active = false;
      window.removeEventListener("marketflow-admin-changed", sync);
    };
  }, []);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3E8EF] pb-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#0B1120] sm:text-4xl">
            Marketplace Performance Benchmarks
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Aggregate quality, latency, and dispatch efficiency benchmarks across Delhi NCR. Raw customer logs and data exports are restricted to the Admin Console.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="mf-btn-secondary px-3.5 py-2 text-xs font-semibold"
          >
            Refresh Benchmarks
          </button>
          <Link
            href="/admin"
            className="mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold"
          >
            <span>{isAdmin ? "Open Admin Console" : "Admin Sign-In for Export"}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      {proc ? (
        <section className="space-y-3 mf-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0B1120]">
              Engine 01 · B2B RFQ Qualification &amp; Supplier Ranking
            </h2>
            <span className="rounded-full bg-[#F1F5F9] px-3 py-0.5 font-mono text-[11px] font-medium text-[#475569]">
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
        </section>
      ) : null}

      <section className="mf-panel p-6 space-y-4 mf-fade-up mf-stagger-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0B1120]">
              Engine 02 · Delhi NCR Dispatch Simulation Runs ({runs.length})
            </h2>
            <p className="text-xs text-[#64748B]">
              Baseline seed-42 benchmarks plus any simulations run in your current browser session.
            </p>
          </div>
          <Link href="/dispatch" className="text-xs font-semibold text-[#2563EB] hover:underline">
            Run New NCR Scenario →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3E8EF] font-mono text-[11px] uppercase text-[#64748B]">
                <th className="py-2.5 pr-3">Run ID</th>
                <th className="py-2.5 pr-3">Origin</th>
                <th className="py-2.5 pr-3">NCR Scenario</th>
                <th className="py-2.5 pr-3">Strategy</th>
                <th className="py-2.5 pr-3">Seed</th>
                <th className="py-2.5 pr-3">Completion</th>
                <th className="py-2.5 pr-3">Mean ETA</th>
                <th className="py-2.5 pr-3">p95 Wait</th>
                <th className="py-2.5">Fleet Util.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {runs.map((r) => (
                <tr key={r.run_id} className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#2563EB]">{r.run_id}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        r.source === "live"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-[#F1F5F9] text-[#64748B]"
                      }`}
                    >
                      {r.source ?? "baseline"}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-[#0B1120]">{r.scenario_name}</td>
                  <td className="py-2.5 pr-3 font-mono capitalize">{r.algorithm}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">{r.seed}</td>
                  <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums text-[#059669]">
                    {(r.metrics.match_completion_rate * 100).toFixed(1)}%
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">{r.metrics.avg_pickup_eta_s}s</td>
                  <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums text-[#EA580C]">
                    {r.metrics.p95_pickup_wait_s}s
                  </td>
                  <td className="py-2.5 font-mono tabular-nums">
                    {(r.metrics.driver_utilisation * 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
