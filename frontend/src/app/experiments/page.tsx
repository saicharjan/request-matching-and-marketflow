"use client";

import { motion } from "framer-motion";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  RefreshCw,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { TiltSurface } from "@/components/TiltSurface";
import { apiFetch } from "@/lib/api";
import type { ExperimentCompareResponse, ScenarioConfig } from "@/lib/types";
import { clearDispatchHandoff, getDispatchHandoff, type DispatchHandoff } from "@/lib/workflow";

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

function clampBatchWindow(raw: number | string): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  return Math.max(2, Math.min(30, Math.trunc(num) || 8));
}

function clampBaseSeed(raw: number | string): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  return Math.max(1, Math.min(99999, Math.trunc(num) || 42));
}

export default function ExperimentsPage() {
  const [scenarios, setScenarios] = useState<ScenarioConfig[]>([]);
  const [scenarioId, setScenarioId] = useState("demand_spike");
  const [batchWindow, setBatchWindow] = useState(8);
  const [baseSeed, setBaseSeed] = useState(42);
  const [numSeeds, setNumSeeds] = useState(5);
  const [dispatchHandoff, setDispatchHandoff] = useState<DispatchHandoff | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [compareData, setCompareData] = useState<ExperimentCompareResponse | null>(null);
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingSim, setLoadingSim] = useState(false);
  const [loadingEval, setLoadingEval] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const appliedInitialDispatchRef = useRef(false);
  const userModifiedRef = useRef(false);

  useEffect(() => {
    const syncDispatch = () => {
      const current = getDispatchHandoff();
      setDispatchHandoff(current);
      if (current && !appliedInitialDispatchRef.current && !userModifiedRef.current) {
        appliedInitialDispatchRef.current = true;
        setScenarioId(current.scenarioId);
        setBatchWindow(clampBatchWindow(current.batchWindow));
        setBaseSeed(clampBaseSeed(current.seed));
      }
    };
    const tid = window.setTimeout(syncDispatch, 0);
    window.addEventListener("marketflow-workflow-changed", syncDispatch);
    return () => {
      window.clearTimeout(tid);
      window.removeEventListener("marketflow-workflow-changed", syncDispatch);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const savedDispatch = getDispatchHandoff();
    const clampedSavedSeed = savedDispatch ? clampBaseSeed(savedDispatch.seed) : 42;
    const clampedSavedBatch = savedDispatch ? clampBatchWindow(savedDispatch.batchWindow) : 8;
    const comparePromise = savedDispatch
      ? apiFetch<ExperimentCompareResponse>("/api/v1/simulator/compare", {
          method: "POST",
          body: JSON.stringify({
            scenario_id: savedDispatch.scenarioId,
            seeds: [clampedSavedSeed, clampedSavedSeed + 1, clampedSavedSeed + 2],
            batch_window_seconds: clampedSavedBatch,
          }),
        }).catch(() =>
          apiFetch<ExperimentCompareResponse>("/api/v1/simulator/baseline-compare")
        )
      : apiFetch<ExperimentCompareResponse>("/api/v1/simulator/baseline-compare");

    Promise.all([
      apiFetch<{ scenarios: ScenarioConfig[] }>("/api/v1/simulator/scenarios"),
      comparePromise,
      apiFetch<EvalReport>("/api/v1/procurement/evaluate", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    ])
      .then(([sRes, baseCmp, baseEval]) => {
        if (!active) return;
        setScenarios(sRes.scenarios);
        if (!userModifiedRef.current) {
          if (savedDispatch && getDispatchHandoff()) {
            setDispatchHandoff(savedDispatch);
            setScenarioId(savedDispatch.scenarioId);
            setBatchWindow(clampedSavedBatch);
            setBaseSeed(clampedSavedSeed);
          }
          setCompareData(baseCmp);
        }
        setEvalReport((prev) => prev ?? baseEval);
      })
      .catch((err) => {
        if (!active || userModifiedRef.current) return;
        setError(err instanceof Error ? err.message : "Failed to load experiment baselines.");
      })
      .finally(() => {
        if (active) setLoadingInitial(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const safeBaseSeed = clampBaseSeed(baseSeed);

  async function runComparison() {
    userModifiedRef.current = true;
    setLoadingSim(true);
    setError(null);
    const safeBatchWindow = clampBatchWindow(batchWindow);
    const safeNumSeeds = Math.max(1, Math.min(10, Math.trunc(numSeeds) || 5));
    const seeds = Array.from({ length: safeNumSeeds }, (_, i) => safeBaseSeed + i);
    try {
      const res = await apiFetch<ExperimentCompareResponse>("/api/v1/simulator/compare", {
        method: "POST",
        body: JSON.stringify({
          scenario_id: scenarioId,
          seeds,
          batch_window_seconds: safeBatchWindow,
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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] pb-6">
        <div>
          <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945]">
            <FlaskConical className="size-3.5 text-[#E0441A]" strokeWidth={1.75} />
            <span>Controlled NCR Evaluation</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-bold text-[#141413] sm:text-4xl">
            Paired-Seed A/B Experiment Lab
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#4A4945]">
            Evaluate dispatch algorithms across identical Delhi NCR arrival seeds and benchmark NLU accuracy across 25 adversarial buyer profiles.
          </p>
        </div>

        <InspectorTooltip
          title="Inspect Aggregate Benchmarks"
          description="Opens the zero-PII Executive Analytics view summarizing live simulation histories, procurement funnels, and corridor benchmarks."
          meta="Module 3 → Analytics · Zero-PII"
          preferredSide="bottom"
        >
          <Link
            href="/analytics"
            className="group mf-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
          >
            <BarChart3
              className="size-3.5 text-[#E0441A] transition-colors group-hover:text-white"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Inspect Aggregate Benchmarks →</span>
          </Link>
        </InspectorTooltip>
      </div>

      {dispatchHandoff && !bannerDismissed ? (
        <div
          role="status"
          className="mf-panel flex flex-wrap items-center justify-between gap-3 border-l-[3px] border-l-[#166534] px-4 py-3 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#166534]/25 bg-[#166534]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#166534]">
              <Truck className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>
                Loaded from Module 2 Dispatch: {dispatchHandoff.scenarioName} (Seed #{dispatchHandoff.seed})
              </span>
            </span>
            <span className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#4A4945]">
              Batch {dispatchHandoff.batchWindow}s
            </span>
            {typeof dispatchHandoff.p95ReductionS === "number" ? (
              <span className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#141413]">
                p95 Δ {dispatchHandoff.p95ReductionS >= 0 ? `-${dispatchHandoff.p95ReductionS}s` : `+${Math.abs(dispatchHandoff.p95ReductionS)}s`}
              </span>
            ) : null}
          </div>

          <InspectorTooltip
            title="Dismiss Handoff Notice"
            description="Hides this Module 2 Dispatch banner while keeping the prefilled scenario and batch window ready for testing."
            meta="Dismiss Notice"
          >
            <button
              type="button"
              onClick={() => {
                setBannerDismissed(true);
                clearDispatchHandoff();
                setDispatchHandoff(null);
              }}
              aria-label="Dismiss dispatch handoff notice"
              className="inline-flex items-center gap-1 rounded-full border border-[#CFCAC0] bg-[#EBE8E1] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945] transition-colors hover:border-[#141413] hover:bg-[#141413] hover:text-[#F5F3EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
            >
              <X className="size-3" strokeWidth={1.75} aria-hidden="true" />
              <span>Dismiss</span>
            </button>
          </InspectorTooltip>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-[6px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-4 py-3 text-xs font-medium text-[#B91C1C]"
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
            <h2 className="font-display text-lg font-bold text-[#141413]">
              Delhi NCR Dispatch A/B · Greedy Nearest vs. Batched Bipartite
            </h2>
            <p className="mt-1 text-xs text-[#4A4945]">
              Both algorithms receive identical request timestamps, pickup coordinates, and fleet positions per seed.
            </p>
          </div>
          <InspectorTooltip
            title="Run Paired-Seed A/B Comparison"
            description="Replays identical Delhi NCR arrival streams and initial fleet coordinates across both Greedy Nearest and Batched Bipartite for N seeds, reporting mean ± std deltas."
            meta={`POST /api/v1/simulator/compare · ${numSeeds} Seeds`}
            preferredSide="bottom"
          >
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
          </InspectorTooltip>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="exp-scenario" className="text-xs font-medium text-[#4A4945]">
              NCR Scenario
            </label>
            <InspectorTooltip
              title="Experiment Traffic Scenario"
              description="Selects which Delhi NCR demand regime (steady load, hub spike, or supply shortage) both dispatch policies are benchmarked against."
              meta="Controlled Demand Profile"
              className="mt-1.5 block w-full"
            >
              <select
                id="exp-scenario"
                value={scenarioId}
                onChange={(e) => {
                  userModifiedRef.current = true;
                  setScenarioId(e.target.value);
                }}
                className="mf-input w-full px-3 py-2.5 text-xs font-medium"
              >
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#FBFAF7] text-[#141413]">
                    {s.name}
                  </option>
                ))}
              </select>
            </InspectorTooltip>
          </div>
          <div>
            <label htmlFor="exp-batch-window" className="text-xs font-medium text-[#4A4945]">
              Batch Window (sec)
            </label>
            <InspectorTooltip
              title="Kuhn-Munkres Batch Window"
              description="Sets the request accumulation horizon (2–30 seconds) used by Batched Bipartite matching during the paired comparison."
              meta={`Batch Horizon · ${batchWindow}s`}
              className="mt-1.5 block w-full"
            >
              <input
                id="exp-batch-window"
                type="number"
                min="2"
                max="30"
                value={batchWindow}
                onChange={(e) => {
                  userModifiedRef.current = true;
                  setBatchWindow(clampBatchWindow(e.target.value));
                }}
                className="mf-input w-full px-3 py-2.5 font-mono text-xs tabular-nums"
              />
            </InspectorTooltip>
          </div>
          <div>
            <label htmlFor="exp-num-seeds" className="text-xs font-medium text-[#4A4945]">
              Number of Paired Seeds
            </label>
            <InspectorTooltip
              title="Paired Random Seed Count"
              description={`Runs seeds ${safeBaseSeed} through ${safeBaseSeed + numSeeds - 1} across both algorithms to separate true allocation gains from random arrival variance.`}
              meta={`Seeds · ${safeBaseSeed}–${safeBaseSeed + numSeeds - 1}`}
              className="mt-1.5 block w-full"
            >
              <input
                id="exp-num-seeds"
                type="number"
                min="1"
                max="10"
                value={numSeeds}
                onChange={(e) => {
                  userModifiedRef.current = true;
                  setNumSeeds(
                    Math.max(1, Math.min(10, Math.trunc(Number(e.target.value)) || 5))
                  );
                }}
                className="mf-input w-full px-3 py-2.5 font-mono text-xs tabular-nums"
              />
            </InspectorTooltip>
          </div>
        </div>

        {loadingInitial && !compareData ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="h-56 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5]/60" />
            <div className="h-56 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5]/60" />
          </div>
        ) : compareData ? (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <TiltSurface maxTilt={1.5} className="h-full rounded-[4px]">
                <div className="h-full space-y-4 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#141413]">
                      Wait &amp; Travel Time
                    </h3>
                    <p className="font-mono text-[11px] text-[#74716B]">Seconds · lower is better</p>
                  </div>
                  <div className="flex items-center gap-3.5 font-mono text-[11px] font-medium text-[#4A4945]">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E0441A]" />
                      Greedy
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[2px] bg-[#141413]" />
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
                          <span className="font-medium text-[#141413]">{item.label}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[#74716B]">
                            <span className="font-semibold text-[#E0441A]">{nVal.toFixed(0)}s</span>
                            {" vs "}
                            <span className="font-semibold text-[#141413]">{bVal.toFixed(0)}s</span>
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E2DED5]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${nPct}%` }}
                              transition={{ duration: 0.7, delay: idx * 0.05, ease: BAR_EASE }}
                              className="h-full rounded-[2px] bg-[#E0441A]"
                            />
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E2DED5]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${bPct}%` }}
                              transition={{ duration: 0.7, delay: idx * 0.05 + 0.06, ease: BAR_EASE }}
                              className="h-full rounded-[2px] bg-[#141413]"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                </div>
              </TiltSurface>

              <TiltSurface maxTilt={1.5} className="h-full rounded-[4px]">
                <div className="h-full space-y-4 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#141413]">
                      Throughput &amp; Reliability
                    </h3>
                    <p className="font-mono text-[11px] text-[#74716B]">
                      Percentage · {compareData.seeds.length} paired seeds
                    </p>
                  </div>
                  <span className="rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#4A4945]">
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
                          <span className="font-medium text-[#141413]">{item.label}</span>
                          <span className="font-mono text-[11px] tabular-nums text-[#74716B]">
                            <span className="font-semibold text-[#E0441A]">{nVal.toFixed(1)}%</span>
                            {" vs "}
                            <span className="font-semibold text-[#141413]">{bVal.toFixed(1)}%</span>
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E2DED5]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(100, nVal)}%` }}
                              transition={{ duration: 0.7, delay: idx * 0.05, ease: BAR_EASE }}
                              className="h-full rounded-[2px] bg-[#E0441A]"
                            />
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#E2DED5]">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.min(100, bVal)}%` }}
                              transition={{ duration: 0.7, delay: idx * 0.05 + 0.06, ease: BAR_EASE }}
                              className="h-full rounded-[2px] bg-[#141413]"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                </div>
              </TiltSurface>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#CFCAC0] font-mono text-[11px] text-[#74716B]">
                    <th className="py-3 pr-4 font-medium">Metric</th>
                    <th className="py-3 pr-4 font-medium">Greedy Nearest (Mean ± Std)</th>
                    <th className="py-3 pr-4 font-medium">Batched Bipartite (Mean ± Std)</th>
                    <th className="py-3 font-medium">Net Shift (Batched − Greedy)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#CFCAC0]/75">
                  {COMPARE_METRICS.map((m) => {
                    const nStat = compareData.nearest_summary[m.key];
                    const bStat = compareData.batched_summary[m.key];
                    const delta = compareData.batched_minus_nearest[m.key];
                    const isPct = m.unit === "%";
                    const fmt = (v: number) => (isPct ? `${(v * 100).toFixed(1)}%` : `${v.toFixed(1)}s`);
                    const improved = m.lowerIsBetter ? delta < 0 : delta > 0;
                    return (
                      <tr key={m.key} className="transition-colors hover:bg-[#E2DED5]/55">
                        <td className="py-3 pr-4 font-medium text-[#141413]">{m.label}</td>
                        <td className="py-3 pr-4 font-mono font-semibold tabular-nums text-[#E0441A]">
                          {fmt(nStat.mean)}{" "}
                          <span className="font-normal text-[#74716B]">± {fmt(nStat.std)}</span>
                        </td>
                        <td className="py-3 pr-4 font-mono font-semibold tabular-nums text-[#141413]">
                          {fmt(bStat.mean)}{" "}
                          <span className="font-normal text-[#74716B]">± {fmt(bStat.std)}</span>
                        </td>
                        <td className="py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                              delta === 0
                                ? "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]"
                                : improved
                                ? "border-[#166534]/25 bg-[#166534]/10 text-[#166534]"
                                : "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C]"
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
            <h2 className="font-display text-lg font-bold text-[#141413]">
              Delhi NCR RFQ Extraction &amp; Ranking Regression Suite (25 Profiles)
            </h2>
            <p className="mt-1 text-xs text-[#4A4945]">
              Tests Hindi, Hinglish, typos, metric-tonne conversions, mid-turn hub reversals, and regional/MOQ no-match diagnostics.
            </p>
          </div>
          <InspectorTooltip
            title="Re-Run 25-Case Regression Suite"
            description="Executes all 25 adversarial Delhi NCR buyer profiles (Hindi, Hinglish, typos, tonne-to-kg conversion, hub flips, and MOQ/coverage blockers) against live Engine 01."
            meta="POST /api/v1/procurement/evaluate"
          >
            <button
              type="button"
              onClick={() => void runProcurementEval()}
              disabled={loadingEval}
              className="mf-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-50"
            >
              <RefreshCw className={`size-3.5 ${loadingEval ? "animate-spin" : ""}`} strokeWidth={1.75} />
              <span>{loadingEval ? "Evaluating..." : "Re-Run 25-Case Suite"}</span>
            </button>
          </InspectorTooltip>
        </div>

        {loadingInitial && !evalReport ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-20 rounded-[4px] border border-[#CFCAC0] bg-[#E2DED5]/60" />
            ))}
          </div>
        ) : evalReport ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
                <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-4">
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#74716B]">
                    Slot Extraction Accuracy
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#166534]">
                    <AnimatedNumber value={evalReport.extraction_accuracy * 100} decimals={1} suffix="%" />
                  </div>
                </div>
              </TiltSurface>
              <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
                <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-4">
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#74716B]">
                    Recall@5
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#166534]">
                    <AnimatedNumber value={evalReport.recall_at_5 * 100} decimals={1} suffix="%" />
                  </div>
                </div>
              </TiltSurface>
              <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
                <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-4">
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#74716B]">
                    p95 Parse Latency
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#141413]">
                    {evalReport.p95_latency_ms} ms
                  </div>
                </div>
              </TiltSurface>
              <TiltSurface maxTilt={2.5} className="h-full rounded-[4px]">
                <div className="h-full rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1]/75 p-4">
                  <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#74716B]">
                    Adversarial Blockers Caught
                  </div>
                  <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#E0441A]">
                    {(evalReport.unsuccessful_match_rate * 100).toFixed(0)}%
                  </div>
                </div>
              </TiltSurface>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#CFCAC0] font-mono text-[11px] text-[#74716B]">
                    <th className="py-2.5 pr-4 font-medium">Case</th>
                    <th className="py-2.5 pr-4 font-medium">Test Scenario</th>
                    <th className="py-2.5 pr-4 font-medium">Expected</th>
                    <th className="py-2.5 pr-4 font-medium">Actual</th>
                    <th className="py-2.5 pr-4 font-medium">Shortlist / Blocker Explanation</th>
                    <th className="py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#CFCAC0]/75">
                  {evalReport.case_results.map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-[#E2DED5]/55">
                      <td className="py-2.5 pr-4 font-mono font-semibold text-[#E0441A]">{c.id}</td>
                      <td className="py-2.5 pr-4 font-medium text-[#141413]">{c.profile}</td>
                      <td className="py-2.5 pr-4 font-mono text-[#74716B]">{c.expected_status}</td>
                      <td className="py-2.5 pr-4 font-mono text-[#4A4945]">{c.actual_status}</td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-[#4A4945]">
                        {c.matched_ids.length ? c.matched_ids.join(", ") : c.diagnostic || "—"}
                      </td>
                      <td className="py-2.5">
                        {c.recall_hit ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#166534]/25 bg-[#166534]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#166534]">
                            <CheckCircle2 className="size-3" strokeWidth={2} />
                            PASS
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#B91C1C]/25 bg-[#B91C1C]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#B91C1C]">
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
