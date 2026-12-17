"use client";

import { useState } from "react";
import type { ZoneInfo, ZoneMetric } from "@/lib/types";

type PartnerPin = {
  id: string;
  zone_id: string;
  lat: number;
  lon: number;
  vehicle_type: string;
  status: string;
};

type RequestPin = {
  id: string;
  arrival_time_s: number;
  pickup_zone_id: string;
  dropoff_zone_id: string;
  pickup_lat: number;
  pickup_lon: number;
  dropoff_lat: number;
  dropoff_lon: number;
  vehicle_type: string;
  status: string;
  assigned_partner_id: string | null;
  matched_time_s: number | null;
  pickup_completed_time_s: number | null;
  completed_time_s: number | null;
  estimated_pickup_eta_s: number | null;
  match_partner_lat: number | null;
  match_partner_lon: number | null;
};

export function CityZoneMap({
  zones,
  zoneMetrics = [],
  partners = [],
  requests = [],
  algorithm = "batched",
  spikeZone = null,
  currentTimeS = null,
}: {
  zones: ZoneInfo[];
  zoneMetrics?: ZoneMetric[];
  partners?: PartnerPin[];
  requests?: RequestPin[];
  algorithm?: "nearest" | "batched";
  spikeZone?: string | null;
  currentTimeS?: number | null;
}) {
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  if (!zones.length) {
    return (
      <div className="mf-obsidian flex h-[380px] items-center justify-center p-6 text-xs text-slate-400">
        Initializing Delhi NCR logistics topology...
      </div>
    );
  }

  // Fixed geographic bounds around Delhi NCR corridors so Yamuna & Ring Road align accurately
  const minLat = 28.572;
  const maxLat = 28.676;
  const minLon = 77.148;
  const maxLon = 77.288;

  const project = (lat: number, lon: number) => {
    const x = 44 + ((lon - minLon) / (maxLon - minLon)) * 512;
    const y = 336 - ((lat - minLat) / (maxLat - minLat)) * 288;
    return { x, y };
  };

  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const metricById = new Map(zoneMetrics.map((m) => [m.zone_id, m]));

  // Deduplicate corridor edges
  const edges: [ZoneInfo, ZoneInfo][] = [];
  const seen = new Set<string>();
  for (const z of zones) {
    for (const nId of z.neighbors) {
      const key = [z.id, nId].sort().join("-");
      const target = zoneById.get(nId);
      if (!seen.has(key) && target) {
        seen.add(key);
        edges.push([z, target]);
      }
    }
  }

  // Yamuna River path flowing North -> ITO -> DND -> South-East between Delhi & Noida
  const yPts = [
    project(28.676, 77.232),
    project(28.650, 77.239),
    project(28.628, 77.245),
    project(28.604, 77.253),
    project(28.572, 77.266),
  ];
  const yamunaPath = `M ${yPts[0].x} ${yPts[0].y} C ${yPts[1].x} ${yPts[1].y}, ${yPts[2].x} ${yPts[2].y}, ${yPts[3].x} ${yPts[3].y} S ${yPts[4].x - 6} ${yPts[4].y - 10}, ${yPts[4].x} ${yPts[4].y}`;

  const simTime = currentTimeS ?? 3600;
  const activePickupRoutes = requests
    .filter((r) => {
      if (r.matched_time_s === null || r.match_partner_lat === null || r.match_partner_lon === null) {
        return false;
      }
      if (currentTimeS === null) {
        return r.matched_time_s >= 2650;
      }
      const endWindow = r.pickup_completed_time_s ?? r.matched_time_s + (r.estimated_pickup_eta_s ?? 180);
      return r.matched_time_s <= simTime && simTime <= endWindow + 60;
    })
    .slice(0, 16);

  const activeTripRoutes = requests
    .filter((r) => {
      if (r.pickup_completed_time_s === null || r.completed_time_s === null) return false;
      if (currentTimeS === null) {
        return r.completed_time_s >= 3200;
      }
      return r.pickup_completed_time_s <= simTime && simTime <= r.completed_time_s;
    })
    .slice(0, 14);

  const waitingRequests = requests.filter((r) => {
    if (currentTimeS === null) return false;
    return (
      r.arrival_time_s <= simTime &&
      (r.matched_time_s === null || simTime < r.matched_time_s) &&
      simTime <= r.arrival_time_s + 480
    );
  });

  const isBatched = algorithm === "batched";
  const inspectedZone = selectedZoneId ? zoneById.get(selectedZoneId) ?? null : null;
  const inspectedMetric = selectedZoneId ? metricById.get(selectedZoneId) ?? null : null;
  const inspectedSupply = selectedZoneId
    ? partners.filter((p) => p.zone_id === selectedZoneId && p.status === "available").length
    : 0;

  return (
    <div className="mf-obsidian relative overflow-hidden p-4">
      {/* Top Cartographic Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/90 px-2.5 py-1 font-mono font-medium text-slate-100">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            DELHI NCR FREIGHT &amp; DISPATCH GRID
          </span>
          <span className="hidden sm:inline font-mono text-slate-400">
            Click any hub to inspect corridor telemetry
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            Idle Fleet
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            On Job
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={`inline-block h-0.5 w-4 ${
                isBatched ? "bg-blue-400" : "border-b-2 border-dashed border-orange-400"
              }`}
            />
            {isBatched ? "Batched Vector" : "Greedy Vector"}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-rose-400 bg-rose-500/30" />
            Surge / Deficit
          </span>
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox="0 0 600 380"
          className="h-auto w-full rounded-xl border border-slate-800/90 bg-[#080d19]"
        >
          <defs>
            <pattern id="ncrGrid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#131d31" strokeWidth="0.8" />
            </pattern>
            <linearGradient id="yamunaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.16" />
              <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#0284c7" stopOpacity="0.14" />
            </linearGradient>
            <marker
              id="ncrArrowBatched"
              viewBox="0 0 10 10"
              refX="7"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#60a5fa" />
            </marker>
            <marker
              id="ncrArrowGreedy"
              viewBox="0 0 10 10"
              refX="7"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#fb923c" />
            </marker>
          </defs>

          <rect width="600" height="380" fill="url(#ncrGrid)" />

          {/* Yamuna River Geographic Feature */}
          <path
            d={yamunaPath}
            fill="none"
            stroke="url(#yamunaGrad)"
            strokeWidth="16"
            strokeLinecap="round"
          />
          <path
            d={yamunaPath}
            fill="none"
            stroke="#38bdf8"
            strokeOpacity="0.35"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <text
            x={yPts[1].x + 12}
            y={yPts[1].y - 6}
            fill="#38bdf8"
            fillOpacity="0.55"
            fontSize="8.5"
            fontFamily="monospace"
            letterSpacing="1.2"
          >
            YAMUNA RIVER
          </text>

          {/* Ring Road & NCR Arterial Corridors */}
          {edges.map(([a, b]) => {
            const p1 = project(a.lat, a.lon);
            const p2 = project(b.lat, b.lon);
            return (
              <g key={`${a.id}-${b.id}`}>
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#1e293b"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <line
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#334155"
                  strokeWidth="1.1"
                  strokeDasharray="4 5"
                />
              </g>
            );
          })}

          {/* Active Delivery Trips (Pickup -> Dropoff) with Moving Freight Particle */}
          {activeTripRoutes.map((r, idx) => {
            const p1 = project(r.pickup_lat, r.pickup_lon);
            const p2 = project(r.dropoff_lat, r.dropoff_lon);
            const pathD = `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
            return (
              <g key={`trip-${r.id}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="1.35"
                  strokeOpacity="0.42"
                />
                <circle r="2.3" fill="#34d399">
                  <animateMotion
                    dur={`${2.4 + (idx % 4) * 0.45}s`}
                    repeatCount="indefinite"
                    path={pathD}
                  />
                </circle>
              </g>
            );
          })}

          {/* Animated Match & Pickup Vectors (Batched Cobalt Flow vs Greedy Orange Dashed) */}
          {activePickupRoutes.map((r, idx) => {
            const pStart = project(r.match_partner_lat!, r.match_partner_lon!);
            const pEnd = project(r.pickup_lat, r.pickup_lon);
            const pathD = `M ${pStart.x} ${pStart.y} L ${pEnd.x} ${pEnd.y}`;
            const color = isBatched ? "#60a5fa" : "#fb923c";
            return (
              <g key={`match-${r.id}`}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={color}
                  strokeWidth={isBatched ? "2" : "1.75"}
                  strokeOpacity="0.88"
                  className="mf-flow-line"
                  markerEnd={isBatched ? "url(#ncrArrowBatched)" : "url(#ncrArrowGreedy)"}
                >
                  <title>
                    {`${isBatched ? "Batched Bipartite" : "Greedy Nearest"}: ${r.assigned_partner_id} -> ${r.id} (ETA ${r.estimated_pickup_eta_s ?? "?"}s)`}
                  </title>
                </path>
                <circle r="2.6" fill={color}>
                  <animateMotion
                    dur={`${1.7 + (idx % 3) * 0.4}s`}
                    repeatCount="indefinite"
                    path={pathD}
                  />
                </circle>
                <circle
                  cx={pEnd.x}
                  cy={pEnd.y}
                  r="3"
                  fill="#0b1120"
                  stroke={color}
                  strokeWidth="1.4"
                />
              </g>
            );
          })}

          {/* Delhi NCR Hubs (Interactive Clickable Nodes + Animated Radar Surge Rings) */}
          {zones.map((z) => {
            const { x, y } = project(z.lat, z.lon);
            const zm = metricById.get(z.id);
            const lowCompletion = zm ? zm.requests > 0 && zm.completion_rate < 0.55 : false;
            const isSurge = spikeZone === z.id || lowCompletion;
            const isSelected = selectedZoneId === z.id;

            return (
              <g
                key={z.id}
                onClick={() => setSelectedZoneId(isSelected ? null : z.id)}
                className="cursor-pointer"
              >
                {isSurge ? (
                  <>
                    <circle
                      cx={x}
                      cy={y}
                      r="26"
                      fill="none"
                      stroke="#fb7185"
                      strokeWidth="1.4"
                      className="mf-radar-ring"
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r="36"
                      fill="#e11d48"
                      fillOpacity="0.12"
                    />
                  </>
                ) : (
                  <circle cx={x} cy={y} r="32" fill="#3b82f6" fillOpacity="0.08" />
                )}

                <circle
                  cx={x}
                  cy={y}
                  r={isSelected ? "25" : "23"}
                  fill="#0f172a"
                  stroke={isSelected ? "#60a5fa" : isSurge ? "#fb7185" : "#475569"}
                  strokeWidth={isSelected ? "2.4" : isSurge ? "2" : "1.4"}
                />

                <text
                  x={x}
                  y={y - 4}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize="9.5"
                  fontWeight="700"
                >
                  {z.id}
                </text>
                <text
                  x={x}
                  y={y + 8}
                  textAnchor="middle"
                  fill={isSurge ? "#fda4af" : "#94a3b8"}
                  fontSize="7.8"
                  fontFamily="monospace"
                >
                  {zm ? `${Math.round(zm.completion_rate * 100)}%` : `${z.congestion_factor}x`}
                </text>

                {/* Clean Hub Label Pill below node */}
                <g transform={`translate(${x}, ${y + 34})`}>
                  <rect
                    x="-46"
                    y="-8"
                    width="92"
                    height="15"
                    rx="4"
                    fill="#0b1120"
                    fillOpacity="0.88"
                    stroke="#1e293b"
                    strokeWidth="0.9"
                  />
                  <text
                    x="0"
                    y="2.5"
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize="8.2"
                    fontWeight="600"
                  >
                    {z.name}
                  </text>
                </g>

                {isSurge ? (
                  <g transform={`translate(${x}, ${y - 31})`}>
                    <rect
                      x="-25"
                      y="-7.5"
                      width="50"
                      height="13"
                      rx="4"
                      fill="#4c0519"
                      stroke="#fb7185"
                      strokeWidth="0.9"
                    />
                    <text
                      x="0"
                      y="1.5"
                      textAnchor="middle"
                      fill="#fecdd3"
                      fontSize="7"
                      fontWeight="700"
                      letterSpacing="0.5"
                    >
                      {spikeZone === z.id ? "SURGE" : "DEFICIT"}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* Waiting Request Beacons */}
          {waitingRequests.map((r) => {
            const pt = project(r.pickup_lat, r.pickup_lon);
            return (
              <rect
                key={`wait-${r.id}`}
                x={pt.x - 2.8}
                y={pt.y - 2.8}
                width="5.6"
                height="5.6"
                rx="1.2"
                fill="#fb7185"
                stroke="#080d19"
                strokeWidth="0.9"
              >
                <title>{`Waiting order ${r.id} in ${r.pickup_zone_id}`}</title>
              </rect>
            );
          })}

          {/* Live Fleet Nodes */}
          {partners.map((p) => {
            const pt = project(p.lat, p.lon);
            const avail = p.status === "available";
            return (
              <g key={p.id}>
                {avail ? (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={p.vehicle_type === "xl" ? 7.5 : 6}
                    fill="#34d399"
                    fillOpacity="0.22"
                  />
                ) : null}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={p.vehicle_type === "xl" ? 4.3 : 3.4}
                  fill={avail ? "#34d399" : "#fbbf24"}
                  stroke="#080d19"
                  strokeWidth="1.1"
                >
                  <title>{`${p.id} (${p.vehicle_type}) · ${avail ? "Idle Supply" : p.status} in ${p.zone_id}`}</title>
                </circle>
              </g>
            );
          })}
        </svg>

        {/* Interactive Floating Hub Inspector */}
        {inspectedZone ? (
          <div className="mf-fade-up absolute right-3 bottom-3 w-64 rounded-xl border border-slate-700/90 bg-slate-950/95 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur-md">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-[10px] uppercase text-blue-400">
                  {inspectedZone.id} · NCR Hub Inspector
                </div>
                <div className="font-semibold text-white">{inspectedZone.name}</div>
              </div>
              <button
                onClick={() => setSelectedZoneId(null)}
                className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2.5 font-mono text-[11px]">
              <div>
                <div className="text-[10px] text-slate-400">Congestion</div>
                <div className="text-white">{inspectedZone.congestion_factor}x</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Idle Vehicles</div>
                <div className="text-emerald-400">{inspectedSupply}</div>
              </div>
              {inspectedMetric ? (
                <>
                  <div>
                    <div className="text-[10px] text-slate-400">Completed</div>
                    <div className="text-white">
                      {inspectedMetric.completed}/{inspectedMetric.requests}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">p95 Wait</div>
                    <div className="text-amber-300">{inspectedMetric.p95_pickup_wait_s}s</div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
