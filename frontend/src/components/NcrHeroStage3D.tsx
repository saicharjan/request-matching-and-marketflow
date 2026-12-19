"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { MagneticButton } from "@/components/MagneticButton";
import {
  clamp,
  drive,
  easeOutCubic,
  lerp,
  range,
  scrollToTarget,
  smoothstep,
} from "@/lib/scroll-engine";

type OverrideMode = "scroll" | "batched" | "greedy";

type HubDef = {
  id: string;
  name: string;
  x: number;
  z: number;
  greedyH: number;
  batchedH: number;
  color: number;
};

const HUBS: HubDef[] = [
  { id: "Z1", name: "Rohini · Bawana", x: -3.2, z: -3.1, greedyH: 1.9, batchedH: 1.05, color: 0x10b981 },
  { id: "Z2", name: "Connaught Place", x: 0.0, z: -0.2, greedyH: 4.1, batchedH: 1.35, color: 0xf43f5e },
  { id: "Z3", name: "Noida Sec-62", x: 3.6, z: -0.1, greedyH: 2.3, batchedH: 1.15, color: 0x38bdf8 },
  { id: "Z4", name: "Mayapuri", x: -2.2, z: -0.15, greedyH: 2.0, batchedH: 0.95, color: 0x34d399 },
  { id: "Z5", name: "Udyog Vihar", x: -3.0, z: 3.0, greedyH: 2.5, batchedH: 1.18, color: 0x60a5fa },
  { id: "Z6", name: "Okhla", x: 1.7, z: 2.5, greedyH: 2.8, batchedH: 1.1, color: 0xf59e0b },
];

const BATCHED_EDGES: [number, number][] = [
  [0, 3],
  [3, 1],
  [1, 2],
  [1, 5],
  [3, 4],
  [2, 5],
  [0, 1],
  [4, 5],
];

const GREEDY_EDGES: [number, number][] = [
  [0, 5],
  [2, 4],
  [0, 2],
  [4, 1],
  [5, 0],
  [3, 2],
  [4, 5],
  [1, 4],
];

// Deterministic skyline blocks around Delhi NCR hubs for architectural 3D depth
function buildSkylinePositions(): { x: number; z: number; h: number; w: number }[] {
  const blocks: { x: number; z: number; h: number; w: number }[] = [];
  let s = 1337;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (const hub of HUBS) {
    for (let i = 0; i < 16; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = 0.55 + rnd() * 1.45;
      const x = hub.x + Math.cos(ang) * dist;
      const z = hub.z + Math.sin(ang) * dist;
      const h = 0.14 + rnd() * 0.58 * (hub.id === "Z2" ? 1.55 : 1);
      const w = 0.14 + rnd() * 0.18;
      blocks.push({ x, z, h, w });
    }
  }
  return blocks;
}

export function NcrHeroStage3D() {
  const stageRef = useRef<HTMLElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const beatPanelRef = useRef<HTMLDivElement | null>(null);
  const readoutWaitRef = useRef<HTMLSpanElement | null>(null);
  const readoutModeRef = useRef<HTMLSpanElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const [overrideMode, setOverrideMode] = useState<OverrideMode>("scroll");
  const overrideRef = useRef<OverrideMode>("scroll");
  const scrollProgressRef = useRef(0);

  useEffect(() => {
    overrideRef.current = overrideMode;
    // Immediately reflect manual override in the bottom instrument readout without waiting for scroll
    const morph =
      overrideMode === "greedy"
        ? 0
        : overrideMode === "batched"
        ? 1
        : smoothstep(range(scrollProgressRef.current, 0.34, 0.68));
    if (readoutWaitRef.current) {
      readoutWaitRef.current.textContent = `${lerp(1222.0, 974.1, morph).toFixed(1)}s`;
    }
    if (readoutModeRef.current) {
      readoutModeRef.current.textContent =
        morph < 0.45 ? "GREEDY NEAREST · SURGE STRANDING" : "KUHN-MUNKRES 8S BATCH · EQUILIBRIUM";
      readoutModeRef.current.style.color = morph < 0.45 ? "#FB923C" : "#60A5FA";
    }
  }, [overrideMode]);

  // 1. Scrolltide single-rAF DOM-direct choreography on the 230svh pinned stage
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    return drive(stage, (p) => {
      scrollProgressRef.current = p;

      // 0.00 -> 0.34: Hero headline lifts cleanly out as camera dives into NCR grid
      const heroOut = smoothstep(range(p, 0.05, 0.34));
      if (heroCopyRef.current) {
        heroCopyRef.current.style.opacity = String(1 - heroOut);
        heroCopyRef.current.style.transform = `translate3d(0, ${-heroOut * 56}px, 0)`;
        heroCopyRef.current.style.pointerEvents = heroOut > 0.7 ? "none" : "auto";
      }

      // 0.28 -> 0.88: Mid-scroll live algorithm transformation callout rises and settles
      const beatIn = easeOutCubic(range(p, 0.26, 0.44));
      const beatOut = smoothstep(range(p, 0.84, 0.98));
      const beatVis = beatIn * (1 - beatOut);
      if (beatPanelRef.current) {
        beatPanelRef.current.style.opacity = String(beatVis);
        beatPanelRef.current.style.transform = `translate3d(0, ${(1 - beatIn) * 36 - beatOut * 24}px, 0)`;
      }

      // Live morph factor between Greedy (0) and Batched (1)
      const morph =
        overrideRef.current === "greedy"
          ? 0
          : overrideRef.current === "batched"
          ? 1
          : smoothstep(range(p, 0.34, 0.68));

      if (readoutWaitRef.current) {
        const waitS = lerp(1222.0, 974.1, morph);
        readoutWaitRef.current.textContent = `${waitS.toFixed(1)}s`;
      }
      if (readoutModeRef.current) {
        readoutModeRef.current.textContent =
          morph < 0.45 ? "GREEDY NEAREST · SURGE STRANDING" : "KUHN-MUNKRES 8S BATCH · EQUILIBRIUM";
        readoutModeRef.current.style.color = morph < 0.45 ? "#FB923C" : "#60A5FA";
      }
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${clamp(p)})`;
      }
    });
  }, []);

  // 2. Full-Viewport Three.js WebGL 3D Delhi NCR Control Tower Scene
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x05070c, 0.052);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 140);
    camera.position.set(0, 7.2, 11.4);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x05070c, 1);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Lighting rig
    scene.add(new THREE.AmbientLight(0xcbd5e1, 0.55));
    const keyLight = new THREE.DirectionalLight(0x60a5fa, 1.8);
    keyLight.position.set(8, 14, 9);
    scene.add(keyLight);
    const warmLight = new THREE.PointLight(0xf97316, 2.2, 24);
    warmLight.position.set(-5, 5, -4);
    scene.add(warmLight);
    const cyanRim = new THREE.PointLight(0x06b6d4, 1.8, 22);
    cyanRim.position.set(6, 4, 5);
    scene.add(cyanRim);

    const world = new THREE.Group();
    scene.add(world);

    // Architectural topographic grid plane
    const gridA = new THREE.GridHelper(24, 48, 0x1e293b, 0x0c1322);
    gridA.position.y = -0.02;
    world.add(gridA);

    // Procedural architectural skyline blocks via InstancedMesh (1 draw call!)
    const blocks = buildSkylinePositions();
    const blockGeom = new THREE.BoxGeometry(1, 1, 1);
    blockGeom.translate(0, 0.5, 0);
    const blockMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x1e293b,
      emissiveIntensity: 0.25,
      roughness: 0.45,
      metalness: 0.65,
    });
    const instancedCity = new THREE.InstancedMesh(blockGeom, blockMat, blocks.length);
    const dummy = new THREE.Object3D();
    blocks.forEach((b, i) => {
      dummy.position.set(b.x, 0, b.z);
      dummy.scale.set(b.w, b.h, b.w);
      dummy.updateMatrix();
      instancedCity.setMatrixAt(i, dummy.matrix);
    });
    world.add(instancedCity);

    // Luminous Yamuna River ribbon slicing through East NCR
    const yamunaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.5, 0.03, -7.5),
      new THREE.Vector3(1.85, 0.03, -2.0),
      new THREE.Vector3(2.15, 0.03, 1.8),
      new THREE.Vector3(2.9, 0.03, 7.5),
    ]);
    const yamunaTube = new THREE.TubeGeometry(yamunaCurve, 64, 0.13, 8, false);
    const yamunaMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
    });
    world.add(new THREE.Mesh(yamunaTube, yamunaMat));

    // Six luminous Delhi NCR hub towers + dual concentric radar rings
    const pillarGeom = new THREE.CylinderGeometry(0.18, 0.28, 1, 24);
    pillarGeom.translate(0, 0.5, 0);
    const haloGeom = new THREE.RingGeometry(0.45, 0.54, 40);
    haloGeom.rotateX(-Math.PI / 2);

    const towers: {
      pillar: THREE.Mesh;
      wire: THREE.LineSegments;
      halo: THREE.Mesh;
      spec: HubDef;
    }[] = [];

    for (const hub of HUBS) {
      const mat = new THREE.MeshStandardMaterial({
        color: hub.color,
        emissive: hub.color,
        emissiveIntensity: 0.45,
        roughness: 0.2,
        metalness: 0.5,
        transparent: true,
        opacity: 0.82,
      });
      const pillar = new THREE.Mesh(pillarGeom, mat);
      pillar.position.set(hub.x, 0, hub.z);
      pillar.scale.y = hub.greedyH;
      world.add(pillar);

      const edges = new THREE.EdgesGeometry(pillarGeom);
      const wire = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 })
      );
      wire.position.set(hub.x, 0, hub.z);
      wire.scale.y = hub.greedyH;
      world.add(wire);

      const halo = new THREE.Mesh(
        haloGeom,
        new THREE.MeshBasicMaterial({
          color: hub.color,
          transparent: true,
          opacity: 0.45,
          side: THREE.DoubleSide,
        })
      );
      halo.position.set(hub.x, 0.04, hub.z);
      world.add(halo);

      towers.push({ pillar, wire, halo, spec: hub });
    }

    // Build volumetric glowing 3D Bézier tube corridors + streaming particle packets
    type Packet = {
      curve: THREE.QuadraticBezierCurve3;
      mesh: THREE.Mesh;
      speed: number;
      offset: number;
    };

    function createCorridorSet(pairs: [number, number][], hex: number, arcLift: number) {
      const group = new THREE.Group();
      const packets: Packet[] = [];
      const packetGeom = new THREE.SphereGeometry(0.085, 12, 12);
      const packetMat = new THREE.MeshBasicMaterial({ color: hex });

      pairs.forEach(([ai, bi], idx) => {
        const a = HUBS[ai];
        const b = HUBS[bi];
        const start = new THREE.Vector3(a.x, 0.3, a.z);
        const end = new THREE.Vector3(b.x, 0.3, b.z);
        const dist = start.distanceTo(end);
        const mid = new THREE.Vector3(
          (a.x + b.x) / 2,
          0.75 + dist * arcLift,
          (a.z + b.z) / 2
        );
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const tube = new THREE.TubeGeometry(curve, 36, 0.022, 6, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.42,
        });
        group.add(new THREE.Mesh(tube, tubeMat));

        for (let k = 0; k < 3; k++) {
          const mesh = new THREE.Mesh(packetGeom, packetMat);
          group.add(mesh);
          packets.push({
            curve,
            mesh,
            speed: 0.22 + (idx % 4) * 0.055,
            offset: k / 3 + idx * 0.11,
          });
        }
      });

      return { group, packets };
    }

    const batchedCorridors = createCorridorSet(BATCHED_EDGES, 0x38bdf8, 0.24);
    const greedyCorridors = createCorridorSet(GREEDY_EDGES, 0xfb923c, 0.34);
    world.add(batchedCorridors.group);
    world.add(greedyCorridors.group);

    // Ambient suspended telemetry stardust particles (260 points)
    const dustCount = 260;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 14 - 7;
      dustPos[i * 3 + 1] = Math.abs(Math.sin(i * 78.233)) * 5.2 + 0.3;
      dustPos[i * 3 + 2] = (Math.cos(i * 39.425) * 24634.6345 % 1) * 14 - 7;
    }
    const dustGeom = new THREE.BufferGeometry();
    dustGeom.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dustPoints = new THREE.Points(
      dustGeom,
      new THREE.PointsMaterial({
        color: 0x60a5fa,
        size: 0.06,
        transparent: true,
        opacity: 0.45,
      })
    );
    world.add(dustPoints);

    // Smooth pointer parallax
    let ptrX = 0;
    let ptrY = 0;
    const onPointerMove = (e: PointerEvent) => {
      ptrX = (e.clientX / window.innerWidth) * 2 - 1;
      ptrY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    let visible = true;
    let smoothMorph = 0;
    const clock = new THREE.Clock();

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !raf) {
        clock.getDelta();
        raf = requestAnimationFrame(renderLoop);
      }
    });
    if (stageRef.current) io.observe(stageRef.current);

    const renderLoop = () => {
      raf = 0;
      if (!visible) return;
      raf = requestAnimationFrame(renderLoop);
      const t = reduced ? 0 : clock.getElapsedTime();
      const p = scrollProgressRef.current;

      // Target morph: 0 = Greedy Chaos, 1 = Batched Equilibrium
      const targetMorph =
        overrideRef.current === "greedy"
          ? 0
          : overrideRef.current === "batched"
          ? 1
          : smoothstep(range(p, 0.34, 0.68));
      smoothMorph += (targetMorph - smoothMorph) * 0.08;

      // Cinematic scroll-driven 3D camera flight around Delhi NCR
      const orbitAngle = lerp(-0.35, 0.62, smoothstep(p)) + ptrX * 0.16 + Math.sin(t * 0.18) * 0.06;
      const camRadius = lerp(11.8, 8.6, smoothstep(range(p, 0.0, 0.65))) + smoothstep(range(p, 0.72, 1.0)) * 2.2;
      const camY = lerp(6.8, 4.4, smoothstep(range(p, 0.0, 0.6))) - ptrY * 0.55;

      camera.position.x = Math.sin(orbitAngle) * camRadius;
      camera.position.z = Math.cos(orbitAngle) * camRadius;
      camera.position.y = camY;
      camera.lookAt(0, lerp(0.9, 0.5, smoothMorph), 0);

      // Update tower heights & pulsing rings
      for (let i = 0; i < towers.length; i++) {
        const tw = towers[i];
        const baseH = lerp(tw.spec.greedyH, tw.spec.batchedH, smoothMorph);
        const breathe = reduced ? 0 : Math.sin(t * 2.0 + i) * 0.05;
        tw.pillar.scale.y = baseH + breathe;
        tw.wire.scale.y = baseH + breathe;
        const pulse = 1 + (reduced ? 0 : Math.sin(t * 2.3 + i) * 0.18);
        tw.halo.scale.set(pulse, pulse, 1);
      }

      // Cross-fade visibility between Greedy chaotic arcs and Batched equilibrium arcs
      batchedCorridors.group.visible = smoothMorph > 0.35;
      greedyCorridors.group.visible = smoothMorph <= 0.65;

      for (const pkt of batchedCorridors.packets) {
        const u = (t * pkt.speed + pkt.offset) % 1;
        pkt.curve.getPoint(u, pkt.mesh.position);
      }
      for (const pkt of greedyCorridors.packets) {
        const u = (t * pkt.speed + pkt.offset) % 1;
        pkt.curve.getPoint(u, pkt.mesh.position);
      }

      dustPoints.rotation.y = t * 0.025;
      renderer.render(scene, camera);
    };
    renderLoop();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      instancedCity.dispose();
      scene.traverse((obj) => {
        if ("geometry" in obj && obj.geometry && typeof (obj.geometry as THREE.BufferGeometry).dispose === "function") {
          (obj.geometry as THREE.BufferGeometry).dispose();
        }
        if ("material" in obj && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m && typeof m.dispose === "function") m.dispose();
          });
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <section
      ref={stageRef}
      className="relative h-[220svh] w-full bg-[#05070C]"
      aria-label="Delhi NCR 3D Marketplace Control Tower"
    >
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden">
        {/* Full-bleed Three.js 3D WebGL Scene */}
        <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

        {/* Subtle directional readability scrim (leaves 3D skyline vivid on right/bottom) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_70%_at_25%_35%,rgba(5,7,12,0.72)_0%,rgba(5,7,12,0.22)_58%,rgba(5,7,12,0.82)_100%)]"
        />

        {/* Top Telemetry Bar inside the 3D Stage (clears sticky header cleanly) */}
        <div className="relative z-10 mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 pt-20 sm:px-8 sm:pt-24">
          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[#94A3B8]">
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            <span>28.6315° N · 77.2167° E · DELHI NCR</span>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-white/15 bg-[#05070C]/80 p-1 text-[11px] font-medium backdrop-blur-md">
            {(
              [
                ["scroll", "Scroll Driven"],
                ["greedy", "Greedy Chaos"],
                ["batched", "Batched 8s"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setOverrideMode(id)}
                className={`rounded-full px-3 py-1 transition ${
                  overrideMode === id
                    ? id === "greedy"
                      ? "bg-[#EA580C] text-white"
                      : "bg-[#2563EB] text-white"
                    : "text-[#94A3B8] hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Hero Copy Layer (fades & glides upward on scroll 0.05 -> 0.34) */}
        <div
          ref={heroCopyRef}
          className="relative z-10 mx-auto flex h-[calc(100svh-210px)] max-w-[1380px] flex-col justify-center px-4 sm:px-8"
        >
          <div className="max-w-[780px] space-y-6">
            <h1 className="font-display text-[clamp(44px,6.8vw,86px)] font-semibold leading-[0.94] text-white">
              Qualify messy demand.
              <br />
              <span className="text-[#60A5FA]">Allocate scarce supply.</span>
            </h1>

            <p className="max-w-[54ch] text-[16px] leading-[1.65] text-[#CBD5E1] sm:text-[17.5px]">
              MarketFlow runs two separate marketplace matching engines across Delhi NCR&apos;s six
              industrial hubs — multilingual B2B supplier discovery and 8-second Kuhn-Munkres
              batched fleet dispatch.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <MagneticButton href="/procurement" variant="primary">
                Launch B2B RFQ Matcher
              </MagneticButton>
              <MagneticButton href="/dispatch" variant="ghost">
                Open 3D NCR Dispatch
              </MagneticButton>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 font-mono text-xs text-[#94A3B8]">
              <span>
                <strong className="font-semibold text-white">100%</strong> slot accuracy (25 NCR
                cases)
              </span>
              <span className="text-white/20">/</span>
              <span>
                <strong className="font-semibold text-emerald-400">-247.9s</strong> p95 surge wait
              </span>
              <span className="text-white/20">/</span>
              <span>
                <strong className="font-semibold text-sky-400">15.7ms</strong> NLU p95
              </span>
            </div>
          </div>
        </div>

        {/* Mid-Scroll Beat Layer (appears during scroll 0.28 -> 0.88 as 3D lattice re-routes!) */}
        <div
          ref={beatPanelRef}
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-x-0 bottom-20 z-10 mx-auto max-w-[1380px] px-4 sm:px-8"
        >
          <div className="max-w-[560px] space-y-3">
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#60A5FA]">
              Scroll Choreography · Live Solver Morph
            </div>
            <h2 className="font-display text-[clamp(28px,4vw,46px)] font-semibold leading-[1.02] text-white">
              Watch the Connaught Place surge collapse in 8 seconds
            </h2>
            <p className="text-sm leading-relaxed text-[#CBD5E1]">
              Greedy nearest-driver matching sends idle vans across the Yamuna and spikes tail wait
              above 20 minutes. Holding requests for a short Kuhn-Munkres batch resolves local pairs
              globally and pulls every hub back into balance.
            </p>
          </div>
        </div>

        {/* Bottom Instrument Readout Bar + Scroll Hint */}
        <div className="absolute inset-x-0 bottom-0 z-20 border-t border-white/[0.08] bg-[#05070C]/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-4 px-4 py-3 font-mono text-[11px] sm:px-8">
            <div className="flex flex-wrap items-center gap-4">
              <span ref={readoutModeRef} className="font-semibold tracking-[0.1em] text-[#FB923C]">
                GREEDY NEAREST · SURGE STRANDING
              </span>
              <span className="text-white/20">|</span>
              <span className="text-[#94A3B8]">
                SIMULATED p95 WAIT:{" "}
                <span ref={readoutWaitRef} className="font-semibold tabular-nums text-white">
                  1222.0s
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => scrollToTarget("#satellite-stage")}
              className="inline-flex items-center gap-1.5 text-[#94A3B8] transition hover:text-white"
            >
              <span>Jump to 3D Satellite Map</span>
              <ChevronDown className="size-3.5 animate-bounce" />
            </button>
          </div>
          <div className="h-[2px] w-full bg-white/[0.06]">
            <div
              ref={progressBarRef}
              className="h-full w-full origin-left bg-[#3B82F6]"
              style={{ transform: "scaleX(0)" }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
