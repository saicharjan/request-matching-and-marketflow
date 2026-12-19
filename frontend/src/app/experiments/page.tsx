"use client";

import { motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  RefreshCw,
  XCircle,
} from "lucide-react";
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

const BAR_EASE = [0.22, 1, 0.36, 1] as const;

export default function ExperimentsPage() {
  const [scenarios, setScenarios] = useState<ScenarioConfig[]>([]);
  const [scenarioId, setScenarioId] = useState("demand_spike");
  const [batchWindow, setBatchWindow] = useState(8);
  const [numSeeds, setNumSeeds] = useState(5);
  const [compareData, setCompareData] = useState<ExperimentCompareResponse | null>(null);
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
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
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load experiment baselines.");
      })
      .finally(() => {
        if (active) setLoadingInitial(false);
      });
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

  const compareRunKey = compareData
    ? `${compareData.scenario_name}-${compareData.seeds.join("-")}`
    : "initial";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: BAR_EASE }}
      className="space-y-8"
    >
      <div className="border-b border-white/[0.08] pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-xs font-medium text-[#94A3B8]">
          <FlaskConical className="size-3.5 text-[#60A5FA]" strokeWidth={1.75} />
          <span>Controlled NCR Evaluation</span>
        </div>
        <h1 className="mt-3 font-display text-3xl font-semibold text-[#F8FAFC] sm:text-4xl">
          Paired-Seed A/B Experiment Lab
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#94A3B8]">
          Evaluate dispatch algorithms across identical Delhi NCR arrival seeds and benchmark NLU accuracy across 25 adversarial buyer profiles.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300"
        >
          <AlertCircle className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Paired Dispatch Comparison */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.05, ease: BAR_EASE }}
        className="mf-panel space-y-6 p-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
              Delhi NCR Dispatch A/B · Greedy Nearest vs. Batched Bipartite
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Both algorithms receive identical request timestamps, pickup coordinates, and fleet positions per seed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runComparison()}
            disabled={loadingSim}
            className="mf-btn-accent inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-50"
          >
            {loadingSim ? (
              <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} />
            ) : (
              <Play className="size-3.5" strokeWidth={1.75} />
            )}
            <span>{loadingSim ? "Running Paired Seeds..." : `Run ${numSeeds}-Seed Comparison`}</span>
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="exp-scenario" className="text-xs font-medium text-[#94A3B8]">
              NCR Scenario
            </label>
            <select
              id="exp-scenario"
              value={scenarioId}
              onChange={(e) => setScenarioId(e.target.value)}
              className="mf-input mt-1.5 w-full px-3 py-2.5 text-xs font-medium"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id} className="bg-[#0B101C] text-[#F8FAFC]">
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="exp-batch-window" className="text-xs font-medium text-[#94A3B8]">
              Batch Window (sec)
            </label>
            <input
              id="exp-batch-window"
              type="number"
              min="2"
              max="30"
              value={batchWindow}
              onChange={(e) => setBatchWindow(parseInt(e.target.value, 10) || 8)}
              className="mf-input mt-1.5 w-full px-3 py-2.5 font-mono text-xs tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="exp-num-seeds" className="text-xs font-medium text-[#94A3B8]">
              Number of Paired Seeds
            </label>
            <input
              id="exp-num-seeds"
              type="number"
              min="1"
              max="10"
              value={numSeeds}
              onChange={(e) => setNumSeeds(Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 5)))}
              className="mf-input mt-1.5 w-full px-3 py-2.5 font-mono text-xs tabular-nums"
            />
          </div>
        </div>

        {loadingInitial && !compareData ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="h-56 rounded-xl border border-white/[0.08] bg-white/[0.02]" />
            <div className="h-56 rounded-xl border border-white/[0.08] bg-white/[0.02]" />
          </div>
        ) : compareData ? (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#F8FAFC]">
                      Wait &amp; Travel Time
                    </h3>
                    <p className="text-[11px] text-[#64748B]">Seconds · lower is better</p>
                  </div>
                  <div className="flex items-center gap-3.5 text-[11px] font-medium text-[#94A3B8]">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-[#F59E0B]" />
                      Greedy
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-[#3B82F6]" />
                      Batched
                    </span>
                  </div>
                </div>
                <div className="space-y-3.5">
                  {[
                    { key: "avg_pickup_eta_s", label: "Mean Pickup ETA" },
                    { key: "avg_actual_pickup_wait_s", label: "Mean Actual Wait" },
                    { key: "p90_pickup_wait_s", label: "p90 Pickup Wait" },
                    { key: "p95_pickup_wait_s", label: "p95 Tail Wait" },
                  ].map((item, idx) => {
                    const nVal = compareData.nearest_summary[item.key]?.mean ?? 0;
                    const bVal = compareData.batched_summary[item.key]?.mean ?? 0;
                    const maxVal = Math.max(
                      1,
                      compareData.nearest_summary.p95_pickup_wait_s?.mean ?? 1,
                      compareData.batched_summary.p95_pickup_wait_s?.mean ?? 1
                    );
                    const nPct = Math.min(100, (nVal / maxVal) * 100);
                    const bPct = Math.min(100, (bVal / maxVal) * 100);
                    return (
                      <div key={`${compareRunKey}-${item.key}`} className="space-y-1.5 text-xs">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-medium text-[#E2E8F0]">{item.label}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                            <span className="text-amber-300">{nVal.toFixed(0)}s</span>
                            {" vs "}
                            <span className="text-blue-300">{bVal.toFixed(0)}s</span>
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${nPct}%` }}
                              transition={{ duration: 0.7, delay: idx * 0.05, ease: BAR_EASE }}
                              className="h-full rounded-full bg-[#F59E0B]"
                            />
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${bPct}%` }}
                              transition={{ duration: 0.7, delay: idx * 0.05 + 0.06, ease: BAR_EASE }}
                              className="h-full rounded-full bg-[#3B82F6]"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#F8FAFC]">
                      Throughput &amp; Reliability
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Percentage · {compareData.seeds.length} paired seeds
                    </p>
                  </div>
                  <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#94A3B8]">
                    Seeds: {compareData.seeds.join(", ")}
                  </span>
                </div>
                <div className="space-y-3.5">
                  {[
                    { key: "match_completion_rate", label: "Completion Rate (Higher Better)" },
                    { key: "driver_utilisation", label: "Fleet Utilisation" },
                    { key: "acceptance_rate", label: "Driver Acceptance Rate" },
                    { key: "cancellation_rate", label: "Cancellation Rate (Lower Better)" },
                  ].map((item, idx) => {
                    const nVal = (compareData.nearest_summary[item.key]?.mean ?? 0) * 100;
                    const bVal = (compareData.batched_summary[item.key]?.mean ?? 0) * 100;
                    return (
                      <div key={`${compareRunKey}-${item.key}`} className="space-y-1.5 text-xs">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-medium text-[#E2E8F0]">{item.label}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                            <span className="text-amber-300">{nVal.toFixed(1)}%</span>
                            {" vs "}
                            <span className="text-blue-300">{bVal.toFixed(1)}%</span>
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(100, nVal)}%` }}
                              transition={{ duration: 0.7, delay: idx * 0.05, ease: BAR_EASE }}
                              className="h-full rounded-full bg-[#F59E0B]"
                            />
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(100, bVal)}%` }}
                              transition={{ duration: 0.7, delay: idx * 0.05 + 0.06, ease: BAR_EASE }}
                              className="h-full rounded-full bg-[#3B82F6]"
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
                  <tr className="border-b border-white/[0.08] font-mono text-[11px] text-[#64748B]">
                    <th className="py-3 pr-4 font-medium">Metric</th>
                    <th className="py-3 pr-4 font-medium">Greedy Nearest (Mean ± Std)</th>
                    <th className="py-3 pr-4 font-medium">Batched Bipartite (Mean ± Std)</th>
                    <th className="py-3 font-medium">Net Shift (Batched − Greedy)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {COMPARE_METRICS.map((m) => {
                    const nStat = compareData.nearest_summary[m.key];
                    const bStat = compareData.batched_summary[m.key];
                    const delta = compareData.batched_minus_nearest[m.key];
                    const isPct = m.unit === "%";
                    const fmt = (v: number) => (isPct ? `${(v * 100).toFixed(1)}%` : `${v.toFixed(1)}s`);
                    const improved = m.lowerIsBetter ? delta < 0 : delta > 0;
                    return (
                      <tr key={m.key} className="transition-colors hover:bg-white/[0.03]">
                        <td className="py-3 pr-4 font-medium text-[#F8FAFC]">{m.label}</td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-amber-300">
                          {fmt(nStat.mean)}{" "}
                          <span className="text-[#64748B]">± {fmt(nStat.std)}</span>
                        </td>
                        <td className="py-3 pr-4 font-mono tabular-nums text-blue-300">
                          {fmt(bStat.mean)}{" "}
                          <span className="text-[#64748B]">± {fmt(bStat.std)}</span>
                        </td>
                        <td className="py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                              delta === 0
                                ? "border-white/[0.08] bg-white/[0.04] text-[#94A3B8]"
                                : improved
                                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                                : "border-rose-500/25 bg-rose-500/10 text-rose-300"
                            }`}
                          >
                            {delta > 0 ? "+" : ""}
                            {fmt(delta)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </motion.section>

      {/* Module 1 Evaluation Benchmark */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.12, ease: BAR_EASE }}
        className="mf-panel space-y-5 p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
              Delhi NCR RFQ Extraction &amp; Ranking Regression Suite (25 Profiles)
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Tests Hindi, Hinglish, typos, metric-tonne conversions, mid-turn hub reversals, and regional/MOQ no-match diagnostics.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runProcurementEval()}
            disabled={loadingEval}
            className="mf-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loadingEval ? "animate-spin" : ""}`} strokeWidth={1.75} />
            <span>{loadingEval ? "Evaluating..." : "Re-Run 25-Case Suite"}</span>
          </button>
        </div>

        {loadingInitial && !evalReport ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-20 rounded-xl border border-white/[0.08] bg-white/[0.02]" />
            ))}
          </div>
        ) : evalReport ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-4">
                <div className="font-medium text-[#94A3B8]">Slot Extraction Accuracy</div>
                <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#34D399]">
                  <AnimatedNumber value={evalReport.extraction_accuracy * 100} decimals={1} suffix="%" />
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-4">
                <div className="font-medium text-[#94A3B8]">Recall@5</div>
                <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#34D399]">
                  <AnimatedNumber value={evalReport.recall_at_5 * 100} decimals={1} suffix="%" />
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-4">
                <div className="font-medium text-[#94A3B8]">p95 Parse Latency</div>
                <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#60A5FA]">
                  {evalReport.p95_latency_ms} ms
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0B101C]/80 p-4">
                <div className="font-medium text-[#94A3B8]">Adversarial Blockers Caught</div>
                <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#FBBF24]">
                  {(evalReport.unsuccessful_match_rate * 100).toFixed(0)}%
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] font-mono text-[11px] text-[#64748B]">
                    <th className="py-2.5 pr-4 font-medium">Case</th>
                    <th className="py-2.5 pr-4 font-medium">Test Scenario</th>
                    <th className="py-2.5 pr-4 font-medium">Expected</th>
                    <th className="py-2.5 pr-4 font-medium">Actual</th>
                    <th className="py-2.5 pr-4 font-medium">Shortlist / Blocker Explanation</th>
                    <th className="py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {evalReport.case_results.map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-4 font-mono font-semibold text-blue-300">{c.id}</td>
                      <td className="py-2.5 pr-4 font-medium text-[#F8FAFC]">{c.profile}</td>
                      <td className="py-2.5 pr-4 font-mono text-[#94A3B8]">{c.expected_status}</td>
                      <td className="py-2.5 pr-4 font-mono text-[#E2E8F0]">{c.actual_status}</td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-[#94A3B8]">
                        {c.matched_ids.length ? c.matched_ids.join(", ") : c.diagnostic || "—"}
                      </td>
                      <td className="py-2.5">
                        {c.recall_hit ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                            <CheckCircle2 className="size-3" strokeWidth={2} />
                            PASS
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                            <XCircle className="size-3" strokeWidth={2} />
                            MISS
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </motion.section>
    </motion.div>
  );
}
