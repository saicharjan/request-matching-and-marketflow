"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Check,
  FastForward,
  Filter,
  GitCompare,
  Layers,
  Loader2,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { CityZoneMap } from "@/components/CityZoneMap";
import { MetricCard } from "@/components/MetricCard";
import { apiFetch } from "@/lib/api";
import type { ScenarioConfig, SimulationRunResponse, ZoneInfo } from "@/lib/types";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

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
      return "border-emerald-400/30 bg-emerald-500/15 text-[#34D399]";
    case "TRIP_CANCELLED":
    case "OFFER_REJECTED":
      return "border-rose-400/30 bg-rose-500/15 text-[#FB7185]";
    case "INCENTIVE_REPOSITION":
      return "border-amber-400/30 bg-amber-500/15 text-[#FBBF24]";
    case "OFFER_SENT":
    case "TRIP_STARTED":
      return "border-blue-400/30 bg-blue-500/15 text-[#60A5FA]";
    default:
      return "border-white/10 bg-white/[0.05] text-[#94A3B8]";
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 5 | 20>(5);
  const [playbackTimeS, setPlaybackTimeS] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ zones: ZoneInfo[] }>("/api/v1/simulator/zones"),
      apiFetch<{ scenarios: ScenarioConfig[] }>("/api/v1/simulator/scenarios"),
      apiFetch<SimulationRunResponse>("/api/v1/simulator/run", {
        method: "POST",
        body: JSON.stringify({
          scenario_id: "demand_spike",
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
        setRunData(initialRun);
      })
      .catch((err) => {
        if (!active) return;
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
    setLoading(true);
    setError(null);
    setIsPlaying(false);
    try {
      const res = await apiFetch<SimulationRunResponse>("/api/v1/simulator/run", {
        method: "POST",
        body: JSON.stringify({
          scenario_id: scenarioId,
          algorithm,
          seed,
          batch_window_seconds: batchWindow,
          incentive_enabled: incentiveEnabled,
          incentive_bonus: incentiveEnabled ? incentiveBonus : 0,
        }),
      });
      setRunData(res);
      setPlaybackTimeS(null);
      try {
        const key = "marketflow_live_runs";
        const existing = JSON.parse(sessionStorage.getItem(key) || "[]");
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
          ...(Array.isArray(existing) ? existing : []),
        ].slice(0, 25);
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-semibold text-[#F8FAFC] sm:text-4xl">
            Delhi NCR Dispatch Simulator
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
            Compare Greedy Nearest-Partner dispatch vs. Batched Bipartite (Kuhn-Munkres) allocation across Delhi NCR&apos;s six corridors.
          </p>
        </div>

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
      </div>

      <AnimatePresence>
        {error ? (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/15 p-4 text-xs font-medium text-[#FB7185]"
          >
            <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="mf-panel p-5 space-y-5 lg:col-span-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={15} strokeWidth={1.75} className="text-[#60A5FA]" />
            <h2 className="text-sm font-semibold text-[#F8FAFC]">
              Scenario &amp; Dispatch Policy
            </h2>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ncr-scenario" className="text-xs font-medium text-[#94A3B8]">
              NCR Traffic Scenario
            </label>
            <select
              id="ncr-scenario"
              value={scenarioId}
              onChange={(e) => {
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
                <option key={s.id} value={s.id} className="bg-[#0B101C] text-[#F8FAFC]">
                  {s.name}
                </option>
              ))}
            </select>
            {activeScenario ? (
              <div className="space-y-2 pt-1">
                <p className="text-xs leading-relaxed text-[#64748B]">
                  {activeScenario.description}
                </p>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10.5px]">
                  <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[#94A3B8]">
                    {activeScenario.num_partners} fleet
                  </span>
                  <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[#94A3B8]">
                    {activeScenario.request_rate_per_min} req/min
                  </span>
                  {activeScenario.spike_zone ? (
                    <span className="rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[#FBBF24]">
                      Spike: {activeScenario.spike_zone}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#94A3B8]">Allocation Strategy</span>
            <div className="grid grid-cols-2 gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                aria-pressed={algorithm === "nearest"}
                onClick={() => setAlgorithm("nearest")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]/60 ${
                  algorithm === "nearest"
                    ? "border-amber-400/40 bg-amber-500/15 text-[#FBBF24]"
                    : "border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]"
                }`}
              >
                <Zap size={15} strokeWidth={1.75} />
                <span>Greedy Nearest</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                aria-pressed={algorithm === "batched"}
                onClick={() => setAlgorithm("batched")}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]/60 ${
                  algorithm === "batched"
                    ? "border-blue-400/40 bg-blue-500/15 text-[#60A5FA]"
                    : "border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]"
                }`}
              >
                <Layers size={15} strokeWidth={1.75} />
                <span>Batched Bipartite</span>
              </motion.button>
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
                <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#05070C]/60 p-3">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="batch-window" className="font-medium text-[#94A3B8]">
                      Batch Collection Window
                    </label>
                    <span className="font-mono font-semibold tabular-nums text-[#60A5FA]">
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
                    onChange={(e) => setBatchWindow(parseInt(e.target.value, 10))}
                    className="w-full"
                  />
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="random-seed" className="text-xs font-medium text-[#94A3B8]">
                Random Seed
              </label>
              <input
                id="random-seed"
                type="number"
                min="1"
                max="99999"
                value={seed}
                onChange={(e) => setSeed(parseInt(e.target.value, 10) || 42)}
                className="mf-input mt-1.5 w-full px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-[#94A3B8]">Deficit Bonus</span>
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                aria-pressed={incentiveEnabled}
                onClick={() => setIncentiveEnabled((v) => !v)}
                className={`mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]/60 ${
                  incentiveEnabled
                    ? "border-emerald-400/40 bg-emerald-500/15 text-[#34D399]"
                    : "border-white/[0.08] bg-white/[0.03] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]"
                }`}
              >
                {incentiveEnabled ? <Check size={14} strokeWidth={2} /> : null}
                <span>{incentiveEnabled ? "Active" : "Off"}</span>
              </motion.button>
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
                <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#05070C]/60 p-3">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="incentive-bonus" className="font-medium text-[#94A3B8]">
                      Repositioning Payout
                    </label>
                    <span className="font-mono font-semibold tabular-nums text-[#FBBF24]">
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
                    onChange={(e) => setIncentiveBonus(parseInt(e.target.value, 10))}
                    className="w-full"
                  />
                </div>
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

                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setPlaybackTimeS(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-white/[0.06] hover:text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]/60"
                >
                  <RotateCcw size={13} strokeWidth={1.75} />
                  <span>Full Snapshot</span>
                </button>
              </div>

              <div className="flex min-w-[180px] flex-1 items-center gap-2.5">
                <span className="min-w-[42px] font-mono text-xs font-semibold tabular-nums text-[#60A5FA]">
                  {playbackTimeS === null ? formatClock(maxDurationS) : formatClock(playbackTimeS)}
                </span>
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
                <span className="hidden font-mono text-[11px] tabular-nums text-[#64748B] sm:inline">
                  {formatClock(maxDurationS)}
                </span>
              </div>

              <div className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.03] p-0.5">
                {([1, 5, 20] as const).map((spd) => {
                  const active = playbackSpeed === spd;
                  return (
                    <button
                      key={spd}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPlaybackSpeed(spd)}
                      className={`relative rounded-full px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                        active ? "text-[#60A5FA]" : "text-[#94A3B8] hover:text-[#F8FAFC]"
                      }`}
                    >
                      {active ? (
                        <motion.span
                          layoutId="dispatch-speed-pill"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-full border border-blue-400/30 bg-blue-500/15"
                        />
                      ) : null}
                      <span className="relative z-10">{spd}x</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          ) : null}
        </div>
      </div>

      {runData ? (
        <motion.div
          key={runData.run_id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE_OUT }}
          className="space-y-6"
        >
          {cmp ? (
            <div
              className={`mf-panel border-l-[3px] p-5 ${
                cmp.p95_wait_reduction_s >= 0
                  ? "border-l-[#34D399]"
                  : "border-l-[#FBBF24]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-3xl space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 font-mono text-xs text-[#94A3B8]">
                    <GitCompare size={14} strokeWidth={1.75} className="text-[#60A5FA]" />
                    <span>Identical-Seed Counterfactual · Seed #{runData.seed}</span>
                  </div>
                  <p className="text-sm leading-relaxed text-[#94A3B8]">
                    {cmp.p95_wait_reduction_s > 0 ? (
                      <>
                        <strong className="font-semibold text-[#F8FAFC]">
                          Batched Bipartite Matching
                        </strong>{" "}
                        beat{" "}
                        <strong className="font-semibold text-[#F8FAFC]">Greedy Nearest</strong> on
                        this exact Delhi NCR stream—cutting{" "}
                        <span className="font-mono font-semibold text-[#34D399]">
                          p95 tail wait by {cmp.p95_wait_reduction_s}s
                        </span>{" "}
                        <span className="font-mono text-[#F8FAFC]">
                          ({cmp.nearest.p95_pickup_wait_s}s
                          <ArrowRight
                            size={13}
                            strokeWidth={1.75}
                            className="mx-1 -mt-0.5 inline text-[#64748B]"
                          />
                          {cmp.batched.p95_pickup_wait_s}s)
                        </span>
                        , saving{" "}
                        <span className="font-mono font-semibold text-[#60A5FA]">
                          {cmp.avg_eta_reduction_s}s
                        </span>{" "}
                        mean pickup travel, and shifting completion by{" "}
                        <span className="font-mono font-semibold text-[#34D399]">
                          {cmp.completion_gain_pp >= 0 ? "+" : ""}
                          {cmp.completion_gain_pp} pp
                        </span>
                        .
                      </>
                    ) : (
                      <>
                        Under low contention on seed #{runData.seed},{" "}
                        <strong className="font-semibold text-[#F8FAFC]">Greedy Nearest</strong>{" "}
                        kept p95 wait at{" "}
                        <span className="font-mono font-semibold text-[#FBBF24]">
                          {cmp.nearest.p95_pickup_wait_s}s
                        </span>{" "}
                        vs.{" "}
                        <span className="font-mono font-semibold text-[#60A5FA]">
                          {cmp.batched.p95_pickup_wait_s}s
                        </span>
                        .
                      </>
                    )}
                  </p>
                </div>

                <div className="flex gap-3 font-mono text-xs">
                  <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5">
                    <div className="text-[11px] font-medium text-[#FBBF24]">Greedy p95</div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums text-[#F8FAFC]">
                      {cmp.nearest.p95_pickup_wait_s}s
                    </div>
                  </div>
                  <div className="rounded-xl border border-blue-400/30 bg-blue-500/15 px-3.5 py-2.5">
                    <div className="text-[11px] font-medium text-[#60A5FA]">Batched p95</div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums text-[#F8FAFC]">
                      {cmp.batched.p95_pickup_wait_s}s
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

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
                <MapPin size={15} strokeWidth={1.75} className="text-[#60A5FA]" />
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Delhi NCR Hub-by-Hub Wait Equity
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] font-mono text-[11px] font-medium text-[#64748B]">
                    <th className="py-2.5 pr-3">NCR Hub</th>
                    <th className="py-2.5 pr-3">Done</th>
                    <th className="py-2.5 pr-3">Rate</th>
                    <th className="py-2.5 pr-3 text-right">Avg</th>
                    <th className="py-2.5 pr-3 text-right">p90</th>
                    <th className="py-2.5 text-right">p95</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {runData.metrics.zone_metrics.map((zm) => (
                    <tr key={zm.zone_id} className="transition-colors hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-3 font-medium text-[#F8FAFC]">
                        <span className="font-mono text-[11px] text-[#60A5FA]">{zm.zone_id}</span>
                        <span className="mx-1.5 text-[#64748B]">·</span>
                        <span>{zm.zone_name}</span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-[#94A3B8]">
                        {zm.completed}/{zm.requests}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="w-9 font-mono font-semibold tabular-nums text-[#34D399]">
                            {(zm.completion_rate * 100).toFixed(0)}%
                          </span>
                          <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.07] sm:block">
                            <motion.div
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: Math.min(1, Math.max(0, zm.completion_rate)) }}
                              transition={{ duration: 0.65, ease: EASE_OUT }}
                              style={{ transformOrigin: "left" }}
                              className="h-full w-full rounded-full bg-gradient-to-r from-[#3B82F6] to-[#34D399]"
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#94A3B8]">
                        {zm.avg_pickup_wait_s}s
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#94A3B8]">
                        {zm.p90_pickup_wait_s}s
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-[#FBBF24]">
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
                  <Activity size={15} strokeWidth={1.75} className="text-[#60A5FA]" />
                  <h2 className="text-sm font-semibold text-[#F8FAFC]">Live Dispatch Timeline</h2>
                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#94A3B8]">
                    {filteredEvents.length}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Filter size={14} strokeWidth={1.75} className="text-[#64748B]" />
                  <label htmlFor="dispatch-event-filter" className="sr-only">
                    Filter dispatch events
                  </label>
                  <select
                    id="dispatch-event-filter"
                    value={eventFilter}
                    onChange={(e) => setEventFilter(e.target.value)}
                    className="mf-input px-2.5 py-1.5 text-xs font-medium"
                  >
                    <option value="ALL" className="bg-[#0B101C] text-[#F8FAFC]">
                      All Events
                    </option>
                    <option value="REQUEST_GENERATED" className="bg-[#0B101C] text-[#F8FAFC]">
                      Order Arrivals
                    </option>
                    <option value="OFFER_SENT" className="bg-[#0B101C] text-[#F8FAFC]">
                      Offers Dispatched
                    </option>
                    <option value="OFFER_ACCEPTED" className="bg-[#0B101C] text-[#F8FAFC]">
                      Accepted
                    </option>
                    <option value="OFFER_REJECTED" className="bg-[#0B101C] text-[#F8FAFC]">
                      Rejected
                    </option>
                    <option value="TRIP_STARTED" className="bg-[#0B101C] text-[#F8FAFC]">
                      Pickup Reached
                    </option>
                    <option value="TRIP_COMPLETED" className="bg-[#0B101C] text-[#F8FAFC]">
                      Delivered
                    </option>
                    <option value="TRIP_CANCELLED" className="bg-[#0B101C] text-[#F8FAFC]">
                      Cancelled
                    </option>
                    <option value="INCENTIVE_REPOSITION" className="bg-[#0B101C] text-[#F8FAFC]">
                      Bonus Reposition
                    </option>
                  </select>
                </div>
              </div>

              {filteredEvents.length === 0 ? (
                <div className="flex h-64 items-center justify-center rounded-xl border border-white/[0.08] bg-[#05070C]/60 p-6 text-center text-xs text-[#64748B]">
                  No dispatch events match the selected filter or replay clock.
                </div>
              ) : (
                <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 font-mono text-[11px]">
                  {filteredEvents.map((ev, i) => (
                    <div
                      key={`${ev.sim_time_s}-${i}`}
                      className="flex items-start gap-2 rounded-xl border border-white/[0.08] bg-[#05070C]/60 px-3 py-2 transition-colors hover:border-white/[0.15]"
                    >
                      <span className="shrink-0 font-semibold tabular-nums text-[#60A5FA]">
                        {ev.formatted_time}
                      </span>
                      <span
                        className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${eventTypeBadgeClass(
                          ev.event_type
                        )}`}
                      >
                        {ev.event_type}
                      </span>
                      <span className="leading-relaxed text-[#F8FAFC]">{ev.message}</span>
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
