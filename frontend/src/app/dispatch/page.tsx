"use client";

import { useEffect, useState } from "react";
import { CityZoneMap } from "@/components/CityZoneMap";
import { MetricCard } from "@/components/MetricCard";
import { SimulatedProxyBadge } from "@/components/SimulatedProxyBadge";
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
    Promise.all([
      apiFetch<{ zones: ZoneInfo[] }>("/api/v1/simulator/zones"),
      apiFetch<{ scenarios: ScenarioConfig[] }>("/api/v1/simulator/scenarios"),
    ])
      .then(([zRes, sRes]) => {
        setZones(zRes.zones);
        setScenarios(sRes.scenarios);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load simulator metadata.");
      });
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
    }, 300);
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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DFDCD2] pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#5C6068]">
              Module 02 · Real-Time Supply-Demand Simulator
            </span>
            <SimulatedProxyBadge label="Simulated Proxy Engine" />
          </div>
          <h1 className="mt-1 font-serif text-3xl tracking-tight text-[#121316]">
            Discrete-Event Dispatch Control Room
          </h1>
        </div>
        <button
          onClick={executeRun}
          disabled={loading}
          className="rounded-md bg-[#121316] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#272A30] disabled:opacity-50"
        >
          {loading ? "Simulating..." : "Run Discrete-Event Simulation"}
        </button>
      </div>

      {error ? (
        <div className="rounded-md border border-[#BE123C]/30 bg-[#FFF1F2] p-4 text-xs text-[#BE123C]">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls */}
        <div className="mf-panel p-5 space-y-4 lg:col-span-4">
          <h2 className="text-sm font-semibold text-[#121316]">Scenario &amp; Policy Controls</h2>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#5C6068]">Scenario</label>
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
              className="w-full rounded-md border border-[#C9C4B8] bg-white p-2.5 text-xs text-[#121316]"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {activeScenario ? (
              <p className="text-[11px] leading-relaxed text-[#5C6068]">
                {activeScenario.description}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#5C6068]">Matching Algorithm</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setAlgorithm("nearest")}
                className={`rounded-md border px-3 py-2 text-xs font-medium transition ${
                  algorithm === "nearest"
                    ? "border-[#C2410C] bg-[#FFF7ED] text-[#C2410C]"
                    : "border-[#DFDCD2] bg-white text-[#5C6068] hover:text-[#121316]"
                }`}
              >
                A: Nearest Greedy
              </button>
              <button
                onClick={() => setAlgorithm("batched")}
                className={`rounded-md border px-3 py-2 text-xs font-medium transition ${
                  algorithm === "batched"
                    ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                    : "border-[#DFDCD2] bg-white text-[#5C6068] hover:text-[#121316]"
                }`}
              >
                B: Batched Bipartite
              </button>
            </div>
          </div>

          {algorithm === "batched" ? (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#5C6068]">Batch Window</span>
                <span className="font-mono font-medium text-[#1D4ED8]">{batchWindow}s</span>
              </div>
              <input
                type="range"
                min="2"
                max="30"
                step="1"
                value={batchWindow}
                onChange={(e) => setBatchWindow(parseInt(e.target.value, 10))}
                className="w-full accent-[#1D4ED8]"
              />
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-[#5C6068]">Random Seed</label>
              <input
                type="number"
                min="1"
                max="99999"
                value={seed}
                onChange={(e) => setSeed(parseInt(e.target.value, 10) || 42)}
                className="mt-1 w-full rounded-md border border-[#C9C4B8] bg-white p-2 font-mono text-xs text-[#121316]"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[#5C6068]">Zone Incentives</label>
              <button
                onClick={() => setIncentiveEnabled((v) => !v)}
                className={`mt-1 w-full rounded-md border p-2 text-xs font-medium ${
                  incentiveEnabled
                    ? "border-[#0D7A5F] bg-[#ECFDF5] text-[#0D7A5F]"
                    : "border-[#DFDCD2] bg-white text-[#5C6068]"
                }`}
              >
                {incentiveEnabled ? "Enabled" : "Disabled"}
              </button>
            </div>
          </div>

          {incentiveEnabled ? (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[#5C6068]">Deficit Bonus</span>
                <span className="font-mono font-medium text-[#C2410C]">₹{incentiveBonus}</span>
              </div>
              <input
                type="range"
                min="10"
                max="150"
                step="5"
                value={incentiveBonus}
                onChange={(e) => setIncentiveBonus(parseInt(e.target.value, 10))}
                className="w-full accent-[#C2410C]"
              />
            </div>
          ) : null}
        </div>

        {/* City Map + Playback Speed Controls */}
        <div className="mf-panel p-5 space-y-3 lg:col-span-8">
          <CityZoneMap
            zones={runData?.zones ?? zones}
            zoneMetrics={runData?.metrics.zone_metrics ?? []}
            partners={runData?.partners ?? []}
            requests={runData?.requests_sample ?? []}
            algorithm={runData?.algorithm ?? algorithm}
            spikeZone={activeScenario?.spike_zone ?? null}
            currentTimeS={playbackTimeS}
          />

          {runData ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#DFDCD2] bg-[#FAF9F5] px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (playbackTimeS === null || playbackTimeS >= maxDurationS) {
                      setPlaybackTimeS(0);
                    }
                    setIsPlaying((p) => !p);
                  }}
                  className="rounded bg-[#121316] px-2.5 py-1 font-medium text-white hover:bg-[#272A30]"
                >
                  {isPlaying ? "Pause" : "Play"}
                </button>
                <button
                  onClick={() => {
                    setIsPlaying(false);
                    setPlaybackTimeS((prev) => Math.min(maxDurationS, (prev ?? 0) + 120));
                  }}
                  className="rounded border border-[#C9C4B8] bg-white px-2.5 py-1 text-[#121316] hover:bg-[#EFECE4]"
                >
                  Step +2m
                </button>
                <button
                  onClick={() => {
                    setIsPlaying(false);
                    setPlaybackTimeS(null);
                  }}
                  className="rounded border border-[#DFDCD2] px-2 py-1 text-[#5C6068] hover:text-[#121316]"
                >
                  Full Run
                </button>
              </div>

              <div className="flex flex-1 items-center gap-2 min-w-[180px]">
                <span className="font-mono text-[11px] tabular-nums text-[#1D4ED8]">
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
                  className="w-full accent-[#1D4ED8]"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[11px] text-[#5C6068]">Speed:</span>
                {([1, 5, 20] as const).map((spd) => (
                  <button
                    key={spd}
                    onClick={() => setPlaybackSpeed(spd)}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                      playbackSpeed === spd
                        ? "border border-[#121316] bg-[#121316] text-white"
                        : "text-[#5C6068] hover:text-[#121316]"
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C6068]">
            <span>
              {runData?.eta_notice ??
                "Simulated Haversine + zone congestion ETA proxy only. No real driver or rider locations are represented."}
            </span>
            <SimulatedProxyBadge label="Haversine ETA Proxy" />
          </div>
        </div>
      </div>

      {runData ? (
        <>
          {cmp ? (
            <div
              className={`mf-panel border-l-4 p-4 ${
                cmp.p95_wait_reduction_s >= 0
                  ? "border-l-[#0D7A5F] bg-[#FAFDFB]"
                  : "border-l-[#C2410C] bg-[#FFFBF7]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#121316]">
                      Counterfactual Summary · Seed #{runData.seed}
                    </span>
                    <SimulatedProxyBadge />
                  </div>
                  <p className="text-sm text-[#121316]">
                    {cmp.p95_wait_reduction_s > 0 ? (
                      <>
                        <strong>Batched Bipartite Matching</strong> reduced{" "}
                        <span className="font-mono font-semibold text-[#0D7A5F]">
                          p95 tail wait by {cmp.p95_wait_reduction_s}s
                        </span>{" "}
                        ({cmp.nearest.p95_pickup_wait_s}s → {cmp.batched.p95_pickup_wait_s}s),
                        cut avg pickup ETA by{" "}
                        <span className="font-mono text-[#1D4ED8]">{cmp.avg_eta_reduction_s}s</span>,
                        and shifted completion by{" "}
                        <span className="font-mono text-[#0D7A5F]">
                          {cmp.completion_gain_pp >= 0 ? "+" : ""}
                          {cmp.completion_gain_pp} pp
                        </span>
                        .
                      </>
                    ) : (
                      <>
                        On low-contention seed #{runData.seed}, <strong>Greedy Nearest</strong>{" "}
                        held p95 wait at{" "}
                        <span className="font-mono text-[#C2410C]">{cmp.nearest.p95_pickup_wait_s}s</span>{" "}
                        vs.{" "}
                        <span className="font-mono text-[#1D4ED8]">{cmp.batched.p95_pickup_wait_s}s</span>{" "}
                        (showing when batching collection delay outweighs bipartite gains).
                      </>
                    )}
                  </p>
                </div>

                <div className="flex gap-3 font-mono text-xs">
                  <div className="rounded border border-[#DFDCD2] bg-white px-3 py-2">
                    <div className="text-[10px] text-[#C2410C]">GREEDY p95</div>
                    <div className="text-sm font-semibold tabular-nums text-[#121316]">
                      {cmp.nearest.p95_pickup_wait_s}s
                    </div>
                  </div>
                  <div className="rounded border border-[#DFDCD2] bg-white px-3 py-2">
                    <div className="text-[10px] text-[#1D4ED8]">BATCHED p95</div>
                    <div className="text-sm font-semibold tabular-nums text-[#121316]">
                      {cmp.batched.p95_pickup_wait_s}s
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <MetricCard
              label="Match Completion"
              value={`${(runData.metrics.match_completion_rate * 100).toFixed(1)}%`}
              subtext={`${runData.metrics.completed_requests}/${runData.metrics.total_requests} requests`}
              accent="teal"
              simulatedBadge
            />
            <MetricCard
              label="Avg Pickup ETA"
              value={`${runData.metrics.avg_pickup_eta_s}s`}
              subtext={`Avg match wait: ${runData.metrics.avg_time_to_match_s}s`}
              accent="sky"
              simulatedBadge
            />
            <MetricCard
              label="p95 Pickup Wait"
              value={`${runData.metrics.p95_pickup_wait_s}s`}
              subtext={`p90: ${runData.metrics.p90_pickup_wait_s}s`}
              accent="amber"
              simulatedBadge
            />
            <MetricCard
              label="Driver Utilisation"
              value={`${(runData.metrics.driver_utilisation * 100).toFixed(1)}%`}
              subtext={`Accept rate: ${(runData.metrics.acceptance_rate * 100).toFixed(1)}%`}
              simulatedBadge
            />
            <MetricCard
              label="Incentive Cost"
              value={`₹${runData.metrics.incentive_cost.toFixed(0)}`}
              subtext={`₹${runData.metrics.incentive_cost_per_completion.toFixed(1)} / completion`}
              accent={runData.metrics.incentive_cost > 0 ? "amber" : "default"}
              simulatedBadge
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="mf-panel overflow-x-auto p-5 lg:col-span-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#121316]">
                  Zone-Level Wait Equity (p90 / p95)
                </h2>
                <SimulatedProxyBadge />
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DFDCD2] font-mono text-[11px] uppercase text-[#5C6068]">
                    <th className="py-2 pr-2">Zone</th>
                    <th className="py-2 pr-2">Done/Req</th>
                    <th className="py-2 pr-2">Comp %</th>
                    <th className="py-2 pr-2">Avg</th>
                    <th className="py-2 pr-2">p90</th>
                    <th className="py-2">p95</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE2]">
                  {runData.metrics.zone_metrics.map((zm) => (
                    <tr key={zm.zone_id} className="text-[#121316]">
                      <td className="py-2 pr-2 font-medium">
                        {zm.zone_id} · {zm.zone_name}
                      </td>
                      <td className="py-2 pr-2 font-mono tabular-nums">
                        {zm.completed}/{zm.requests}
                      </td>
                      <td className="py-2 pr-2 font-mono tabular-nums text-[#0D7A5F]">
                        {(zm.completion_rate * 100).toFixed(0)}%
                      </td>
                      <td className="py-2 pr-2 font-mono tabular-nums">{zm.avg_pickup_wait_s}s</td>
                      <td className="py-2 pr-2 font-mono tabular-nums">{zm.p90_pickup_wait_s}s</td>
                      <td className="py-2 font-mono tabular-nums font-medium text-[#C2410C]">
                        {zm.p95_pickup_wait_s}s
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mf-panel p-5 lg:col-span-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#121316]">
                  Discrete-Event Heapq Ledger ({filteredEvents.length})
                </h2>
                <select
                  value={eventFilter}
                  onChange={(e) => setEventFilter(e.target.value)}
                  className="rounded border border-[#C9C4B8] bg-white px-2 py-1 text-[11px] text-[#121316]"
                >
                  <option value="ALL">All Events</option>
                  <option value="REQUEST_GENERATED">Requests</option>
                  <option value="OFFER_SENT">Offers Sent</option>
                  <option value="OFFER_ACCEPTED">Accepted</option>
                  <option value="OFFER_REJECTED">Rejected</option>
                  <option value="TRIP_STARTED">Trip Started</option>
                  <option value="TRIP_COMPLETED">Completed</option>
                  <option value="TRIP_CANCELLED">Cancelled</option>
                  <option value="INCENTIVE_REPOSITION">Incentives</option>
                </select>
              </div>
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 font-mono text-[11px]">
                {filteredEvents.map((ev, i) => (
                  <div
                    key={`${ev.sim_time_s}-${i}`}
                    className="flex items-start gap-2 rounded border border-[#ECEAE2] bg-[#FAF9F5] px-2.5 py-1.5"
                  >
                    <span className="shrink-0 text-[#1D4ED8]">{ev.formatted_time}</span>
                    <span className="shrink-0 rounded bg-[#EFECE4] px-1.5 text-[10px] text-[#5C6068]">
                      {ev.event_type}
                    </span>
                    <span className="text-[#121316]">{ev.message}</span>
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
