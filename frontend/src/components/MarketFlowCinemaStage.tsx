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

// Custom GLSL rippling deep-ocean / Yamuna water shader with twin animated vessel wake trails
const WATER_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const WATER_FRAG = `
precision highp float;
uniform float uTime;
uniform float uVesselZ;
varying vec2 vUv;

// Smooth gradient / trigonometric FBM ocean surface (zero grid/block artifacts!)
float waveOctave(vec2 p, float t) {
  float a = sin(p.x * 1.3 + p.y * 0.9 + t * 1.2);
  float b = cos(p.x * 0.85 - p.y * 1.45 - t * 0.95);
  float c = sin((p.x + p.y) * 0.72 + t * 0.7);
  return (a + b + c) / 3.0;
}

float oceanFbm(vec2 p, float t) {
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  float sum = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    sum += amp * (waveOctave(p, t) * 0.5 + 0.5);
    p = rot * p * 1.92 + vec2(3.7, 1.9);
    amp *= 0.5;
    t *= 1.18;
  }
  return sum;
}

void main() {
  vec2 uv = vUv;
  float t = uTime * 0.85;
  vec2 p = uv * vec2(18.0, 14.0) + vec2(0.0, t * 0.85);
  float swell = oceanFbm(p, t);
  float detail = oceanFbm(p * 2.6 - vec2(t * 0.3, -t * 1.1), t * 1.3);
  float surface = swell * 0.65 + detail * 0.35;

  // Deep sunlit maritime cobalt water (matching reference frames 08-10)
  vec3 abyssBlue = vec3(0.015, 0.085, 0.32);
  vec3 cobaltBlue = vec3(0.035, 0.24, 0.66);
  vec3 crestCyan = vec3(0.18, 0.52, 0.88);
  vec3 foamCol = vec3(0.86, 0.94, 1.0);

  vec3 col = mix(abyssBlue, cobaltBlue, smoothstep(0.24, 0.78, surface));
  col = mix(col, crestCyan, smoothstep(0.68, 0.94, detail) * 0.42);

  // Smooth organic twin churning wake foam trailing behind the carrier vessel
  float dx = abs(uv.x - 0.5);
  float sternFactor = smoothstep(0.74, 0.14, uv.y);
  float wakeSpread = mix(0.038, 0.125, sternFactor);
  float twinTrail = exp(-pow((dx - wakeSpread * 0.52) / (0.022 + sternFactor * 0.026), 2.0));
  float centerTurbulence = exp(-pow(dx / (0.045 + sternFactor * 0.03), 2.0)) * 0.45;
  float wakePattern = oceanFbm(vec2(uv.x * 46.0, uv.y * 32.0 - t * 3.4), t * 1.8);
  float wakeFoam = (twinTrail + centerTurbulence) * sternFactor * smoothstep(0.32, 0.78, wakePattern);

  // Delicate Kelvin V-wave ripples radiating smoothly from the hull
  float kelvin = sin((dx * 92.0 - uv.y * 16.0) - t * 4.2) * 0.5 + 0.5;
  float kelvinEnv = smoothstep(0.26, 0.05, dx) * smoothstep(0.01, 0.05, dx) * sternFactor;
  col = mix(col, foamCol, clamp(wakeFoam * 0.85 + kelvinEnv * kelvin * 0.16, 0.0, 0.9));

  // Soft depth vignette at viewport periphery
  float vig = smoothstep(0.92, 0.18, length((uv - 0.5) * vec2(1.12, 0.92)));
  col *= mix(0.64, 1.04, vig);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** Sharp stencil texture for the hero white container side panels */
function createContainerStencilTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#EDEAE2";
  ctx.fillRect(0, 0, 512, 192);

  // Subtle vertical corrugated seam shading
  ctx.fillStyle = "rgba(20, 20, 19, 0.055)";
  for (let x = 22; x < 490; x += 26) {
    ctx.fillRect(x, 12, 8, 168);
  }

  // Industrial safety-orange bar + crisp stencil typography
  ctx.fillStyle = "#E0441A";
  ctx.fillRect(36, 42, 46, 10);

  ctx.fillStyle = "#141413";
  ctx.font = "700 40px 'Space Grotesk', system-ui, sans-serif";
  ctx.fillText("MARKETFLOW", 36, 102);

  ctx.fillStyle = "#4A4945";
  ctx.font = "600 17px monospace";
  ctx.fillText("DELHI NCR · ISO 40FT · KUHN-MUNKRES", 36, 134);

  ctx.strokeStyle = "#141413";
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 484, 164);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sculpted 3D corrugated steel shipping container (ribbed side walls, corner castings, rear doors) */
function createCorrugatedContainer(
  hexColor: number,
  length = 4.6,
  height = 1.45,
  width = 1.45,
  withBrandStencil = false
): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: hexColor,
    roughness: 0.48,
    metalness: 0.24,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: hexColor,
    roughness: 0.42,
    metalness: 0.3,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x262624,
    roughness: 0.55,
    metalness: 0.5,
  });

  // Main body
  const core = new THREE.Mesh(new THREE.BoxGeometry(length, height, width), baseMat);
  core.castShadow = true;
  core.receiveShadow = true;
  g.add(core);

  // Corrugated vertical ribs along both long sides & roof
  const ribCount = Math.max(8, Math.round(length * 3.6));
  const ribGeom = new THREE.BoxGeometry(0.08, height - 0.14, width + 0.06);
  for (let i = 0; i < ribCount; i++) {
    const rx = -length / 2 + 0.28 + (i / (ribCount - 1)) * (length - 0.56);
    const rib = new THREE.Mesh(ribGeom, ribMat);
    rib.position.x = rx;
    rib.castShadow = true;
    g.add(rib);
  }

  // Optional sharp stenciled brand plates on both broadsides of the hero container
  if (withBrandStencil) {
    const stencilTex = createContainerStencilTexture();
    if (stencilTex) {
      const plateMat = new THREE.MeshStandardMaterial({
        map: stencilTex,
        roughness: 0.52,
        metalness: 0.14,
      });
      const plateGeom = new THREE.PlaneGeometry(length * 0.72, height * 0.66);
      for (const side of [1, -1]) {
        const plate = new THREE.Mesh(plateGeom, plateMat);
        plate.position.set(0, 0, side * (width / 2 + 0.036));
        if (side === -1) plate.rotation.y = Math.PI;
        g.add(plate);
      }
    }
  }

  // Top perimeter frame rails (keeps container roof bright & corrugated for overhead Act III camera!)
  const sideRailGeom = new THREE.BoxGeometry(length + 0.04, 0.06, 0.07);
  for (const dz of [-width / 2, width / 2]) {
    const tr = new THREE.Mesh(sideRailGeom, frameMat);
    tr.position.set(0, height / 2 - 0.02, dz);
    g.add(tr);
  }
  const endRailGeom = new THREE.BoxGeometry(0.07, 0.06, width + 0.06);
  for (const dx of [-length / 2, length / 2]) {
    const er = new THREE.Mesh(endRailGeom, frameMat);
    er.position.set(dx, height / 2 - 0.02, 0);
    g.add(er);
  }
  // Crisp corrugated roof sheet + subtle orange corner twistlock indicators
  const roofRibGeom = new THREE.BoxGeometry(0.12, 0.035, width - 0.12);
  for (let i = 0; i < Math.min(ribCount, 12); i++) {
    const rx = -length / 2 + 0.34 + (i / (Math.min(ribCount, 12) - 1)) * (length - 0.68);
    const rr = new THREE.Mesh(roofRibGeom, ribMat);
    rr.position.set(rx, height / 2 + 0.012, 0);
    g.add(rr);
  }
  if (withBrandStencil) {
    const cornerMat = new THREE.MeshStandardMaterial({ color: 0xe0441a, roughness: 0.4, metalness: 0.25 });
    const cornerGeom = new THREE.BoxGeometry(0.22, 0.075, 0.22);
    for (const cx of [-length / 2 + 0.1, length / 2 - 0.1]) {
      for (const cz of [-width / 2 + 0.1, width / 2 - 0.1]) {
        const corner = new THREE.Mesh(cornerGeom, cornerMat);
        corner.position.set(cx, height / 2 + 0.015, cz);
        g.add(corner);
      }
    }
  }
  const botRail = new THREE.Mesh(new THREE.BoxGeometry(length + 0.03, 0.07, width + 0.07), frameMat);
  botRail.position.y = -height / 2 + 0.03;
  g.add(botRail);

  // Rear twin vertical steel locking bars (visible on stack side)
  const barGeom = new THREE.CylinderGeometry(0.018, 0.018, height - 0.16, 6);
  for (const dz of [-0.28, -0.1, 0.1, 0.28]) {
    const bar = new THREE.Mesh(barGeom, frameMat);
    bar.position.set(length / 2 + 0.02, 0, dz);
    g.add(bar);
  }

  return g;
}

/** Heavy-duty treaded rubber tire + machined silver alloy wheel hub */
function createTruckWheel(radius = 0.36, width = 0.24): THREE.Group {
  const wg = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.85, metalness: 0.08 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd6d3cc, roughness: 0.32, metalness: 0.78 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x2b2c30, roughness: 0.45, metalness: 0.6 });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 24), tireMat);
  tire.rotation.x = Math.PI / 2;
  tire.castShadow = true;
  wg.add(tire);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 16), rimMat);
  rim.rotation.x = Math.PI / 2;
  wg.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.05, 10), hubMat);
  hub.rotation.x = Math.PI / 2;
  wg.add(hub);

  // 4 lug marks so spinning rotation is visibly crisp!
  const lugGeom = new THREE.BoxGeometry(radius * 0.85, 0.035, width + 0.035);
  const lug = new THREE.Mesh(lugGeom, hubMat);
  wg.add(lug);

  return wg;
}

/** Articulated 3D Konecranes-inspired Reach-Stacker Container Handler (reference frames 01-03) */
function createReachStacker() {
  const root = new THREE.Group();
  const bodyCyan = new THREE.MeshStandardMaterial({ color: 0x1e88c8, roughness: 0.38, metalness: 0.22 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.52, metalness: 0.48 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1f2937,
    roughness: 0.12,
    metalness: 0.2,
    transparent: true,
    opacity: 0.78,
  });
  const hazardOrange = new THREE.MeshStandardMaterial({ color: 0xe0441a, roughness: 0.4, metalness: 0.18 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.2, metalness: 0.9 });

  // Lower chassis + counterweight rear slope
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.72, 1.55), bodyCyan);
  chassis.position.set(0, 0.82, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  root.add(chassis);

  const counterweight = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.95, 1.52), bodyCyan);
  counterweight.position.set(-1.35, 1.06, 0);
  counterweight.castShadow = true;
  root.add(counterweight);

  // Glass operator cabin mid-chassis
  const cabFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 1.05), darkSteel);
  cabFrame.position.set(0.25, 1.58, 0);
  cabFrame.castShadow = true;
  root.add(cabFrame);

  const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.64, 1.08), glassMat);
  cabGlass.position.set(0.25, 1.62, 0);
  root.add(cabGlass);

  // 4 chunky port handler tires
  const wPositions: [number, number][] = [
    [-1.15, 0.82],
    [-1.15, -0.82],
    [1.15, 0.82],
    [1.15, -0.82],
  ];
  for (const [wx, wz] of wPositions) {
    const wheel = createTruckWheel(0.52, 0.34);
    wheel.position.set(wx, 0.52, wz);
    root.add(wheel);
  }

  // Articulated Boom Pivot (rear hinge)
  const boomPivot = new THREE.Group();
  boomPivot.position.set(-1.15, 1.55, 0);
  root.add(boomPivot);

  const outerBoom = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.42, 0.48), darkSteel);
  outerBoom.position.set(2.15, 0, 0);
  outerBoom.castShadow = true;
  boomPivot.add(outerBoom);

  // Inner telescoping extension arm
  const innerBoomGroup = new THREE.Group();
  innerBoomGroup.position.set(3.2, 0, 0);
  boomPivot.add(innerBoomGroup);

  const innerArm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.34), darkSteel);
  innerArm.position.set(1.1, 0, 0);
  innerArm.castShadow = true;
  innerBoomGroup.add(innerArm);

  // Hydraulic chrome lift pistons
  const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.3, 12), chrome);
  piston.position.set(0.35, 1.5, 0);
  piston.rotation.z = -0.58;
  root.add(piston);

  // Spreader Clamp Head (stays level regardless of boom pitch!)
  const spreaderPivot = new THREE.Group();
  spreaderPivot.position.set(2.35, -0.1, 0);
  innerBoomGroup.add(spreaderPivot);

  const spreaderBeam = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.2, 1.65), darkSteel);
  spreaderBeam.position.y = -0.22;
  spreaderBeam.castShadow = true;
  spreaderPivot.add(spreaderBeam);

  // Hazard safety-orange twistlock strip
  const hazardBar = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.09, 1.68), hazardOrange);
  hazardBar.position.y = -0.32;
  spreaderPivot.add(hazardBar);

  return { root, boomPivot, innerBoomGroup, spreaderPivot };
}

/** Sculpted 3D Heavy Semi-Truck + 40ft Container Trailer (reference frames 04-07) */
function createSemiTruck() {
  const root = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const cabBlack = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.28, metalness: 0.65 });
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.55, metalness: 0.5 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.35,
    clearcoat: 1.0,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.16, metalness: 0.92 });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff8e7 });

  // Flat-nose heavy European tractor cab (front right, +X direction)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.72, 1.48), cabBlack);
  cab.position.set(3.25, 1.24, 0);
  cab.castShadow = true;
  cab.receiveShadow = true;
  root.add(cab);

  // Aerodynamic roof wind deflector
  const deflector = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.34, 1.44), cabBlack);
  deflector.position.set(3.08, 2.2, 0);
  deflector.rotation.z = -0.18;
  deflector.castShadow = true;
  root.add(deflector);

  // Recessed tinted panoramic windshield
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 1.32), glassMat);
  windshield.position.set(3.98, 1.64, 0);
  root.add(windshield);

  // Side cab windows
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 1.5), glassMat);
  sideWin.position.set(3.48, 1.66, 0);
  root.add(sideWin);

  // Chrome radiator grille slats
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 1.08), chrome);
    slat.position.set(4.0, 0.78 + i * 0.12, 0);
    root.add(slat);
  }

  // Headlights + subtle overhead forward beam cones (visible on dark Act III expressway)
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff5d6,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  for (const dz of [-0.52, 0.52]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.2), headlightMat);
    hl.position.set(4.0, 0.62, dz);
    root.add(hl);

    const beam = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.72), beamMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(5.6, 0.04, dz * 0.9);
    root.add(beam);
  }

  // Dual vertical chrome exhaust stacks behind cab
  for (const dz of [-0.62, 0.62]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.75, 10), chrome);
    stack.position.set(2.46, 1.5, dz);
    root.add(stack);
  }

  // Tractor frame + skeletal flatbed container trailer chassis
  const tractorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 1.25), chassisMat);
  tractorFrame.position.set(2.6, 0.52, 0);
  root.add(tractorFrame);

  const trailerBed = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.22, 1.46), chassisMat);
  trailerBed.position.set(-0.35, 0.72, 0);
  trailerBed.castShadow = true;
  trailerBed.receiveShadow = true;
  root.add(trailerBed);

  // Side underrun guards
  const guard = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 1.48), chrome);
  guard.position.set(0.3, 0.44, 0);
  root.add(guard);

  // 10 Spinning Wheels (front steer, tractor drive, tri-axle trailer)
  const axleXs = [3.42, 2.02, -1.1, -1.85, -2.6];
  for (const ax of axleXs) {
    for (const wz of [-0.74, 0.74]) {
      const w = createTruckWheel(0.35, 0.22);
      w.position.set(ax, 0.35, wz);
      root.add(w);
      wheels.push(w);
    }
  }

  // Slot where the loaded white container sits on the trailer
  const containerAnchor = new THREE.Group();
  containerAnchor.position.set(-0.32, 1.56, 0);
  root.add(containerAnchor);

  return { root, wheels, containerAnchor };
}

/** Sculpted 3D Top-Down Multi-Colored Container Carrier Vessel (reference frames 08-10) */
function createContainerVessel(): THREE.Group {
  const vessel = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x162238, roughness: 0.45, metalness: 0.42 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.3 });
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xf4f3ee, roughness: 0.35, metalness: 0.15 });

  // Main hull + tapered bow
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.8, 9.6), hullMat);
  hull.position.y = 0.25;
  vessel.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.6, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1.0, 1.0, 0.38);
  bow.position.set(0, 0.25, 5.9);
  vessel.add(bow);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.12, 9.2), deckMat);
  deck.position.y = 0.68;
  vessel.add(deck);

  // White command bridge superstructure at the stern + dark bridge windows + radar mast
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.05, 1.15), bridgeMat);
  bridge.position.set(0, 1.22, -3.75);
  vessel.add(bridge);

  const bridgeWindows = new THREE.Mesh(
    new THREE.BoxGeometry(2.42, 0.24, 1.19),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.65 })
  );
  bridgeWindows.position.set(0, 1.48, -3.75);
  vessel.add(bridgeWindows);

  const funnel = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.72, 0.52),
    new THREE.MeshStandardMaterial({ color: 0xe0441a, roughness: 0.4, metalness: 0.2 })
  );
  funnel.position.set(0, 1.92, -3.95);
  vessel.add(funnel);

  // 5 bays × 5 columns = 25 multi-colored cargo containers (matching frames 08-10 vividly!)
  const palette = [0x1d4ed8, 0xe0441a, 0xf4f3ee, 0x16a34a, 0xf59e0b, 0x0f172a, 0xdc2626];
  const boxGeom = new THREE.BoxGeometry(0.46, 0.46, 1.48);
  let ci = 0;
  for (let bay = 0; bay < 5; bay++) {
    const bz = -2.1 + bay * 1.68;
    for (let col = 0; col < 5; col++) {
      const bx = -1.04 + col * 0.52;
      const mat = new THREE.MeshStandardMaterial({
        color: palette[ci % palette.length],
        roughness: 0.42,
        metalness: 0.2,
      });
      ci += 1;
      const c = new THREE.Mesh(boxGeom, mat);
      c.position.set(bx, 0.96, bz);
      vessel.add(c);
    }
  }

  return vessel;
}

const ACTS = [
  { id: 0, label: "01 Load", targetP: 0.04, desc: "Reach-stacker lifts verified NCR container" },
  { id: 1, label: "02 Dispatch", targetP: 0.38, desc: "Semi-truck drives across horizon split" },
  { id: 2, label: "03 Corridor", targetP: 0.64, desc: "90° overhead vertical expressway pivot" },
  { id: 3, label: "04 Scale", targetP: 0.92, desc: "Intermodal carrier & 4 module portals" },
];

export function MarketFlowCinemaStage() {
  const stageRef = useRef<HTMLElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  // Direct DOM refs updated at 120fps without React re-renders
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

  // Jump cleanly to any Act via Lenis smooth scroll
  function jumpToAct(targetP: number) {
    const stage = stageRef.current;
    if (!stage) return;
    const top = stage.getBoundingClientRect().top + window.scrollY;
    const maxScroll = Math.max(1, stage.offsetHeight - window.innerHeight);
    scrollToTarget(top + maxScroll * targetP);
  }

  // 1. Scrolltide single-rAF DOM Choreography across all 4 Acts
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

      // ACT I copy (fades smoothly out as reach-stacker hands container to truck)
      const act1Out = smoothstep(range(p, 0.12, 0.24));
      if (act1Ref.current) {
        act1Ref.current.style.opacity = String(1 - act1Out);
        act1Ref.current.style.transform = `translate3d(0, ${-act1Out * 44}px, 0)`;
        act1Ref.current.style.pointerEvents = act1Out > 0.6 ? "none" : "auto";
      }

      // ACT II 50/50 Horizon Split Black Lower Deck (rises smoothly 0.23 -> 0.30, stays during Act II, exits at Act III)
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

      // ACT III Vertical Black Expressway — Left & Right Warm Paper Curtains close in around center lane (0.52 -> 0.76), then lift upward off top edge into Act IV water (0.76 -> 0.83)!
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

      // ACT IV Deep-Water Vessel Climax + 4 Quadrant Portals (0.82 -> 1.00)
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

  // 2. Continuous 4-Act Three.js 3D WebGL Scene (Reach-Stacker -> Semi-Truck -> Top-Down Highway -> Ocean Vessel)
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
    renderer.toneMappingExposure = 1.05;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const paperColor = new THREE.Color(0xf4f3ee);
    const carbonColor = new THREE.Color(0x0b0c0e);
    const waterBgColor = new THREE.Color(0x081a54);
    scene.background = paperColor.clone();

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 140);
    camera.position.set(0, 2.3, 13.5);
    camera.lookAt(0, 1.5, 0);

    // Crisp studio lighting rig
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd6d2c8, 1.1));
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

    // Ground road strip + dashed center lane markings for Act III vertical expressway
    const roadGroup = new THREE.Group();
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.92, metalness: 0.05 });
    const roadPlane = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), roadMat);
    roadPlane.rotation.x = -Math.PI / 2;
    roadPlane.position.y = 0;
    roadPlane.receiveShadow = true;
    roadGroup.add(roadPlane);

    const dashMat = new THREE.MeshBasicMaterial({ color: 0xe6e2d8, transparent: true, opacity: 0.55 });
    const dashGeom = new THREE.PlaneGeometry(0.11, 1.05);
    for (let z = -12; z <= 12; z += 2.2) {
      const dash = new THREE.Mesh(dashGeom, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.015, z);
      roadGroup.add(dash);
    }
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xe0441a, transparent: true, opacity: 0.45 });
    for (const ex of [-2.05, 2.05]) {
      const edgeLine = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 28), edgeMat);
      edgeLine.rotation.x = -Math.PI / 2;
      edgeLine.position.set(ex, 0.014, 0);
      roadGroup.add(edgeLine);
    }
    roadGroup.visible = false;
    scene.add(roadGroup);

    // Paper ground shadow catcher for Act I
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.ShadowMaterial({ opacity: 0.16 })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.005;
    shadowCatcher.receiveShadow = true;
    scene.add(shadowCatcher);

    // ACT I: 3-Container Yard Stack (Bottom Navy + Right Crimson + Top White Liftable!)
    const yardGroup = new THREE.Group();
    scene.add(yardGroup);

    const navyBox = createCorrugatedContainer(0x10234d, 1.8, 1.45, 1.45);
    navyBox.position.set(2.85, 0.725, 0);
    yardGroup.add(navyBox);

    const redBox = createCorrugatedContainer(0xd62828, 1.8, 1.45, 1.45);
    redBox.position.set(4.78, 0.725, 0);
    yardGroup.add(redBox);

    // The Hero White Corrugated Container (starts on stack -> lifted by crane -> placed on truck!)
    const heroContainer = createCorrugatedContainer(0xedeae2, 4.4, 1.45, 1.45, true);
    heroContainer.position.set(2.85, 2.18, 0);
    heroContainer.rotation.y = Math.PI / 2; // starts end-on like frame 01!
    scene.add(heroContainer);

    // Articulated Reach-Stacker Crane
    const crane = createReachStacker();
    crane.root.position.set(-1.35, 0, 0);
    scene.add(crane.root);

    // ACT II & III: Heavy Black 3D Semi-Truck
    const truck = createSemiTruck();
    truck.root.position.set(-12, 0, 0);
    truck.root.visible = false;
    scene.add(truck.root);

    // ACT IV: Rippling GLSL Water Plane + Top-Down 25-Bay Container Vessel
    const waterUniforms = {
      uTime: { value: 0 },
      uVesselZ: { value: 0 },
    };
    const waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: waterUniforms,
    });
    const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(46, 36), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -0.1;
    waterMesh.visible = false;
    scene.add(waterMesh);

    const vessel = createContainerVessel();
    vessel.position.set(0, 0.05, -12);
    vessel.visible = false;
    scene.add(vessel);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // IntersectionObserver pauses WebGL rAF completely once scrolled past 500svh cinema stage!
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
      waterUniforms.uTime.value = t;

      // Portrait pull-back keeps full crane, stacked containers & 10-wheel truck framed on mobile (390x844)
      const isPortrait = camera.aspect < 1;
      const portraitScale = isPortrait
        ? Math.min(1.96, 1.12 / Math.max(camera.aspect, 0.48))
        : 1.0;

      // ---- ACT I (0.00 -> 0.25): Reach-Stacker grabs, lifts & turns white container ----
      if (p < 0.25) {
        scene.background = paperColor;
        yardGroup.visible = true;
        crane.root.visible = true;
        shadowCatcher.visible = true;
        roadGroup.visible = false;
        waterMesh.visible = false;
        vessel.visible = false;

        // Boom pitches down to latch (0.00 -> 0.09), then lifts up high (0.09 -> 0.19)
        const grabK = smoothstep(range(p, 0.0, 0.09));
        const liftK = smoothstep(range(p, 0.09, 0.19));
        const pivotK = smoothstep(range(p, 0.15, 0.25));

        const boomAngle = lerp(0.52, 0.34, grabK) + liftK * 0.28;
        crane.boomPivot.rotation.z = boomAngle;
        crane.spreaderPivot.rotation.z = -boomAngle;
        crane.innerBoomGroup.position.x = lerp(2.85, 3.25, grabK);

        // Smooth handoff endpoints matching Act II start at p = 0.25!
        crane.root.rotation.y = lerp(0, -Math.PI / 2, pivotK);
        crane.root.position.set(lerp(-1.35, -3.4, pivotK), 0, lerp(0, -1.2, pivotK));
        yardGroup.position.x = lerp(0, 7.8, pivotK);

        // Container sits on stack until latch (0.09), then lifts & aligns cleanly above truck trailer
        if (p < 0.09) {
          heroContainer.position.set(2.85, 2.18, 0);
          heroContainer.rotation.set(0, Math.PI / 2, 0);
        } else {
          heroContainer.position.set(
            lerp(2.85, -0.92, pivotK),
            lerp(2.18, 3.45, liftK),
            lerp(0, 1.2, pivotK)
          );
          heroContainer.rotation.set(0, lerp(Math.PI / 2, 0, pivotK), 0);
        }

        // Semi-truck rolls into position (-0.6) matching Act II start seamlessly
        truck.root.visible = p > 0.18;
        const truckEnter = smoothstep(range(p, 0.18, 0.25));
        truck.root.position.set(lerp(10.5, -0.6, truckEnter), 0, 0);
        truck.root.rotation.set(0, 0, 0);

        const camX = lerp(0.35, 0.0, pivotK);
        const camY = lerp(isPortrait ? 3.2 : 2.35, 1.2, pivotK);
        const camZ = lerp(13.8, 11.6, pivotK) * portraitScale;
        camera.position.set(camX, camY, camZ);
        camera.lookAt(camX, lerp(isPortrait ? 3.65 : 2.48, 0.14, pivotK), 0);
      }

      // ---- ACT II (0.25 -> 0.51): 50/50 Horizon Split — Truck carries container left-to-right ----
      else if (p < 0.51) {
        const bgBlend = smoothstep(range(p, 0.47, 0.51));
        bgTmp.copy(paperColor).lerp(carbonColor, bgBlend);
        scene.background = bgTmp;

        yardGroup.visible = false;
        shadowCatcher.visible = bgBlend < 0.7;
        roadGroup.visible = false;
        waterMesh.visible = false;
        vessel.visible = false;
        truck.root.visible = true;

        const dropK = smoothstep(range(p, 0.25, 0.31));
        const driveK = range(p, 0.31, 0.47);
        const centerK = smoothstep(range(p, 0.46, 0.51));

        // Crane retreats off-left cleanly from (-3.4, 0, -1.2)
        crane.root.visible = p < 0.36;
        crane.root.rotation.y = -Math.PI / 2;
        crane.root.position.set(lerp(-3.4, -11.8, smoothstep(range(p, 0.28, 0.36))), 0, -1.2);

        // Truck drives along the horizon seam then eases cleanly to x = 0 for the Act III pivot
        const driveX = lerp(-0.6, 1.5, easeOutCubic(driveK));
        const truckX = lerp(driveX, 0.0, centerK);
        truck.root.position.set(truckX, 0, 0);
        truck.root.rotation.set(0, 0, 0);

        const spinAngle = -driveK * Math.PI * 8;
        for (const w of truck.wheels) {
          w.rotation.z = spinAngle;
        }

        // Container drops cleanly onto trailer bed (0.25 -> 0.31), then rides locked on truck!
        heroContainer.position.set(
          truckX - 0.32,
          lerp(3.45, 1.56, dropK),
          lerp(1.2, 0, dropK)
        );
        heroContainer.rotation.set(0, 0, 0);

        // Tires (y = 0) rest razor-flush atop the 48% matte black horizon seam!
        camera.position.set(0, 1.2, 11.6 * portraitScale);
        camera.lookAt(0, lerp(0.14, 0.0, centerK), 0);
      }

      // ---- ACT III (0.51 -> 0.77): 90° Overhead Camera Pivot — Vertical Black Expressway ----
      else if (p < 0.77) {
        const pivotIn = smoothstep(range(p, 0.51, 0.58));
        const downDrive = range(p, 0.57, 0.76);
        const toWater = smoothstep(range(p, 0.73, 0.77));

        bgTmp.copy(carbonColor).lerp(waterBgColor, toWater);
        scene.background = bgTmp;
        yardGroup.visible = false;
        crane.root.visible = false;
        shadowCatcher.visible = false;
        roadGroup.visible = toWater < 0.85;
        waterMesh.visible = toWater > 0.2;
        vessel.visible = false;
        truck.root.visible = toWater < 0.9;

        // Truck pivots cleanly in place from x = 0 then drives down the vertical expressway
        const theta = lerp(0, -Math.PI / 2, pivotIn);
        truck.root.rotation.set(0, theta, 0);
        const truckZ = lerp(-1.2, 3.6, downDrive);
        truck.root.position.set(0, 0, truckZ);

        // Exact rigid-body lock onto trailer anchor through the full 90° pivot
        heroContainer.rotation.set(0, theta, 0);
        heroContainer.position.set(
          -0.32 * Math.cos(theta),
          1.56,
          truckZ + 0.32 * Math.sin(theta)
        );

        for (const w of truck.wheels) {
          w.rotation.z = -downDrive * Math.PI * 10;
        }

        // Camera smoothly swings up to bird's-eye overhead and eases down to match Act IV entry (14.2)
        const camY = lerp(lerp(1.2, 16.2, pivotIn), 14.2, toWater) * Math.max(1, portraitScale * 0.88);
        const camZ = lerp(11.6 * portraitScale, 0.01, pivotIn);
        camera.position.set(0, camY, camZ);
        camera.lookAt(0, 0, 0);
      }

      // ---- ACT IV (0.77 -> 1.00): Deep-Water Rippling Shader + Top-Down 25-Bay Container Vessel ----
      else {
        const waterK = range(p, 0.77, 1.0);
        scene.background = waterBgColor;
        yardGroup.visible = false;
        crane.root.visible = false;
        shadowCatcher.visible = false;
        roadGroup.visible = false;
        truck.root.visible = false;
        heroContainer.visible = false;

        waterMesh.visible = true;
        vessel.visible = true;

        // Vessel glides cleanly into lower-center so headline breathes cleanly in open cobalt water above!
        const sailZ = lerp(-4.8, 1.55, easeOutCubic(waterK));
        vessel.position.set(0, 0.05, sailZ);
        waterUniforms.uVesselZ.value = sailZ;

        // Smooth pull-out from 14.2 (matching Act III end) to full panoramic scale
        const camH = lerp(14.2, 26.2, smoothstep(range(p, 0.79, 0.96))) * Math.max(1, portraitScale * 0.92);
        camera.position.set(0, camH, 0.01);
        camera.lookAt(0, 0, 0);
      }

      // Ensure heroContainer visibility restores when scrolling back up!
      if (p < 0.77) {
        heroContainer.visible = truck.root.visible || p < 0.25;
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
        if ("geometry" in obj && obj.geometry && obj.geometry instanceof THREE.BufferGeometry) {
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
      aria-label="MarketFlow 4-Act Interactive 3D Logistics Cinema"
    >
      <div className="sticky top-[94px] h-[calc(100svh-94px)] w-full overflow-hidden md:top-[52px] md:h-[calc(100svh-52px)]">
        {/* Continuous 4-Act 3D WebGL Canvas */}
        {webglFallback ? (
          <div className="flex h-full items-center justify-center bg-[#F4F3EE] p-8 font-mono text-xs text-[#4A4945]">
            3D WebGL viewport unavailable; scroll below to use the live interactive solver and map.
          </div>
        ) : (
          <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />
        )}

        {/* ================= ACT I OVERLAY (Warm Paper Opening, p: 0.00 -> 0.24) ================= */}
        <div
          ref={act1Ref}
          className="pointer-events-auto absolute inset-x-0 top-0 z-20 mx-auto max-w-[1400px] px-4 pt-6 sm:px-8 sm:pt-10"
        >
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-[660px] space-y-4">
              <div className="flex items-center gap-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#4A4945]">
                <span className="inline-block h-2 w-2 bg-[#E0441A]" />
                <span>DELHI NCR · TWO-SIDED MARKETPLACE INTELLIGENCE</span>
              </div>

              <h1 className="font-display text-[clamp(36px,5.6vw,74px)] font-bold leading-[0.94] text-[#141413]">
                QUALIFY MESSY DEMAND.
                <br />
                <span className="text-[#E0441A]">DISPATCH AT SCALE.</span>
              </h1>

              <p className="max-w-[52ch] text-[15px] leading-[1.6] text-[#4A4945]">
                Scroll to watch a verified Delhi NCR RFQ load from warehouse stack to highway
                corridor — powered by multilingual Hinglish NLU and 8-second Kuhn-Munkres bipartite
                dispatch.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <InspectorTooltip
                  title="Module 1 · B2B RFQ Matcher"
                  description="Enter any English, Hindi, or Hinglish requirement to test real-time extraction, MOQ filtering, and 7-factor supplier ranking."
                  meta="POST /api/v1/procurement/match"
                  preferredSide="bottom"
                >
                  <MagneticButton href="/procurement" variant="primary">
                    Launch B2B RFQ Matcher
                  </MagneticButton>
                </InspectorTooltip>

                <InspectorTooltip
                  title="Module 2 · 3D NCR Satellite Dispatch"
                  description="Simulate 60 minutes of Delhi NCR delivery traffic on real Esri satellite imagery comparing Greedy Nearest vs. 8s Kuhn-Munkres batching."
                  meta="POST /api/v1/simulator/run"
                  preferredSide="bottom"
                >
                  <MagneticButton href="/dispatch" variant="ghost">
                    Open 3D NCR Dispatch
                  </MagneticButton>
                </InspectorTooltip>
              </div>
            </div>

            <div className="hidden lg:block text-right font-mono text-[11px] text-[#4A4945] space-y-1.5 pt-2">
              <div className="text-[#141413] font-semibold">LIVE VERIFIED BENCHMARKS</div>
              <div>100% Slot Extraction · 25 NCR Cases</div>
              <div className="text-[#166534] font-semibold">-247.9s p95 Surge Wait Saved</div>
              <div>15.7 ms Deterministic NLU p95</div>
            </div>
          </div>
        </div>

        {/* ================= ACT II OVERLAY (50/50 Horizon Split Matte Black Lower Half, p: 0.24 -> 0.50) ================= */}
        <div
          ref={splitBlackRef}
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex h-[48%] flex-col justify-between overflow-hidden bg-[#0B0C0E] px-4 pt-5 pb-12 text-[#F4F3EE] sm:px-10 sm:pt-8 sm:pb-12 md:pr-28"
        >
          <div className="mx-auto grid w-full max-w-[1400px] gap-4 md:grid-cols-12 md:items-start">
            <div className="md:col-span-4">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#E0441A]">
                ACT 02 · CONNECTED DISPATCH ENGINE
              </div>
              <h2 className="mt-1.5 font-display text-[clamp(22px,3.2vw,42px)] font-bold uppercase leading-[0.95] text-white">
                YOUR NCR
                <br />
                LOGISTICS
                <br />
                ENGINE.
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
                    title: "HINGLISH RFQ NLU",
                    sub: "Extracts product, grade, unit conversion & negations in 15.7ms.",
                    href: "/procurement",
                  },
                  {
                    num: "02",
                    title: "MOQ & HUB GATE",
                    sub: "Hard operational eligibility across 6 Delhi NCR hubs before ranking.",
                    href: "/procurement",
                  },
                  {
                    num: "03",
                    title: "8S BATCH SOLVER",
                    sub: "Pure-Python Kuhn-Munkres cuts Connaught Place surge p95 by 247.9s.",
                    href: "/dispatch",
                  },
                  {
                    num: "04",
                    title: "PAIRED-SEED LAB",
                    sub: "Identical arrival seeds prove allocation gains without random luck.",
                    href: "/experiments",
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
            <span className="truncate pr-2">HORIZON DISPATCH · 10-WHEEL FREIGHT CORRIDOR</span>
            <Link
              href="/dispatch"
              className="shrink-0 rounded-full border border-white/25 px-3.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-white transition hover:border-[#E0441A] hover:bg-[#E0441A]"
            >
              Open Live Dispatch →
            </Link>
          </div>
        </div>

        {/* ================= ACT III OVERLAY (Vertical Black Highway Flanked by Two Warm Paper Curtains, p: 0.52 -> 0.77) ================= */}
        <div
          ref={curtainLeftRef}
          style={{ opacity: 0, transform: "translate3d(-102%, 0, 0)" }}
          className="pointer-events-none absolute inset-y-0 left-0 z-20 flex w-[38%] flex-col justify-center overflow-hidden border-r border-[#CFCAC0] bg-[#F4F3EE] px-3 sm:w-[41%] sm:px-10 will-change-transform"
        >
          <div ref={act3LeftCopyRef} className="max-w-[360px] space-y-3 sm:space-y-4">
            <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#E0441A] sm:text-[10.5px]">
              ACT 03 · ZERO DEAD ENQUIRIES
            </div>
            <h2 className="font-display text-[clamp(15px,3.4vw,50px)] font-bold uppercase leading-[0.96] text-[#141413] break-words">
              RELIABILITY
              <br />
              AT EVERY
              <br />
              MILESTONE
            </h2>
            <p className="hidden text-xs leading-relaxed text-[#4A4945] sm:block sm:text-sm">
              Supplier response speed is modeled separately from fulfilment reliability so fast
              brokers never outrank verified Delhi NCR manufacturers.
            </p>
            <div className="font-mono text-[10px] text-[#141413] sm:text-[11px]">
              100% Recall@5 · 25 NCR Cases
            </div>
          </div>
        </div>

        <div
          ref={curtainRightRef}
          style={{ opacity: 0, transform: "translate3d(102%, 0, 0)" }}
          className="pointer-events-none absolute inset-y-0 right-0 z-20 flex w-[38%] flex-col justify-center overflow-hidden border-l border-[#CFCAC0] bg-[#F4F3EE] px-3 text-right sm:w-[41%] sm:px-10 md:pr-36 will-change-transform"
        >
          <div ref={act3RightCopyRef} className="ml-auto max-w-[360px] space-y-3 sm:space-y-4">
            <div className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#166534] sm:text-[10.5px]">
              CORRIDOR EQUITY
            </div>
            <h2 className="font-display text-[clamp(15px,3.4vw,50px)] font-bold uppercase leading-[0.96] text-[#141413] break-words">
              24/7
              <br />
              DISPATCH
              <br />
              TELEMETRY
            </h2>
            <p className="hidden text-xs leading-relaxed text-[#4A4945] sm:block sm:text-sm">
              Every simulation tracks p90 and p95 pickup waits per NCR hub — Rohini, Connaught
              Place, Noida Sec-62, Mayapuri, Udyog Vihar, and Okhla.
            </p>
            <div className="font-mono text-[10px] text-[#141413] sm:text-[11px]">
              OWASP CSP + 429 Shield + RBAC
            </div>
          </div>
        </div>

        {/* ================= ACT IV OVERLAY (Deep-Water Vessel Climax + 4 Clickable Module Portals, p: 0.80 -> 1.00) ================= */}
        <div
          ref={act4Ref}
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between px-4 pt-6 pb-12 text-white sm:px-10 sm:pt-10 sm:pb-14 md:pr-28"
        >
          <div className="mx-auto text-center">
            <div className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-sky-300">
              ACT 04 · END-TO-END MARKETPLACE SCALE
            </div>
            <h2 className="mt-2 font-display text-[clamp(24px,4.8vw,60px)] font-bold uppercase leading-[0.94] text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.55)]">
              MATCHING THAT WORKS
              <br />
              AS HARD AS YOU DO.
            </h2>
          </div>

          <div className="mx-auto grid w-full max-w-[1260px] grid-cols-2 gap-x-6 gap-y-4 sm:gap-x-36 sm:gap-y-6 lg:gap-x-56">
            {[
              {
                align: "text-left",
                title: "ONE WORKBENCH FOR B2B RFQS",
                desc: "Multilingual Hinglish extraction, MOQ checks & 7-weight ranking.",
                href: "/procurement",
                cta: "Open Module 01",
              },
              {
                align: "text-right",
                title: "FULL 3D SATELLITE VISIBILITY",
                desc: "Esri imagery, 3D extruded hub load towers & live fleet playback.",
                href: "/dispatch",
                cta: "Open Module 02",
              },
              {
                align: "text-left",
                title: "PAIRED-SEED SCIENTIFIC RIGOR",
                desc: "Identical arrival streams isolate Kuhn-Munkres batch gains cleanly.",
                href: "/experiments",
                cta: "Open A/B Lab",
              },
              {
                align: "text-right",
                title: "RBAC-HARDENED TELEMETRY",
                desc: "CSP headers, 429 brute-force shields & signed Bearer admin console.",
                href: "/analytics",
                cta: "View Benchmarks",
              },
            ].map((quad) => (
              <div key={quad.title} className={`${quad.align} space-y-1.5`}>
                <h3 className="font-display text-sm font-bold tracking-tight text-white sm:text-base drop-shadow">
                  {quad.title}
                </h3>
                <p className="hidden text-xs leading-relaxed text-sky-100/85 sm:block">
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

        {/* ================= RIGHT-EDGE INTERACTIVE 4-ACT SCRUBBER RAIL ================= */}
        <div className="pointer-events-auto absolute right-3 top-1/2 z-30 hidden w-[96px] -translate-y-1/2 flex-col gap-1 rounded-xl border border-white/15 bg-[#141413]/90 p-1.5 shadow-lg backdrop-blur-md md:flex">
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
              SCROLL TO DRIVE 3D FILM · ACT 0{activeAct + 1} / 04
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
