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

// Custom GLSL Topographic Delhi NCR Relief + Shimmering Yamuna River + Concentric Dispatch Wave Shader
// 100% original to MarketFlow's landlocked Delhi NCR marketplace domain (zero ocean ships!)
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

  // Deep architectural blueprint slate-indigo terrain
  float elev = terrainField(uv * vec2(7.5, 6.2), uTime * 0.2);
  vec3 baseDark = vec3(0.045, 0.068, 0.115);
  vec3 midSlate = vec3(0.085, 0.125, 0.205);
  vec3 contourCol = vec3(0.24, 0.36, 0.54);
  vec3 orangeSignal = vec3(0.88, 0.27, 0.10);
  vec3 yamunaTeal = vec3(0.09, 0.34, 0.48);

  vec3 col = mix(baseDark, midSlate, smoothstep(0.22, 0.82, elev));

  // Crisp topographic elevation contour rings
  float contour = abs(fract(elev * 14.0) - 0.5);
  float contourLine = smoothstep(0.055, 0.012, contour) * 0.32;
  col = mix(col, contourCol, contourLine);

  // Subtle architectural survey coordinate grid
  vec2 gridUv = abs(fract(uv * vec2(28.0, 22.0)) - 0.5);
  float gridLine = max(smoothstep(0.028, 0.008, gridUv.x), smoothstep(0.028, 0.008, gridUv.y)) * 0.09;
  col += vec3(0.16, 0.24, 0.38) * gridLine;

  // Flowing Yamuna River channel curving gently along East Delhi (x ~ 0.61 + bend)
  float yamunaX = 0.60 + sin(uv.y * 4.2 + 0.6) * 0.048 + (uv.y - 0.5) * 0.06;
  float riverDist = abs(uv.x - yamunaX);
  float riverMask = smoothstep(0.036, 0.012, riverDist);
  float riverFlow = sin(uv.y * 55.0 - uTime * 2.8) * 0.5 + 0.5;
  col = mix(col, yamunaTeal + vec3(0.08, 0.18, 0.24) * riverFlow, riverMask * 0.82);

  // Animated concentric dispatch pulse rings radiating from Connaught Place core
  float pulseWave = fract(distCP * 3.8 - uTime * 0.28);
  float ring = smoothstep(0.04, 0.0, abs(pulseWave - 0.5)) * smoothstep(0.68, 0.06, distCP);
  col = mix(col, orangeSignal, ring * 0.38);

  // Radial Outer & Inner Ring Road subtle luminous imprint
  float innerRing = smoothstep(0.014, 0.003, abs(distCP - 0.17));
  float outerRing = smoothstep(0.014, 0.003, abs(distCP - 0.34));
  col = mix(col, orangeSignal * 1.15, clamp((innerRing + outerRing) * 0.32, 0.0, 0.45));

  // Edge vignette
  float vig = smoothstep(0.95, 0.22, length((uv - 0.5) * vec2(1.15, 0.95)));
  col *= mix(0.55, 1.06, vig);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Sharp technical stencil plate for MarketFlow calibrated cargo & seller quote modules */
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

  // Machined alignment ribs
  ctx.fillStyle = textHex === "#141413" ? "rgba(20, 20, 19, 0.055)" : "rgba(255, 255, 255, 0.06)";
  for (let x = 24; x < 488; x += 28) {
    ctx.fillRect(x, 18, 9, 220);
  }

  // Accent index bar
  ctx.fillStyle = accentHex;
  ctx.fillRect(36, 44, 56, 12);

  // Main title
  ctx.fillStyle = textHex;
  ctx.font = "700 44px 'Space Grotesk', system-ui, sans-serif";
  ctx.fillText(title, 36, 122);

  // Sub-line
  ctx.fillStyle = textHex === "#141413" ? "#4A4945" : "#CFCAC0";
  ctx.font = "600 20px monospace";
  ctx.fillText(subtitle, 36, 168);

  // Hairline frame
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 484, 228);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sculpted Calibrated MarketFlow Spec Module (replaces generic port shipping container!) */
function createCalibratedModule(
  title: string,
  subtitle: string,
  bodyHex: number,
  bgCss: string,
  accentCss: string,
  textCss: string,
  size: [number, number, number] = [2.6, 1.35, 1.45]
): THREE.Group {
  const [w, h, d] = size;
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyHex,
    roughness: 0.42,
    metalness: 0.22,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1a1b1e,
    roughness: 0.5,
    metalness: 0.55,
  });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xe0441a,
    roughness: 0.36,
    metalness: 0.25,
  });

  const core = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  core.castShadow = true;
  core.receiveShadow = true;
  g.add(core);

  // Machined pallet runners underneath
  const runnerGeom = new THREE.BoxGeometry(w + 0.08, 0.14, 0.22);
  for (const rz of [-d * 0.36, 0, d * 0.36]) {
    const runner = new THREE.Mesh(runnerGeom, frameMat);
    runner.position.set(0, -h / 2 - 0.07, rz);
    runner.castShadow = true;
    g.add(runner);
  }

  // 4 Safety-Orange precision corner lock bumpers
  const cornerGeom = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  for (const cx of [-w / 2 + 0.04, w / 2 - 0.04]) {
    for (const cz of [-d / 2 + 0.04, d / 2 - 0.04]) {
      const c = new THREE.Mesh(cornerGeom, orangeMat);
      c.position.set(cx, h / 2 - 0.04, cz);
      g.add(c);
    }
  }

  // Crisp stenciled spec plates on front & back faces
  const tex = createModuleStencilTexture(title, subtitle, bgCss, accentCss, textCss);
  if (tex) {
    const plateMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.46, metalness: 0.12 });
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

/** ACT I Original Hero Rig: Swiss Precision Optical Spec-Crystallizer & MOQ Qualification Gantry */
function createSpecCrystallizerGantry() {
  const root = new THREE.Group();

  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.42, metalness: 0.55 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc8c3b8, roughness: 0.32, metalness: 0.65 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xe0441a, roughness: 0.35, metalness: 0.2 });
  const laserMat = new THREE.MeshBasicMaterial({
    color: 0xe0441a,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Ground precision conveyor plinth (two parallel brushed steel tracks)
  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.22, 2.8), carbonMat);
  basePlate.position.set(0, 0.11, 0);
  basePlate.receiveShadow = true;
  basePlate.castShadow = true;
  root.add(basePlate);

  for (const rz of [-0.95, 0.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.08, 0.14), steelMat);
    rail.position.set(0, 0.26, rz);
    root.add(rail);
  }

  // Articulated Overhead Optical Qualification Arch (center)
  const archGroup = new THREE.Group();
  root.add(archGroup);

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

  // Moving optical calibration carriage along top beam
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

  // Incoming chaotic raw RFQ tokens (left of scanner: steel coil, polymer drum, unverified crimson block)
  const rawTokens: THREE.Mesh[] = [];
  const rawGeoms = [
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.CylinderGeometry(0.36, 0.36, 0.72, 14),
    new THREE.BoxGeometry(0.7, 0.7, 0.7),
  ];
  const rawColors = [0x26282e, 0x166534, 0xd62828];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(
      rawGeoms[i],
      new THREE.MeshStandardMaterial({ color: rawColors[i], roughness: 0.48, metalness: 0.32 })
    );
    m.position.set(-3.6 + i * 0.95, 1.15 + (i % 2) * 0.35, (i - 1) * 0.48);
    m.castShadow = true;
    root.add(m);
    rawTokens.push(m);
  }

  // Deflected ineligible below-MOQ block (crimson)
  const rejectBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.74, 0.56, 0.74),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.2 })
  );
  rejectBlock.position.set(1.4, 0.72, 1.35);
  rejectBlock.castShadow = true;
  root.add(rejectBlock);

  // Verified Spec-Locked Ivory Buyer Demand Module resting cleanly atop steel tracks (runners bottom at -0.80 -> y=1.10 sits atop y=0.30 rail)
  const verifiedModule = createCalibratedModule(
    "PP · 500 KG",
    "FOOD-GRADE · OKHLA · MOQ ✓",
    0xedeae2,
    "#EDEAE2",
    "#E0441A",
    "#141413",
    [2.7, 1.32, 1.42]
  );
  verifiedModule.position.set(3.2, 1.1, 0);
  root.add(verifiedModule);

  return { root, scanHead, rawTokens, rejectBlock, verifiedModule };
}

/** ACT II Original Hero Rig: Dual-Track Two-Sided Bidding + Interlocking Anti-Leakage Escrow Vault */
function createEscrowVaultRig() {
  const root = new THREE.Group();

  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x151619, roughness: 0.36, metalness: 0.62 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd0cbc0, roughness: 0.28, metalness: 0.75 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xe0441a, roughness: 0.32, metalness: 0.25 });
  const shieldGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.08,
    transparent: true,
    opacity: 0.24,
    clearcoat: 0.9,
    depthWrite: false,
  });

  // Left: Verified Masked Buyer Demand Module
  const buyerPod = createCalibratedModule(
    "BUYER-7F2A",
    "MASKED RFQ · 500 KG NOIDA",
    0xedeae2,
    "#EDEAE2",
    "#E0441A",
    "#141413",
    [2.55, 1.32, 1.4]
  );
  buyerPod.position.set(-4.2, 0.8, 0);
  root.add(buyerPod);

  // Right: 3 Competing Delhi NCR Verified Seller Quote Modules
  const sellerConfigs: [string, string, number, string, string, string][] = [
    ["NCR-S01", "₹116/KG · 1D · LOCKED", 0x181a1f, "#181A1F", "#E0441A", "#F4F3EE"],
    ["NCR-S04", "₹121/KG · 2D · NOIDA", 0x33353b, "#33353B", "#94A3B8", "#F4F3EE"],
    ["NCR-S07", "₹124/KG · 3D · OKHLA", 0x45464d, "#45464D", "#94A3B8", "#F4F3EE"],
  ];
  const sellerPods: THREE.Group[] = [];
  sellerConfigs.forEach(([title, sub, hex, bg, acc, txt], i) => {
    const pod = createCalibratedModule(title, sub, hex, bg, acc, txt, [2.55, 1.32, 1.4]);
    pod.position.set(4.2 + i * 3.1, 0.8, -i * 0.45);
    root.add(pod);
    sellerPods.push(pod);
  });

  // Center: Articulated Interlocking Carbon + Safety-Orange Escrow Vault Arch
  const vaultArch = new THREE.Group();
  vaultArch.position.set(0, 3.8, 0);
  root.add(vaultArch);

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

  // Translucent Frosted Anti-Leakage Escrow Shield Glass (encloses Buyer + Winning Seller!)
  const glassFront = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.56, 1.72), shieldGlassMat);
  glassFront.position.set(0, 0.88, 0);
  vaultArch.add(glassFront);

  return { root, buyerPod, sellerPods, vaultArch };
}

/** ACT III Original Hero Rig: 3 Overhead Delhi NCR Electric Freight Vans on Kuhn-Munkres Lanes */
function createOverheadFleetCorridor() {
  const root = new THREE.Group();

  const roadMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.9, metalness: 0.06 });
  const roadPlane = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), roadMat);
  roadPlane.rotation.x = -Math.PI / 2;
  roadPlane.receiveShadow = true;
  root.add(roadPlane);

  // 3-Lane vertical corridor dividers + crisp orange corridor boundaries fitted to center slit
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xe6e2d8, transparent: true, opacity: 0.48 });
  const dashGeom = new THREE.PlaneGeometry(0.06, 1.05);
  for (const lx of [-0.56, 0.56]) {
    for (let z = -12; z <= 12; z += 2.2) {
      const dash = new THREE.Mesh(dashGeom, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(lx, 0.015, z);
      root.add(dash);
    }
  }
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xe0441a, transparent: true, opacity: 0.55 });
  for (const ex of [-1.72, 1.72]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 28), edgeMat);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(ex, 0.015, 0);
    root.add(edge);
  }

  // 3 Sculpted Top-Down Delhi NCR Electric Freight Vans carrying locked Ivory+Orange Escrow Modules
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
  laneXs.forEach((lx) => {
    const van = new THREE.Group();

    // Cargo body with bright white ribbed roof + 4 orange escrow lock corners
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

    // Forward electric tractor cab (+Z downward direction)
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.72, 0.76), cabMat);
    cab.position.set(0, 0.52, 1.24);
    van.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.22), glassMat);
    windshield.position.set(0, 0.86, 1.46);
    van.add(windshield);

    // Twin warm-white LED headlight cones cutting ahead down the asphalt
    for (const hx of [-0.24, 0.24]) {
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 2.1), beamMat);
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(hx, 0.03, 2.65);
      van.add(beam);
    }

    van.position.set(lx, 0, 0);
    root.add(van);
    vans.push(van);
  });

  return { root, vans };
}

/** ACT IV Original Hero Rig: 3D Delhi NCR Radial Ring Road + 6 Illuminated Industrial Hub Towers */
function createNcrTopographicNetwork() {
  const root = new THREE.Group();

  const uniforms = { uTime: { value: 0 } };
  const terrainMat = new THREE.ShaderMaterial({
    vertexShader: NCR_TERRAIN_VERT,
    fragmentShader: NCR_TERRAIN_FRAG,
    uniforms,
  });
  const terrain = new THREE.Mesh(new THREE.PlaneGeometry(44, 34), terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = -0.05;
  root.add(terrain);

  // Elevated Inner & Outer Ring Road Copper-Orange Architectural Arches centered on Connaught Place (0, 0) matching shader!
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xe0441a,
    emissive: 0x6b1e08,
    roughness: 0.35,
    metalness: 0.4,
  });
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.06, 10, 64), ringMat);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.set(0, 0.08, 0.0);
  root.add(innerRing);

  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(5.15, 0.055, 10, 72), ringMat);
  outerRing.rotation.x = Math.PI / 2;
  outerRing.position.set(0, 0.06, 0.0);
  root.add(outerRing);

  // 6 Real Delhi NCR Industrial Hub Towers positioned relative to Connaught Place center (0, 0)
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
  const spokeMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.52 });

  const pulses: { mesh: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; speed: number; offset: number }[] = [];
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const pulseGeom = new THREE.SphereGeometry(0.13, 10, 10);

  hubs.forEach((hub, idx) => {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(hub.isCore ? 0.85 : 0.62, hub.isCore ? 0.95 : 0.7, 0.14, 24),
      hub.isCore ? coreMat : towerMat
    );
    pad.position.set(hub.x, 0.07, hub.z);
    root.add(pad);

    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(hub.isCore ? 0.62 : 0.48, hub.h, hub.isCore ? 0.62 : 0.48),
      hub.isCore ? coreMat : towerMat
    );
    tower.position.set(hub.x, hub.h / 2 + 0.12, hub.z);
    root.add(tower);

    // Connect outer hubs to Connaught Place radial core with elevated freight splines + animated pulses tracking exact curve
    if (!hub.isCore) {
      const a = new THREE.Vector3(hub.x, 0.35, hub.z);
      const b = new THREE.Vector3(0.0, 0.55, 0.0);
      const mid = new THREE.Vector3(hub.x * 0.5, 1.35, hub.z * 0.5);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.032, 6, false), spokeMat);
      root.add(tube);

      const dot = new THREE.Mesh(pulseGeom, pulseMat);
      root.add(dot);
      pulses.push({ mesh: dot, curve, speed: 0.32 + idx * 0.04, offset: idx * 0.18 });
    }
  });

  return { root, uniforms, pulses };
}

const ACTS = [
  { id: 0, label: "01 Qualify", targetP: 0.04, desc: "Optical spec-crystallizer & MOQ eligibility gate" },
  { id: 1, label: "02 Escrow", targetP: 0.38, desc: "Two-sided masked bidding & anti-leakage vault" },
  { id: 2, label: "03 Dispatch", targetP: 0.65, desc: "90° overhead Kuhn-Munkres non-crossing corridor" },
  { id: 3, label: "04 NCR Grid", targetP: 0.93, desc: "Delhi NCR radial topography & 4 module portals" },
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

  const progressRef = useRef(0);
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

  // 1. Scrolltide single-rAF DOM choreography across all 4 original MarketFlow Acts
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let lastAct = -1;

    return drive(stage, (p) => {
      progressRef.current = p;
      wakeRenderRef.current?.();

      const curAct = p < 0.25 ? 0 : p < 0.51 ? 1 : p < 0.77 ? 2 : 3;
      if (curAct !== lastAct) {
        lastAct = curAct;
        setActiveAct(curAct);
      }

      const act1Out = smoothstep(range(p, 0.12, 0.24));
      if (act1Ref.current) {
        act1Ref.current.style.opacity = String(1 - act1Out);
        act1Ref.current.style.transform = `translate3d(0, ${-act1Out * 44}px, 0)`;
        act1Ref.current.style.pointerEvents = act1Out > 0.6 ? "none" : "auto";
      }

      const splitIn = smoothstep(range(p, 0.22, 0.30));
      const splitOut = smoothstep(range(p, 0.49, 0.56));
      if (splitBlackRef.current) {
        const vis = splitIn * (1 - splitOut);
        splitBlackRef.current.style.opacity = String(vis);
        splitBlackRef.current.style.transform = `translate3d(0, ${(1 - splitIn) * 32}%, 0)`;
        splitBlackRef.current.style.pointerEvents = vis > 0.5 ? "auto" : "none";
      }
      if (act2TrackRef.current) {
        const slideK = range(p, 0.29, 0.50);
        act2TrackRef.current.style.transform = `translate3d(0, ${(1 - smoothstep(range(p, 0.24, 0.32))) * 16 - slideK * 4}px, 0)`;
      }

      const cIn = smoothstep(range(p, 0.51, 0.58));
      const cLift = smoothstep(range(p, 0.75, 0.83));
      const cVis = cIn * (1 - cLift);
      if (curtainLeftRef.current) {
        curtainLeftRef.current.style.opacity = String(cIn > 0.01 ? 1 : 0);
        curtainLeftRef.current.style.transform = `translate3d(${lerp(-102, 0, cIn)}%, ${-cLift * 105}%, 0)`;
      }
      if (curtainRightRef.current) {
        curtainRightRef.current.style.opacity = String(cIn > 0.01 ? 1 : 0);
        curtainRightRef.current.style.transform = `translate3d(${lerp(102, 0, cIn)}%, ${-cLift * 105}%, 0)`;
      }
      if (act3LeftCopyRef.current) {
        act3LeftCopyRef.current.style.opacity = String(cVis);
        act3LeftCopyRef.current.style.transform = `translate3d(0, ${(1 - cIn) * 28 - cLift * 40}px, 0)`;
      }
      if (act3RightCopyRef.current) {
        act3RightCopyRef.current.style.opacity = String(cVis);
        act3RightCopyRef.current.style.transform = `translate3d(0, ${(1 - cIn) * 28 - cLift * 40}px, 0)`;
      }

      const act4In = easeOutCubic(range(p, 0.82, 0.93));
      if (act4Ref.current) {
        act4Ref.current.style.opacity = String(act4In);
        act4Ref.current.style.transform = `translate3d(0, ${(1 - act4In) * 32}px, 0)`;
        act4Ref.current.style.pointerEvents = act4In > 0.45 ? "auto" : "none";
      }

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${clamp(p)})`;
      }
    });
  }, []);

  // 2. Original 4-Act Three.js 3D WebGL Scene tailored 100% to MarketFlow Delhi NCR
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
    renderer.toneMappingExposure = 1.06;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const paperColor = new THREE.Color(0xf4f3ee);
    const carbonColor = new THREE.Color(0x0b0c0e);
    const ncrSlateColor = new THREE.Color(0x0c1524);
    scene.background = paperColor.clone();

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 140);

    // Crisp studio lighting rig
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd4cfc5, 1.12));
    const sun = new THREE.DirectionalLight(0xfff9f0, 1.85);
    sun.position.set(8, 16, 11);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0xcbe2ff, 0.55);
    fill.position.set(-9, 8, -8);
    scene.add(fill);

    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.ShadowMaterial({ opacity: 0.15 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.004;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    // Build all 4 original MarketFlow 3D rigs
    const act1Rig = createSpecCrystallizerGantry();
    scene.add(act1Rig.root);

    const act2Rig = createEscrowVaultRig();
    act2Rig.root.visible = false;
    scene.add(act2Rig.root);

    const act3Rig = createOverheadFleetCorridor();
    act3Rig.root.visible = false;
    scene.add(act3Rig.root);

    const act4Rig = createNcrTopographicNetwork();
    act4Rig.root.visible = false;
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
    const startMs = performance.now();
    const bgTmp = new THREE.Color();

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !raf) {
        raf = requestAnimationFrame(tick);
      }
    });
    if (stageRef.current) io.observe(stageRef.current);

    const tick = () => {
      raf = 0;
      if (!visible) return;
      raf = requestAnimationFrame(tick);

      const t = reduced ? 0 : (performance.now() - startMs) * 0.001;
      const p = progressRef.current;
      act4Rig.uniforms.uTime.value = t;

      const isPortrait = camera.aspect < 1;
      const portraitScale = isPortrait
        ? Math.min(1.94, 1.12 / Math.max(camera.aspect, 0.48))
        : 1.0;

      // ---- ACT I (0.00 -> 0.25): Optical Spec-Crystallizer & MOQ Qualification Gate ----
      if (p < 0.25) {
        const k = range(p, 0.0, 0.25);
        const exitK = smoothstep(range(p, 0.18, 0.25));
        scene.background = paperColor;

        act1Rig.root.visible = true;
        act2Rig.root.visible = false;
        act3Rig.root.visible = false;
        act4Rig.root.visible = false;
        shadowCatcher.visible = true;

        // Sweep optical scanner smoothly & glide chaotic tokens through laser gate
        act1Rig.scanHead.position.x = Math.sin(t * 1.9) * 0.14;
        act1Rig.rawTokens.forEach((tok, idx) => {
          tok.rotation.x = t * (0.9 + idx * 0.25) + k * 4.0;
          tok.rotation.y = t * (1.1 + idx * 0.2) + k * 3.0;
          tok.position.x = lerp(-3.8 + idx * 0.95, -0.4 + idx * 0.35, smoothstep(range(p, 0.0, 0.17)));
          tok.scale.setScalar(lerp(1.0, 0.01, smoothstep(range(p, 0.14, 0.21))));
        });

        // Ineligible below-MOQ crimson block deflects off-track
        const rejectK = smoothstep(range(p, 0.05, 0.22));
        act1Rig.rejectBlock.position.set(lerp(0.6, 2.2, rejectK), lerp(0.85, 0.42, rejectK), lerp(0.5, 3.2, rejectK));
        act1Rig.rejectBlock.rotation.set(rejectK * 1.4, rejectK * 2.1, 0);

        // Verified ivory+orange spec-locked module glides atop rails cleanly (y = 1.10)
        const emergeK = smoothstep(range(p, 0.02, 0.22));
        act1Rig.verifiedModule.position.set(lerp(2.75, 0.0, exitK), lerp(1.1, 1.06, emergeK), 0);
        act1Rig.verifiedModule.rotation.y = lerp(-0.18, 0.0, emergeK);

        const camY = lerp(isPortrait ? 3.55 : 2.55, 1.35, exitK);
        const camZ = lerp(13.6, 11.4, exitK) * portraitScale;
        camera.position.set(lerp(0.25, 0.0, exitK), camY, camZ);
        camera.lookAt(lerp(0.25, 0.0, exitK), lerp(isPortrait ? 3.55 : 2.35, 0.18, exitK), 0);
      }

      // ---- ACT II (0.25 -> 0.51): 50/50 Horizon Split — Two-Sided Bidding & Interlocking Escrow Arch ----
      else if (p < 0.51) {
        const bgBlend = smoothstep(range(p, 0.47, 0.51));
        bgTmp.copy(paperColor).lerp(carbonColor, bgBlend);
        scene.background = bgTmp;

        act1Rig.root.visible = false;
        act2Rig.root.visible = true;
        act3Rig.root.visible = false;
        act4Rig.root.visible = false;
        shadowCatcher.visible = bgBlend < 0.7;

        const bidSlide = smoothstep(range(p, 0.25, 0.36));
        const lockDrop = smoothstep(range(p, 0.34, 0.45));

        // Left: Buyer demand module glides cleanly into left vault bay
        act2Rig.buyerPod.position.set(lerp(-4.6, -1.42, bidSlide), 0.82, 0);

        // Right: Winning Seller quote locks into right vault bay while 2 non-winning quotes step back cleanly
        act2Rig.sellerPods[0].position.set(lerp(4.6, 1.42, bidSlide), 0.82, 0);
        act2Rig.sellerPods[1].position.set(lerp(7.6, 5.2, bidSlide), 0.82, -0.75);
        act2Rig.sellerPods[2].position.set(lerp(10.6, 8.2, bidSlide), 0.82, -1.35);

        // Interlocking Carbon + Safety-Orange Anti-Leakage Escrow Vault Arch lowers & seals both sides!
        act2Rig.vaultArch.position.set(0, lerp(3.85, 0.04, lockDrop), 0);

        camera.position.set(0, 1.35, 11.4 * portraitScale);
        camera.lookAt(0, lerp(0.18, 0.0, bgBlend), 0);
      }

      // ---- ACT III (0.51 -> 0.77): 90° Overhead Camera Pivot — Kuhn-Munkres 3-Lane Fleet Corridor ----
      else if (p < 0.77) {
        const pivotIn = smoothstep(range(p, 0.51, 0.58));
        const cruiseK = range(p, 0.55, 0.76);
        const toNcr = smoothstep(range(p, 0.73, 0.77));

        bgTmp.copy(carbonColor).lerp(ncrSlateColor, toNcr);
        scene.background = bgTmp;

        // Clean non-overlapping swap (no towers slicing through asphalt!)
        const showAct4 = toNcr >= 0.5;
        act1Rig.root.visible = false;
        act2Rig.root.visible = false;
        act3Rig.root.visible = !showAct4;
        act4Rig.root.visible = showAct4;
        shadowCatcher.visible = false;

        // 3 Electric NCR Freight Vans cruise cleanly down parallel non-crossing Kuhn-Munkres lanes inside center slit
        act3Rig.vans[0].position.set(-1.12, 0, lerp(-4.8, 3.8, cruiseK));
        act3Rig.vans[1].position.set(0.0, 0, lerp(-2.0, 5.2, cruiseK));
        act3Rig.vans[2].position.set(1.12, 0, lerp(-3.8, 4.2, cruiseK));

        // Continuous camera climb from 1.35 (exact Act II end) -> overhead -> 15.2 (exact Act IV start)
        const overheadY = 17.5 * Math.max(1, portraitScale * 0.9);
        const act4EntryY = 15.2 * Math.max(1, portraitScale * 0.9);
        const camY = lerp(lerp(1.35, overheadY, pivotIn), act4EntryY, toNcr);
        const camZ = lerp(lerp(11.4 * portraitScale, 0.01, pivotIn), 1.8, toNcr);
        camera.position.set(0, camY, camZ);
        camera.lookAt(0, 0, 0);
      }

      // ---- ACT IV (0.77 -> 1.00): Delhi NCR Architectural Topographic Relief & 6 Illuminated Hub Towers ----
      else {
        const pullOut = smoothstep(range(p, 0.77, 0.96));
        scene.background = ncrSlateColor;

        act1Rig.root.visible = false;
        act2Rig.root.visible = false;
        act3Rig.root.visible = false;
        act4Rig.root.visible = true;
        shadowCatcher.visible = false;

        // Animate radial freight pulses moving cleanly along exact hub-to-core splines
        act4Rig.pulses.forEach((item) => {
          const u = (t * item.speed + item.offset) % 1;
          item.curve.getPoint(u, item.mesh.position);
        });

        // Continuous pull-out matching exact Act III end (15.2 * scale, z = 1.8)
        const camH = lerp(15.2, 24.4, pullOut) * Math.max(1, portraitScale * 0.9);
        camera.position.set(0, camH, lerp(1.8, 5.4, pullOut));
        camera.lookAt(0, 0, 0);
      }

      renderer.render(scene, camera);
    };

    wakeRenderRef.current = () => {
      visible = true;
      if (!raf) raf = requestAnimationFrame(tick);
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
      aria-label="MarketFlow Original 4-Act Interactive 3D Marketplace Cinema"
    >
      <div className="sticky top-[94px] h-[calc(100svh-94px)] w-full overflow-hidden md:top-[52px] md:h-[calc(100svh-52px)]">
        {webglFallback ? (
          <div className="flex h-full items-center justify-center bg-[#F4F3EE] p-8 font-mono text-xs text-[#4A4945]">
            3D WebGL viewport unavailable; scroll below to use the live interactive solver and map.
          </div>
        ) : (
          <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />
        )}

        {/* ================= ACT I OVERLAY (Warm Paper Opening — Spec Crystallizer, p: 0.00 -> 0.24) ================= */}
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
                Scroll to see MarketFlow turn messy Hinglish RFQs into spec-locked Delhi NCR
                orders, collect masked seller quotes inside an anti-leakage escrow chamber, and
                dispatch fleets via 8-second Kuhn-Munkres matching.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <InspectorTooltip
                  title="Buyer Side · B2B RFQ Matcher & Escrow"
                  description="Enter English, Hindi, or Hinglish requirements, compare masked NCR suppliers, and open anti-leakage Escrow Deal Rooms."
                  meta="Route: /procurement"
                  preferredSide="bottom"
                >
                  <MagneticButton href="/procurement" variant="primary">
                    Buyer RFQ Matcher
                  </MagneticButton>
                </InspectorTooltip>

                <InspectorTooltip
                  title="Seller Side · Live Catalog & Quote Inbox"
                  description="Publish live Delhi NCR factory SKUs, toggle inventory status, and submit binding on-platform quotes to incoming masked RFQs."
                  meta="Route: /seller"
                  preferredSide="bottom"
                >
                  <MagneticButton href="/seller" variant="ghost">
                    Open Seller Hub
                  </MagneticButton>
                </InspectorTooltip>
              </div>
            </div>

            <div className="hidden lg:block text-right font-mono text-[11px] text-[#4A4945] space-y-1.5 pt-2">
              <div className="text-[#141413] font-semibold">CLOSED-LOOP NCR BENCHMARKS</div>
              <div>100% Slot Extraction · 25 Adversarial Cases</div>
              <div className="text-[#166534] font-semibold">100% On-Platform Masked Escrow Guard</div>
              <div>-247.9s p95 Connaught Surge Wait Saved</div>
            </div>
          </div>
        </div>

        {/* ================= ACT II OVERLAY (50/50 Horizon Split — Two-Sided Bidding & Anti-Leakage Vault) ================= */}
        <div
          ref={splitBlackRef}
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex h-[48%] flex-col justify-between overflow-hidden bg-[#0B0C0E] px-4 pt-5 pb-12 text-[#F4F3EE] sm:px-10 sm:pt-8 sm:pb-12 md:pr-32"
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
                    title: "LIVE SELLER HUB",
                    sub: "Factories publish stock & send binding ₹ quotes directly inside MarketFlow.",
                    href: "/seller",
                  },
                  {
                    num: "03",
                    title: "CONTACT REDACTION",
                    sub: "Server regex scrubs phones, emails, UPI & links before messages persist.",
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
            <h2 className="font-display text-[clamp(15px,3.3vw,48px)] font-bold uppercase leading-[0.96] text-[#141413] break-words">
              GLOBAL
              <br />
              BIPARTITE
              <br />
              DISPATCH
            </h2>
            <p className="hidden text-xs leading-relaxed text-[#4A4945] sm:block sm:text-sm">
              Instead of greedy nearest-van sprawl, an 8-second Kuhn-Munkres window routes Escrow-locked
              orders down clean parallel Delhi NCR corridors.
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
            <h2 className="font-display text-[clamp(15px,3.3vw,48px)] font-bold uppercase leading-[0.96] text-[#141413] break-words">
              RESPONSE
              <br />
              VS. TRUST
              <br />
              SEPARATED
            </h2>
            <p className="hidden text-xs leading-relaxed text-[#4A4945] sm:block sm:text-sm">
              Every seller quote measures real response speed, while every completed Escrow delivery
              updates verified fulfilment reliability independently.
            </p>
            <div className="font-mono text-[10px] text-[#141413] sm:text-[11px]">
              OWASP CSP + 429 Shield + RBAC
            </div>
          </div>
        </div>

        {/* ================= ACT IV OVERLAY (Original Delhi NCR Topographic Radial Network + 4 Portals) ================= */}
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
                desc: "Multilingual Hinglish NLU, masked matches & anti-leakage quoting.",
                href: "/procurement",
                cta: "Open Buyer Side",
              },
              {
                align: "text-right",
                title: "SELLER HUB & QUOTE INBOX",
                desc: "Publish live Delhi NCR SKUs, toggle stock & send binding quotes.",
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
          <div className="flex items-center justify-between px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em]">
            <span
              className={
                activeAct === 0 || activeAct === 2 ? "text-[#141413]/80" : "text-white/80"
              }
            >
              SCROLL TO DRIVE 3D ENGINE · ACT 0{activeAct + 1} / 04
            </span>
            <button
              type="button"
              onClick={() => scrollToTarget("#maquette-3d")}
              className={`inline-flex items-center gap-1 transition hover:text-[#E0441A] ${
                activeAct === 0 || activeAct === 2 ? "text-[#141413]" : "text-white"
              }`}
            >
              <span>Skip to Interactive Tools</span>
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
