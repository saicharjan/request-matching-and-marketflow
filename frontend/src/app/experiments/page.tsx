"use client";

import { useEffect, useState } from "react";
import { SimulatedProxyBadge } from "@/components/SimulatedProxyBadge";
import { apiFetch } from "@/lib/api";
import type { ExperimentCompareResponse, ScenarioConfig } from "@/lib/types";

type EvalReport = {
  cases_evaluated: number;
  extraction_accuracy: number;
  recall_at_5: number;
  unsuccessful_match_rate: number;
  p95_latency_ms: number;
  case_results: {
    id: string;
    profile: string;
    expected_status: string;
    actual_status: string;
    diagnostic?: string | null;
    matched_ids: string[];
    recall_hit: boolean;
    latency_ms: number;
  }[];
};

const COMPARE_METRICS: { key: string; label: string; unit: string; lowerIsBetter: boolean }[] = [
  { key: "avg_pickup_eta_s", label: "Avg Pickup ETA", unit: "s", lowerIsBetter: true },
  { key: "avg_actual_pickup_wait_s", label: "Avg Actual Pickup Wait", unit: "s", lowerIsBetter: true },
  { key: "p90_pickup_wait_s", label: "p90 Pickup Wait", unit: "s", lowerIsBetter: true },
  { key: "p95_pickup_wait_s", label: "p95 Tail Wait", unit: "s", lowerIsBetter: true },
  { key: "avg_time_to_match_s", label: "Avg Time to Match", unit: "s", lowerIsBetter: true },
  { key: "match_completion_rate", label: "Completion Rate", unit: "%", lowerIsBetter: false },
  { key: "driver_utilisation", label: "Driver Utilisation", unit: "%", lowerIsBetter: false },
  { key: "cancellation_rate", label: "Cancellation Rate", unit: "%", lowerIsBetter: true },
];

export default function ExperimentsPage() {
  const [scenarios, setScenarios] = useState<ScenarioConfig[]>([]);
  const [scenarioId, setScenarioId] = useState("demand_spike");
  const [batchWindow, setBatchWindow] = useState(8);
  const [numSeeds, setNumSeeds] = useState(5);
  const [compareData, setCompareData] = useState<ExperimentCompareResponse | null>(null);
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null);
  const [loadingSim, setLoadingSim] = useState(false);
  const [loadingEval, setLoadingEval] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ scenarios: ScenarioConfig[] }>("/api/v1/simulator/scenarios"),
      apiFetch<ExperimentCompareResponse>("/api/v1/simulator/baseline-compare"),
      apiFetch<EvalReport>("/api/v1/procurement/evaluate", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    ])
      .then(([sRes, baseCmp, baseEval]) => {
        if (!active) return;
        setScenarios(sRes.scenarios);
        setCompareData(baseCmp);
        setEvalReport(baseEval);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function runComparison() {
    setLoadingSim(true);
    setError(null);
    const seeds = Array.from({ length: numSeeds }, (_, i) => 42 + i);
    try {
      const res = await apiFetch<ExperimentCompareResponse>("/api/v1/simulator/compare", {
        method: "POST",
        body: JSON.stringify({
          scenario_id: scenarioId,
          seeds,
          batch_window_seconds: batchWindow,
        }),
      });
      setCompareData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Comparison failed.");
    } finally {
      setLoadingSim(false);
    }
  }

  async function runProcurementEval() {
    setLoadingEval(true);
    setError(null);
    try {
      const res = await apiFetch<EvalReport>("/api/v1/procurement/evaluate", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setEvalReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Procurement evaluation failed.");
    } finally {
      setLoadingEval(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-[#DFDCD2] pb-4">
        <div className="font-mono text-[11px] uppercase tracking-wider text-[#5C6068]">
          Experiment Lab · Paired A/B Testing &amp; Offline Benchmarks
        </div>
        <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#121316]">
          Controlled Algorithm Evaluation
        </h1>
      </div>

      {error ? (
        <div className="rounded-md border border-[#BE123C]/30 bg-[#FFF1F2] p-4 text-xs text-[#BE123C]">
          {error}
        </div>
      ) : null}

      {/* Module 2 Paired Dispatch Comparison */}
      <section className="mf-panel p-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[#121316]">
                Module 2 · Paired-Seed Dispatch Experiment (Nearest vs. Batched Bipartite)
              </h2>
              <SimulatedProxyBadge />
            </div>
            <p className="mt-1 text-xs text-[#5C6068]">
              Identical incoming request arrival streams and initial fleets per random seed.
            </p>
          </div>
          <button
            onClick={runComparison}
            disabled={loadingSim}
            className="rounded-md bg-[#121316] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#272A30] disabled:opacity-50"
          >
            {loadingSim ? "Running Paired Seeds..." : `Run ${numSeeds}-Seed A/B Comparison`}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-[#5C6068]">Controlled Scenario</label>
            <select
              value={scenarioId}
              onChange={(e) => setScenarioId(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#C9C4B8] bg-white p-2.5 text-xs text-[#121316]"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-[#5C6068]">Batch Window (Algorithm B)</label>
            <input
              type="number"
              min="2"
              max="30"
              value={batchWindow}
              onChange={(e) => setBatchWindow(parseInt(e.target.value, 10) || 8)}
              className="mt-1 w-full rounded-md border border-[#C9C4B8] bg-white p-2.5 font-mono text-xs text-[#121316]"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[#5C6068]">Paired Random Seeds</label>
            <input
              type="number"
              min="1"
              max="10"
              value={numSeeds}
              onChange={(e) => setNumSeeds(Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 5)))}
              className="mt-1 w-full rounded-md border border-[#C9C4B8] bg-white p-2.5 font-mono text-xs text-[#121316]"
            />
          </div>
        </div>

        {compareData ? (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-[#DFDCD2] bg-[#FAF9F5] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121316]">
                    Wait &amp; ETA Latency (Seconds · Lower Better)
                  </h3>
                  <div className="flex items-center gap-3 text-[11px] text-[#5C6068]">
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-xs bg-[#C2410C]" />
                      Nearest
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-xs bg-[#1D4ED8]" />
                      Batched
                    </span>
                  </div>
                </div>
                <div className="space-y-3">
                  {[
                    { key: "avg_pickup_eta_s", label: "Avg Pickup ETA" },
                    { key: "avg_actual_pickup_wait_s", label: "Avg Actual Wait" },
                    { key: "p90_pickup_wait_s", label: "p90 Pickup Wait" },
                    { key: "p95_pickup_wait_s", label: "p95 Tail Wait" },
                  ].map((item) => {
                    const nVal = compareData.nearest_summary[item.key]?.mean ?? 0;
                    const bVal = compareData.batched_summary[item.key]?.mean ?? 0;
                    const maxVal = Math.max(
                      1,
                      compareData.nearest_summary.p95_pickup_wait_s?.mean ?? 1,
                      compareData.batched_summary.p95_pickup_wait_s?.mean ?? 1
                    );
                    return (
                      <div key={item.key} className="space-y-1 text-[11px]">
                        <div className="flex justify-between text-[#121316]">
                          <span>{item.label}</span>
                          <span className="font-mono tabular-nums text-[#5C6068]">
                            {nVal.toFixed(0)}s vs {bVal.toFixed(0)}s
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E2D8]">
                            <div
                              className="h-full rounded-full bg-[#C2410C] transition-all"
                              style={{ width: `${Math.min(100, (nVal / maxVal) * 100)}%` }}
                            />
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E2D8]">
                            <div
                              className="h-full rounded-full bg-[#1D4ED8] transition-all"
                              style={{ width: `${Math.min(100, (bVal / maxVal) * 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg border border-[#DFDCD2] bg-[#FAF9F5] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121316]">
                    Marketplace Rates (% · {compareData.seeds.length} Seeds)
                  </h3>
                  <SimulatedProxyBadge />
                </div>
                <div className="space-y-3">
                  {[
                    { key: "match_completion_rate", label: "Completion Rate (Higher Better)" },
                    { key: "driver_utilisation", label: "Driver Utilisation" },
                    { key: "acceptance_rate", label: "Offer Acceptance Rate" },
                    { key: "cancellation_rate", label: "Cancellation Rate (Lower Better)" },
                  ].map((item) => {
                    const nVal = (compareData.nearest_summary[item.key]?.mean ?? 0) * 100;
                    const bVal = (compareData.batched_summary[item.key]?.mean ?? 0) * 100;
                    return (
                      <div key={item.key} className="space-y-1 text-[11px]">
                        <div className="flex justify-between text-[#121316]">
                          <span>{item.label}</span>
                          <span className="font-mono tabular-nums text-[#5C6068]">
                            {nVal.toFixed(1)}% vs {bVal.toFixed(1)}%
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E2D8]">
                            <div
                              className="h-full rounded-full bg-[#C2410C] transition-all"
                              style={{ width: `${Math.min(100, nVal)}%` }}
                            />
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E2D8]">
                            <div
                              className="h-full rounded-full bg-[#1D4ED8] transition-all"
                              style={{ width: `${Math.min(100, bVal)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DFDCD2] font-mono text-[11px] uppercase text-[#5C6068]">
                    <th className="py-2 pr-3">Metric</th>
                    <th className="py-2 pr-3">Nearest (Mean ± Std)</th>
                    <th className="py-2 pr-3">Batched (Mean ± Std)</th>
                    <th className="py-2">Batched − Nearest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE2]">
                  {COMPARE_METRICS.map((m) => {
                    const nStat = compareData.nearest_summary[m.key];
                    const bStat = compareData.batched_summary[m.key];
                    const delta = compareData.batched_minus_nearest[m.key];
                    const isPct = m.unit === "%";
                    const fmt = (v: number) => (isPct ? `${(v * 100).toFixed(1)}%` : `${v.toFixed(1)}s`);
                    const improved = m.lowerIsBetter ? delta < 0 : delta > 0;
                    return (
                      <tr key={m.key} className="text-[#121316]">
                        <td className="py-2.5 pr-3 font-medium">{m.label}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-[#C2410C]">
                          {fmt(nStat.mean)} <span className="text-[#868B94]">± {fmt(nStat.std)}</span>
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-[#1D4ED8]">
                          {fmt(bStat.mean)} <span className="text-[#868B94]">± {fmt(bStat.std)}</span>
                        </td>
                        <td
                          className={`py-2.5 font-mono tabular-nums font-semibold ${
                            delta === 0
                              ? "text-[#868B94]"
                              : improved
                              ? "text-[#0D7A5F]"
                              : "text-[#BE123C]"
                          }`}
                        >
                          {delta > 0 ? "+" : ""}
                          {fmt(delta)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>

      {/* Module 1 Evaluation Benchmark */}
      <section className="mf-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[#121316]">
                Module 1 · Buyer Profile Benchmark (`evaluation_cases.jsonl`)
              </h2>
              <SimulatedProxyBadge label="Synthetic Benchmark" />
            </div>
            <p className="mt-1 text-xs text-[#5C6068]">
              Evaluates 25 labelled profiles including Hindi, Hinglish, typos, unit conversions, mid-turn reversals, and no-match diagnostics.
            </p>
          </div>
          <button
            onClick={runProcurementEval}
            disabled={loadingEval}
            className="rounded-md border border-[#121316] bg-white px-4 py-2 text-xs font-medium text-[#121316] hover:bg-[#EFECE4]"
          >
            {loadingEval ? "Evaluating..." : "Run 25-Profile Evaluation"}
          </button>
        </div>

        {evalReport ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded border border-[#DFDCD2] bg-[#FAF9F5] p-3">
                <div className="text-[#5C6068]">Extraction Accuracy</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0D7A5F]">
                  {(evalReport.extraction_accuracy * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded border border-[#DFDCD2] bg-[#FAF9F5] p-3">
                <div className="text-[#5C6068]">Recall@5</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0D7A5F]">
                  {(evalReport.recall_at_5 * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded border border-[#DFDCD2] bg-[#FAF9F5] p-3">
                <div className="text-[#5C6068]">p95 Latency</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#1D4ED8]">
                  {evalReport.p95_latency_ms} ms
                </div>
              </div>
              <div className="rounded border border-[#DFDCD2] bg-[#FAF9F5] p-3">
                <div className="text-[#5C6068]">Unsuccessful Rate</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#C2410C]">
                  {(evalReport.unsuccessful_match_rate * 100).toFixed(0)}%
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DFDCD2] font-mono text-[11px] uppercase text-[#5C6068]">
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Buyer Profile</th>
                    <th className="py-2 pr-3">Expected</th>
                    <th className="py-2 pr-3">Actual</th>
                    <th className="py-2 pr-3">Matched / Diagnostic</th>
                    <th className="py-2">Recall@5</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE2]">
                  {evalReport.case_results.map((c) => (
                    <tr key={c.id} className="text-[#121316]">
                      <td className="py-2 pr-3 font-mono font-medium text-[#1D4ED8]">{c.id}</td>
                      <td className="py-2 pr-3">{c.profile}</td>
                      <td className="py-2 pr-3 font-mono">{c.expected_status}</td>
                      <td className="py-2 pr-3 font-mono">{c.actual_status}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-[#5C6068]">
                        {c.matched_ids.length ? c.matched_ids.join(", ") : c.diagnostic || "—"}
                      </td>
                      <td className="py-2 font-mono font-medium text-[#0D7A5F]">
                        {c.recall_hit ? "PASS" : "MISS"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
