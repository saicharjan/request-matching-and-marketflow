"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

type SolverMode = "batched" | "greedy";

type HubSpec = {
  id: string;
  name: string;
  x: number;
  z: number;
  batchedHeight: number;
  greedyHeight: number;
  color: number;
};

// Relative spatial positions matching real Delhi NCR hubs (centered on Connaught Place)
const NCR_HUBS: HubSpec[] = [
  { id: "Z1", name: "Rohini · Bawana", x: -2.4, z: -2.5, batchedHeight: 1.05, greedyHeight: 1.55, color: 0x34d399 },
  { id: "Z2", name: "Connaught Place", x: 0.0, z: -0.2, batchedHeight: 1.45, greedyHeight: 2.85, color: 0xf43f5e },
  { id: "Z3", name: "Noida Sec-62", x: 2.7, z: -0.05, batchedHeight: 1.15, greedyHeight: 1.85, color: 0x38bdf8 },
  { id: "Z4", name: "Mayapuri · Naraina", x: -1.7, z: -0.15, batchedHeight: 0.95, greedyHeight: 1.65, color: 0x34d399 },
  { id: "Z5", name: "Udyog Vihar", x: -2.3, z: 2.4, batchedHeight: 1.2, greedyHeight: 2.05, color: 0x60a5fa },
  { id: "Z6", name: "Okhla", x: 1.2, z: 1.9, batchedHeight: 1.1, greedyHeight: 2.15, color: 0xf59e0b },
];

// Batched = short, balanced local/neighbor pairings; Greedy = chaotic long cross-NCR pickups
const BATCHED_ARCS: [number, number][] = [
  [0, 3],
  [3, 1],
  [1, 2],
  [1, 5],
  [3, 4],
  [2, 5],
  [0, 1],
];

const GREEDY_ARCS: [number, number][] = [
  [0, 5],
  [2, 4],
  [0, 2],
  [4, 1],
  [5, 0],
  [3, 2],
  [4, 5],
];

export function NcrFlow3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<SolverMode>("batched");
  const modeRef = useRef<SolverMode>("batched");

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 380;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x070b14, 0.068);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0.4, 5.2, 7.6);
    camera.lookAt(0, 0.4, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x070b14, 1);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Subtle architectural lighting
    const ambient = new THREE.AmbientLight(0xdbeafe, 0.75);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0x60a5fa, 1.4);
    keyLight.position.set(5, 9, 6);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0xf97316, 1.2, 18);
    rimLight.position.set(-4, 4, -4);
    scene.add(rimLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Base architectural grid
    const grid = new THREE.GridHelper(12, 24, 0x1e293b, 0x0f172a);
    grid.position.y = -0.02;
    rootGroup.add(grid);

    // Yamuna river ribbon in 3D space
    const yamunaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.1, 0.02, -4.5),
      new THREE.Vector3(1.35, 0.02, -1.2),
      new THREE.Vector3(1.55, 0.02, 1.4),
      new THREE.Vector3(2.1, 0.02, 4.5),
    ]);
    const yamunaGeom = new THREE.TubeGeometry(yamunaCurve, 40, 0.09, 8, false);
    const yamunaMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.25,
    });
    rootGroup.add(new THREE.Mesh(yamunaGeom, yamunaMat));

    // Hub 3D columns + rings
    const pillarMeshes: { mesh: THREE.Mesh; ring: THREE.Mesh; spec: HubSpec }[] = [];
    const pillarGeom = new THREE.CylinderGeometry(0.18, 0.24, 1, 20);
    pillarGeom.translate(0, 0.5, 0);

    for (const hub of NCR_HUBS) {
      const mat = new THREE.MeshStandardMaterial({
        color: hub.color,
        emissive: hub.color,
        emissiveIntensity: 0.32,
        roughness: 0.25,
        metalness: 0.55,
        transparent: true,
        opacity: 0.88,
      });
      const mesh = new THREE.Mesh(pillarGeom, mat);
      mesh.position.set(hub.x, 0, hub.z);
      mesh.scale.y = hub.batchedHeight;
      rootGroup.add(mesh);

      const ringGeom = new THREE.RingGeometry(0.32, 0.4, 32);
      ringGeom.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: hub.color,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.position.set(hub.x, 0.03, hub.z);
      rootGroup.add(ring);

      pillarMeshes.push({ mesh, ring, spec: hub });
    }

    // Build reusable arc + particle group for a given edge list
    type ArcPacket = {
      curve: THREE.QuadraticBezierCurve3;
      dot: THREE.Mesh;
      speed: number;
      offset: number;
    };

    function buildArcSet(pairs: [number, number][], colorHex: number, heightBoost: number) {
      const group = new THREE.Group();
      const packets: ArcPacket[] = [];
      const dotGeom = new THREE.SphereGeometry(0.07, 12, 12);
      const dotMat = new THREE.MeshBasicMaterial({ color: colorHex });

      pairs.forEach(([aIdx, bIdx], i) => {
        const a = NCR_HUBS[aIdx];
        const b = NCR_HUBS[bIdx];
        const start = new THREE.Vector3(a.x, 0.2, a.z);
        const end = new THREE.Vector3(b.x, 0.2, b.z);
        const dist = start.distanceTo(end);
        const mid = new THREE.Vector3(
          (a.x + b.x) / 2,
          0.55 + dist * heightBoost,
          (a.z + b.z) / 2
        );
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const points = curve.getPoints(36);
        const lineGeom = new THREE.BufferGeometry().setFromPoints(points);
        const lineMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.45,
        });
        group.add(new THREE.Line(lineGeom, lineMat));

        for (let k = 0; k < 2; k++) {
          const dot = new THREE.Mesh(dotGeom, dotMat);
          group.add(dot);
          packets.push({
            curve,
            dot,
            speed: 0.26 + (i % 3) * 0.07,
            offset: k * 0.5 + i * 0.13,
          });
        }
      });

      return { group, packets };
    }

    const batchedSet = buildArcSet(BATCHED_ARCS, 0x38bdf8, 0.26);
    const greedySet = buildArcSet(GREEDY_ARCS, 0xfb923c, 0.36);
    greedySet.group.visible = false;
    rootGroup.add(batchedSet.group);
    rootGroup.add(greedySet.group);

    // Subtle pointer-reactive parallax
    let targetRotY = -0.18;
    let targetRotX = 0.08;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetRotY = nx * 0.42;
      targetRotX = ny * 0.16;
    };
    const onPointerLeave = () => {
      targetRotY = -0.18;
      targetRotX = 0.08;
    };
    container.addEventListener("pointermove", onPointerMove);
    container.addEventListener("pointerleave", onPointerLeave);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 600;
      const h = container.clientHeight || 380;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const isBatched = modeRef.current === "batched";

      batchedSet.group.visible = isBatched;
      greedySet.group.visible = !isBatched;

      // Smooth spring-like camera rig orbit + pointer parallax
      const autoDrift = Math.sin(t * 0.28) * 0.18;
      rootGroup.rotation.y += (targetRotY + autoDrift - rootGroup.rotation.y) * 0.05;
      rootGroup.rotation.x += (targetRotX - rootGroup.rotation.x) * 0.05;

      // Smoothly animate 3D hub column heights based on active solver mode
      for (let i = 0; i < pillarMeshes.length; i++) {
        const item = pillarMeshes[i];
        const targetH = isBatched ? item.spec.batchedHeight : item.spec.greedyHeight;
        const breathe = Math.sin(t * 2.1 + i) * 0.04;
        item.mesh.scale.y += (targetH + breathe - item.mesh.scale.y) * 0.08;
        const ringPulse = 1 + Math.sin(t * 2.4 + i) * 0.14;
        item.ring.scale.set(ringPulse, ringPulse, 1);
      }

      // Move glowing freight packets along active 3D Bézier trajectories
      const activePackets = isBatched ? batchedSet.packets : greedySet.packets;
      for (const p of activePackets) {
        const u = (t * p.speed + p.offset) % 1;
        p.curve.getPoint(u, p.dot.position);
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#1E293B] bg-[#070B14] shadow-xl">
      {/* Real Three.js WebGL 3D Canvas */}
      <div
        ref={mountRef}
        className="h-[340px] w-full cursor-grab active:cursor-grabbing sm:h-[400px]"
        aria-label="Interactive 3D Delhi NCR supply-demand allocation lattice"
      />

      {/* Minimal Top HUD: Interactive 3D Solver Mode Switch */}
      <div className="pointer-events-none absolute left-4 right-4 top-4 flex flex-wrap items-center justify-between gap-2">
        <div className="font-mono text-[11px] text-slate-300">
          3D Bipartite Lattice · Move cursor to orbit
        </div>
        <div className="pointer-events-auto inline-flex rounded-lg border border-white/15 bg-[#0B1120]/85 p-0.5 text-[11px] font-medium backdrop-blur-md">
          <button
            type="button"
            onClick={() => setMode("batched")}
            className={`rounded-md px-3 py-1 transition ${
              mode === "batched"
                ? "bg-[#2563EB] text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Batched 8s Solver
          </button>
          <button
            type="button"
            onClick={() => setMode("greedy")}
            className={`rounded-md px-3 py-1 transition ${
              mode === "greedy"
                ? "bg-[#EA580C] text-white"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Greedy Nearest
          </button>
        </div>
      </div>

      {/* Minimal Bottom Telemetry Line */}
      <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
        <span>
          {mode === "batched"
            ? "Short neighbor corridors · Connaught Place surge contained"
            : "Cross-NCR stranding · Long pickups spike p95 tail wait"}
        </span>
        <span className={mode === "batched" ? "text-sky-400" : "text-orange-400"}>
          {mode === "batched" ? "p95 wait: -247.9s vs greedy" : "p95 tail spikes +247.9s"}
        </span>
      </div>
    </div>
  );
}
