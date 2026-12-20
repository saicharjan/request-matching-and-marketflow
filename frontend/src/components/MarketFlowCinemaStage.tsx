"use client";

import { ArrowUpRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { InspectorTooltip } from "@/components/InspectorTooltip";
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

// Custom GLSL Delhi NCR Architectural Topographic Relief + Flowing Yamuna River + Radial Dispatch Pulses
// Supports smooth uOpacity cross-dissolve directly beneath the Act III -> Act IV aerial pull-out!
const NCR_TERRAIN_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const NCR_TERRAIN_FRAG = `
precision highp float;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;

float waveOctave(vec2 p, float t) {
  float a = sin(p.x * 1.15 + p.y * 0.85 + t * 0.4);
  float b = cos(p.x * 0.78 - p.y * 1.32 - t * 0.35);
  return (a + b) * 0.5;
}

float terrainField(vec2 p, float t) {
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  float s = 0.0;
  float a = 0.55;
  for (int i = 0; i < 4; i++) {
    s += a * (waveOctave(p, t) * 0.5 + 0.5);
    p = rot * p * 1.85 + vec2(2.4, 1.7);
    a *= 0.48;
  }
  return s;
}

void main() {
  vec2 uv = vUv;
  vec2 centered = (uv - 0.5) * vec2(1.38, 1.0);
  float distCP = length(centered);

  float elev = terrainField(uv * vec2(7.5, 6.2), uTime * 0.22);
  vec3 baseDark = vec3(0.045, 0.068, 0.115);
  vec3 midSlate = vec3(0.088, 0.132, 0.215);
  vec3 contourCol = vec3(0.26, 0.39, 0.58);
  vec3 orangeSignal = vec3(0.88, 0.27, 0.10);
  vec3 yamunaTeal = vec3(0.09, 0.36, 0.52);

  vec3 col = mix(baseDark, midSlate, smoothstep(0.22, 0.82, elev));

  // Topographic elevation contour lines
  float contour = abs(fract(elev * 14.0) - 0.5);
  float contourLine = smoothstep(0.055, 0.012, contour) * 0.34;
  col = mix(col, contourCol, contourLine);

  // Architectural coordinate grid
  vec2 gridUv = abs(fract(uv * vec2(28.0, 22.0)) - 0.5);
  float gridLine = max(smoothstep(0.028, 0.008, gridUv.x), smoothstep(0.028, 0.008, gridUv.y)) * 0.095;
  col += vec3(0.18, 0.26, 0.40) * gridLine;

  // Flowing Yamuna River curving gently east of Connaught Place
  float yamunaX = 0.60 + sin(uv.y * 4.2 + 0.6) * 0.046 + (uv.y - 0.5) * 0.06;
  float riverDist = abs(uv.x - yamunaX);
  float riverMask = smoothstep(0.036, 0.012, riverDist);
  float riverFlow = sin(uv.y * 55.0 - uTime * 2.8) * 0.5 + 0.5;
  col = mix(col, yamunaTeal + vec3(0.09, 0.20, 0.26) * riverFlow, riverMask * 0.84);

  // Concentric dispatch pulse waves radiating outward from Connaught Place
  float pulseWave = fract(distCP * 3.8 - uTime * 0.30);
  float ring = smoothstep(0.04, 0.0, abs(pulseWave - 0.5)) * smoothstep(0.68, 0.06, distCP);
  col = mix(col, orangeSignal, ring * 0.42);

  // Luminous Inner & Outer Ring Road ground projection
  float innerRing = smoothstep(0.014, 0.003, abs(distCP - 0.17));
  float outerRing = smoothstep(0.014, 0.003, abs(distCP - 0.34));
  col = mix(col, orangeSignal * 1.15, clamp((innerRing + outerRing) * 0.32, 0.0, 0.45));

  float vig = smoothstep(0.95, 0.22, length((uv - 0.5) * vec2(1.15, 0.95)));
  col *= mix(0.55, 1.06, vig);
  gl_FragColor = vec4(col, uOpacity);
}
`;

/** Sharp stencil plate texture for calibrated Buyer & Seller modules */
function createModuleStencilTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  textHex: string
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);

  // Brushed industrial corrugation lines
  ctx.fillStyle = textHex === "#141413" ? "rgba(20, 20, 19, 0.055)" : "rgba(255, 255, 255, 0.065)";
  for (let x = 24; x < 488; x += 28) {
    ctx.fillRect(x, 18, 9, 220);
  }

  ctx.fillStyle = accentHex;
  ctx.fillRect(36, 44, 58, 12);

  ctx.fillStyle = textHex;
  ctx.font = "700 44px 'Space Grotesk', system-ui, sans-serif";
  ctx.fillText(title, 36, 124);

  ctx.fillStyle = textHex === "#141413" ? "#4A4945" : "#CFCAC0";
  ctx.font = "600 20px monospace";
  ctx.fillText(subtitle, 36, 168);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 484, 228);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sculpted Calibrated MarketFlow Cargo Module (with bright corrugated roof & orange lock corners for overhead Acts!) */
function createCalibratedModule(
  title: string,
  subtitle: string,
  bodyHex: number,
  bgCss: string,
  accentCss: string,
  textCss: string,
  size: [number, number, number] = [2.55, 1.32, 1.4]
): THREE.Group {
  const [w, h, d] = size;
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyHex,
    roughness: 0.4,
    metalness: 0.24,
  });
  const roofRibMat = new THREE.MeshStandardMaterial({
    color: bodyHex === 0xedeae2 ? 0xd9d4ca : 0x262930,
    roughness: 0.46,
    metalness: 0.28,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x18191c,
    roughness: 0.48,
    metalness: 0.58,
  });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xe0441a,
    roughness: 0.34,
    metalness: 0.25,
  });

  const core = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  core.castShadow = true;
  core.receiveShadow = true;
  g.add(core);

  // Subtle corrugated roof ribs visible when camera orbits to 90° overhead!
  const ribGeom = new THREE.BoxGeometry(0.11, 0.04, d - 0.14);
  for (let i = -3; i <= 3; i++) {
    const rib = new THREE.Mesh(ribGeom, roofRibMat);
    rib.position.set(i * (w * 0.12), h / 2 + 0.018, 0);
    g.add(rib);
  }

  // Machined steel pallet runners underneath (bottom sits at local y = -h/2 - 0.14)
  const runnerGeom = new THREE.BoxGeometry(w + 0.08, 0.14, 0.22);
  for (const rz of [-d * 0.36, 0, d * 0.36]) {
    const runner = new THREE.Mesh(runnerGeom, frameMat);
    runner.position.set(0, -h / 2 - 0.07, rz);
    runner.castShadow = true;
    g.add(runner);
  }

  // 4 Safety-Orange precision corner lock bumpers
  const cornerGeom = new THREE.BoxGeometry(0.2, 0.16, 0.2);
  for (const cx of [-w / 2 + 0.04, w / 2 - 0.04]) {
    for (const cz of [-d / 2 + 0.04, d / 2 - 0.04]) {
      const c = new THREE.Mesh(cornerGeom, orangeMat);
      c.position.set(cx, h / 2 - 0.02, cz);
      g.add(c);
    }
  }

  const tex = createModuleStencilTexture(title, subtitle, bgCss, accentCss, textCss);
  if (tex) {
    const plateMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.44, metalness: 0.14 });
    const plateGeom = new THREE.PlaneGeometry(w * 0.84, h * 0.74);
    for (const side of [1, -1]) {
      const plate = new THREE.Mesh(plateGeom, plateMat);
      plate.position.set(0, 0, side * (d / 2 + 0.012));
      if (side === -1) plate.rotation.y = Math.PI;
      g.add(plate);
    }
  }

  return g;
}

/** ACT I Optical Spec-Crystallizer Gantry (arch + conveyor plinth elevate/retract smoothly — ZERO hard cuts!) */
function createSpecCrystallizerProps() {
  const plinthGroup = new THREE.Group();
  const archGroup = new THREE.Group();
  const tokensGroup = new THREE.Group();

  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.4, metalness: 0.58 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbc6bb, roughness: 0.3, metalness: 0.7 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xe0441a, roughness: 0.34, metalness: 0.22 });
  const laserMat = new THREE.MeshBasicMaterial({
    color: 0xe0441a,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Ground precision conveyor plinth
  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.22, 2.8), carbonMat);
  basePlate.position.set(0, 0.11, 0);
  basePlate.receiveShadow = true;
  basePlate.castShadow = true;
  plinthGroup.add(basePlate);

  for (const rz of [-0.95, 0.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.08, 0.14), steelMat);
    rail.position.set(0, 0.26, rz);
    plinthGroup.add(rail);
  }

  // Overhead Optical Qualification Arch
  for (const pz of [-1.45, 1.45]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 3.3, 0.38), carbonMat);
    pillar.position.set(0, 1.75, pz);
    pillar.castShadow = true;
    archGroup.add(pillar);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.22, 0.42), orangeMat);
    stripe.position.set(0, 2.85, pz);
    archGroup.add(stripe);
  }

  const headerBeam = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.46, 3.35), carbonMat);
  headerBeam.position.set(0, 3.35, 0);
  headerBeam.castShadow = true;
  archGroup.add(headerBeam);

  const scanHead = new THREE.Group();
  scanHead.position.set(0, 3.05, 0);
  archGroup.add(scanHead);

  const sensorBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 2.2), steelMat);
  scanHead.add(sensorBox);

  const laserCurtain = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.65), laserMat);
  laserCurtain.rotation.y = Math.PI / 2;
  laserCurtain.position.set(0, -1.42, 0);
  scanHead.add(laserCurtain);

  const laserLine = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.05, 2.3),
    new THREE.MeshBasicMaterial({ color: 0xe0441a })
  );
  laserLine.position.set(0, -2.75, 0);
  scanHead.add(laserLine);

  // Incoming chaotic raw demand shapes
  const rawTokens: THREE.Mesh[] = [];
  const rawGeoms = [
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.CylinderGeometry(0.36, 0.36, 0.72, 16),
    new THREE.BoxGeometry(0.7, 0.7, 0.7),
  ];
  const rawColors = [0x26282e, 0x166534, 0xd62828];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(
      rawGeoms[i],
      new THREE.MeshStandardMaterial({ color: rawColors[i], roughness: 0.45, metalness: 0.34 })
    );
    m.position.set(-3.6 + i * 0.95, 1.15 + (i % 2) * 0.35, (i - 1) * 0.48);
    m.castShadow = true;
    tokensGroup.add(m);
    rawTokens.push(m);
  }

  // Deflected ineligible below-MOQ crimson reject block
  const rejectBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.74, 0.56, 0.74),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.44, metalness: 0.22 })
  );
  rejectBlock.position.set(1.2, 0.72, 1.35);
  rejectBlock.castShadow = true;
  tokensGroup.add(rejectBlock);

  return { plinthGroup, archGroup, tokensGroup, scanHead, rawTokens, rejectBlock };
}

/** ACT II Seller Quote Pods + Sculpted Interlocking Escrow Vault Arch */
function createEscrowVaultProps() {
  const sellerGroup = new THREE.Group();
  const vaultArch = new THREE.Group();

  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x151619, roughness: 0.34, metalness: 0.65 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd0cbc0, roughness: 0.26, metalness: 0.78 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xe0441a, roughness: 0.32, metalness: 0.25 });
  const shieldGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.08,
    transparent: true,
    opacity: 0.22,
    clearcoat: 0.9,
    depthWrite: false,
  });

  const sellerConfigs: [string, string, number, string, string, string][] = [
    ["NCR-S01", "₹116/KG · 1D · LOCKED", 0x181a1f, "#181A1F", "#E0441A", "#F4F3EE"],
    ["NCR-S04", "₹121/KG · 2D · NOIDA", 0x33353b, "#33353B", "#94A3B8", "#F4F3EE"],
    ["NCR-S07", "₹124/KG · 3D · OKHLA", 0x45464d, "#45464D", "#94A3B8", "#F4F3EE"],
  ];
  const sellerPods: THREE.Group[] = [];
  sellerConfigs.forEach(([title, sub, hex, bg, acc, txt], i) => {
    const pod = createCalibratedModule(title, sub, hex, bg, acc, txt, [2.55, 1.32, 1.4]);
    pod.position.set(14 + i * 3.1, 0.8, -i * 0.45);
    sellerGroup.add(pod);
    sellerPods.push(pod);
  });

  vaultArch.position.set(0, 7.5, 0);
  const topCrown = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.34, 1.95), carbonMat);
  topCrown.position.y = 1.88;
  topCrown.castShadow = true;
  vaultArch.add(topCrown);

  const orangeBand = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 2.02), orangeMat);
  orangeBand.position.y = 1.66;
  vaultArch.add(orangeBand);

  for (const sx of [-2.85, 2.85]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.85, 1.9), carbonMat);
    leg.position.set(sx, 0.92, 0);
    leg.castShadow = true;
    vaultArch.add(leg);

    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 1.96), steelMat);
    clamp.position.set(sx, 0.12, 0);
    vaultArch.add(clamp);
  }

  const glassFront = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.56, 1.72), shieldGlassMat);
  glassFront.position.set(0, 0.88, 0);
  vaultArch.add(glassFront);

  return { sellerGroup, sellerPods, vaultArch };
}

/** ACT III Continuous 3-Lane Overhead Delhi NCR Electric Fleet Corridor (cross-fades smoothly into Act IV!) */
function createOverheadFleetCorridor() {
  const root = new THREE.Group();

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c0e,
    roughness: 0.9,
    metalness: 0.06,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const roadPlane = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), roadMat);
  roadPlane.rotation.x = -Math.PI / 2;
  roadPlane.position.y = 0.0;
  roadPlane.renderOrder = 2;
  roadPlane.receiveShadow = true;
  root.add(roadPlane);

  const dashMat = new THREE.MeshBasicMaterial({
    color: 0xe6e2d8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const dashGeom = new THREE.PlaneGeometry(0.06, 1.05);
  for (const lx of [-0.56, 0.56]) {
    for (let z = -12; z <= 12; z += 2.2) {
      const dash = new THREE.Mesh(dashGeom, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(lx, 0.03, z);
      dash.renderOrder = 3;
      root.add(dash);
    }
  }
  const edgeMat = new THREE.MeshBasicMaterial({
    color: 0xe0441a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  for (const ex of [-1.72, 1.72]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 28), edgeMat);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(ex, 0.03, 0);
    edge.renderOrder = 3;
    root.add(edge);
  }

  const cabMat = new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.3, metalness: 0.65 });
  const cargoMat = new THREE.MeshStandardMaterial({ color: 0xedeae2, roughness: 0.36, metalness: 0.16 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xe0441a, roughness: 0.35, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.7 });
  const ribMat = new THREE.MeshStandardMaterial({ color: 0xd9d4ca, roughness: 0.45 });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d1,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });

  const vans: THREE.Group[] = [];
  const laneXs = [-1.12, 0.0, 1.12];
  laneXs.forEach((lx, idx) => {
    const van = new THREE.Group();

    // Side vans carry full cargo boxes; center van carries the continuous heroModule docked seamlessly on its bed!
    if (idx !== 1) {
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.78, 2.35), cargoMat);
      cargo.position.set(0, 0.56, -0.35);
      cargo.castShadow = true;
      van.add(cargo);

      const ribGeom = new THREE.BoxGeometry(0.72, 0.035, 0.1);
      for (let r = -3; r <= 3; r++) {
        const rib = new THREE.Mesh(ribGeom, ribMat);
        rib.position.set(0, 0.96, -0.35 + r * 0.3);
        van.add(rib);
      }

      const cornerGeom = new THREE.BoxGeometry(0.14, 0.06, 0.14);
      for (const cx of [-0.34, 0.34]) {
        for (const cz of [-1.44, 0.74]) {
          const c = new THREE.Mesh(cornerGeom, orangeMat);
          c.position.set(cx, 0.96, cz);
          van.add(c);
        }
      }
    } else {
      // Flatbed chassis under our continuous Hero Escrow Module!
      const bed = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.18, 2.42), cabMat);
      bed.position.set(0, 0.2, -0.35);
      van.add(bed);
    }

    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.72, 0.76), cabMat);
    cab.position.set(0, 0.52, 1.24);
    van.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.22), glassMat);
    windshield.position.set(0, 0.86, 1.46);
    van.add(windshield);

    for (const hx of [-0.24, 0.24]) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 2.1), beamMat);
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(hx, 0.03, 2.65);
      van.add(beam);
    }

    van.position.set(lx, 0, -14);
    root.add(van);
    vans.push(van);
  });

  return { root, vans, roadMat, dashMat, edgeMat };
}

/** ACT IV Rising 3D Delhi NCR Topographic Radial Network (rises smoothly from y-scale 0 -> 1 as Act III dissolves!) */
function createNcrTopographicNetwork() {
  const root = new THREE.Group();
  const structuresGroup = new THREE.Group();
  root.add(structuresGroup);

  const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
  const terrainMat = new THREE.ShaderMaterial({
    vertexShader: NCR_TERRAIN_VERT,
    fragmentShader: NCR_TERRAIN_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
  });
  const terrain = new THREE.Mesh(new THREE.PlaneGeometry(46, 36), terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = -0.06;
  terrain.renderOrder = 1;
  root.add(terrain);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xe0441a,
    emissive: 0x6b1e08,
    roughness: 0.35,
    metalness: 0.4,
  });
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.06, 10, 64), ringMat);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.set(0, 0.08, 0.0);
  structuresGroup.add(innerRing);

  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(5.15, 0.055, 10, 72), ringMat);
  outerRing.rotation.x = Math.PI / 2;
  outerRing.position.set(0, 0.06, 0.0);
  structuresGroup.add(outerRing);

  const hubs: { x: number; z: number; h: number; isCore?: boolean }[] = [
    { x: -3.9, z: -3.2, h: 1.5 }, // Z1 Rohini / Bawana
    { x: 0.0, z: 0.0, h: 2.35, isCore: true }, // Z2 Connaught Place Surge Core
    { x: 4.5, z: -0.1, h: 1.75 }, // Z3 Noida Sec-62
    { x: -3.2, z: 0.05, h: 1.45 }, // Z4 Mayapuri
    { x: -3.6, z: 3.3, h: 1.85 }, // Z5 Udyog Vihar / Gurugram
    { x: 2.7, z: 2.9, h: 1.95 }, // Z6 Okhla Phase II
  ];

  const towerMat = new THREE.MeshStandardMaterial({ color: 0xf4f3ee, roughness: 0.32, metalness: 0.22 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xe0441a,
    emissive: 0x7c2208,
    roughness: 0.3,
    metalness: 0.25,
  });
  const spokeMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.54 });

  const pulses: { mesh: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; speed: number; offset: number }[] = [];
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const pulseGeom = new THREE.SphereGeometry(0.13, 10, 10);

  hubs.forEach((hub, idx) => {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(hub.isCore ? 0.85 : 0.62, hub.isCore ? 0.95 : 0.7, 0.14, 24),
      hub.isCore ? coreMat : towerMat
    );
    pad.position.set(hub.x, 0.07, hub.z);
    structuresGroup.add(pad);

    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(hub.isCore ? 0.62 : 0.48, hub.h, hub.isCore ? 0.62 : 0.48),
      hub.isCore ? coreMat : towerMat
    );
    tower.position.set(hub.x, hub.h / 2 + 0.12, hub.z);
    structuresGroup.add(tower);

    if (!hub.isCore) {
      const a = new THREE.Vector3(hub.x, 0.35, hub.z);
      const b = new THREE.Vector3(0.0, 0.55, 0.0);
      const mid = new THREE.Vector3(hub.x * 0.5, 1.35, hub.z * 0.5);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.032, 6, false), spokeMat);
      structuresGroup.add(tube);

      const dot = new THREE.Mesh(pulseGeom, pulseMat);
      structuresGroup.add(dot);
      pulses.push({ mesh: dot, curve, speed: 0.32 + idx * 0.04, offset: idx * 0.18 });
    }
  });

  return { root, structuresGroup, uniforms, pulses };
}

const ACTS = [
  { id: 0, label: "01 Qualify", targetP: 0.04, desc: "Optical spec-crystallizer & MOQ eligibility gate" },
  { id: 1, label: "02 Escrow", targetP: 0.38, desc: "Two-sided masked bidding & anti-leakage vault" },
  { id: 2, label: "03 Dispatch", targetP: 0.65, desc: "90° overhead Kuhn-Munkres non-crossing corridor" },
  { id: 3, label: "04 NCR Grid", targetP: 0.94, desc: "Delhi NCR radial topography & 4 module portals" },
];

export function MarketFlowCinemaStage() {
  const stageRef = useRef<HTMLElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  const act1Ref = useRef<HTMLDivElement | null>(null);
  const splitBlackRef = useRef<HTMLDivElement | null>(null);
  const act2TrackRef = useRef<HTMLDivElement | null>(null);
  const curtainLeftRef = useRef<HTMLDivElement | null>(null);
  const curtainRightRef = useRef<HTMLDivElement | null>(null);
  const act3LeftCopyRef = useRef<HTMLDivElement | null>(null);
  const act3RightCopyRef = useRef<HTMLDivElement | null>(null);
  const act4Ref = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const targetProgressRef = useRef(0);
  const smoothProgressRef = useRef(0);
  const pointerOffsetRef = useRef({ x: 0, y: 0 });
  const wakeRenderRef = useRef<(() => void) | null>(null);
  const [activeAct, setActiveAct] = useState(0);
  const [webglFallback, setWebglFallback] = useState(false);

  function jumpToAct(targetP: number) {
    const stage = stageRef.current;
    if (!stage) return;
    const top = stage.getBoundingClientRect().top + window.scrollY;
    const maxScroll = Math.max(1, stage.offsetHeight - window.innerHeight);
    scrollToTarget(top + maxScroll * targetP);
  }

  // 1. Scrolltide target-progress listener (feeds damped smoothP in the unified render loop)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      pointerOffsetRef.current.x = nx;
      pointerOffsetRef.current.y = ny;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const stopDrive = drive(stage, (p) => {
      targetProgressRef.current = p;
      wakeRenderRef.current?.();
    });

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      stopDrive();
    };
  }, []);

  // 2. Unified Continuous 4-Act 3D + DOM Smooth-Damped Choreography Engine (ZERO hard scene pops!)
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      queueMicrotask(() => setWebglFallback(true));
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.07;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const paperColor = new THREE.Color(0xf4f3ee);
    const carbonColor = new THREE.Color(0x0b0c0e);
    const ncrSlateColor = new THREE.Color(0x0c1524);
    scene.background = paperColor.clone();

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 160);

    // Rich 3-point studio lighting rig
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd4cfc5, 1.15));
    const sun = new THREE.DirectionalLight(0xfff9f0, 1.9);
    sun.position.set(8, 16, 11);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0xbcd9ff, 0.65);
    rim.position.set(-10, 9, -9);
    scene.add(rim);

    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.15, depthWrite: false });
    const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), shadowMat);
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.008;
    shadowCatcher.renderOrder = 4;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    // THE CONTINUOUS HERO ARTIFACT: persists physically across Act I -> Act II -> Act III!
    const heroPod = createCalibratedModule(
      "PP · 500 KG",
      "MASKED RFQ · OKHLA · MOQ ✓",
      0xedeae2,
      "#EDEAE2",
      "#E0441A",
      "#141413",
      [2.55, 1.32, 1.4]
    );
    scene.add(heroPod);

    const act1Props = createSpecCrystallizerProps();
    scene.add(act1Props.plinthGroup);
    scene.add(act1Props.archGroup);
    scene.add(act1Props.tokensGroup);

    const act2Props = createEscrowVaultProps();
    scene.add(act2Props.sellerGroup);
    scene.add(act2Props.vaultArch);

    const act3Rig = createOverheadFleetCorridor();
    scene.add(act3Rig.root);

    const act4Rig = createNcrTopographicNetwork();
    scene.add(act4Rig.root);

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
    let lastAct = -1;
    const startMs = performance.now();
    let prevMs = startMs;
    const bgTmp = new THREE.Color();
    const lookTarget = new THREE.Vector3();

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !raf) {
        prevMs = performance.now();
        raf = requestAnimationFrame(tick);
      }
    });
    if (stageRef.current) io.observe(stageRef.current);

    const applyDomChoreography = (p: number) => {
      const curAct = p < 0.24 ? 0 : p < 0.51 ? 1 : p < 0.77 ? 2 : 3;
      if (curAct !== lastAct) {
        lastAct = curAct;
        setActiveAct(curAct);
      }

      const act1Out = smoothstep(range(p, 0.12, 0.24));
      if (act1Ref.current) {
        act1Ref.current.style.opacity = String(1 - act1Out);
        act1Ref.current.style.transform = `translate3d(0, ${-act1Out * 40}px, 0)`;
        act1Ref.current.style.pointerEvents = act1Out > 0.6 ? "none" : "auto";
      }

      const splitIn = smoothstep(range(p, 0.21, 0.30));
      const splitOut = smoothstep(range(p, 0.47, 0.55));
      if (splitBlackRef.current) {
        const vis = splitIn * (1 - splitOut);
        splitBlackRef.current.style.opacity = String(vis);
        splitBlackRef.current.style.transform = `translate3d(0, ${(1 - splitIn) * 34 + splitOut * 28}%, 0)`;
        splitBlackRef.current.style.pointerEvents = vis > 0.5 ? "auto" : "none";
      }
      if (act2TrackRef.current) {
        const slideK = range(p, 0.28, 0.49);
        act2TrackRef.current.style.transform = `translate3d(0, ${(1 - smoothstep(range(p, 0.24, 0.32))) * 14 - slideK * 4}px, 0)`;
      }

      const cIn = smoothstep(range(p, 0.50, 0.58));
      const cLift = smoothstep(range(p, 0.74, 0.83));
      const cVis = cIn * (1 - cLift);
      if (curtainLeftRef.current) {
        curtainLeftRef.current.style.opacity = String(cIn > 0.01 ? 1 : 0);
        curtainLeftRef.current.style.transform = `translate3d(${lerp(-102, 0, cIn)}%, ${-cLift * 106}%, 0)`;
      }
      if (curtainRightRef.current) {
        curtainRightRef.current.style.opacity = String(cIn > 0.01 ? 1 : 0);
        curtainRightRef.current.style.transform = `translate3d(${lerp(102, 0, cIn)}%, ${-cLift * 106}%, 0)`;
      }
      if (act3LeftCopyRef.current) {
        act3LeftCopyRef.current.style.opacity = String(cVis);
        act3LeftCopyRef.current.style.transform = `translate3d(0, ${(1 - cIn) * 24 - cLift * 36}px, 0)`;
      }
      if (act3RightCopyRef.current) {
        act3RightCopyRef.current.style.opacity = String(cVis);
        act3RightCopyRef.current.style.transform = `translate3d(0, ${(1 - cIn) * 24 - cLift * 36}px, 0)`;
      }

      const act4In = easeOutCubic(range(p, 0.81, 0.93));
      if (act4Ref.current) {
        act4Ref.current.style.opacity = String(act4In);
        act4Ref.current.style.transform = `translate3d(0, ${(1 - act4In) * 28}px, 0)`;
        act4Ref.current.style.pointerEvents = act4In > 0.45 ? "auto" : "none";
      }

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${clamp(p)})`;
      }
    };

    const tick = () => {
      raf = 0;
      if (!visible) return;

      const nowMs = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) * 0.001));
      prevMs = nowMs;
      const t = reduced ? 0 : (nowMs - startMs) * 0.001;

      // Frame-rate-independent exponential damping with exact edge snap (0 / 1)
      const targetP = targetProgressRef.current;
      const delta = targetP - smoothProgressRef.current;
      if (reduced || Math.abs(delta) < 0.0005) {
        smoothProgressRef.current = targetP;
      } else {
        const k = 1 - Math.exp(-10 * dt);
        smoothProgressRef.current += delta * k;
      }
      const p = clamp(smoothProgressRef.current);
      applyDomChoreography(p);

      // Under prefers-reduced-motion, render on-demand only when progress updates (zero idle spin!)
      if (!reduced || Math.abs(targetP - smoothProgressRef.current) >= 0.0005) {
        raf = requestAnimationFrame(tick);
      }

      act4Rig.uniforms.uTime.value = t;
      const isPortrait = camera.aspect < 1;
      const portraitScale = isPortrait
        ? Math.min(1.94, 1.12 / Math.max(camera.aspect, 0.48))
        : 1.0;

      // Continuous phase blend weights (smoothly overlapping — ZERO instant popping!)
      const m12 = smoothstep(range(p, 0.17, 0.28)); // Act I -> Act II continuous morph
      const m23 = smoothstep(range(p, 0.46, 0.58)); // Act II -> Act III spherical pivot & van docking
      const m34 = smoothstep(range(p, 0.72, 0.84)); // Act III -> Act IV aerial pull-out & terrain emergence

      // 1. Continuous Background Color Cross-Blend (Warm Paper -> Pure Carbon -> Deep NCR Slate)
      bgTmp.copy(paperColor).lerp(carbonColor, smoothstep(range(p, 0.44, 0.54)));
      bgTmp.lerp(ncrSlateColor, smoothstep(range(p, 0.72, 0.82)));
      scene.background = bgTmp;

      // Soft paper shadow catcher smoothly fades as asphalt enters
      shadowMat.opacity = 0.15 * (1 - m23);
      shadowCatcher.visible = m23 < 0.98;

      // 2. ACT I PROPS: Optical Gantry smoothly lifts up off top of frame & plinth retracts cleanly during m12!
      const act1Alive = m12 < 0.99;
      act1Props.plinthGroup.visible = act1Alive;
      act1Props.archGroup.visible = act1Alive;
      act1Props.tokensGroup.visible = act1Alive;
      if (act1Alive) {
        act1Props.scanHead.position.x = Math.sin(t * 1.9) * 0.14;
        act1Props.archGroup.position.set(0, lerp(0, 8.8, m12), 0);
        act1Props.plinthGroup.position.set(0, lerp(0, -2.6, m12), 0);

        const rawSlide = smoothstep(range(p, 0.0, 0.16));
        act1Props.rawTokens.forEach((tok, idx) => {
          tok.rotation.x = t * (0.9 + idx * 0.25) + p * 8;
          tok.rotation.y = t * (1.1 + idx * 0.2) + p * 6;
          tok.position.x = lerp(-3.8 + idx * 0.95, -0.3 + idx * 0.25, rawSlide);
          const shrink = 1 - smoothstep(range(p, 0.13, 0.21));
          tok.scale.setScalar(Math.max(0.001, shrink));
        });

        const rejectK = smoothstep(range(p, 0.04, 0.21));
        act1Props.rejectBlock.position.set(
          lerp(0.6, 2.5, rejectK),
          lerp(0.85, 0.35 - m12 * 2.4, rejectK),
          lerp(0.5, 3.6, rejectK)
        );
        act1Props.rejectBlock.rotation.set(rejectK * 1.4, rejectK * 2.1, 0);
      }

      // 3. ACT II PROPS: Competing Seller Quote Pods glide in from right & Interlocking Escrow Arch descends/retracts!
      const act2Alive = p > 0.15 && m23 < 0.99;
      act2Props.sellerGroup.visible = act2Alive;
      act2Props.vaultArch.visible = act2Alive;
      if (act2Alive) {
        const bidIn = smoothstep(range(p, 0.20, 0.35));
        const vaultDown = smoothstep(range(p, 0.32, 0.43));
        const vaultUp = smoothstep(range(p, 0.45, 0.54));

        // Winning Seller Pod (NCR-S01) glides to +1.42, then merges smoothly behind heroPod during m23
        const winX = lerp(lerp(12.5, 1.42, bidIn), 0.0, m23);
        const winScale = lerp(1.0, 0.01, smoothstep(range(p, 0.49, 0.56)));
        act2Props.sellerPods[0].position.set(winX, lerp(0.82, 0.56, m23), lerp(0, -0.35, m23));
        act2Props.sellerPods[0].scale.setScalar(Math.max(0.001, winScale));

        // Non-winning quotes glide smoothly off-right as Escrow locks
        act2Props.sellerPods[1].position.set(lerp(15.5, 5.2, bidIn) + m23 * 12, 0.82, -0.75);
        act2Props.sellerPods[2].position.set(lerp(18.5, 8.2, bidIn) + m23 * 14, 0.82, -1.35);

        // Interlocking Escrow Vault Arch descends onto both sides, then elevates cleanly out of frame
        const archY = lerp(lerp(7.5, 0.04, vaultDown), 9.2, vaultUp);
        act2Props.vaultArch.position.set(0, archY, 0);
      }

      // 4 & 5. ACT III FLEET CORRIDOR + CONTINUOUS HERO POD LOCKED FLUSH ON CENTER VAN BED
      const act3Fade = smoothstep(range(p, 0.47, 0.55)) * (1 - smoothstep(range(p, 0.72, 0.81)));
      const cruiseK = range(p, 0.55, 0.76);
      const vanEnter = smoothstep(range(p, 0.48, 0.57));
      const vanExit = smoothstep(range(p, 0.73, 0.81));
      const vanScale = Math.max(0.001, vanEnter * (1 - vanExit));
      const centerVanZ = lerp(-9, lerp(-2.0, 5.2, cruiseK), vanEnter);

      act3Rig.root.visible = act3Fade > 0.005;
      if (act3Rig.root.visible) {
        act3Rig.roadMat.opacity = act3Fade;
        act3Rig.dashMat.opacity = 0.48 * act3Fade;
        act3Rig.edgeMat.opacity = 0.55 * act3Fade;

        act3Rig.vans[0].position.set(-1.12, 0, lerp(-11, lerp(-4.8, 3.8, cruiseK), vanEnter));
        act3Rig.vans[1].position.set(0.0, 0, centerVanZ);
        act3Rig.vans[2].position.set(1.12, 0, lerp(-11, lerp(-3.8, 4.2, cruiseK), vanEnter));
        act3Rig.vans.forEach((v) => v.scale.setScalar(vanScale));
      }

      const heroExit = 1 - vanExit;
      const heroVisible = heroExit > 0.005;
      heroPod.visible = heroVisible;
      if (heroVisible) {
        // X: Act I right rail (+2.85) -> Act II left vault bay (-1.42) -> Act III center lane (0.0)
        const hx = lerp(lerp(2.85, -1.42, m12), 0.0, m23);
        // Y: Flush atop van flatbed (bed top 0.29 + runner offset 0.80 * 0.58 = 0.754, scaled cleanly during exit!)
        const dockedY = 0.754 * (1 - vanExit);
        const hy = lerp(lerp(1.1, 0.82, m12), dockedY, m23);
        // Z: Tracks exact center van cargo bed position with zero cab impale or exit drift
        const hz = lerp(0, centerVanZ - 0.35 * vanScale, m23);

        const hRotY = lerp(lerp(-0.14, 0, m12), -Math.PI / 2, m23);
        const hScaleX = lerp(1.0, 0.92, m23) * heroExit;
        const hScaleY = lerp(1.0, 0.58, m23) * heroExit;
        const hScaleZ = lerp(1.0, 0.58, m23) * heroExit;

        heroPod.position.set(hx, hy, hz);
        heroPod.rotation.set(0, hRotY, 0);
        heroPod.scale.set(
          Math.max(0.001, hScaleX),
          Math.max(0.001, hScaleY),
          Math.max(0.001, hScaleZ)
        );
      }

      // 6. ACT IV DELHI NCR TOPOGRAPHIC NETWORK: Smoothly dissolves & rises upward out of terrain during m34!
      const act4Fade = smoothstep(range(p, 0.73, 0.83));
      const towerRise = easeOutCubic(range(p, 0.75, 0.88));
      act4Rig.root.visible = act4Fade > 0.005;
      if (act4Rig.root.visible) {
        act4Rig.uniforms.uOpacity.value = act4Fade;
        act4Rig.structuresGroup.scale.set(
          lerp(0.85, 1.0, towerRise),
          Math.max(0.001, towerRise),
          lerp(0.85, 1.0, towerRise)
        );
        act4Rig.pulses.forEach((item) => {
          const u = (t * item.speed + item.offset) % 1;
          item.curve.getPoint(u, item.mesh.position);
        });
      }

      // 7. ONE CONTINUOUS SPHERICAL + DOLLY CAMERA PATH ACROSS ALL 4 ACTS (ZERO JUMPS!)
      const parallaxX = reduced ? 0 : pointerOffsetRef.current.x * 0.28 * (1 - m23 + m34);
      const parallaxY = reduced ? 0 : -pointerOffsetRef.current.y * 0.16 * (1 - m23 + m34);

      const cam1Y = isPortrait ? 3.55 : 2.55;
      const cam1LookY = isPortrait ? 3.55 : 2.35;
      const cam1Z = 13.6 * portraitScale;

      const cam2Y = 1.35;
      const cam2LookY = 0.18;
      const cam2Z = 11.4 * portraitScale;

      const cam3Y = 17.5 * Math.max(1, portraitScale * 0.9);
      const cam3Z = 0.01;

      const pullOut = smoothstep(range(p, 0.82, 0.97));
      const cam4Y = lerp(17.5, 24.6, pullOut) * Math.max(1, portraitScale * 0.9);
      const cam4Z = lerp(0.01, 5.4, easeOutCubic(range(p, 0.76, 0.95)));

      let cx = lerp(0.25, 0.0, m12);
      let cy = lerp(cam1Y, cam2Y, m12);
      let cz = lerp(cam1Z, cam2Z, m12);
      let lx = lerp(0.25, 0.0, m12);
      let ly = lerp(cam1LookY, cam2LookY, m12);

      // Blend smoothly into spherical 90° overhead orbit (m23)
      cx = lerp(cx, 0.0, m23);
      cy = lerp(cy, cam3Y, m23);
      cz = lerp(cz, cam3Z, m23);
      lx = lerp(lx, 0.0, m23);
      ly = lerp(ly, 0.0, m23);

      // Blend smoothly into isometric NCR Grid relief pull-out (m34)
      cy = lerp(cy, cam4Y, m34);
      cz = lerp(cz, cam4Z, m34);

      camera.position.set(cx + parallaxX, cy + parallaxY, cz);
      lookTarget.set(lx, ly, 0);
      camera.lookAt(lookTarget);

      renderer.render(scene, camera);
    };

    wakeRenderRef.current = () => {
      // Respect IntersectionObserver offscreen pause (never restart infinite offscreen rAF!)
      if (visible && !raf) {
        prevMs = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    tick();

    return () => {
      wakeRenderRef.current = null;
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", onResize);
      sun.shadow?.dispose();
      sun.dispose();
      const disposedGeoms = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const disposedTex = new Set<THREE.Texture>();
      scene.traverse((obj) => {
        if ("geometry" in obj && obj.geometry instanceof THREE.BufferGeometry) {
          if (!disposedGeoms.has(obj.geometry)) {
            disposedGeoms.add(obj.geometry);
            obj.geometry.dispose();
          }
        }
        if ("material" in obj && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (!m || disposedMats.has(m)) return;
            disposedMats.add(m);
            if ("map" in m && m.map instanceof THREE.Texture && !disposedTex.has(m.map)) {
              disposedTex.add(m.map);
              m.map.dispose();
            }
            m.dispose();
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
      className="relative h-[500svh] w-full bg-[#F4F3EE]"
      aria-label="MarketFlow Continuous 4-Act Interactive 3D Marketplace Cinema"
    >
      <div
        style={{
          top: "var(--mf-header-h, 52px)",
          height: "calc(100svh - var(--mf-header-h, 52px))",
        }}
        className="sticky w-full overflow-hidden"
      >
        {webglFallback ? (
          <div className="flex h-full items-center justify-center bg-[#F4F3EE] p-8 font-mono text-xs text-[#4A4945]">
            3D WebGL viewport unavailable; scroll below to use the live interactive solver and map.
          </div>
        ) : (
          <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />
        )}

        {/* ================= ACT I OVERLAY (Warm Paper Opening — Optical Spec Crystallizer) ================= */}
        <div
          ref={act1Ref}
          className="pointer-events-auto absolute inset-x-0 top-0 z-20 mx-auto max-w-[1400px] px-4 pt-6 sm:px-8 sm:pt-10"
        >
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-[680px] space-y-4">
              <div className="flex items-center gap-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#4A4945]">
                <span className="inline-block h-2 w-2 bg-[#E0441A]" />
                <span>DELHI NCR · TWO-SIDED B2B MARKETPLACE &amp; DISPATCH ENGINE</span>
              </div>

              <h1 className="font-display text-[clamp(34px,5.4vw,72px)] font-bold leading-[0.94] text-[#141413]">
                QUALIFY DEMAND.
                <br />
                <span className="text-[#E0441A]">LOCK BOTH SIDES.</span>
              </h1>

              <p className="max-w-[54ch] text-[15px] leading-[1.6] text-[#4A4945]">
                Scroll continuously as a messy Hinglish RFQ crystallizes into a spec-locked Delhi NCR
                cargo pod, enters our masked Anti-Leakage Escrow Chamber, docks onto electric freight
                vans, and illuminates the 6-hub NCR dispatch grid.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <InspectorTooltip
                  title="Buyer Side · B2B RFQ Matcher & Reverse Auction"
                  description="Enter English, Hindi, or Hinglish requirements, broadcast masked RFQs to top 3 NCR suppliers, and lock Escrow-protected orders."
                  meta="Route: /procurement"
                  preferredSide="bottom"
                >
                  <MagneticButton href="/procurement" variant="primary">
                    Buyer RFQ Matcher
                  </MagneticButton>
                </InspectorTooltip>

                <InspectorTooltip
                  title="Seller Side · Factory Login, Live SKUs & Quote Desk"
                  description="Sign in as a verified Delhi NCR factory, publish live stock, quote masked buyer RFQs, and dispatch Escrow-locked orders."
                  meta="Route: /seller"
                  preferredSide="bottom"
                >
                  <MagneticButton href="/seller" variant="ghost">
                    Seller Factory Login
                  </MagneticButton>
                </InspectorTooltip>
              </div>
            </div>

            <div className="hidden lg:block text-right font-mono text-[11px] text-[#4A4945] space-y-1.5 pt-2">
              <div className="text-[#141413] font-semibold">CLOSED-LOOP NCR BENCHMARKS</div>
              <div>100% Slot Extraction · 25 Adversarial Cases</div>
              <div className="text-[#166534] font-semibold">3-Role RBAC · Buyer · Seller · Admin</div>
              <div>-247.9s p95 Connaught Surge Wait Saved</div>
            </div>
          </div>
        </div>

        {/* ================= ACT II OVERLAY (50/50 Horizon Split — Two-Sided Bidding & Anti-Leakage Vault) ================= */}
        <div
          ref={splitBlackRef}
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex h-[48%] flex-col justify-between overflow-hidden bg-[#0B0C0E] px-4 pt-5 pb-16 text-[#F4F3EE] sm:px-10 sm:pt-7 sm:pb-16 md:pr-32"
        >
          <div className="mx-auto grid w-full max-w-[1400px] gap-4 md:grid-cols-12 md:items-start">
            <div className="md:col-span-4">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#E0441A]">
                ACT 02 · ANTI-DISINTERMEDIATION ESCROW
              </div>
              <h2 className="mt-1.5 font-display text-[clamp(22px,3.2vw,42px)] font-bold uppercase leading-[0.95] text-white">
                ZERO OFF-PLATFORM
                <br />
                LEAKAGE.
              </h2>
            </div>

            <div className="md:col-span-8">
              <div
                ref={act2TrackRef}
                className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4 will-change-transform"
              >
                {[
                  {
                    num: "01",
                    title: "MASKED IDENTITIES",
                    sub: "Buyers see VERIFIED-NCR handles until Escrow locks—blocking WhatsApp bypass.",
                    href: "/procurement",
                  },
                  {
                    num: "02",
                    title: "VERIFIED SELLER AUTH",
                    sub: "Factories sign in with GSTIN & PBKDF2 tokens to quote and manage live SKUs.",
                    href: "/seller",
                  },
                  {
                    num: "03",
                    title: "CONTACT REDACTION",
                    sub: "NFKC server guard scrubs phones, emails, UPI & links before persistence.",
                    href: "/procurement",
                  },
                  {
                    num: "04",
                    title: "GATE PASS DISPATCH",
                    sub: "Escrow unlocks verified pickup straight into the 8s Kuhn-Munkres fleet.",
                    href: "/dispatch",
                  },
                ].map((item) => (
                  <Link
                    key={item.num}
                    href={item.href}
                    className="group border-t border-white/15 pt-3 transition hover:border-[#E0441A]"
                  >
                    <div className="font-mono text-[10px] text-[#E0441A]">{item.num}</div>
                    <div className="mt-1 font-display text-xs font-bold tracking-tight text-white group-hover:text-[#E0441A] transition sm:text-sm">
                      {item.title}
                    </div>
                    <p className="mt-1 hidden text-xs leading-relaxed text-[#A1A1AA] sm:block">
                      {item.sub}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          </div>

          <div className="mx-auto flex w-full max-w-[1400px] items-center justify-between border-t border-white/10 pt-2.5 font-mono text-[10.5px] text-[#94A3B8]">
            <span className="truncate pr-2">TWO-SIDED BIDDING CHAMBER · 1.5% ESCROW + VERIFIED DISPATCH GUARANTEE</span>
            <Link
              href="/seller"
              className="shrink-0 rounded-full border border-white/25 px-3.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-white transition hover:border-[#E0441A] hover:bg-[#E0441A]"
            >
              Open Seller Hub →
            </Link>
          </div>
        </div>

        {/* ================= ACT III OVERLAY (90° Overhead Kuhn-Munkres Corridor + Warm Paper Curtains) ================= */}
        <div
          ref={curtainLeftRef}
          style={{ opacity: 0, transform: "translate3d(-102%, 0, 0)" }}
          className="pointer-events-none absolute inset-y-0 left-0 z-20 flex w-[31%] flex-col justify-center overflow-hidden border-r border-[#CFCAC0] bg-[#F4F3EE] px-3 sm:w-[34%] sm:px-8 will-change-transform"
        >
          <div ref={act3LeftCopyRef} className="max-w-[360px] space-y-3 sm:space-y-4">
            <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#E0441A] sm:text-[10.5px]">
              ACT 03 · NON-CROSSING FLEET LANES
            </div>
            <h2 className="font-display text-[clamp(13px,3.2vw,48px)] font-bold uppercase leading-[0.96] tracking-tight text-[#141413]">
              GLOBAL
              <br />
              BIPARTITE
              <br />
              DISPATCH
            </h2>
            <p className="hidden text-xs leading-relaxed text-[#4A4945] sm:block sm:text-sm">
              Your Escrow-locked module docks seamlessly onto our electric NCR fleet—routed down
              parallel non-crossing corridors via 8-second Kuhn-Munkres optimization.
            </p>
            <div className="font-mono text-[10px] text-[#141413] sm:text-[11px]">
              -247.9s p95 Surge Wait · Pure Python
            </div>
          </div>
        </div>

        <div
          ref={curtainRightRef}
          style={{ opacity: 0, transform: "translate3d(102%, 0, 0)" }}
          className="pointer-events-none absolute inset-y-0 right-0 z-20 flex w-[31%] flex-col justify-center overflow-hidden border-l border-[#CFCAC0] bg-[#F4F3EE] px-3 text-right sm:w-[34%] sm:px-8 md:pr-36 will-change-transform"
        >
          <div ref={act3RightCopyRef} className="ml-auto max-w-[360px] space-y-3 sm:space-y-4">
            <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#166534] sm:text-[10.5px]">
              CLOSED-LOOP TELEMETRY
            </div>
            <h2 className="font-display text-[clamp(13px,3.2vw,48px)] font-bold uppercase leading-[0.96] tracking-tight text-[#141413]">
              RESPONSE
              <br />
              VS. TRUST
              <br />
              SEPARATED
            </h2>
            <p className="hidden text-xs leading-relaxed text-[#4A4945] sm:block sm:text-sm">
              Every seller quote measures real response speed, while every confirmed Escrow delivery
              updates verified fulfilment reliability independently.
            </p>
            <div className="font-mono text-[10px] text-[#141413] sm:text-[11px]">
              OWASP CSP + 429 Shield + 3-Role RBAC
            </div>
          </div>
        </div>

        {/* ================= ACT IV OVERLAY (Continuous Delhi NCR Topographic Radial Grid + 4 Portals) ================= */}
        <div
          ref={act4Ref}
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between px-4 pt-6 pb-12 text-white sm:px-10 sm:pt-10 sm:pb-14 md:pr-32"
        >
          <div className="mx-auto text-center">
            <div className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-amber-300">
              ACT 04 · DELHI NCR TWO-SIDED MARKETPLACE GRID
            </div>
            <h2 className="mt-2 font-display text-[clamp(24px,4.8vw,60px)] font-bold uppercase leading-[0.94] text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]">
              TWO SIDES.
              <br />
              ONE LOCKED ENGINE.
            </h2>
          </div>

          <div className="mx-auto grid w-full max-w-[1260px] grid-cols-2 gap-x-6 gap-y-4 sm:gap-x-36 sm:gap-y-6 lg:gap-x-56">
            {[
              {
                align: "text-left",
                title: "BUYER RFQ & ESCROW ROOM",
                desc: "Reverse-auction masked broadcast, quote matrix & Escrow lock.",
                href: "/procurement",
                cta: "Open Buyer Side",
              },
              {
                align: "text-right",
                title: "SELLER HUB & QUOTE INBOX",
                desc: "GSTIN factory login, live SKU stock & binding on-platform quotes.",
                href: "/seller",
                cta: "Open Seller Hub",
              },
              {
                align: "text-left",
                title: "3D SATELLITE NCR DISPATCH",
                desc: "Esri imagery, 6 NCR hubs & 8-second Kuhn-Munkres fleet replay.",
                href: "/dispatch",
                cta: "Open NCR Dispatch",
              },
              {
                align: "text-right",
                title: "PAIRED-SEED A/B LAB",
                desc: "Identical arrival seeds & 25 adversarial multilingual NLU tests.",
                href: "/experiments",
                cta: "Open A/B Lab",
              },
            ].map((quad) => (
              <div key={quad.title} className={`${quad.align} space-y-1.5`}>
                <h3 className="font-display text-sm font-bold tracking-tight text-white sm:text-base drop-shadow">
                  {quad.title}
                </h3>
                <p className="hidden text-xs leading-relaxed text-slate-200/85 sm:block">
                  {quad.desc}
                </p>
                <Link
                  href={quad.href}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-300 transition hover:text-white"
                >
                  {quad.cta} <ArrowUpRight className="size-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>

        {/* ================= RIGHT-EDGE INTERACTIVE 4-ACT SCRUBBER DOCK ================= */}
        <div className="pointer-events-auto absolute right-3 top-1/2 z-30 hidden w-[100px] -translate-y-1/2 flex-col gap-1 rounded-xl border border-white/15 bg-[#141413]/90 p-1.5 shadow-lg backdrop-blur-md md:flex">
          {ACTS.map((act) => (
            <InspectorTooltip
              key={act.id}
              title={act.label}
              description={act.desc}
              meta="Click to glide smoothly"
            >
              <button
                type="button"
                onClick={() => jumpToAct(act.targetP)}
                className={`w-full rounded-lg px-2 py-1.5 text-left font-mono text-[10px] font-semibold transition ${
                  activeAct === act.id
                    ? "bg-[#E0441A] text-white"
                    : "text-[#CFCAC0] hover:bg-white/10 hover:text-white"
                }`}
              >
                {act.label}
              </button>
            </InspectorTooltip>
          ))}
        </div>

        {/* ================= BOTTOM SCROLL PROGRESS BAR ================= */}
        <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-30">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] sm:px-4">
            <span
              className={`rounded-full px-2.5 py-0.5 backdrop-blur-sm ${
                activeAct === 0
                  ? "bg-[#F4F3EE]/85 text-[#141413]/85"
                  : "bg-[#141413]/80 text-[#F4F3EE]/90"
              }`}
            >
              CONTINUOUS 3D ENGINE · ACT 0{activeAct + 1} / 04
            </span>
            <button
              type="button"
              onClick={() => scrollToTarget("#maquette-3d")}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 backdrop-blur-sm transition hover:text-[#E0441A] ${
                activeAct === 0
                  ? "bg-[#F4F3EE]/85 text-[#141413]"
                  : "bg-[#141413]/80 text-[#F4F3EE]"
              }`}
            >
              <span>Skip to Tools</span>
              <ChevronDown className="size-3" />
            </button>
          </div>
          <div className="h-[3px] w-full bg-black/15">
            <div
              ref={progressBarRef}
              className="h-full w-full origin-left bg-[#E0441A]"
              style={{ transform: "scaleX(0)" }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
