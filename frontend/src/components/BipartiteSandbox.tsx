"use client";

import { motion } from "framer-motion";
import { RotateCcw, Shuffle, Zap } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import { InspectorTooltip } from "@/components/InspectorTooltip";

type NodePoint = {
  id: string;
  label: string;
  x: number; // 0..800 SVG space
  y: number; // 0..420 SVG space
};

// Classic asymmetric trap: Greedy locks V1->O1 & V2->O2 leaving O5/O6 stranded across the map
const SURGE_ORDERS: NodePoint[] = [
  { id: "O1", label: "CP-01", x: 350, y: 175 },
  { id: "O2", label: "CP-02", x: 405, y: 210 },
  { id: "O3", label: "OKH-03", x: 545, y: 310 },
  { id: "O4", label: "NOI-04", x: 650, y: 185 },
  { id: "O5", label: "MAY-05", x: 220, y: 200 },
  { id: "O6", label: "GUR-06", x: 245, y: 335 },
];

const SURGE_VANS: NodePoint[] = [
  { id: "V1", label: "VAN-01", x: 315, y: 155 },
  { id: "V2", label: "VAN-02", x: 380, y: 165 },
  { id: "V3", label: "VAN-03", x: 145, y: 110 },
  { id: "V4", label: "VAN-04", x: 470, y: 225 },
  { id: "V5", label: "VAN-05", x: 585, y: 130 },
  { id: "V6", label: "VAN-06", x: 345, y: 295 },
];

function distKm(a: NodePoint, b: NodePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y) * 0.045;
}

/** Greedy nearest-neighbor matching in arrival order (O1..On) */
function solveGreedy(orders: NodePoint[], vans: NodePoint[]): [number, number][] {
  const used = new Set<number>();
  const pairs: [number, number][] = [];
  for (let i = 0; i < orders.length; i++) {
    let bestJ = -1;
    let bestD = Infinity;
    for (let j = 0; j < vans.length; j++) {
      if (used.has(j)) continue;
      const d = distKm(orders[i], vans[j]);
      if (d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    if (bestJ >= 0) {
      used.add(bestJ);
      pairs.push([i, bestJ]);
    }
  }
  return pairs;
}

/** Exact Kuhn-Munkres (Hungarian) minimum-cost square bipartite solver */
function solveHungarian(orders: NodePoint[], vans: NodePoint[]): [number, number][] {
  const n = orders.length;
  const cost: number[][] = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) =>
      i === 0 || j === 0 ? 0 : distKm(orders[i - 1], vans[j - 1])
    )
  );

  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(n + 1).fill(Infinity);
    const used = new Array<boolean>(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (!used[j]) {
          const cur = cost[i0][j] - u[i0] - v[j];
          if (cur < minv[j]) {
            minv[j] = cur;
            way[j] = j0;
          }
          if (minv[j] < delta) {
            delta = minv[j];
            j1 = j;
          }
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const pairs: [number, number][] = [];
  for (let j = 1; j <= n; j++) {
    if (p[j] > 0) pairs.push([p[j] - 1, j - 1]);
  }
  return pairs;
}

export function BipartiteSandbox() {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [orders, setOrders] = useState<NodePoint[]>(SURGE_ORDERS);
  const [vans, setVans] = useState<NodePoint[]>(SURGE_VANS);
  const [mode, setMode] = useState<"batched" | "greedy">("batched");
  const [dragging, setDragging] = useState<{ kind: "order" | "van"; idx: number } | null>(null);

  const { greedyPairs, batchedPairs, greedyTotal, batchedTotal, savedPct, worstGreedy, worstBatched } =
    useMemo(() => {
      const gPairs = solveGreedy(orders, vans);
      const bPairs = solveHungarian(orders, vans);
      const gDists = gPairs.map(([oi, vi]) => distKm(orders[oi], vans[vi]));
      const bDists = bPairs.map(([oi, vi]) => distKm(orders[oi], vans[vi]));
      const gTot = gDists.reduce((a, b) => a + b, 0);
      const bTot = bDists.reduce((a, b) => a + b, 0);
      const pct = gTot > 0 ? ((gTot - bTot) / gTot) * 100 : 0;
      return {
        greedyPairs: gPairs,
        batchedPairs: bPairs,
        greedyTotal: gTot,
        batchedTotal: bTot,
        savedPct: pct,
        worstGreedy: Math.max(...gDists, 0),
        worstBatched: Math.max(...bDists, 0),
      };
    }, [orders, vans]);

  const activePairs = mode === "batched" ? batchedPairs : greedyPairs;

  function updateDragPosition(e: PointerEvent<SVGSVGElement>) {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = Math.max(42, Math.min(758, ((e.clientX - rect.left) / rect.width) * 800));
    const y = Math.max(42, Math.min(378, ((e.clientY - rect.top) / rect.height) * 420));
    if (dragging.kind === "order") {
      setOrders((prev) =>
        prev.map((o, i) => (i === dragging.idx ? { ...o, x: Math.round(x), y: Math.round(y) } : o))
      );
    } else {
      setVans((prev) =>
        prev.map((v, i) => (i === dragging.idx ? { ...v, x: Math.round(x), y: Math.round(y) } : v))
      );
    }
  }

  function randomizeLayout() {
    const jitter = () => ({
      x: Math.round(90 + Math.random() * 620),
      y: Math.round(65 + Math.random() * 290),
    });
    setOrders((prev) => prev.map((o) => ({ ...o, ...jitter() })));
    setVans((prev) => prev.map((v) => ({ ...v, ...jitter() })));
  }

  function triggerSurgeCluster() {
    setOrders([
      { id: "O1", label: "CP-01", x: 375, y: 195 },
      { id: "O2", label: "CP-02", x: 420, y: 215 },
      { id: "O3", label: "CP-03", x: 390, y: 245 },
      { id: "O4", label: "OKH-04", x: 615, y: 315 },
      { id: "O5", label: "NOI-05", x: 675, y: 150 },
      { id: "O6", label: "MAY-06", x: 165, y: 210 },
    ]);
    setVans([
      { id: "V1", label: "VAN-01", x: 355, y: 170 },
      { id: "V2", label: "VAN-02", x: 440, y: 185 },
      { id: "V3", label: "VAN-03", x: 255, y: 145 },
      { id: "V4", label: "VAN-04", x: 510, y: 265 },
      { id: "V5", label: "VAN-05", x: 560, y: 130 },
      { id: "V6", label: "VAN-06", x: 280, y: 325 },
    ]);
  }

  return (
    <div className="border border-[#CFCAC0] bg-[#F5F3EE]">
      {/* Blueprint Instrument Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CFCAC0] px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#141413]">
            Interactive Solver Schematic · Drag any Order or Van
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[#A9A396] bg-[#EBE8E1] p-0.5 font-mono text-[11px]">
            <InspectorTooltip
              title="Kuhn-Munkres Global Optimal"
              description="Solves the full 6×6 assignment matrix simultaneously to minimize total fleet travel distance across every order at once."
              meta="Hungarian O(n³)"
            >
              <button
                type="button"
                onClick={() => setMode("batched")}
                className={`rounded-full px-3 py-1 font-semibold transition ${
                  mode === "batched"
                    ? "bg-[#141413] text-[#F5F3EE]"
                    : "text-[#4A4945] hover:text-[#141413]"
                }`}
              >
                Kuhn-Munkres Optimal
              </button>
            </InspectorTooltip>
            <InspectorTooltip
              title="Greedy Nearest Neighbor"
              description="Matches orders O1 through O6 one by one to whichever van happens to be closest at that instant—often stranding O5/O6 with long deadhead legs."
              meta="Myopic Arrival Order"
            >
              <button
                type="button"
                onClick={() => setMode("greedy")}
                className={`rounded-full px-3 py-1 font-semibold transition ${
                  mode === "greedy"
                    ? "bg-[#E0441A] text-white"
                    : "text-[#4A4945] hover:text-[#141413]"
                }`}
              >
                Greedy Nearest
              </button>
            </InspectorTooltip>
          </div>

          <InspectorTooltip
            title="Connaught Place Surge Preset"
            description="Clusters three simultaneous orders in Central Delhi while spreading vans across outer hubs to show greedy cross-city stranding."
            meta="Asymmetric Surge Trap"
          >
            <button
              type="button"
              onClick={triggerSurgeCluster}
              className="inline-flex items-center gap-1 rounded-full border border-[#CFCAC0] bg-[#F5F3EE] px-2.5 py-1 font-mono text-[11px] text-[#4A4945] transition hover:border-[#141413] hover:text-[#141413]"
            >
              <Zap className="size-3" />
              CP Surge
            </button>
          </InspectorTooltip>
          <InspectorTooltip
            title="Randomize Fleet & Orders"
            description="Generates a fresh random geometry of 6 delivery vans and 6 orders so you can verify Kuhn-Munkres never loses to Greedy."
            meta="Monte Carlo Test"
          >
            <button
              type="button"
              onClick={randomizeLayout}
              className="inline-flex items-center gap-1 rounded-full border border-[#CFCAC0] bg-[#F5F3EE] px-2.5 py-1 font-mono text-[11px] text-[#4A4945] transition hover:border-[#141413] hover:text-[#141413]"
            >
              <Shuffle className="size-3" />
              Shuffle
            </button>
          </InspectorTooltip>
          <InspectorTooltip
            title="Reset Schematic"
            description="Restores the default Delhi NCR asymmetric demonstration coordinates."
            meta="Reset"
          >
            <button
              type="button"
              onClick={() => {
                setOrders(SURGE_ORDERS);
                setVans(SURGE_VANS);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[#CFCAC0] bg-[#F5F3EE] px-2.5 py-1 font-mono text-[11px] text-[#4A4945] transition hover:border-[#141413] hover:text-[#141413]"
            >
              <RotateCcw className="size-3" />
            </button>
          </InspectorTooltip>
        </div>
      </div>

      {/* Live Interactive Drafting Canvas */}
      <div className="mf-drafting-grid relative select-none">
        <svg
          ref={svgRef}
          viewBox="0 0 800 420"
          onPointerMove={updateDragPosition}
          onPointerUp={() => setDragging(null)}
          onPointerLeave={() => setDragging(null)}
          className="h-auto w-full touch-none"
          role="application"
          aria-label="Interactive bipartite dispatch solver. Drag orders or vans to test greedy versus Hungarian matching."
        >
          {/* Corner architectural registration ticks */}
          <g stroke="#141413" strokeOpacity="0.25" strokeWidth="1">
            <path d="M 16 24 H 32 M 24 16 V 32" />
            <path d="M 768 24 H 784 M 776 16 V 32" />
            <path d="M 16 396 H 32 M 24 388 V 404" />
            <path d="M 768 396 H 784 M 776 388 V 404" />
          </g>

          {/* Subtle Yamuna reference corridor line */}
          <path
            d="M 520 0 C 540 130, 565 270, 610 420"
            fill="none"
            stroke="#141413"
            strokeOpacity="0.1"
            strokeWidth="12"
          />
          <text
            x="554"
            y="26"
            fill="#74716B"
            fontSize="9"
            fontFamily="var(--font-ibm-plex-mono), monospace"
            letterSpacing="0.14em"
          >
            YAMUNA CORRIDOR
          </text>

          {/* Ghost underlay of the counterfactual strategy for instant visual diff */}
          <g opacity="0.22">
            {(mode === "batched" ? greedyPairs : batchedPairs).map(([oi, vi]) => {
              const o = orders[oi];
              const v = vans[vi];
              return (
                <line
                  key={`ghost-${o.id}-${v.id}`}
                  x1={v.x}
                  y1={v.y}
                  x2={o.x}
                  y2={o.y}
                  stroke="#74716B"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
              );
            })}
          </g>

          {/* Active Assignment Vectors with distance callouts */}
          {activePairs.map(([oi, vi]) => {
            const o = orders[oi];
            const v = vans[vi];
            const d = distKm(o, v);
            const mx = (o.x + v.x) / 2;
            const my = (o.y + v.y) / 2;
            const isLong = d > 9.5;
            const strokeColor =
              mode === "batched" ? "#141413" : isLong ? "#E0441A" : "#4A4945";

            return (
              <g key={`edge-${o.id}-${v.id}`}>
                <motion.line
                  animate={{ x1: v.x, y1: v.y, x2: o.x, y2: o.y }}
                  transition={{ type: "spring", stiffness: 260, damping: 28 }}
                  stroke={strokeColor}
                  strokeWidth={isLong && mode === "greedy" ? 2.4 : 1.75}
                />
                <rect
                  x={mx - 20}
                  y={my - 9}
                  width="40"
                  height="16"
                  rx="2"
                  fill="#F5F3EE"
                  stroke={strokeColor}
                  strokeOpacity="0.35"
                  strokeWidth="0.8"
                />
                <text
                  x={mx}
                  y={my + 2}
                  textAnchor="middle"
                  fill={strokeColor}
                  fontSize="9"
                  fontWeight="600"
                  fontFamily="var(--font-ibm-plex-mono), monospace"
                >
                  {d.toFixed(1)}k
                </text>
              </g>
            );
          })}

          {/* Draggable Van Nodes (Carbon Circles) */}
          {vans.map((v, idx) => (
            <g
              key={v.id}
              transform={`translate(${v.x} ${v.y})`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragging({ kind: "van", idx });
              }}
              className="cursor-grab active:cursor-grabbing"
            >
              <circle r="15" fill="#141413" stroke="#F5F3EE" strokeWidth="2" />
              <text
                y="3"
                textAnchor="middle"
                fill="#F5F3EE"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="var(--font-ibm-plex-mono), monospace"
              >
                {v.id}
              </text>
              <text
                y="26"
                textAnchor="middle"
                fill="#4A4945"
                fontSize="8.5"
                fontFamily="var(--font-ibm-plex-mono), monospace"
              >
                {v.label}
              </text>
            </g>
          ))}

          {/* Draggable Order Nodes (Safety Orange Architectural Squares) */}
          {orders.map((o, idx) => (
            <g
              key={o.id}
              transform={`translate(${o.x} ${o.y})`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragging({ kind: "order", idx });
              }}
              className="cursor-grab active:cursor-grabbing"
            >
              <rect
                x="-13"
                y="-13"
                width="26"
                height="26"
                rx="3"
                fill="#E0441A"
                stroke="#F5F3EE"
                strokeWidth="2"
              />
              <text
                y="3"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="var(--font-ibm-plex-mono), monospace"
              >
                {o.id}
              </text>
              <text
                y="-19"
                textAnchor="middle"
                fill="#141413"
                fontSize="8.5"
                fontWeight="600"
                fontFamily="var(--font-ibm-plex-mono), monospace"
              >
                {o.label}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Live Mathematical Proof Footer Strip */}
      <div className="grid divide-y divide-[#CFCAC0] border-t border-[#CFCAC0] bg-[#EBE8E1] font-mono text-xs sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-[#74716B]">Greedy Total</div>
          <div className="mt-0.5 text-base font-bold tabular-nums text-[#E0441A]">
            {greedyTotal.toFixed(1)} km
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-[#74716B]">
            Kuhn-Munkres Total
          </div>
          <div className="mt-0.5 text-base font-bold tabular-nums text-[#141413]">
            {batchedTotal.toFixed(1)} km
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-[#74716B]">
            Worst Pickup Leg
          </div>
          <div className="mt-0.5 text-base font-bold tabular-nums text-[#141413]">
            {worstGreedy.toFixed(1)} → <span className="text-[#166534]">{worstBatched.toFixed(1)} km</span>
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-[#74716B]">
            Deadhead Saved Now
          </div>
          <div className="mt-0.5 text-base font-bold tabular-nums text-[#166534]">
            {savedPct >= 0.05 ? `-${savedPct.toFixed(1)}%` : "0.0% (Optimal)"}
          </div>
        </div>
      </div>
    </div>
  );
}
