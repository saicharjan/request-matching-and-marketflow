"use client";

import { useEffect, useState } from "react";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import { CityZoneMap } from "@/components/CityZoneMap";
import { MetricCard } from "@/components/MetricCard";
import { apiFetch } from "@/lib/api";
import type { ScenarioConfig, SimulationRunResponse, ZoneInfo } from "@/lib/types";

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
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
        const current = prev ?? 0;
        const next = current + 12 * playbackSpeed;
        if (next >= maxDurationS) {
          setIsPlaying(false);
          return maxDurationS;
        }
        return next;
      });
    }, 260);
    return () => clearInterval(timer);
  }, [isPlaying, playbackSpeed, maxDurationS, runData]);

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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3E8EF] pb-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#0B1120] sm:text-4xl">
            Delhi NCR Dispatch Simulator
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Compare Greedy Nearest-Partner dispatch vs. Batched Bipartite (Kuhn-Munkres) allocation across Delhi NCR&apos;s six corridors.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void executeRun()}
          disabled={loading}
          className="mf-btn-accent px-5 py-2.5 text-xs font-semibold disabled:opacity-50"
        >
          {loading ? "Simulating 60m NCR Flow..." : "Run 60-Min NCR Simulation"}
        </button>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="mf-panel p-5 space-y-4 lg:col-span-4">
          <h2 className="text-sm font-bold text-[#0B1120]">Scenario &amp; Dispatch Policy</h2>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569]">NCR Traffic Scenario</label>
            <select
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
              className="w-full rounded-xl border border-[#CBD5E1] bg-white p-2.5 text-xs font-medium text-[#0B1120] focus:border-[#2563EB] focus:outline-none"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {activeScenario ? (
              <p className="text-xs leading-relaxed text-[#64748B]">
                {activeScenario.description}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#475569]">Allocation Strategy</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAlgorithm("nearest")}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  algorithm === "nearest"
                    ? "border-[#EA580C] bg-orange-50 text-[#EA580C]"
                    : "border-[#E3E8EF] bg-white text-[#64748B] hover:text-[#0B1120]"
                }`}
              >
                Greedy Nearest
              </button>
              <button
                type="button"
                onClick={() => setAlgorithm("batched")}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  algorithm === "batched"
                    ? "border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]"
                    : "border-[#E3E8EF] bg-white text-[#64748B] hover:text-[#0B1120]"
                }`}
              >
                Batched Bipartite
              </button>
            </div>
          </div>

          {algorithm === "batched" ? (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#475569]">Batch Collection Window</span>
                <span className="font-mono font-semibold text-[#2563EB]">{batchWindow}s</span>
              </div>
              <input
                type="range"
                min="2"
                max="30"
                step="1"
                value={batchWindow}
                onChange={(e) => setBatchWindow(parseInt(e.target.value, 10))}
                className="w-full"
              />
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#475569]">Random Seed</label>
              <input
                type="number"
                min="1"
                max="99999"
                value={seed}
                onChange={(e) => setSeed(parseInt(e.target.value, 10) || 42)}
                className="mt-1 w-full rounded-xl border border-[#CBD5E1] bg-white p-2 font-mono text-xs text-[#0B1120]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#475569]">Deficit Bonus</label>
              <button
                type="button"
                onClick={() => setIncentiveEnabled((v) => !v)}
                className={`mt-1 w-full rounded-xl border p-2 text-xs font-semibold transition ${
                  incentiveEnabled
                    ? "border-emerald-500/50 bg-emerald-50 text-emerald-700"
                    : "border-[#E3E8EF] bg-white text-[#64748B]"
                }`}
              >
                {incentiveEnabled ? "Active" : "Off"}
              </button>
            </div>
          </div>

          {incentiveEnabled ? (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[#475569]">Repositioning Payout</span>
                <span className="font-mono font-semibold text-[#EA580C]">₹{incentiveBonus}</span>
              </div>
              <input
                type="range"
                min="10"
                max="150"
                step="5"
                value={incentiveBonus}
                onChange={(e) => setIncentiveBonus(parseInt(e.target.value, 10))}
                className="w-full"
              />
            </div>
          ) : null}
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
            <div className="mf-panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (playbackTimeS === null || playbackTimeS >= maxDurationS) {
                      setPlaybackTimeS(0);
                    }
                    setIsPlaying((p) => !p);
                  }}
                  className="mf-btn-primary px-3 py-1.5 font-semibold"
                >
                  {isPlaying ? "Pause" : "▶ Replay Flow"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setPlaybackTimeS((prev) => Math.min(maxDurationS, (prev ?? 0) + 120));
                  }}
                  className="mf-btn-secondary px-2.5 py-1.5 font-medium"
                >
                  +2m
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setPlaybackTimeS(null);
                  }}
                  className="px-2 py-1 text-[#64748B] hover:text-[#0B1120]"
                >
                  Full Snapshot
                </button>
              </div>

              <div className="flex min-w-[180px] flex-1 items-center gap-2.5">
                <span className="font-mono text-xs font-semibold tabular-nums text-[#2563EB]">
                  {playbackTimeS === null ? formatClock(maxDurationS) : formatClock(playbackTimeS)}
                </span>
                <input
                  type="range"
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
              </div>

              <div className="flex items-center gap-1">
                {([1, 5, 20] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaybackSpeed(spd)}
                    className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold ${
                      playbackSpeed === spd
                        ? "bg-[#2563EB] text-white"
                        : "text-[#64748B] hover:text-[#0B1120]"
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {runData ? (
        <>
          {cmp ? (
            <div
              className={`mf-panel mf-fade-up border-l-4 p-5 ${
                cmp.p95_wait_reduction_s >= 0
                  ? "border-l-[#059669]"
                  : "border-l-[#EA580C]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Identical-Seed Counterfactual · Seed #{runData.seed}
                  </div>
                  <p className="text-sm text-[#0B1120]">
                    {cmp.p95_wait_reduction_s > 0 ? (
                      <>
                        <strong>Batched Bipartite Matching</strong> beat{" "}
                        <strong>Greedy Nearest</strong> on this exact Delhi NCR stream—cutting{" "}
                        <span className="font-mono font-bold text-[#059669]">
                          p95 tail wait by {cmp.p95_wait_reduction_s}s
                        </span>{" "}
                        ({cmp.nearest.p95_pickup_wait_s}s → {cmp.batched.p95_pickup_wait_s}s),
                        saving <span className="font-mono font-semibold text-[#2563EB]">{cmp.avg_eta_reduction_s}s</span>{" "}
                        mean pickup travel, and shifting completion by{" "}
                        <span className="font-mono font-semibold text-[#059669]">
                          {cmp.completion_gain_pp >= 0 ? "+" : ""}
                          {cmp.completion_gain_pp} pp
                        </span>
                        .
                      </>
                    ) : (
                      <>
                        Under low contention on seed #{runData.seed}, <strong>Greedy Nearest</strong>{" "}
                        kept p95 wait at{" "}
                        <span className="font-mono font-semibold text-[#EA580C]">{cmp.nearest.p95_pickup_wait_s}s</span>{" "}
                        vs.{" "}
                        <span className="font-mono font-semibold text-[#2563EB]">{cmp.batched.p95_pickup_wait_s}s</span>.
                      </>
                    )}
                  </p>
                </div>

                <div className="flex gap-3 font-mono text-xs">
                  <div className="rounded-xl border border-[#E3E8EF] bg-[#F8FAFC] px-3.5 py-2">
                    <div className="text-[10px] font-semibold text-[#EA580C]">GREEDY p95</div>
                    <div className="mt-0.5 text-base font-bold tabular-nums text-[#0B1120]">
                      {cmp.nearest.p95_pickup_wait_s}s
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#2563EB]/30 bg-[#EFF6FF] px-3.5 py-2">
                    <div className="text-[10px] font-semibold text-[#2563EB]">BATCHED p95</div>
                    <div className="mt-0.5 text-base font-bold tabular-nums text-[#0B1120]">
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
              value={<AnimatedNumber value={runData.metrics.match_completion_rate * 100} decimals={1} suffix="%" />}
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
              value={<AnimatedNumber value={runData.metrics.driver_utilisation * 100} decimals={1} suffix="%" />}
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
              <h2 className="mb-3 text-sm font-bold text-[#0B1120]">
                Delhi NCR Hub-by-Hub Wait Equity
              </h2>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E8EF] font-mono text-[11px] uppercase text-[#64748B]">
                    <th className="py-2 pr-2">NCR Hub</th>
                    <th className="py-2 pr-2">Done</th>
                    <th className="py-2 pr-2">Rate</th>
                    <th className="py-2 pr-2">Avg</th>
                    <th className="py-2 pr-2">p90</th>
                    <th className="py-2">p95</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {runData.metrics.zone_metrics.map((zm) => (
                    <tr key={zm.zone_id} className="transition-colors hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-2 font-semibold text-[#0B1120]">
                        {zm.zone_id} · {zm.zone_name}
                      </td>
                      <td className="py-2.5 pr-2 font-mono tabular-nums text-[#475569]">
                        {zm.completed}/{zm.requests}
                      </td>
                      <td className="py-2.5 pr-2 font-mono font-semibold tabular-nums text-[#059669]">
                        {(zm.completion_rate * 100).toFixed(0)}%
                      </td>
                      <td className="py-2.5 pr-2 font-mono tabular-nums">{zm.avg_pickup_wait_s}s</td>
                      <td className="py-2.5 pr-2 font-mono tabular-nums">{zm.p90_pickup_wait_s}s</td>
                      <td className="py-2.5 font-mono font-semibold tabular-nums text-[#EA580C]">
                        {zm.p95_pickup_wait_s}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mf-panel p-5 lg:col-span-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#0B1120]">
                  Live Dispatch Timeline ({filteredEvents.length})
                </h2>
                <select
                  value={eventFilter}
                  onChange={(e) => setEventFilter(e.target.value)}
                  className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs text-[#0B1120]"
                >
                  <option value="ALL">All Events</option>
                  <option value="REQUEST_GENERATED">Order Arrivals</option>
                  <option value="OFFER_SENT">Offers Dispatched</option>
                  <option value="OFFER_ACCEPTED">Accepted</option>
                  <option value="OFFER_REJECTED">Rejected</option>
                  <option value="TRIP_STARTED">Pickup Reached</option>
                  <option value="TRIP_COMPLETED">Delivered</option>
                  <option value="TRIP_CANCELLED">Cancelled</option>
                  <option value="INCENTIVE_REPOSITION">Bonus Reposition</option>
                </select>
              </div>
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 font-mono text-[11px]">
                {filteredEvents.map((ev, i) => (
                  <div
                    key={`${ev.sim_time_s}-${i}`}
                    className="flex items-start gap-2 rounded-lg border border-[#E3E8EF] bg-[#F8FAFC] px-2.5 py-1.5"
                  >
                    <span className="shrink-0 font-semibold text-[#2563EB]">{ev.formatted_time}</span>
                    <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#64748B] border border-[#E3E8EF]">
                      {ev.event_type}
                    </span>
                    <span className="text-[#0B1120]">{ev.message}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
