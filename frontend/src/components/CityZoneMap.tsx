"use client";

import { SimulatedProxyBadge } from "@/components/SimulatedProxyBadge";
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
  if (!zones.length) {
    return (
      <div className="flex h-72 items-center justify-center rounded-lg border border-dashed border-[#C9C4B8] bg-[#F6F5F0] text-xs text-[#5C6068]">
        Loading synthetic city topology...
      </div>
    );
  }

  const lats = zones.map((z) => z.lat);
  const lons = zones.map((z) => z.lon);
  const minLat = Math.min(...lats) - 0.008;
  const maxLat = Math.max(...lats) + 0.008;
  const minLon = Math.min(...lons) - 0.01;
  const maxLon = Math.max(...lons) + 0.01;

  const project = (lat: number, lon: number) => {
    const x = 52 + ((lon - minLon) / Math.max(0.001, maxLon - minLon)) * 416;
    const y = 290 - ((lat - minLat) / Math.max(0.001, maxLat - minLat)) * 244;
    return { x, y };
  };

  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const metricById = new Map(zoneMetrics.map((m) => [m.zone_id, m]));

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

  const simTime = currentTimeS ?? 3600;
  const activePickupRoutes = requests.filter((r) => {
    if (r.matched_time_s === null || r.match_partner_lat === null || r.match_partner_lon === null) {
      return false;
    }
    if (currentTimeS === null) {
      return r.matched_time_s >= 2800;
    }
    const endWindow = r.pickup_completed_time_s ?? r.matched_time_s + (r.estimated_pickup_eta_s ?? 180);
    return r.matched_time_s <= simTime && simTime <= endWindow + 45;
  });

  const activeTripRoutes = requests.filter((r) => {
    if (r.pickup_completed_time_s === null || r.completed_time_s === null) return false;
    if (currentTimeS === null) {
      return r.completed_time_s >= 3300;
    }
    return r.pickup_completed_time_s <= simTime && simTime <= r.completed_time_s;
  });

  const waitingRequests = requests.filter((r) => {
    if (currentTimeS === null) return false;
    return (
      r.arrival_time_s <= simTime &&
      (r.matched_time_s === null || simTime < r.matched_time_s) &&
      simTime <= r.arrival_time_s + 480
    );
  });

  const isBatched = algorithm === "batched";

  return (
    <div className="rounded-lg border border-[#DFDCD2] bg-[#F3F1EA] p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C6068]">
        <div className="flex items-center gap-2">
          <span className="font-mono font-medium uppercase tracking-wider text-[#121316]">
            Meridian Metro • Synthetic Grid
          </span>
          <SimulatedProxyBadge label="Simulated Proxy" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#0D7A5F] ring-2 ring-[#0D7A5F]/20" />
            Idle Supply
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#C2410C]" />
            Busy
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={`inline-block h-0.5 w-4 ${
                isBatched ? "bg-[#1D4ED8]" : "border-b-2 border-dashed border-[#C2410C]"
              }`}
            />
            {isBatched ? "Batched Match" : "Greedy Match"}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[#0284C7]" />
            Active Trip
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border border-dashed border-[#BE123C] bg-[#BE123C]/10" />
            Surge / Deficit
          </span>
        </div>
      </div>

      <svg viewBox="0 0 520 340" className="h-auto w-full rounded bg-[#FAF9F5] border border-[#E5E2D8]">
        <defs>
          <pattern id="gridPattern" width="26" height="26" patternUnits="userSpaceOnUse">
            <path d="M 26 0 L 0 0 0 26" fill="none" stroke="#ECEAE2" strokeWidth="0.7" />
          </pattern>
          <marker
            id="arrowBatched"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#1D4ED8" />
          </marker>
          <marker
            id="arrowGreedy"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#C2410C" />
          </marker>
        </defs>

        <rect width="520" height="340" fill="url(#gridPattern)" />

        {/* Zone Corridors */}
        {edges.map(([a, b]) => {
          const p1 = project(a.lat, a.lon);
          const p2 = project(b.lat, b.lon);
          return (
            <line
              key={`${a.id}-${b.id}`}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke="#D3CFC3"
              strokeWidth="1.25"
              strokeDasharray="3 4"
            />
          );
        })}

        {/* Zones */}
        {zones.map((z) => {
          const { x, y } = project(z.lat, z.lon);
          const zm = metricById.get(z.id);
          const lowCompletion = zm ? zm.requests > 0 && zm.completion_rate < 0.55 : false;
          const isSurgeOrDeficit = spikeZone === z.id || lowCompletion;

          return (
            <g key={z.id}>
              <circle
                cx={x}
                cy={y}
                r={isSurgeOrDeficit ? 38 : 31}
                fill={isSurgeOrDeficit ? "#BE123C" : "#121316"}
                fillOpacity={isSurgeOrDeficit ? "0.06" : "0.03"}
              />
              {isSurgeOrDeficit ? (
                <circle
                  cx={x}
                  cy={y}
                  r={29}
                  fill="none"
                  stroke="#BE123C"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
              ) : null}
              <circle
                cx={x}
                cy={y}
                r={23}
                fill="#FFFFFF"
                stroke={isSurgeOrDeficit ? "#BE123C" : "#121316"}
                strokeWidth={isSurgeOrDeficit ? "1.75" : "1.15"}
              />
              <text
                x={x}
                y={y - 3}
                textAnchor="middle"
                fill="#121316"
                fontSize="9.5"
                fontWeight="700"
              >
                {z.id} · {z.name}
              </text>
              <text
                x={x}
                y={y + 9.5}
                textAnchor="middle"
                fill={isSurgeOrDeficit ? "#BE123C" : "#5C6068"}
                fontSize="8"
                fontWeight="500"
              >
                {zm ? `${zm.completed}/${zm.requests} done` : `${z.congestion_factor}x cong`}
              </text>
              {isSurgeOrDeficit ? (
                <g transform={`translate(${x}, ${y - 31})`}>
                  <rect
                    x="-26"
                    y="-8"
                    width="52"
                    height="13"
                    rx="3"
                    fill="#FFF1F2"
                    stroke="#BE123C"
                    strokeWidth="0.8"
                  />
                  <text
                    x="0"
                    y="1"
                    textAnchor="middle"
                    fill="#BE123C"
                    fontSize="7"
                    fontWeight="700"
                  >
                    {spikeZone === z.id ? "SURGE ZONE" : "DEFICIT"}
                  </text>
                </g>
              ) : null}
            </g>
          );
        })}

        {/* Active Trip Routes */}
        {activeTripRoutes.map((r) => {
          const p1 = project(r.pickup_lat, r.pickup_lon);
          const p2 = project(r.dropoff_lat, r.dropoff_lon);
          return (
            <line
              key={`trip-${r.id}`}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke="#0284C7"
              strokeWidth="1.5"
              strokeOpacity="0.6"
            >
              <title>{`Active trip ${r.id}: ${r.pickup_zone_id} -> ${r.dropoff_zone_id}`}</title>
            </line>
          );
        })}

        {/* Match Lines */}
        {activePickupRoutes.map((r) => {
          const pStart = project(r.match_partner_lat!, r.match_partner_lon!);
          const pEnd = project(r.pickup_lat, r.pickup_lon);
          return (
            <g key={`match-${r.id}`}>
              <line
                x1={pStart.x}
                y1={pStart.y}
                x2={pEnd.x}
                y2={pEnd.y}
                stroke={isBatched ? "#1D4ED8" : "#C2410C"}
                strokeWidth={isBatched ? "1.8" : "1.6"}
                strokeDasharray={isBatched ? undefined : "4 3"}
                strokeOpacity="0.88"
                markerEnd={isBatched ? "url(#arrowBatched)" : "url(#arrowGreedy)"}
              >
                <title>
                  {`${isBatched ? "Batched Bipartite" : "Greedy Nearest"} match: ${r.assigned_partner_id} -> ${r.id} (ETA ${r.estimated_pickup_eta_s ?? "?"}s)`}
                </title>
              </line>
              <circle
                cx={pEnd.x}
                cy={pEnd.y}
                r="2.6"
                fill="#0284C7"
                stroke="#FFFFFF"
                strokeWidth="0.9"
              />
            </g>
          );
        })}

        {/* Waiting Request Pins */}
        {waitingRequests.map((r) => {
          const pt = project(r.pickup_lat, r.pickup_lon);
          return (
            <rect
              key={`wait-${r.id}`}
              x={pt.x - 2.5}
              y={pt.y - 2.5}
              width="5"
              height="5"
              rx="1"
              fill="#BE123C"
              stroke="#FFFFFF"
              strokeWidth="0.8"
            >
              <title>{`Waiting request ${r.id} in ${r.pickup_zone_id}`}</title>
            </rect>
          );
        })}

        {/* Supply Partner Nodes */}
        {partners.map((p) => {
          const pt = project(p.lat, p.lon);
          const avail = p.status === "available";
          return (
            <g key={p.id}>
              {avail ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={p.vehicle_type === "xl" ? 7 : 5.5}
                  fill="#0D7A5F"
                  fillOpacity="0.16"
                />
              ) : null}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={p.vehicle_type === "xl" ? 4.3 : 3.4}
                fill={avail ? "#0D7A5F" : "#C2410C"}
                stroke="#FFFFFF"
                strokeWidth="1"
              >
                <title>{`${p.id} (${p.vehicle_type}) • ${avail ? "Idle Supply" : p.status} in ${p.zone_id}`}</title>
              </circle>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
