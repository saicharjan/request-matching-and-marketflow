"use client";

import { useEffect, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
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
  { key: "avg_pickup_eta_s", label: "Mean Pickup ETA", unit: "s", lowerIsBetter: true },
  { key: "avg_actual_pickup_wait_s", label: "Mean Actual Pickup Wait", unit: "s", lowerIsBetter: true },
  { key: "p90_pickup_wait_s", label: "p90 Pickup Wait", unit: "s", lowerIsBetter: true },
  { key: "p95_pickup_wait_s", label: "p95 Tail Wait", unit: "s", lowerIsBetter: true },
  { key: "avg_time_to_match_s", label: "Mean Match Delay", unit: "s", lowerIsBetter: true },
  { key: "match_completion_rate", label: "Order Completion Rate", unit: "%", lowerIsBetter: false },
  { key: "driver_utilisation", label: "Fleet Utilisation", unit: "%", lowerIsBetter: false },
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
      <div className="border-b border-[#E3E8EF] pb-4">
        <h1 className="font-display text-3xl font-semibold text-[#0B1120] sm:text-4xl">
          Paired-Seed A/B Experiment Lab
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Evaluate dispatch algorithms across identical Delhi NCR arrival seeds and benchmark NLU accuracy across 25 adversarial buyer profiles.
        </p>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      {/* Paired Dispatch Comparison */}
      <section className="mf-panel p-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#0B1120]">
              Delhi NCR Dispatch A/B · Greedy Nearest vs. Batched Bipartite
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Both algorithms receive identical request timestamps, pickup coordinates, and fleet positions per seed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runComparison()}
            disabled={loadingSim}
            className="mf-btn-accent px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {loadingSim ? "Running Paired Seeds..." : `Run ${numSeeds}-Seed Comparison`}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold text-[#475569]">NCR Scenario</label>
            <select
              value={scenarioId}
              onChange={(e) => setScenarioId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white p-2.5 text-xs font-medium text-[#0B1120]"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#475569]">Batch Window (sec)</label>
            <input
              type="number"
              min="2"
              max="30"
              value={batchWindow}
              onChange={(e) => setBatchWindow(parseInt(e.target.value, 10) || 8)}
              className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white p-2.5 font-mono text-xs text-[#0B1120]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#475569]">Number of Paired Seeds</label>
            <input
              type="number"
              min="1"
              max="10"
              value={numSeeds}
              onChange={(e) => setNumSeeds(Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 5)))}
              className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white p-2.5 font-mono text-xs text-[#0B1120]"
            />
          </div>
        </div>

        {compareData ? (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#0B1120]">
                    Wait &amp; Travel Time (Seconds · Lower Is Better)
                  </h3>
                  <div className="flex items-center gap-3 text-[11px] font-medium text-[#475569]">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-[#EA580C]" />
                      Greedy
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-[#2563EB]" />
                      Batched
                    </span>
                  </div>
                </div>
                <div className="space-y-3">
                  {[
                    { key: "avg_pickup_eta_s", label: "Mean Pickup ETA" },
                    { key: "avg_actual_pickup_wait_s", label: "Mean Actual Wait" },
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
                      <div key={item.key} className="space-y-1 text-xs">
                        <div className="flex justify-between font-medium text-[#0B1120]">
                          <span>{item.label}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                            {nVal.toFixed(0)}s vs {bVal.toFixed(0)}s
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                            <div
                              className="h-full rounded-full bg-[#EA580C] transition-[width] duration-700 ease-out"
                              style={{ width: `${Math.min(100, (nVal / maxVal) * 100)}%` }}
                            />
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                            <div
                              className="h-full rounded-full bg-[#2563EB] transition-[width] duration-700 ease-out"
                              style={{ width: `${Math.min(100, (bVal / maxVal) * 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#0B1120]">
                    Throughput &amp; Reliability (% · {compareData.seeds.length} Seeds)
                  </h3>
                  <span className="font-mono text-[11px] text-[#64748B]">
                    Seeds: {compareData.seeds.join(", ")}
                  </span>
                </div>
                <div className="space-y-3">
                  {[
                    { key: "match_completion_rate", label: "Completion Rate (Higher Better)" },
                    { key: "driver_utilisation", label: "Fleet Utilisation" },
                    { key: "acceptance_rate", label: "Driver Acceptance Rate" },
                    { key: "cancellation_rate", label: "Cancellation Rate (Lower Better)" },
                  ].map((item) => {
                    const nVal = (compareData.nearest_summary[item.key]?.mean ?? 0) * 100;
                    const bVal = (compareData.batched_summary[item.key]?.mean ?? 0) * 100;
                    return (
                      <div key={item.key} className="space-y-1 text-xs">
                        <div className="flex justify-between font-medium text-[#0B1120]">
                          <span>{item.label}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                            {nVal.toFixed(1)}% vs {bVal.toFixed(1)}%
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                            <div
                              className="h-full rounded-full bg-[#EA580C] transition-[width] duration-700 ease-out"
                              style={{ width: `${Math.min(100, nVal)}%` }}
                            />
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                            <div
                              className="h-full rounded-full bg-[#2563EB] transition-[width] duration-700 ease-out"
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
                  <tr className="border-b border-[#E3E8EF] font-mono text-[11px] uppercase text-[#64748B]">
                    <th className="py-2.5 pr-3">Metric</th>
                    <th className="py-2.5 pr-3">Greedy Nearest (Mean ± Std)</th>
                    <th className="py-2.5 pr-3">Batched Bipartite (Mean ± Std)</th>
                    <th className="py-2.5">Net Shift (Batched − Greedy)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {COMPARE_METRICS.map((m) => {
                    const nStat = compareData.nearest_summary[m.key];
                    const bStat = compareData.batched_summary[m.key];
                    const delta = compareData.batched_minus_nearest[m.key];
                    const isPct = m.unit === "%";
                    const fmt = (v: number) => (isPct ? `${(v * 100).toFixed(1)}%` : `${v.toFixed(1)}s`);
                    const improved = m.lowerIsBetter ? delta < 0 : delta > 0;
                    return (
                      <tr key={m.key} className="transition-colors hover:bg-[#F8FAFC]">
                        <td className="py-2.5 pr-3 font-semibold text-[#0B1120]">{m.label}</td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-[#EA580C]">
                          {fmt(nStat.mean)} <span className="text-[#94A3B8]">± {fmt(nStat.std)}</span>
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-[#2563EB]">
                          {fmt(bStat.mean)} <span className="text-[#94A3B8]">± {fmt(bStat.std)}</span>
                        </td>
                        <td
                          className={`py-2.5 font-mono tabular-nums font-bold ${
                            delta === 0
                              ? "text-[#94A3B8]"
                              : improved
                              ? "text-[#059669]"
                              : "text-[#E11D48]"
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
            <h2 className="text-base font-bold text-[#0B1120]">
              Delhi NCR RFQ Extraction &amp; Ranking Regression Suite (25 Profiles)
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Tests Hindi, Hinglish, typos, metric-tonne conversions, mid-turn hub reversals, and regional/MOQ no-match diagnostics.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runProcurementEval()}
            disabled={loadingEval}
            className="mf-btn-secondary px-4 py-2 text-xs font-semibold"
          >
            {loadingEval ? "Evaluating..." : "Re-Run 25-Case Suite"}
          </button>
        </div>

        {evalReport ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3.5">
                <div className="font-medium text-[#64748B]">Slot Extraction Accuracy</div>
                <div className="mt-1 font-mono text-xl font-bold text-[#059669]">
                  <AnimatedNumber value={evalReport.extraction_accuracy * 100} decimals={1} suffix="%" />
                </div>
              </div>
              <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3.5">
                <div className="font-medium text-[#64748B]">Recall@5</div>
                <div className="mt-1 font-mono text-xl font-bold text-[#059669]">
                  <AnimatedNumber value={evalReport.recall_at_5 * 100} decimals={1} suffix="%" />
                </div>
              </div>
              <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3.5">
                <div className="font-medium text-[#64748B]">p95 Parse Latency</div>
                <div className="mt-1 font-mono text-xl font-bold text-[#2563EB]">
                  {evalReport.p95_latency_ms} ms
                </div>
              </div>
              <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] p-3.5">
                <div className="font-medium text-[#64748B]">Adversarial Blockers Caught</div>
                <div className="mt-1 font-mono text-xl font-bold text-[#EA580C]">
                  {(evalReport.unsuccessful_match_rate * 100).toFixed(0)}%
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E8EF] font-mono text-[11px] uppercase text-[#64748B]">
                    <th className="py-2 pr-3">Case</th>
                    <th className="py-2 pr-3">Test Scenario</th>
                    <th className="py-2 pr-3">Expected</th>
                    <th className="py-2 pr-3">Actual</th>
                    <th className="py-2 pr-3">Shortlist / Blocker Explanation</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {evalReport.case_results.map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-[#F8FAFC]">
                      <td className="py-2 pr-3 font-mono font-semibold text-[#2563EB]">{c.id}</td>
                      <td className="py-2 pr-3 font-medium text-[#0B1120]">{c.profile}</td>
                      <td className="py-2 pr-3 font-mono text-[#64748B]">{c.expected_status}</td>
                      <td className="py-2 pr-3 font-mono text-[#0B1120]">{c.actual_status}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-[#64748B]">
                        {c.matched_ids.length ? c.matched_ids.join(", ") : c.diagnostic || "—"}
                      </td>
                      <td className="py-2 font-mono font-bold text-[#059669]">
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
