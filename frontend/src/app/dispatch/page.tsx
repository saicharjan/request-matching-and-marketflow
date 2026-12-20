"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Check,
  FastForward,
  Filter,
  FlaskConical,
  GitCompare,
  Layers,
  Loader2,
  MapPin,
  PackageCheck,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { CityZoneMap } from "@/components/CityZoneMap";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import { MetricCard } from "@/components/MetricCard";
import { TiltSurface } from "@/components/TiltSurface";
import { apiFetch } from "@/lib/api";
import type { ScenarioConfig, SimulationRunResponse, ZoneInfo } from "@/lib/types";
import {
  clearProcurementHandoff,
  getProcurementHandoff,
  saveDispatchHandoff,
  type ProcurementHandoff,
} from "@/lib/workflow";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

const SPEED_TOOLTIPS: Record<1 | 5 | 20, { title: string; description: string; meta: string }> = {
  1: {
    title: "1x Inspection Pace",
    description:
      "Advances 12 simulated seconds per animation tick so you can watch individual van offers and pickup legs closely.",
    meta: "Playback · Slow Detail",
  },
  5: {
    title: "5x Standard Pace",
    description:
      "Advances 60 simulated seconds per tick for a balanced view of hub surges building and clearing across NCR.",
    meta: "Playback · Balanced",
  },
  20: {
    title: "20x Rapid Sweep",
    description:
      "Advances 4 simulated minutes per tick to review the entire 60-minute corridor flow in just a few seconds.",
    meta: "Playback · Fast Scan",
  },
};

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function eventTypeBadgeClass(eventType: string): string {
  switch (eventType) {
    case "TRIP_COMPLETED":
    case "OFFER_ACCEPTED":
      return "border-[#166534]/25 bg-[#166534]/10 text-[#166534]";
    case "TRIP_CANCELLED":
    case "OFFER_REJECTED":
      return "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C]";
    case "INCENTIVE_REPOSITION":
      return "border-[#B45309]/25 bg-[#B45309]/10 text-[#B45309]";
    case "OFFER_SENT":
    case "TRIP_STARTED":
      return "border-[#E0441A]/25 bg-[#E0441A]/10 text-[#E0441A]";
    default:
      return "border-[#CFCAC0] bg-[#E2DED5] text-[#4A4945]";
  }
}

function clampSeed(raw: number | string): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  return Math.max(1, Math.min(99999, Math.trunc(num) || 1));
}

function clampBatchWindow(raw: number | string): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  return Math.max(2, Math.min(30, Math.trunc(num) || 8));
}

function persistLiveRunSummary(res: SimulationRunResponse): void {
  if (typeof window === "undefined") return;
  try {
    const key = "marketflow_live_runs";
    const existing: unknown = JSON.parse(sessionStorage.getItem(key) || "[]");
    const prevRuns = Array.isArray(existing)
      ? existing.filter(
          (item) =>
            typeof item === "object" &&
            item !== null &&
            (item as { run_id?: unknown }).run_id !== res.run_id
        )
      : [];
    const next = [
      {
        run_id: res.run_id,
        scenario_name: res.scenario_name,
        algorithm: res.algorithm,
        seed: res.seed,
        incentive_enabled: res.incentive_enabled,
        source: "live",
        metrics: res.metrics,
      },
      ...prevRuns,
    ].slice(0, 25);
    sessionStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export default function DispatchSimulatorPage() {
  const [zones, setZones] = useState<ZoneInfo[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioConfig[]>([]);
  const [scenarioId, setScenarioId] = useState("demand_spike");
  const [algorithm, setAlgorithm] = useState<"nearest" | "batched">("batched");
  const [seed, setSeed] = useState(42);
  const [batchWindow, setBatchWindow] = useState(8);
  const [incentiveEnabled, setIncentiveEnabled] = useState(false);
  const [incentiveBonus, setIncentiveBonus] = useState(45);
  const [eventFilter, setEventFilter] = useState("ALL");
  const [runData, setRunData] = useState<SimulationRunResponse | null>(null);
  const [handoff, setHandoff] = useState<ProcurementHandoff | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 5 | 20>(5);
  const [playbackTimeS, setPlaybackTimeS] = useState<number | null>(null);
  const appliedInitialHandoffRef = useRef(false);
  const userModifiedRef = useRef(false);

  useEffect(() => {
    const syncHandoff = () => {
      const current = getProcurementHandoff();
      setHandoff(current);
      if (
        current?.recommendedScenario &&
        !appliedInitialHandoffRef.current &&
        !userModifiedRef.current
      ) {
        appliedInitialHandoffRef.current = true;
        setScenarioId(current.recommendedScenario);
      }
    };
    const tid = window.setTimeout(syncHandoff, 0);
    window.addEventListener("marketflow-workflow-changed", syncHandoff);
    return () => {
      window.clearTimeout(tid);
      window.removeEventListener("marketflow-workflow-changed", syncHandoff);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const initialHandoff = getProcurementHandoff();
    const initialScenarioId = initialHandoff?.recommendedScenario || "demand_spike";
    Promise.all([
      apiFetch<{ zones: ZoneInfo[] }>("/api/v1/simulator/zones"),
      apiFetch<{ scenarios: ScenarioConfig[] }>("/api/v1/simulator/scenarios"),
      apiFetch<SimulationRunResponse>("/api/v1/simulator/run", {
        method: "POST",
        body: JSON.stringify({
          scenario_id: initialScenarioId,
          algorithm: "batched",
          seed: 42,
          batch_window_seconds: 8,
          incentive_enabled: false,
          incentive_bonus: 0,
        }),
      }),
    ])
      .then(([zRes, sRes, initialRun]) => {
        if (!active) return;
        setZones(zRes.zones);
        setScenarios(sRes.scenarios);
        if (userModifiedRef.current) return;
        if (initialHandoff?.recommendedScenario) {
          setScenarioId(initialRun.scenario_id);
        }
        setRunData(initialRun);
        saveDispatchHandoff({
          scenarioId: initialRun.scenario_id,
          scenarioName: initialRun.scenario_name,
          batchWindow: initialRun.batch_window_seconds,
          seed: initialRun.seed,
          p95ReductionS: initialRun.paired_comparison?.p95_wait_reduction_s,
          createdAt: new Date().toISOString(),
        });
        persistLiveRunSummary(initialRun);
      })
      .catch((err) => {
        if (!active || userModifiedRef.current) return;
        setError(err instanceof Error ? err.message : "Failed to load simulator metadata.");
      });
    return () => {
      active = false;
    };
  }, []);

  const maxDurationS = runData?.metrics.duration_seconds ?? 3600;

  useEffect(() => {
    if (!isPlaying || !runData) return;
    const timer = setInterval(() => {
      setPlaybackTimeS((prev) => {
        const next = (prev ?? 0) + 12 * playbackSpeed;
        return next >= maxDurationS ? maxDurationS : next;
      });
    }, 260);
    return () => clearInterval(timer);
  }, [isPlaying, playbackSpeed, maxDurationS, runData]);

  const effectivePlaying = isPlaying && (playbackTimeS === null || playbackTimeS < maxDurationS);

  const activeScenario = scenarios.find((s) => s.id === scenarioId);

  async function executeRun() {
    userModifiedRef.current = true;
    setLoading(true);
    setError(null);
    setIsPlaying(false);
    const safeSeed = clampSeed(seed);
    const safeBatchWindow = clampBatchWindow(batchWindow);
    try {
      const res = await apiFetch<SimulationRunResponse>("/api/v1/simulator/run", {
        method: "POST",
        body: JSON.stringify({
          scenario_id: scenarioId,
          algorithm,
          seed: safeSeed,
          batch_window_seconds: safeBatchWindow,
          incentive_enabled: incentiveEnabled,
          incentive_bonus: incentiveEnabled ? incentiveBonus : 0,
        }),
      });
      setRunData(res);
      setPlaybackTimeS(null);
      saveDispatchHandoff({
        scenarioId: res.scenario_id,
        scenarioName: res.scenario_name,
        batchWindow: res.batch_window_seconds,
        seed: res.seed,
        p95ReductionS: res.paired_comparison?.p95_wait_reduction_s,
        createdAt: new Date().toISOString(),
      });
      persistLiveRunSummary(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation failed.");
    } finally {
      setLoading(false);
    }
  }

  const filteredEvents = (runData?.event_log ?? []).filter((e) => {
    const typeOk = eventFilter === "ALL" ? true : e.event_type === eventFilter;
    const timeOk = playbackTimeS === null ? true : e.sim_time_s <= playbackTimeS;
    return typeOk && timeOk;
  });

  const cmp = runData?.paired_comparison;

  const handoffZoneLabel = handoff
    ? (() => {
        const matchedZone = zones.find((z) => z.id === handoff.zoneId);
        return matchedZone ? `${handoff.zoneId} · ${matchedZone.name}` : `${handoff.zoneId} · ${handoff.city}`;
      })()
    : null;

  function handleClearHandoff() {
    clearProcurementHandoff();
    setHandoff(null);
  }

  function handleExperimentsHandoff() {
    saveDispatchHandoff({
      scenarioId,
      scenarioName: activeScenario?.name ?? runData?.scenario_name ?? scenarioId,
      batchWindow,
      seed,
      p95ReductionS:
        runData?.scenario_id === scenarioId && runData?.seed === seed
          ? runData.paired_comparison?.p95_wait_reduction_s
          : undefined,
      createdAt: new Date().toISOString(),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#CFCAC0] pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-bold text-[#141413] sm:text-4xl">
            Delhi NCR Dispatch Simulator
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#4A4945]">
            Compare Greedy Nearest-Partner dispatch vs. Batched Bipartite (Kuhn-Munkres) allocation across Delhi NCR&apos;s six corridors.
          </p>
        </div>

        <InspectorTooltip
          title="Run 60-Min NCR Simulation"
          description="Executes a full 3,600-second discrete-event heapq dispatch simulation across all 6 Delhi NCR hubs and automatically computes an identical-seed counterfactual."
          meta="POST /api/v1/simulator/run"
          preferredSide="bottom"
        >
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={() => void executeRun()}
            disabled={loading}
            className="mf-btn-accent inline-flex items-center gap-2 px-5 py-2.5 text-xs disabled:opacity-50"
          >
            {loading ? (
              <Loader2 size={15} strokeWidth={1.75} className="animate-spin" />
            ) : (
              <Play size={15} strokeWidth={1.75} />
            )}
            <span>{loading ? "Simulating 60m NCR Flow..." : "Run 60-Min NCR Simulation"}</span>
          </motion.button>
        </InspectorTooltip>
      </div>

      <AnimatePresence>
        {handoff ? (
          <motion.div
            key="procurement-handoff-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            role="status"
            className="mf-panel flex flex-wrap items-center justify-between gap-4 border-l-[3px] border-l-[#E0441A] px-4 py-3.5"
          >
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#E0441A]/30 bg-[#E0441A]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#E0441A]">
                <PackageCheck size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>Active RFQ Handoff from Module 1</span>
              </span>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#4A4945]">
                <span>
                  <strong className="font-semibold text-[#141413]">{handoff.supplierName}</strong>
                </span>
                <span className="text-[#CFCAC0]" aria-hidden="true">
                  |
                </span>
                <span className="font-mono text-[11.5px] text-[#141413]">
                  {handoff.productName}
                  {typeof handoff.quantity === "number" && Number.isFinite(handoff.quantity)
                    ? ` · ${handoff.quantity.toLocaleString()} ${handoff.unit ?? ""}`.trimEnd()
                    : ""}
                </span>
                <span className="text-[#CFCAC0]" aria-hidden="true">
                  |
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11.5px] font-medium text-[#166534]">
                  <MapPin size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span>{handoffZoneLabel}</span>
                </span>
              </div>
            </div>

            <InspectorTooltip
              title="Clear Active RFQ Handoff"
              description="Removes the handed-off supplier and cargo context from session workflow storage while keeping your current simulator configuration intact."
              meta="Clear Session Handoff"
            >
              <button
                type="button"
                onClick={handleClearHandoff}
                aria-label="Clear active RFQ handoff"
                className="inline-flex items-center gap-1 rounded-full border border-[#CFCAC0] bg-[#EBE8E1] px-2.5 py-1 font-mono text-[11px] font-medium text-[#4A4945] transition-colors hover:border-[#141413] hover:bg-[#141413] hover:text-[#F5F3EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
              >
                <X size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Clear</span>
              </button>
            </InspectorTooltip>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {error ? (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            role="alert"
            className="flex items-start gap-2.5 rounded-[6px] border border-[#B91C1C]/25 bg-[#B91C1C]/10 p-4 text-xs font-medium text-[#B91C1C]"
          >
            <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="mf-panel space-y-5 p-5 lg:col-span-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={15} strokeWidth={1.75} className="text-[#4A4945]" />
            <h2 className="font-display text-sm font-bold text-[#141413]">
              Scenario &amp; Dispatch Policy
            </h2>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ncr-scenario" className="text-xs font-medium text-[#4A4945]">
              NCR Traffic Scenario
            </label>
            <InspectorTooltip
              title="Select NCR Demand Scenario"
              description="Switches fleet size, order arrival rate, and corridor surge profile across Delhi NCR's 6 industrial hubs."
              meta="7 Reproducible Scenarios"
              className="block w-full"
            >
              <select
                id="ncr-scenario"
                value={scenarioId}
                onChange={(e) => {
                  userModifiedRef.current = true;
                  const next = e.target.value;
                  setScenarioId(next);
                  const found = scenarios.find((s) => s.id === next);
                  if (found) {
                    setIncentiveEnabled(found.incentive_enabled);
                    setIncentiveBonus(found.incentive_bonus || 45);
                  }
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
            {activeScenario ? (
              <div className="space-y-2 pt-1">
                <p className="text-xs leading-relaxed text-[#74716B]">
                  {activeScenario.description}
                </p>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10.5px]">
                  <span className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 text-[#4A4945]">
                    {activeScenario.num_partners} fleet
                  </span>
                  <span className="rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-2 py-0.5 text-[#4A4945]">
                    {activeScenario.request_rate_per_min} req/min
                  </span>
                  {activeScenario.spike_zone ? (
                    <span className="rounded-[4px] border border-[#E0441A]/25 bg-[#E0441A]/10 px-2 py-0.5 text-[#E0441A]">
                      Spike: {activeScenario.spike_zone}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#4A4945]">Allocation Strategy</span>
            <div className="grid grid-cols-2 gap-2">
              <InspectorTooltip
                title="Greedy Nearest Dispatch"
                description="Assigns each arriving order immediately to the single closest idle van. Zero batching delay, but triggers cross-corridor sprawl and higher p95 tail waits under surges."
                meta="Baseline · Local Greedy"
                className="flex w-full"
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  aria-pressed={algorithm === "nearest"}
                  onClick={() => {
                    userModifiedRef.current = true;
                    setAlgorithm("nearest");
                  }}
                  className={`inline-flex w-full items-center justify-center gap-1.5 rounded-[4px] border px-3 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                    algorithm === "nearest"
                      ? "border-[#E0441A]/35 bg-[#E0441A]/10 text-[#E0441A]"
                      : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                  }`}
                >
                  <Zap size={15} strokeWidth={1.75} />
                  <span>Greedy Nearest</span>
                </motion.button>
              </InspectorTooltip>

              <InspectorTooltip
                title="Batched Bipartite (Kuhn-Munkres)"
                description="Pools incoming requests across the batch window and solves global minimum-cost bipartite matching to prevent greedy starvation and slash p95 pickup waits."
                meta="Optimal · Hungarian Solver"
                className="flex w-full"
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  aria-pressed={algorithm === "batched"}
                  onClick={() => {
                    userModifiedRef.current = true;
                    setAlgorithm("batched");
                  }}
                  className={`inline-flex w-full items-center justify-center gap-1.5 rounded-[4px] border px-3 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                    algorithm === "batched"
                      ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                      : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                  }`}
                >
                  <Layers size={15} strokeWidth={1.75} />
                  <span>Batched Bipartite</span>
                </motion.button>
              </InspectorTooltip>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {algorithm === "batched" ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="overflow-hidden"
              >
                <InspectorTooltip
                  title="Batch Collection Window"
                  description="Sets how many seconds orders accumulate before each Kuhn-Munkres global assignment solve. Longer windows pool more options at the cost of slight match delay."
                  meta={`Current Window · ${batchWindow}s`}
                  className="block w-full"
                >
                  <div className="space-y-2 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3">
                    <div className="flex justify-between text-xs">
                      <label htmlFor="batch-window" className="font-medium text-[#4A4945]">
                        Batch Collection Window
                      </label>
                      <span className="font-mono font-semibold tabular-nums text-[#E0441A]">
                        {batchWindow}s
                      </span>
                    </div>
                    <input
                      id="batch-window"
                      type="range"
                      min="2"
                      max="30"
                      step="1"
                      value={batchWindow}
                      onChange={(e) => {
                        userModifiedRef.current = true;
                        setBatchWindow(clampBatchWindow(e.target.value));
                      }}
                      className="w-full"
                    />
                  </div>
                </InspectorTooltip>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="random-seed" className="text-xs font-medium text-[#4A4945]">
                Random Seed
              </label>
              <InspectorTooltip
                title="Deterministic RNG Seed"
                description="Fixes order arrivals, coordinates, and starting partner positions so Greedy Nearest and Batched Bipartite are compared on the exact same traffic stream."
                meta={`Seed #${seed}`}
                className="mt-1.5 block w-full"
              >
                <input
                  id="random-seed"
                  type="number"
                  min="1"
                  max="99999"
                  value={seed}
                  onChange={(e) => {
                    userModifiedRef.current = true;
                    setSeed(clampSeed(e.target.value));
                  }}
                  className="mf-input w-full px-3 py-2 font-mono text-xs tabular-nums"
                />
              </InspectorTooltip>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#4A4945]">Deficit Bonus</span>
              <InspectorTooltip
                title="Deficit-Zone Repositioning Bonus"
                description="Toggles dynamic INR bonus offers that incentivize idle vans in surplus corridors to physically drive toward spiking deficit hubs before queues stall."
                meta={incentiveEnabled ? `Active · ₹${incentiveBonus} Payout` : "Off · Pure Dispatch Only"}
                className="mt-1.5 flex w-full"
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  aria-pressed={incentiveEnabled}
                  onClick={() => {
                    userModifiedRef.current = true;
                    setIncentiveEnabled((v) => !v);
                  }}
                  className={`inline-flex w-full items-center justify-center gap-1.5 rounded-[4px] border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                    incentiveEnabled
                      ? "border-[#166534]/35 bg-[#166534]/10 text-[#166534]"
                      : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                  }`}
                >
                  {incentiveEnabled ? <Check size={14} strokeWidth={2} /> : null}
                  <span>{incentiveEnabled ? "Active" : "Off"}</span>
                </motion.button>
              </InspectorTooltip>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {incentiveEnabled ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="overflow-hidden"
              >
                <InspectorTooltip
                  title="Repositioning Bonus Payout"
                  description="Sets the INR incentive offered per surplus-to-deficit corridor relocation. Higher payouts boost acceptance rate while raising incentive spend per completed order."
                  meta={`Payout · ₹${incentiveBonus} / Relocate`}
                  className="block w-full"
                >
                  <div className="space-y-2 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-3">
                    <div className="flex justify-between text-xs">
                      <label htmlFor="incentive-bonus" className="font-medium text-[#4A4945]">
                        Repositioning Payout
                      </label>
                      <span className="font-mono font-semibold tabular-nums text-[#B45309]">
                        ₹{incentiveBonus}
                      </span>
                    </div>
                    <input
                      id="incentive-bonus"
                      type="range"
                      min="10"
                      max="150"
                      step="5"
                      value={incentiveBonus}
                      onChange={(e) => {
                        userModifiedRef.current = true;
                        setIncentiveBonus(
                          Math.max(10, Math.min(150, Math.trunc(Number(e.target.value)) || 45))
                        );
                      }}
                      className="w-full"
                    />
                  </div>
                </InspectorTooltip>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {/* Animated Cartographic NCR Map + Transport Bar */}
        <div className="space-y-3 lg:col-span-8">
          <CityZoneMap
            zones={runData?.zones ?? zones}
            zoneMetrics={runData?.metrics.zone_metrics ?? []}
            partners={runData?.partners ?? []}
            segments={runData?.segments ?? []}
            requests={runData?.requests_sample ?? []}
            algorithm={runData?.algorithm ?? algorithm}
            spikeZone={activeScenario?.spike_zone ?? null}
            currentTimeS={playbackTimeS}
          />

          {runData ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: EASE_OUT }}
              className="mf-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
            >
              <div className="flex items-center gap-2">
                <InspectorTooltip
                  title={effectivePlaying ? "Pause Fleet Replay" : "Replay 60-Min Fleet Flow"}
                  description={
                    effectivePlaying
                      ? "Freezes the animated NCR vehicle playback and discrete-event log at the current timestamp for inspection."
                      : "Animates matched delivery vans, order pickups, and live dispatch events sequentially from 00:00 through 60:00."
                  }
                  meta={effectivePlaying ? "Transport · Pause" : `Transport · Play at ${playbackSpeed}x`}
                >
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      if (playbackTimeS === null || playbackTimeS >= maxDurationS) {
                        setPlaybackTimeS(0);
                        setIsPlaying(true);
                        return;
                      }
                      setIsPlaying((p) => !p);
                    }}
                    className="mf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                  >
                    {effectivePlaying ? (
                      <Pause size={14} strokeWidth={2} />
                    ) : (
                      <Play size={14} strokeWidth={2} />
                    )}
                    <span>{effectivePlaying ? "Pause" : "Replay Flow"}</span>
                  </motion.button>
                </InspectorTooltip>

                <InspectorTooltip
                  title="Step Forward +2 Minutes"
                  description="Pauses continuous playback and jumps the simulation clock ahead by 120 seconds to inspect surge transitions step by step."
                  meta="Transport · +120s Step"
                >
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      setIsPlaying(false);
                      setPlaybackTimeS((prev) => Math.min(maxDurationS, (prev ?? 0) + 120));
                    }}
                    className="mf-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                  >
                    <FastForward size={14} strokeWidth={1.75} />
                    <span>+2m</span>
                  </motion.button>
                </InspectorTooltip>

                <InspectorTooltip
                  title="Show Full 60-Min Snapshot"
                  description="Clears the time filter to render every completed route segment and all dispatch events from the full hour at once."
                  meta="Transport · All Routes"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setPlaybackTimeS(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-[#4A4945] transition-colors hover:bg-[#E2DED5] hover:text-[#141413] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
                  >
                    <RotateCcw size={13} strokeWidth={1.75} />
                    <span>Full Snapshot</span>
                  </button>
                </InspectorTooltip>
              </div>

              <div className="flex min-w-[180px] flex-1 items-center gap-2.5">
                <span className="min-w-[42px] font-mono text-xs font-semibold tabular-nums text-[#E0441A]">
                  {playbackTimeS === null ? formatClock(maxDurationS) : formatClock(playbackTimeS)}
                </span>
                <InspectorTooltip
                  title="Scrub Simulation Clock"
                  description="Drag to jump directly to any 30-second interval across the 60-minute Delhi NCR shift and synchronize map routes with the event log."
                  meta="Timeline Scrubber · 30s Increments"
                  className="flex flex-1"
                >
                  <input
                    type="range"
                    aria-label="Simulation replay clock"
                    min="0"
                    max={maxDurationS}
                    step="30"
                    value={playbackTimeS ?? maxDurationS}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setPlaybackTimeS(parseInt(e.target.value, 10));
                    }}
                    className="w-full"
                  />
                </InspectorTooltip>
                <span className="hidden font-mono text-[11px] tabular-nums text-[#74716B] sm:inline">
                  {formatClock(maxDurationS)}
                </span>
              </div>

              <div className="inline-flex items-center gap-1 rounded-full border border-[#CFCAC0] bg-[#E2DED5] p-0.5">
                {([1, 5, 20] as const).map((spd) => {
                  const active = playbackSpeed === spd;
                  const spdTip = SPEED_TOOLTIPS[spd];
                  return (
                    <InspectorTooltip
                      key={spd}
                      title={spdTip.title}
                      description={spdTip.description}
                      meta={spdTip.meta}
                    >
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`relative rounded-full px-2.5 py-1 font-mono text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40 ${
                          active ? "text-[#F5F3EE]" : "text-[#4A4945] hover:text-[#141413]"
                        }`}
                      >
                        {active ? (
                          <motion.span
                            layoutId="dispatch-speed-pill"
                            transition={{ type: "spring", stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-full bg-[#141413]"
                          />
                        ) : null}
                        <span className="relative z-10">{spd}x</span>
                      </button>
                    </InspectorTooltip>
                  );
                })}
              </div>
            </motion.div>
          ) : null}
        </div>
      </div>

      {runData && cmp ? (
        <TiltSurface maxTilt={1.6} className="rounded-[6px]">
          <div
            className={`mf-panel border-l-[3px] p-5 ${
              cmp.p95_wait_reduction_s >= 0
                ? "border-l-[#166534]"
                : "border-l-[#E0441A]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-3xl space-y-1.5">
                <div className="inline-flex items-center gap-1.5 font-mono text-xs text-[#74716B]">
                  <GitCompare size={14} strokeWidth={1.75} className="text-[#E0441A]" />
                  <span>Identical-Seed Counterfactual · Seed #{runData.seed}</span>
                </div>
                <p className="text-sm leading-relaxed text-[#4A4945]">
                  {cmp.p95_wait_reduction_s > 0 ? (
                    <>
                      <strong className="font-semibold text-[#141413]">
                        Batched Bipartite Matching
                      </strong>{" "}
                      beat{" "}
                      <strong className="font-semibold text-[#141413]">Greedy Nearest</strong> on
                      this exact Delhi NCR stream—cutting{" "}
                      <span className="font-mono font-semibold text-[#166534]">
                        p95 tail wait by {cmp.p95_wait_reduction_s}s
                      </span>{" "}
                      <span className="font-mono text-[#141413]">
                        ({cmp.nearest.p95_pickup_wait_s}s
                        <ArrowRight
                          size={13}
                          strokeWidth={1.75}
                          className="mx-1 -mt-0.5 inline text-[#74716B]"
                        />
                        {cmp.batched.p95_pickup_wait_s}s)
                      </span>
                      , saving{" "}
                      <span className="font-mono font-semibold text-[#E0441A]">
                        {cmp.avg_eta_reduction_s}s
                      </span>{" "}
                      mean pickup travel, and shifting completion by{" "}
                      <span className="font-mono font-semibold text-[#166534]">
                        {cmp.completion_gain_pp >= 0 ? "+" : ""}
                        {cmp.completion_gain_pp} pp
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      Under low contention on seed #{runData.seed},{" "}
                      <strong className="font-semibold text-[#141413]">Greedy Nearest</strong>{" "}
                      kept p95 wait at{" "}
                      <span className="font-mono font-semibold text-[#B45309]">
                        {cmp.nearest.p95_pickup_wait_s}s
                      </span>{" "}
                      vs.{" "}
                      <span className="font-mono font-semibold text-[#141413]">
                        {cmp.batched.p95_pickup_wait_s}s
                      </span>
                      .
                    </>
                  )}
                </p>
              </div>

              <div className="flex gap-3 font-mono text-xs">
                <div className="rounded-[4px] border border-[#E0441A]/25 bg-[#E0441A]/10 px-3.5 py-2.5">
                  <div className="text-[11px] font-medium text-[#E0441A]">Greedy p95</div>
                  <div className="mt-0.5 text-base font-semibold tabular-nums text-[#141413]">
                    {cmp.nearest.p95_pickup_wait_s}s
                  </div>
                </div>
                <div className="rounded-[4px] border border-[#166534]/25 bg-[#166534]/10 px-3.5 py-2.5">
                  <div className="text-[11px] font-medium text-[#166534]">Batched p95</div>
                  <div className="mt-0.5 text-base font-semibold tabular-nums text-[#141413]">
                    {cmp.batched.p95_pickup_wait_s}s
                  </div>
                </div>
              </div>
            </div>
          </div>
        </TiltSurface>
      ) : null}

      <div className="mf-panel flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="space-y-0.5">
          <div className="font-mono text-[11px] font-medium text-[#74716B]">
            Module 2 → Module 3 · Multi-Seed Validation
          </div>
          <p className="text-xs text-[#4A4945]">
            Carry <strong className="font-semibold text-[#141413]">{activeScenario?.name ?? runData?.scenario_name ?? scenarioId}</strong>{" "}
            <span className="font-mono text-[#141413]">(Batch {batchWindow}s · Seed #{seed})</span> into paired-seed A/B stress testing.
          </p>
        </div>

        <InspectorTooltip
          title="Stress-Test This Scenario in A/B Lab"
          description="Transfers your active NCR scenario, batch window, and seed directly into Module 3 A/B Lab to validate Greedy Nearest vs. Batched Bipartite across multiple paired seeds."
          meta={`Module 2 → Module 3 · ${scenarioId} · Seed #${seed}`}
        >
          <Link
            href="/experiments"
            onClick={handleExperimentsHandoff}
            className="group mf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/40"
          >
            <FlaskConical
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className="text-[#E0441A] transition-colors group-hover:text-white"
            />
            <span>Stress-Test This Scenario in A/B Lab →</span>
          </Link>
        </InspectorTooltip>
      </div>

      {runData ? (
        <motion.div
          key={runData.run_id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE_OUT }}
          className="space-y-6"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <MetricCard
              label="Order Completion"
              value={
                <AnimatedNumber
                  value={runData.metrics.match_completion_rate * 100}
                  decimals={1}
                  suffix="%"
                />
              }
              subtext={`${runData.metrics.completed_requests}/${runData.metrics.total_requests} NCR orders`}
              accent="teal"
            />
            <MetricCard
              label="Mean Pickup ETA"
              value={<AnimatedNumber value={runData.metrics.avg_pickup_eta_s} decimals={1} suffix="s" />}
              subtext={`Match delay: ${runData.metrics.avg_time_to_match_s}s`}
              accent="sky"
            />
            <MetricCard
              label="p95 Tail Wait"
              value={<AnimatedNumber value={runData.metrics.p95_pickup_wait_s} decimals={1} suffix="s" />}
              subtext={`p90: ${runData.metrics.p90_pickup_wait_s}s`}
              accent="amber"
            />
            <MetricCard
              label="Fleet Utilisation"
              value={
                <AnimatedNumber
                  value={runData.metrics.driver_utilisation * 100}
                  decimals={1}
                  suffix="%"
                />
              }
              subtext={`Offer accept: ${(runData.metrics.acceptance_rate * 100).toFixed(1)}%`}
            />
            <MetricCard
              label="Incentive Spend"
              value={<AnimatedNumber value={runData.metrics.incentive_cost} decimals={0} prefix="₹" />}
              subtext={`₹${runData.metrics.incentive_cost_per_completion.toFixed(1)} / completed order`}
              accent={runData.metrics.incentive_cost > 0 ? "amber" : "default"}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="mf-panel overflow-x-auto p-5 lg:col-span-6">
              <div className="mb-3.5 flex items-center gap-2">
                <MapPin size={15} strokeWidth={1.75} className="text-[#4A4945]" />
                <h2 className="font-display text-sm font-bold text-[#141413]">
                  Delhi NCR Hub-by-Hub Wait Equity
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#CFCAC0] font-mono text-[11px] font-medium text-[#74716B]">
                    <th className="py-2.5 pr-3">NCR Hub</th>
                    <th className="py-2.5 pr-3">Done</th>
                    <th className="py-2.5 pr-3">Rate</th>
                    <th className="py-2.5 pr-3 text-right">Avg</th>
                    <th className="py-2.5 pr-3 text-right">p90</th>
                    <th className="py-2.5 text-right">p95</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#CFCAC0]/70">
                  {runData.metrics.zone_metrics.map((zm) => (
                    <tr key={zm.zone_id} className="transition-colors hover:bg-[#EBE8E1]/70">
                      <td className="py-2.5 pr-3 font-medium text-[#141413]">
                        <span className="font-mono text-[11px] font-semibold text-[#E0441A]">
                          {zm.zone_id}
                        </span>
                        <span className="mx-1.5 text-[#74716B]">·</span>
                        <span>{zm.zone_name}</span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-[#4A4945]">
                        {zm.completed}/{zm.requests}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="w-9 font-mono font-semibold tabular-nums text-[#166534]">
                            {(zm.completion_rate * 100).toFixed(0)}%
                          </span>
                          <div className="hidden h-1.5 w-14 overflow-hidden rounded-[2px] bg-[#E2DED5] sm:block">
                            <motion.div
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: Math.min(1, Math.max(0, zm.completion_rate)) }}
                              transition={{ duration: 0.65, ease: EASE_OUT }}
                              style={{ transformOrigin: "left" }}
                              className="h-full w-full rounded-[2px] bg-[#166534]"
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#4A4945]">
                        {zm.avg_pickup_wait_s}s
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#4A4945]">
                        {zm.p90_pickup_wait_s}s
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-[#E0441A]">
                        {zm.p95_pickup_wait_s}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mf-panel p-5 lg:col-span-6">
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity size={15} strokeWidth={1.75} className="text-[#4A4945]" />
                  <h2 className="font-display text-sm font-bold text-[#141413]">
                    Live Dispatch Timeline
                  </h2>
                  <span className="rounded-full border border-[#CFCAC0] bg-[#E2DED5] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#4A4945]">
                    {filteredEvents.length}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Filter size={14} strokeWidth={1.75} className="text-[#74716B]" />
                  <label htmlFor="dispatch-event-filter" className="sr-only">
                    Filter dispatch events
                  </label>
                  <InspectorTooltip
                    title="Filter Dispatch Event Stream"
                    description="Narrows the discrete-event timeline to a specific lifecycle stage such as offer rejections, cancellations, or bonus repositions."
                    meta="Timeline Event Filter"
                  >
                    <select
                      id="dispatch-event-filter"
                      value={eventFilter}
                      onChange={(e) => setEventFilter(e.target.value)}
                      className="mf-input px-2.5 py-1.5 text-xs font-medium"
                    >
                      <option value="ALL" className="bg-[#FBFAF7] text-[#141413]">
                        All Events
                      </option>
                      <option value="REQUEST_GENERATED" className="bg-[#FBFAF7] text-[#141413]">
                        Order Arrivals
                      </option>
                      <option value="OFFER_SENT" className="bg-[#FBFAF7] text-[#141413]">
                        Offers Dispatched
                      </option>
                      <option value="OFFER_ACCEPTED" className="bg-[#FBFAF7] text-[#141413]">
                        Accepted
                      </option>
                      <option value="OFFER_REJECTED" className="bg-[#FBFAF7] text-[#141413]">
                        Rejected
                      </option>
                      <option value="TRIP_STARTED" className="bg-[#FBFAF7] text-[#141413]">
                        Pickup Reached
                      </option>
                      <option value="TRIP_COMPLETED" className="bg-[#FBFAF7] text-[#141413]">
                        Delivered
                      </option>
                      <option value="TRIP_CANCELLED" className="bg-[#FBFAF7] text-[#141413]">
                        Cancelled
                      </option>
                      <option value="INCENTIVE_REPOSITION" className="bg-[#FBFAF7] text-[#141413]">
                        Bonus Reposition
                      </option>
                    </select>
                  </InspectorTooltip>
                </div>
              </div>

              {filteredEvents.length === 0 ? (
                <div className="flex h-64 items-center justify-center rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] p-6 text-center text-xs text-[#74716B]">
                  No dispatch events match the selected filter or replay clock.
                </div>
              ) : (
                <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 font-mono text-[11px]">
                  {filteredEvents.map((ev, i) => (
                    <div
                      key={`${ev.sim_time_s}-${i}`}
                      className="flex items-start gap-2 rounded-[4px] border border-[#CFCAC0] bg-[#EBE8E1] px-3 py-2 transition-colors hover:border-[#A9A396]"
                    >
                      <span className="shrink-0 font-semibold tabular-nums text-[#E0441A]">
                        {ev.formatted_time}
                      </span>
                      <span
                        className={`shrink-0 rounded-[4px] border px-1.5 py-0.5 text-[10px] font-medium ${eventTypeBadgeClass(
                          ev.event_type
                        )}`}
                      >
                        {ev.event_type}
                      </span>
                      <span className="leading-relaxed text-[#141413]">{ev.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      ) : null}
    </div>
  );
}
