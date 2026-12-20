"use client";

import { Compass, Eye, Layers, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { InspectorTooltip } from "@/components/InspectorTooltip";

type SimMode = "batched" | "greedy";
type CameraPreset = "maquette" | "cp" | "yamuna" | "top";

type HubModel = {
  id: string;
  name: string;
  specialty: string;
  coords: string;
  x: number;
  z: number;
  congestion: string;
  batchedWait: string;
  greedyWait: string;
};

const NCR_HUBS: HubModel[] = [
  {
    id: "Z1",
    name: "Rohini · Bawana",
    specialty: "Polymer resin & plastics cluster",
    coords: "28.745°N, 77.075°E",
    x: -3.2,
    z: -3.0,
    congestion: "1.18×",
    batchedWait: "412s",
    greedyWait: "528s",
  },
  {
    id: "Z2",
    name: "Connaught Place",
    specialty: "Central radial commercial surge core",
    coords: "28.632°N, 77.217°E",
    x: 0.0,
    z: -0.2,
    congestion: "1.42×",
    batchedWait: "974s",
    greedyWait: "1222s",
  },
  {
    id: "Z3",
    name: "Noida Sec-62",
    specialty: "East NCR packaging & electronics hub",
    coords: "28.625°N, 77.365°E",
    x: 3.4,
    z: -0.25,
    congestion: "1.17×",
    batchedWait: "448s",
    greedyWait: "610s",
  },
  {
    id: "Z4",
    name: "Mayapuri · Naraina",
    specialty: "Heavy metalwork & spare parts estate",
    coords: "28.633°N, 77.133°E",
    x: -2.4,
    z: -0.1,
    congestion: "1.26×",
    batchedWait: "466s",
    greedyWait: "590s",
  },
  {
    id: "Z5",
    name: "Udyog Vihar",
    specialty: "NH-48 express B2B fulfillment corridor",
    coords: "28.500°N, 77.085°E",
    x: -2.9,
    z: 2.9,
    congestion: "1.24×",
    batchedWait: "495s",
    greedyWait: "664s",
  },
  {
    id: "Z6",
    name: "Okhla Estate",
    specialty: "Corrugated packaging & fabrication",
    coords: "28.537°N, 77.272°E",
    x: 1.85,
    z: 2.45,
    congestion: "1.28×",
    batchedWait: "518s",
    greedyWait: "745s",
  },
];

const BATCHED_ROUTES: [number, number][] = [
  [0, 3],
  [3, 1],
  [1, 2],
  [1, 5],
  [3, 4],
  [2, 5],
];

const GREEDY_ROUTES: [number, number][] = [
  [0, 5],
  [2, 4],
  [0, 2],
  [4, 1],
  [5, 0],
  [3, 2],
];

const CAMERA_VIEWS: Record<
  CameraPreset,
  { theta: number; phi: number; radius: number; target: [number, number, number] }
> = {
  maquette: { theta: 0.58, phi: 0.92, radius: 13.6, target: [0, 0.2, 0.2] },
  cp: { theta: 0.22, phi: 0.72, radius: 6.4, target: [0, 0.35, -0.2] },
  yamuna: { theta: 1.12, phi: 0.88, radius: 9.2, target: [1.8, 0.3, 0.4] },
  top: { theta: 0.01, phi: 0.14, radius: 14.2, target: [0, 0, 0] },
};

function buildDeliveryVan(
  bodyMat: THREE.Material,
  cabMat: THREE.Material,
  tireMat: THREE.Material,
  beaconMat: THREE.Material,
  glassMat: THREE.Material
): THREE.Group {
  const van = new THREE.Group();

  // Chassis frame rail
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.045, 0.56), tireMat);
  chassis.position.set(0, 0.06, 0.02);
  van.add(chassis);

  // Cargo box with subtle side chamfer ribs
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.19, 0.42), bodyMat);
  cargo.position.set(0, 0.155, -0.05);
  cargo.castShadow = true;
  cargo.receiveShadow = true;
  van.add(cargo);

  // Safety-orange freight stripe along lower cargo box
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.246, 0.032, 0.38), beaconMat);
  stripe.position.set(0, 0.105, -0.05);
  van.add(stripe);

  // Sloped front cab + dark recessed windshield
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.155, 0.17), cabMat);
  cab.position.set(0, 0.135, 0.225);
  cab.castShadow = true;
  van.add(cab);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.068, 0.02), glassMat);
  windshield.position.set(0, 0.165, 0.308);
  windshield.rotation.x = -0.18;
  van.add(windshield);

  // Safety-orange roof beacon bar
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.032, 0.055), beaconMat);
  beacon.position.set(0, 0.26, 0.1);
  van.add(beacon);

  // 4 rubber tires with metallic hubs
  const wheelGeom = new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12);
  wheelGeom.rotateZ(Math.PI / 2);
  const wheelCoords: [number, number][] = [
    [-0.12, -0.14],
    [0.12, -0.14],
    [-0.12, 0.19],
    [0.12, 0.19],
  ];
  for (const [wx, wz] of wheelCoords) {
    const w = new THREE.Mesh(wheelGeom, tireMat);
    w.position.set(wx, 0.055, wz);
    w.castShadow = true;
    van.add(w);
  }

  return van;
}

export function NcrDiorama3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [simMode, setSimMode] = useState<SimMode>("batched");
  const [exploded, setExploded] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("maquette");
  const [hoveredHub, setHoveredHub] = useState<{
    hub: HubModel;
    x: number;
    y: number;
    containerW: number;
    containerH: number;
  } | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const simModeRef = useRef<SimMode>("batched");
  const explodedRef = useRef(false);
  const camTargetStateRef = useRef({
    theta: CAMERA_VIEWS.maquette.theta,
    phi: CAMERA_VIEWS.maquette.phi,
    radius: CAMERA_VIEWS.maquette.radius,
    tx: 0,
    ty: 0.2,
    tz: 0.2,
  });

  useEffect(() => {
    simModeRef.current = simMode;
  }, [simMode]);

  useEffect(() => {
    explodedRef.current = exploded;
  }, [exploded]);

  function applyPreset(preset: CameraPreset) {
    setCameraPreset(preset);
    const v = CAMERA_VIEWS[preset];
    camTargetStateRef.current = {
      theta: v.theta,
      phi: v.phi,
      radius: v.radius,
      tx: v.target[0],
      ty: v.target[1],
      tz: v.target[2],
    };
  }

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0xebe8e1, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xebe8e1);
    scene.fog = new THREE.Fog(0xebe8e1, 20, 42);

    // Visualize Engine A telephoto architectural CAD FOV (28 deg)
    const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 80);

    // KeyShot-style Daylight Architectural Studio Lighting
    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xc7c1b5, 1.05);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6e8, 1.85);
    sun.position.set(11, 18, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 42;
    sun.shadow.camera.left = -8.5;
    sun.shadow.camera.right = 8.5;
    sun.shadow.camera.top = 8.5;
    sun.shadow.camera.bottom = -8.5;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0xdce6f2, 0.45);
    fill.position.set(-10, 8, -9);
    scene.add(fill);

    // Locked Monochrome Architectural CAD Materials (Visualize Engine A)
    const clayLight = new THREE.MeshStandardMaterial({
      color: 0xf4f1ea,
      roughness: 0.82,
      metalness: 0.04,
    });
    const clayMid = new THREE.MeshStandardMaterial({
      color: 0xdad5ca,
      roughness: 0.86,
      metalness: 0.05,
    });
    const clayDark = new THREE.MeshStandardMaterial({
      color: 0x5c5952,
      roughness: 0.68,
      metalness: 0.14,
    });
    const graphite = new THREE.MeshStandardMaterial({
      color: 0x1d1d1b,
      roughness: 0.55,
      metalness: 0.28,
    });
    const brushedSteel = new THREE.MeshStandardMaterial({
      color: 0xb7b2a8,
      roughness: 0.36,
      metalness: 0.58,
    });
    const safetyOrange = new THREE.MeshStandardMaterial({
      color: 0xe0441a,
      roughness: 0.42,
      metalness: 0.12,
    });
    const forestSignal = new THREE.MeshStandardMaterial({
      color: 0x166534,
      roughness: 0.45,
      metalness: 0.1,
    });
    const yamunaGlass = new THREE.MeshPhysicalMaterial({
      color: 0x7c8d94,
      roughness: 0.22,
      metalness: 0.1,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
    });
    const solarPanelMat = new THREE.MeshStandardMaterial({
      color: 0x1b2b44,
      roughness: 0.26,
      metalness: 0.65,
    });
    const cabGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x121826,
      roughness: 0.12,
      metalness: 0.35,
      clearcoat: 0.9,
    });

    const maquette = new THREE.Group();
    scene.add(maquette);

    // 1. Sculpted Architectural Concrete Plinth & Graphite Base Tray
    const tray = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.24, 9.6), graphite);
    tray.position.y = -0.34;
    tray.receiveShadow = true;
    maquette.add(tray);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.28, 9.2), clayMid);
    plinth.position.y = -0.14;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    maquette.add(plinth);

    // Subtle engraved architectural grid lines on top of concrete slab
    const gridLines = new THREE.GridHelper(9.0, 18, 0xbab4a8, 0xcac5ba);
    gridLines.position.y = 0.005;
    gridLines.scale.set(1.18, 1, 0.98);
    maquette.add(gridLines);

    // 2. Sculpted Recessed Yamuna River Basin (matte slate glass ribbon)
    const yamunaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.55, 0.012, -4.4),
      new THREE.Vector3(1.85, 0.012, -1.5),
      new THREE.Vector3(2.15, 0.012, 1.3),
      new THREE.Vector3(2.65, 0.012, 4.4),
    ]);
    const yamunaGeom = new THREE.TubeGeometry(yamunaCurve, 48, 0.24, 8, false);
    yamunaGeom.scale(1, 0.12, 1);
    const yamunaMesh = new THREE.Mesh(yamunaGeom, yamunaGlass);
    yamunaMesh.receiveShadow = true;
    maquette.add(yamunaMesh);

    // 3. Sculpted Architectural Compounds for all 6 Real Delhi NCR Hubs
    const hubHitTargets: THREE.Object3D[] = [];
    const hubBeacons: { ring: THREE.Mesh; core: THREE.Mesh; hub: HubModel }[] = [];

    NCR_HUBS.forEach((hub, idx) => {
      const compound = new THREE.Group();
      compound.position.set(hub.x, 0.0, hub.z);

      // Raised pad
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.02, 0.06, 32), clayLight);
      pad.position.y = 0.03;
      pad.receiveShadow = true;
      pad.castShadow = true;
      pad.userData = { hub };
      compound.add(pad);
      hubHitTargets.push(pad);

      if (hub.id === "Z2") {
        // Connaught Place iconic Georgian radial colonnade ring + perimeter columns + central park mound
        const outerRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.62, 0.14, 14, 42),
          clayLight
        );
        outerRing.rotation.x = Math.PI / 2;
        outerRing.position.y = 0.2;
        outerRing.castShadow = true;
        outerRing.receiveShadow = true;
        outerRing.userData = { hub };
        compound.add(outerRing);
        hubHitTargets.push(outerRing);

        // 16 sculptural colonnade pillars beneath Connaught Circus ring
        const colGeom = new THREE.CylinderGeometry(0.025, 0.028, 0.16, 8);
        for (let c = 0; c < 16; c++) {
          const ang = (c / 16) * Math.PI * 2;
          const col = new THREE.Mesh(colGeom, clayMid);
          col.position.set(Math.cos(ang) * 0.62, 0.1, Math.sin(ang) * 0.62);
          col.castShadow = true;
          compound.add(col);
        }

        const innerPark = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.1, 24), forestSignal);
        innerPark.position.y = 0.08;
        innerPark.receiveShadow = true;
        compound.add(innerPark);
      } else {
        // Industrial warehouses with pitched sawtooth/ribbed roofs + photovoltaic panels + silos + intermodal stacks
        const h1 = 0.34 + (idx % 2) * 0.12;
        const bldg1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, h1, 0.46), clayLight);
        bldg1.position.set(-0.22, 0.06 + h1 / 2, -0.15);
        bldg1.castShadow = true;
        bldg1.receiveShadow = true;
        bldg1.userData = { hub };
        compound.add(bldg1);
        hubHitTargets.push(bldg1);

        // Corrugated roof skylight ribs + tilted rooftop solar arrays on main warehouse
        for (let r = -2; r <= 2; r++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.42), brushedSteel);
          rib.position.set(-0.22 + r * 0.14, 0.06 + h1 + 0.018, -0.15);
          compound.add(rib);
        }
        for (let s = -1; s <= 1; s++) {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.015, 0.14), solarPanelMat);
          panel.position.set(-0.22 + s * 0.22, 0.06 + h1 + 0.03, -0.05);
          panel.rotation.x = 0.16;
          compound.add(panel);
        }

        const bldg2 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.56), brushedSteel);
        bldg2.position.set(0.34, 0.19, 0.16);
        bldg2.castShadow = true;
        bldg2.receiveShadow = true;
        bldg2.userData = { hub };
        compound.add(bldg2);
        hubHitTargets.push(bldg2);

        // Twin industrial silos with cap dome + catwalk bar
        const silo = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.48, 18), clayDark);
        silo.position.set(0.36, 0.28, -0.34);
        silo.castShadow = true;
        compound.add(silo);

        const siloCap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.06, 18), brushedSteel);
        siloCap.position.set(0.36, 0.55, -0.34);
        compound.add(siloCap);

        // Ordered stacked intermodal containers (1 safety orange pop + double-stacked carbon)
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.11), safetyOrange);
        c1.position.set(-0.26, 0.115, 0.34);
        c1.castShadow = true;
        compound.add(c1);

        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.11), graphite);
        c2.position.set(-0.26, 0.115, 0.49);
        c2.castShadow = true;
        compound.add(c2);

        const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.11, 0.11), clayLight);
        c3.position.set(-0.26, 0.225, 0.49);
        c3.castShadow = true;
        compound.add(c3);
      }

      // Dynamic telemetry load ring & beacon pin
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.98, 0.025, 8, 40),
        hub.id === "Z2" ? safetyOrange : clayDark
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.07;
      compound.add(ring);

      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.6, 12),
        hub.id === "Z2" ? safetyOrange : graphite
      );
      core.position.y = 0.36;
      core.castShadow = true;
      core.userData = { hub };
      compound.add(core);
      hubHitTargets.push(core);

      hubBeacons.push({ ring, core, hub });
      maquette.add(compound);
    });

    // 4. Elevated Highway Viaduct Layer (physically lifts vertically in Exploded Cutaway mode!)
    const viaductLayer = new THREE.Group();
    maquette.add(viaductLayer);

    // Concrete arterial bridge piers & road decks connecting main corridors
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: 0xe6e2d9,
      roughness: 0.78,
      metalness: 0.06,
    });
    const pierGeom = new THREE.CylinderGeometry(0.05, 0.065, 0.42, 10);

    for (const [ai, bi] of BATCHED_ROUTES) {
      const a = NCR_HUBS[ai];
      const b = NCR_HUBS[bi];
      const mid = new THREE.Vector3((a.x + b.x) / 2, 0.42, (a.z + b.z) / 2);
      const bridgeCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(a.x, 0.14, a.z),
        mid,
        new THREE.Vector3(b.x, 0.14, b.z)
      );
      const deckGeom = new THREE.TubeGeometry(bridgeCurve, 28, 0.09, 6, false);
      deckGeom.scale(1, 0.25, 1);
      const deck = new THREE.Mesh(deckGeom, bridgeMat);
      deck.castShadow = true;
      deck.receiveShadow = true;
      viaductLayer.add(deck);

      // 3 architectural piers under each curved bridge
      for (const u of [0.28, 0.5, 0.72]) {
        const pt = bridgeCurve.getPoint(u);
        const pier = new THREE.Mesh(pierGeom, clayDark);
        pier.position.set(pt.x, pt.y / 2, pt.z);
        pier.scale.y = pt.y / 0.42;
        pier.castShadow = true;
        viaductLayer.add(pier);
      }
    }

    // 5. Dynamic Solver Corridor Arcs + Physical 3D Sculpted Delivery Vans
    type VanAgent = {
      mesh: THREE.Group;
      curve: THREE.QuadraticBezierCurve3;
      speed: number;
      offset: number;
    };

    function createFleetSet(pairs: [number, number][], mat: THREE.Material, arcLift: number) {
      const group = new THREE.Group();
      const vans: VanAgent[] = [];

      pairs.forEach(([ai, bi], idx) => {
        const a = NCR_HUBS[ai];
        const b = NCR_HUBS[bi];
        const start = new THREE.Vector3(a.x, 0.18, a.z);
        const end = new THREE.Vector3(b.x, 0.18, b.z);
        const dist = start.distanceTo(end);
        const mid = new THREE.Vector3(
          (a.x + b.x) / 2,
          0.35 + dist * arcLift,
          (a.z + b.z) / 2
        );
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const rail = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.024, 6, false), mat);
        rail.castShadow = true;
        group.add(rail);

        for (let k = 0; k < 2; k++) {
          const van = buildDeliveryVan(clayLight, brushedSteel, graphite, safetyOrange, cabGlassMat);
          group.add(van);
          vans.push({
            mesh: van,
            curve,
            speed: 0.14 + (idx % 3) * 0.035,
            offset: k * 0.5 + idx * 0.13,
          });
        }
      });
      return { group, vans };
    }

    const batchedFleet = createFleetSet(BATCHED_ROUTES, graphite, 0.09);
    const greedyFleet = createFleetSet(GREEDY_ROUTES, safetyOrange, 0.22);
    greedyFleet.group.visible = false;
    viaductLayer.add(batchedFleet.group);
    viaductLayer.add(greedyFleet.group);

    // 6. Interactive 360° Drag Orbit + Raycasted 3D Hub Hover Inspection
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (isDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        camTargetStateRef.current.theta -= dx * 0.0065;
        camTargetStateRef.current.phi = Math.max(
          0.16,
          Math.min(1.28, camTargetStateRef.current.phi - dy * 0.0055)
        );
        setHoveredHub(null);
        return;
      }

      // Raycast hover over 3D hubs for precision architectural callout
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hubHitTargets, false);
      if (hits.length > 0 && hits[0].object.userData?.hub) {
        renderer.domElement.style.cursor = "pointer";
        setHoveredHub({
          hub: hits[0].object.userData.hub as HubModel,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          containerW: rect.width,
          containerH: rect.height,
        });
      } else {
        renderer.domElement.style.cursor = "grab";
        setHoveredHub(null);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      isDragging = false;
      setHoveredHub(null);
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
    };

    const onPointerLeave = () => {
      isDragging = false;
      setHoveredHub(null);
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointercancel", onPointerCancel);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 540;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // Smooth camera & cutaway animation loop with IntersectionObserver offscreen pause
    const curCam = { ...camTargetStateRef.current };
    let curExplode = 0;
    let raf = 0;
    let visible = true;
    const startMs = performance.now();
    const posTmp = new THREE.Vector3();
    const lookTmp = new THREE.Vector3();

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !raf) {
        raf = requestAnimationFrame(tick);
      }
    });
    io.observe(container);

    const tick = () => {
      raf = 0;
      if (!visible) return;
      raf = requestAnimationFrame(tick);

      const t = reduced ? 0 : (performance.now() - startMs) * 0.001;
      const target = camTargetStateRef.current;

      // Very gentle architectural turntable drift when not dragging
      if (!isDragging && !reduced) {
        target.theta += 0.0009;
      }

      curCam.theta += (target.theta - curCam.theta) * 0.08;
      curCam.phi += (target.phi - curCam.phi) * 0.08;
      curCam.radius += (target.radius - curCam.radius) * 0.08;
      curCam.tx += (target.tx - curCam.tx) * 0.08;
      curCam.ty += (target.ty - curCam.ty) * 0.08;
      curCam.tz += (target.tz - curCam.tz) * 0.08;

      camera.position.set(
        curCam.tx + curCam.radius * Math.sin(curCam.phi) * Math.sin(curCam.theta),
        curCam.ty + curCam.radius * Math.cos(curCam.phi),
        curCam.tz + curCam.radius * Math.sin(curCam.phi) * Math.cos(curCam.theta)
      );
      camera.lookAt(curCam.tx, curCam.ty, curCam.tz);

      // Exploded CAD cutaway smooth vertical lift
      const targetExplode = explodedRef.current ? 1.45 : 0;
      curExplode += (targetExplode - curExplode) * 0.09;
      viaductLayer.position.y = curExplode;

      // Switch active solver fleet + dynamically scale Connaught Place surge beacon
      const isBatched = simModeRef.current === "batched";
      batchedFleet.group.visible = isBatched;
      greedyFleet.group.visible = !isBatched;

      for (let i = 0; i < hubBeacons.length; i++) {
        const b = hubBeacons[i];
        const targetHeight = b.hub.id === "Z2" ? (isBatched ? 1.05 : 2.35) : isBatched ? 0.72 : 1.18;
        b.core.scale.y += (targetHeight - b.core.scale.y) * 0.08;
        const pulse = b.hub.id === "Z2" && !isBatched ? 1 + Math.sin(t * 4.2) * 0.08 : 1;
        b.ring.scale.set(pulse, pulse, 1);
      }

      // Advance sculpted 3D cargo vans tangentially along corridor curves
      const activeVans = isBatched ? batchedFleet.vans : greedyFleet.vans;
      for (const v of activeVans) {
        const u = (t * v.speed + v.offset) % 1;
        const uNext = (u + 0.01) % 1;
        v.curve.getPoint(u, posTmp);
        v.curve.getPoint(uNext, lookTmp);
        v.mesh.position.copy(posTmp);
        v.mesh.lookAt(lookTmp);
      }

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerCancel);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      sun.shadow?.dispose();
      sun.dispose();
      const disposedGeoms = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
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
            if (m && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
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
    <div className="relative overflow-hidden border border-[#CFCAC0] bg-[#EBE8E1]">
      {/* Architectural Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CFCAC0] bg-[#F5F3EE] px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-[#141413]">
            3D Architectural Maquette · Drag to orbit · Hover any hub
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Solver Toggle */}
          <div className="inline-flex rounded-full border border-[#A9A396] bg-[#EBE8E1] p-0.5 font-mono text-[11px]">
            <InspectorTooltip
              title="Kuhn-Munkres 8s Batch Solver"
              description="Collects incoming orders for 8 seconds and solves minimum-cost bipartite matching globally across Delhi NCR hubs, keeping delivery vans on short neighbor corridors."
              meta="p95 wait: 974s · -247.9s vs Greedy"
            >
              <button
                type="button"
                onClick={() => setSimMode("batched")}
                className={`rounded-full px-3 py-1 font-semibold transition ${
                  simMode === "batched"
                    ? "bg-[#141413] text-[#F5F3EE]"
                    : "text-[#4A4945] hover:text-[#141413]"
                }`}
              >
                Kuhn-Munkres 8s
              </button>
            </InspectorTooltip>
            <InspectorTooltip
              title="Greedy Nearest-Van Baseline"
              description="Assigns each arriving request immediately to the closest free van. Watch vans get forced across the Yamuna bridge while the Connaught Place load beacon spikes."
              meta="p95 wait: 1222s · High surge stranding"
            >
              <button
                type="button"
                onClick={() => setSimMode("greedy")}
                className={`rounded-full px-3 py-1 font-semibold transition ${
                  simMode === "greedy"
                    ? "bg-[#E0441A] text-white"
                    : "text-[#4A4945] hover:text-[#141413]"
                }`}
              >
                Greedy Nearest
              </button>
            </InspectorTooltip>
          </div>

          {/* Exploded CAD Cutaway Toggle */}
          <InspectorTooltip
            title="Exploded CAD Viaduct Cutaway"
            description="Lifts the elevated highway viaduct and live routing spline layer vertically in 3D so you can inspect the ground industrial hubs and recessed Yamuna channel underneath."
            meta="PBR CAD Layer Separation"
          >
            <button
              type="button"
              onClick={() => setExploded((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold transition ${
                exploded
                  ? "border-[#E0441A] bg-[#E0441A] text-white"
                  : "border-[#A9A396] bg-[#F5F3EE] text-[#141413] hover:border-[#141413]"
              }`}
            >
              <Layers className="size-3.5" />
              {exploded ? "Collapse Deck" : "Exploded Cutaway"}
            </button>
          </InspectorTooltip>

          {/* Camera Preset Strip */}
          <div className="hidden items-center gap-1 md:flex">
            {(
              [
                ["maquette", "Overview", "Reset to full 3/4 daylight architectural view of Delhi NCR."],
                ["cp", "Connaught Ring", "Zoom directly into the Connaught Place radial surge core."],
                ["yamuna", "Yamuna Bridge", "Inspect cross-river freight flows toward Noida Sec-62 & Okhla."],
                ["top", "Plan View", "Switch to orthographic-style top-down engineering blueprint angle."],
              ] as const
            ).map(([id, label, desc]) => (
              <InspectorTooltip key={id} title={`Camera: ${label}`} description={desc} meta="3D Telephoto Orbit">
                <button
                  type="button"
                  onClick={() => applyPreset(id)}
                  className={`rounded-full border px-2.5 py-1 font-mono text-[10.5px] transition ${
                    cameraPreset === id
                      ? "border-[#141413] bg-[#141413] text-[#F5F3EE]"
                      : "border-[#CFCAC0] bg-[#EBE8E1] text-[#4A4945] hover:border-[#141413] hover:text-[#141413]"
                  }`}
                >
                  {label}
                </button>
              </InspectorTooltip>
            ))}
          </div>
        </div>
      </div>

      {/* 3D Daylight PBR Studio Canvas */}
      <div className="relative h-[440px] w-full sm:h-[540px]">
        {webglFailed ? (
          <div className="flex h-full items-center justify-center p-8 text-center font-mono text-xs text-[#4A4945]">
            WebGL hardware acceleration is unavailable in this browser context. Use the interactive
            2D Solver Blueprint or 3D Satellite Map below.
          </div>
        ) : (
          <div
            ref={mountRef}
            className="h-full w-full touch-none cursor-grab active:cursor-grabbing"
            aria-label="Interactive 3D daylight architectural scale model of Delhi NCR freight hubs and moving cargo vans"
          />
        )}

        {/* Raycasted 3D Hub Hover Inspection Callout */}
        {hoveredHub ? (
          <div
            style={{
              left: Math.min(Math.max(hoveredHub.x + 16, 12), Math.max(12, hoveredHub.containerW - 268)),
              top: Math.min(Math.max(hoveredHub.y - 12, 12), Math.max(12, hoveredHub.containerH - 160)),
            }}
            className="pointer-events-none absolute z-20 w-64 rounded-[4px] border border-[#2B2B28] bg-[#141413]/95 p-3 text-left text-[#EBE8E1] shadow-lg backdrop-blur-md"
          >
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#E0441A]">
              <span>{hoveredHub.hub.id}</span>
              <span>{hoveredHub.hub.coords}</span>
            </div>
            <div className="mt-1 font-display text-sm font-bold text-[#F5F3EE]">
              {hoveredHub.hub.name}
            </div>
            <p className="mt-0.5 text-[11px] text-[#CFCAC0]">{hoveredHub.hub.specialty}</p>
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-white/10 pt-2 font-mono text-[10.5px]">
              <div>
                <div className="text-[#94A3B8]">Batched p95</div>
                <div className="font-semibold text-emerald-400">{hoveredHub.hub.batchedWait}</div>
              </div>
              <div>
                <div className="text-[#94A3B8]">Greedy p95</div>
                <div className="font-semibold text-[#E0441A]">{hoveredHub.hub.greedyWait}</div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Subtle Bottom-Left Physical Model Legend */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-[4px] border border-[#CFCAC0] bg-[#F5F3EE]/92 px-3 py-1.5 font-mono text-[10.5px] text-[#4A4945] backdrop-blur-sm">
          <span className="inline-flex items-center gap-1.5">
            <Compass className="size-3 text-[#141413]" />
            Drag to orbit 360°
          </span>
          <span className="text-[#CFCAC0]">|</span>
          <span className="inline-flex items-center gap-1.5">
            <Eye className="size-3 text-[#E0441A]" />
            Hover hubs for live p95 specs
          </span>
        </div>

        {/* Reset camera quick button */}
        <div className="absolute bottom-3 right-3">
          <InspectorTooltip
            title="Reset 3D Camera"
            description="Smoothly returns the architectural maquette to the default 3/4 daylight overview and collapses any cutaway lift."
            meta="Default View"
          >
            <button
              type="button"
              onClick={() => {
                setExploded(false);
                applyPreset("maquette");
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#A9A396] bg-[#F5F3EE]/92 px-3 py-1.5 font-mono text-[11px] font-medium text-[#141413] backdrop-blur-sm transition hover:border-[#141413] hover:bg-[#141413] hover:text-[#F5F3EE]"
            >
              <RotateCcw className="size-3" />
              Reset View
            </button>
          </InspectorTooltip>
        </div>
      </div>
    </div>
  );
}
