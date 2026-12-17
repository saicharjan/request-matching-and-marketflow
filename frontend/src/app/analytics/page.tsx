"use client";

import { useEffect, useState } from "react";
import { MetricCard } from "@/components/MetricCard";
import { SimulatedProxyBadge } from "@/components/SimulatedProxyBadge";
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

type TelemetryStatus = {
  storage_mode: string;
  counts: {
    active_sessions: number;
    match_events: number;
    feedback: number;
    simulation_runs: number;
    client_events: number;
  };
  supabase: {
    configured: boolean;
    reachable: boolean;
    detail: string;
    telemetry_rows?: number;
    customers?: number;
  };
  admin_key_required: boolean;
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
  const [telemetry, setTelemetry] = useState<TelemetryStatus | null>(null);
  const [adminKey, setAdminKey] = useState("");
  const [localEventsCount, setLocalEventsCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  function readBrowserTelemetry(): unknown[] {
    try {
      const raw = localStorage.getItem("marketflow_local_telemetry");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async function refreshAll() {
    setError(null);
    try {
      const [pRes, rRes, tRes] = await Promise.all([
        apiFetch<ProcurementAnalytics>("/api/v1/procurement/analytics"),
        apiFetch<{ runs: RunSummary[] }>("/api/v1/simulator/runs"),
        apiFetch<TelemetryStatus>("/api/v1/telemetry/status"),
      ]);
      setProc(pRes);
      setRuns(mergeRuns(rRes.runs));
      setTelemetry(tRes);
      setLocalEventsCount(readBrowserTelemetry().length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analytics.");
    }
  }

  async function downloadTelemetryJson() {
    setError(null);
    let serverExport: unknown = null;
    try {
      serverExport = await apiFetch<unknown>("/api/v1/telemetry/export", {
        headers: adminKey ? { "x-admin-key": adminKey } : {},
      });
    } catch (err) {
      setError(
        `Server export unavailable (${err instanceof Error ? err.message : "unknown"}). Downloaded browser-only data.`
      );
    }
    const browserEvents = readBrowserTelemetry();
    const bundle = {
      exported_at: new Date().toISOString(),
      server_telemetry: serverExport,
      browser_local_telemetry: browserEvents,
      browser_live_runs: runs.filter((r) => r.source === "live"),
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `marketflow-telemetry-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<ProcurementAnalytics>("/api/v1/procurement/analytics"),
      apiFetch<{ runs: RunSummary[] }>("/api/v1/simulator/runs"),
      apiFetch<TelemetryStatus>("/api/v1/telemetry/status"),
    ])
      .then(([pRes, rRes, tRes]) => {
        if (!active) return;
        setProc(pRes);
        setRuns(mergeRuns(rRes.runs));
        setTelemetry(tRes);
        setLocalEventsCount(readBrowserTelemetry().length);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load analytics.");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DFDCD2] pb-4">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C6068]">
            Marketplace Analytics &amp; Data Collection
          </div>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#121316]">
            Telemetry &amp; Performance Overview
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={downloadTelemetryJson}
            className="rounded-md bg-[#121316] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#272A30]"
          >
            Download Telemetry JSON
          </button>
          <button
            onClick={refreshAll}
            className="rounded-md border border-[#C9C4B8] bg-white px-3.5 py-2 text-xs font-medium text-[#121316] hover:bg-[#EFECE4]"
          >
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-[#BE123C]/30 bg-[#FFF1F2] p-4 text-xs text-[#BE123C]">
          {error}
        </div>
      ) : null}

      {/* Data Collection & Storage Status Strip */}
      {telemetry ? (
        <div className="mf-panel p-4 space-y-3 bg-[#FAF9F5]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121316]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    telemetry.supabase.reachable ? "bg-[#0D7A5F]" : telemetry.supabase.configured ? "bg-[#BE123C]" : "bg-[#C2410C]"
                  }`}
                />
                Storage · {telemetry.storage_mode}
              </div>
              <p className="text-xs text-[#5C6068]">
                Database:{" "}
                {telemetry.supabase.reachable
                  ? `Supabase connected ✓ (${telemetry.supabase.customers ?? 0} registered customers · ${telemetry.supabase.telemetry_rows ?? 0} total stored events)`
                  : `not connected — ${telemetry.supabase.detail}`}
              </p>
              <p className="text-xs text-[#5C6068]">
                This server instance: {telemetry.counts.match_events} searches · {telemetry.counts.feedback} feedback · {telemetry.counts.simulation_runs} runs · {telemetry.counts.client_events} page views · this browser: {localEventsCount} events
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#5C6068]">
              Admin key
              <input
                type="password"
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                placeholder={telemetry.admin_key_required ? "required for export" : "optional locally"}
                className="w-44 rounded-md border border-[#C9C4B8] bg-white px-2 py-1.5 font-mono text-xs text-[#121316]"
              />
            </label>
          </div>
        </div>
      ) : null}

      {proc ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#121316]">
              Module 1 — Buyer &amp; Supplier Intelligence
            </h2>
            <span className="rounded border border-[#DFDCD2] bg-white px-2.5 py-0.5 font-mono text-[11px] text-[#5C6068]">
              {proc.live.mode === "live" ? "Live Session Data" : "Cold-Start Baseline + Benchmark"}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Extraction Accuracy"
              value={`${(proc.benchmark.extraction_accuracy * 100).toFixed(1)}%`}
              subtext={`${proc.benchmark.cases_evaluated} benchmark buyer profiles`}
              accent="teal"
            />
            <MetricCard
              label="Recall@5"
              value={`${(proc.benchmark.recall_at_5 * 100).toFixed(1)}%`}
              subtext="Relevant suppliers in top 5"
              accent="teal"
            />
            <MetricCard
              label="Acceptance / Conversion"
              value={`${(proc.live.match_acceptance_rate * 100).toFixed(0)}% / ${(proc.live.buyer_conversion_rate * 100).toFixed(0)}%`}
              subtext={
                proc.live.feedback_count > 0
                  ? `${proc.live.feedback_count} live buyer actions`
                  : "Baseline estimate (0 live actions yet)"
              }
              accent="sky"
              simulatedBadge={proc.live.feedback_count === 0}
            />
            <MetricCard
              label="p95 Latency / Cost"
              value={`${proc.live.p95_latency_ms} ms`}
              subtext={`$${proc.benchmark.avg_cost_per_query_usd} / query (rules baseline)`}
              accent="amber"
            />
          </div>
          <p className="text-[11px] text-[#5C6068]">{proc.notice}</p>
        </section>
      ) : null}

      <section className="mf-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#121316]">
            Module 2 — Dispatch Simulation Runs ({runs.length})
          </h2>
          <SimulatedProxyBadge />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#DFDCD2] font-mono text-[11px] uppercase text-[#5C6068]">
                <th className="py-2 pr-3">Run ID</th>
                <th className="py-2 pr-3">Source</th>
                <th className="py-2 pr-3">Scenario</th>
                <th className="py-2 pr-3">Algorithm</th>
                <th className="py-2 pr-3">Seed</th>
                <th className="py-2 pr-3">Completion</th>
                <th className="py-2 pr-3">Avg ETA</th>
                <th className="py-2 pr-3">p95 Wait</th>
                <th className="py-2">Utilisation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEAE2]">
              {runs.map((r) => (
                <tr key={r.run_id} className="text-[#121316]">
                  <td className="py-2.5 pr-3 font-mono font-medium text-[#1D4ED8]">{r.run_id}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                        r.source === "live"
                          ? "bg-[#ECFDF5] text-[#0D7A5F]"
                          : "bg-[#EFECE4] text-[#5C6068]"
                      }`}
                    >
                      {r.source ?? "baseline"}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">{r.scenario_name}</td>
                  <td className="py-2.5 pr-3 font-mono capitalize">{r.algorithm}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">{r.seed}</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-[#0D7A5F]">
                    {(r.metrics.match_completion_rate * 100).toFixed(1)}%
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">{r.metrics.avg_pickup_eta_s}s</td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums text-[#C2410C]">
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
