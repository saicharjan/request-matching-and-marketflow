"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import type maplibregl from "maplibre-gl";
import { InspectorTooltip } from "@/components/InspectorTooltip";
import type { ZoneInfo, ZoneMetric } from "@/lib/types";

type PartnerPin = {
  id: string;
  zone_id: string;
  lat: number;
  lon: number;
  start_lat?: number;
  start_lon?: number;
  vehicle_type: string;
  status: string;
  busy_time_s?: number;
  incentive_earned?: number;
};

type SegmentPin = {
  partner_id: string;
  kind: "pickup" | "trip" | "reposition";
  request_id: string | null;
  t0: number;
  t1: number;
  from: [number, number];
  to: [number, number];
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

type BasemapMode = "satellite" | "dark" | "street";

const NCR_CENTER: [number, number] = [77.2167, 28.618];
const NCR_DEFAULT_ZOOM = 10.15;

function createGeoCircle(
  lon: number,
  lat: number,
  radiusKm: number,
  steps = 48
): [number, number][] {
  const coords: [number, number][] = [];
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    coords.push([lon + dLon * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return coords;
}

function buildBasemapStyle(mode: BasemapMode): maplibregl.StyleSpecification {
  if (mode === "satellite") {
    return {
      version: 8,
      sources: {
        esriSatellite: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
          maxzoom: 18,
          attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
        },
        esriRoads: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
          maxzoom: 18,
        },
        esriLabels: {
          type: "raster",
          tiles: [
            "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
          ],
          tileSize: 256,
          maxzoom: 18,
        },
      },
      layers: [
        {
          id: "satellite-base",
          type: "raster",
          source: "esriSatellite",
          paint: {
            "raster-saturation": -0.08,
            "raster-contrast": 0.08,
            "raster-brightness-max": 0.92,
          },
        },
        {
          id: "satellite-roads",
          type: "raster",
          source: "esriRoads",
          paint: { "raster-opacity": 0.58 },
        },
        {
          id: "satellite-labels",
          type: "raster",
          source: "esriLabels",
          paint: { "raster-opacity": 0.85 },
        },
      ],
    };
  }

  if (mode === "dark") {
    return {
      version: 8,
      sources: {
        cartoDark: {
          type: "raster",
          tiles: [
            "https://a.basemaps.cartocdn.com/dark_all/{z}/{y}/{x}@2x.png",
            "https://b.basemaps.cartocdn.com/dark_all/{z}/{y}/{x}@2x.png",
          ],
          tileSize: 256,
          maxzoom: 19,
          attribution: "© OpenStreetMap contributors © CARTO",
        },
      },
      layers: [{ id: "carto-dark-base", type: "raster", source: "cartoDark" }],
    };
  }

  return {
    version: 8,
    sources: {
      cartoStreet: {
        type: "raster",
        tiles: [
          "https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{y}/{x}@2x.png",
          "https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{y}/{x}@2x.png",
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: "© OpenStreetMap contributors © CARTO",
      },
    },
    layers: [{ id: "carto-street-base", type: "raster", source: "cartoStreet" }],
  };
}

export function CityZoneMap({
  zones,
  zoneMetrics = [],
  partners = [],
  segments = [],
  requests = [],
  algorithm = "batched",
  spikeZone = null,
  currentTimeS = null,
  heightClass = "h-[520px] sm:h-[580px]",
}: {
  zones: ZoneInfo[];
  zoneMetrics?: ZoneMetric[];
  partners?: PartnerPin[];
  segments?: SegmentPin[];
  requests?: RequestPin[];
  algorithm?: "nearest" | "batched";
  spikeZone?: string | null;
  currentTimeS?: number | null;
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [basemap, setBasemap] = useState<BasemapMode>("satellite");
  const [is3D, setIs3D] = useState(true);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [showRoutes, setShowRoutes] = useState(true);
  const [showHubs, setShowHubs] = useState(true);
  const [showFleet, setShowFleet] = useState(true);

  const metricById = useMemo(
    () => new Map(zoneMetrics.map((m) => [m.zone_id, m])),
    [zoneMetrics]
  );

  // Build GeoJSON overlays dynamically from simulation state & currentTimeS
  const geoData = useMemo(() => {
    const zoneById = new Map(zones.map((z) => [z.id, z]));
    const pickupColor = algorithm === "batched" ? "#EBE8E1" : "#E0441A";

    // 1. Hub catchment polygons + 3D extruded load towers + hub center points
    const hubPolyFeatures: GeoJSON.Feature[] = [];
    const hubTowerFeatures: GeoJSON.Feature[] = [];
    const hubCenterFeatures: GeoJSON.Feature[] = [];
    for (const z of zones) {
      const m = metricById.get(z.id);
      const isSpike = spikeZone === z.id;
      const isStressed = m ? m.p95_pickup_wait_s > 600 || m.completion_rate < 0.65 : false;
      const fillColor = isSpike ? "#E0441A" : isStressed ? "#D97706" : "#16A34A";
      const radiusKm = z.radius_km ?? 3.2;
      const towerHeight = m
        ? Math.min(2800, Math.max(550, Math.round(m.p95_pickup_wait_s * 2.4 + (isSpike ? 600 : 0))))
        : isSpike
        ? 1950
        : 850;

      hubPolyFeatures.push({
        type: "Feature",
        properties: {
          id: z.id,
          name: z.name,
          fillColor,
          isSelected: selectedZoneId === z.id ? 1 : 0,
        },
        geometry: {
          type: "Polygon",
          coordinates: [createGeoCircle(z.lon, z.lat, radiusKm)],
        },
      });

      hubTowerFeatures.push({
        type: "Feature",
        properties: {
          id: z.id,
          name: z.name,
          fillColor,
          height: towerHeight,
        },
        geometry: {
          type: "Polygon",
          coordinates: [createGeoCircle(z.lon, z.lat, 0.58, 24)],
        },
      });

      hubCenterFeatures.push({
        type: "Feature",
        properties: {
          id: z.id,
          name: z.name,
          caption: m ? `${z.id} · ${z.name} (${Math.round(m.p95_pickup_wait_s)}s p95)` : `${z.id} · ${z.name}`,
          fillColor,
          isSpike: isSpike ? 1 : 0,
        },
        geometry: {
          type: "Point",
          coordinates: [z.lon, z.lat],
        },
      });
    }

    // 2. Corridor links between neighboring hubs
    const corridorFeatures: GeoJSON.Feature[] = [];
    const seenEdge = new Set<string>();
    for (const z of zones) {
      for (const nId of z.neighbors) {
        const key = [z.id, nId].sort().join("-");
        const target = zoneById.get(nId);
        if (!seenEdge.has(key) && target) {
          seenEdge.add(key);
          corridorFeatures.push({
            type: "Feature",
            properties: { key },
            geometry: {
              type: "LineString",
              coordinates: [
                [z.lon, z.lat],
                [target.lon, target.lat],
              ],
            },
          });
        }
      }
    }

    // 3. Active routes & live interpolated fleet positions
    const routeFeatures: GeoJSON.Feature[] = [];
    const fleetFeatures: GeoJSON.Feature[] = [];
    const waitingFeatures: GeoJSON.Feature[] = [];

    const segsByPartner = new Map<string, SegmentPin[]>();
    for (const s of segments) {
      const list = segsByPartner.get(s.partner_id);
      if (list) list.push(s);
      else segsByPartner.set(s.partner_id, [s]);
    }

    if (currentTimeS !== null && segments.length > 0) {
      // Exact replay interpolation at currentTimeS
      for (const p of partners) {
        const pSegs = segsByPartner.get(p.id) ?? [];
        let lat = p.start_lat ?? p.lat;
        let lon = p.start_lon ?? p.lon;
        let state: "idle" | "pickup" | "trip" | "reposition" = "idle";

        for (const s of pSegs) {
          if (currentTimeS >= s.t0 && currentTimeS <= s.t1) {
            const frac = s.t1 > s.t0 ? (currentTimeS - s.t0) / (s.t1 - s.t0) : 1;
            lat = s.from[0] + (s.to[0] - s.from[0]) * frac;
            lon = s.from[1] + (s.to[1] - s.from[1]) * frac;
            state = s.kind;
            routeFeatures.push({
              type: "Feature",
              properties: {
                kind: s.kind,
                color:
                  s.kind === "pickup"
                    ? pickupColor
                    : s.kind === "trip"
                    ? "#34D399"
                    : "#FBBF24",
              },
              geometry: {
                type: "LineString",
                coordinates: [
                  [s.from[1], s.from[0]],
                  [s.to[1], s.to[0]],
                ],
              },
            });
            break;
          } else if (currentTimeS > s.t1) {
            lat = s.to[0];
            lon = s.to[1];
          }
        }

        fleetFeatures.push({
          type: "Feature",
          properties: {
            id: p.id,
            state,
            color:
              state === "pickup"
                ? pickupColor
                : state === "trip"
                ? "#34D399"
                : state === "reposition"
                ? "#FBBF24"
                : "#E2E8F0",
            radius: state === "idle" ? 4.2 : 6,
          },
          geometry: { type: "Point", coordinates: [lon, lat] },
        });
      }

      // Waiting orders at currentTimeS
      for (const r of requests) {
        const arrived = r.arrival_time_s <= currentTimeS;
        const notPickedYet =
          r.pickup_completed_time_s === null || currentTimeS < r.pickup_completed_time_s;
        const notExpired =
          r.status !== "expired" || currentTimeS < r.arrival_time_s + 900;
        if (arrived && notPickedYet && notExpired) {
          waitingFeatures.push({
            type: "Feature",
            properties: { id: r.id },
            geometry: { type: "Point", coordinates: [r.pickup_lon, r.pickup_lat] },
          });
        }
      }
    } else {
      // Full snapshot mode: show final fleet + sample of matched pickup & trip routes
      for (const p of partners) {
        fleetFeatures.push({
          type: "Feature",
          properties: {
            id: p.id,
            state: "idle",
            color: p.vehicle_type === "xl" ? "#A78BFA" : "#F8FAFC",
            radius: 4.5,
          },
          geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        });
      }

      const recentSegs = segments.slice(-90);
      for (const s of recentSegs) {
        routeFeatures.push({
          type: "Feature",
          properties: {
            kind: s.kind,
            color:
              s.kind === "pickup"
                ? pickupColor
                : s.kind === "trip"
                ? "#34D399"
                : "#FBBF24",
          },
          geometry: {
            type: "LineString",
            coordinates: [
              [s.from[1], s.from[0]],
              [s.to[1], s.to[0]],
            ],
          },
        });
      }
    }

    return {
      hubPolys: { type: "FeatureCollection", features: hubPolyFeatures } as GeoJSON.FeatureCollection,
      hubTowers: { type: "FeatureCollection", features: hubTowerFeatures } as GeoJSON.FeatureCollection,
      hubCenters: { type: "FeatureCollection", features: hubCenterFeatures } as GeoJSON.FeatureCollection,
      corridors: { type: "FeatureCollection", features: corridorFeatures } as GeoJSON.FeatureCollection,
      routes: { type: "FeatureCollection", features: routeFeatures } as GeoJSON.FeatureCollection,
      fleet: { type: "FeatureCollection", features: fleetFeatures } as GeoJSON.FeatureCollection,
      waiting: { type: "FeatureCollection", features: waitingFeatures } as GeoJSON.FeatureCollection,
    };
  }, [zones, metricById, partners, segments, requests, algorithm, spikeZone, currentTimeS, selectedZoneId]);

  const geoDataRef = useRef(geoData);
  const layersVisRef = useRef({ showRoutes, showHubs, showFleet });

  useEffect(() => {
    geoDataRef.current = geoData;
  }, [geoData]);

  useEffect(() => {
    layersVisRef.current = { showRoutes, showHubs, showFleet };
  }, [showRoutes, showHubs, showFleet]);

  // Attach/refresh custom GeoJSON sources & layers on the MapLibre instance
  function installOverlayLayers(map: maplibregl.Map) {
    const d = geoDataRef.current;
    const vis = layersVisRef.current;

    const addOrUpdateSource = (id: string, data: GeoJSON.FeatureCollection) => {
      const existing = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
      } else {
        map.addSource(id, { type: "geojson", data });
      }
    };

    addOrUpdateSource("mf-corridors", d.corridors);
    addOrUpdateSource("mf-hub-polys", d.hubPolys);
    addOrUpdateSource("mf-hub-towers", d.hubTowers);
    addOrUpdateSource("mf-routes", d.routes);
    addOrUpdateSource("mf-waiting", d.waiting);
    addOrUpdateSource("mf-fleet", d.fleet);
    addOrUpdateSource("mf-hub-centers", d.hubCenters);

    if (!map.getLayer("mf-corridors-line")) {
      map.addLayer({
        id: "mf-corridors-line",
        type: "line",
        source: "mf-corridors",
        layout: { visibility: vis.showHubs ? "visible" : "none" },
        paint: {
          "line-color": "#94A3B8",
          "line-width": 1.25,
          "line-dasharray": [4, 4],
          "line-opacity": 0.48,
        },
      });
    }

    if (!map.getLayer("mf-hub-fill")) {
      map.addLayer({
        id: "mf-hub-fill",
        type: "fill",
        source: "mf-hub-polys",
        layout: { visibility: vis.showHubs ? "visible" : "none" },
        paint: {
          "fill-color": ["get", "fillColor"],
          "fill-opacity": ["case", ["==", ["get", "isSelected"], 1], 0.24, 0.12],
        },
      });
    }

    if (!map.getLayer("mf-hub-outline")) {
      map.addLayer({
        id: "mf-hub-outline",
        type: "line",
        source: "mf-hub-polys",
        layout: { visibility: vis.showHubs ? "visible" : "none" },
        paint: {
          "line-color": ["get", "fillColor"],
          "line-width": ["case", ["==", ["get", "isSelected"], 1], 2.5, 1.4],
          "line-opacity": 0.82,
        },
      });
    }

    if (!map.getLayer("mf-hub-extrusion")) {
      map.addLayer({
        id: "mf-hub-extrusion",
        type: "fill-extrusion",
        source: "mf-hub-towers",
        layout: { visibility: vis.showHubs ? "visible" : "none" },
        paint: {
          "fill-extrusion-color": ["get", "fillColor"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 0.42,
        },
      });
    }

    if (!map.getLayer("mf-routes-line")) {
      map.addLayer({
        id: "mf-routes-line",
        type: "line",
        source: "mf-routes",
        layout: {
          "line-cap": "round",
          "line-join": "round",
          visibility: vis.showRoutes ? "visible" : "none",
        },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["match", ["get", "kind"], "pickup", 2.4, "trip", 1.8, 2.0],
          "line-opacity": 0.85,
        },
      });
    }

    if (!map.getLayer("mf-waiting-dots")) {
      map.addLayer({
        id: "mf-waiting-dots",
        type: "circle",
        source: "mf-waiting",
        layout: { visibility: vis.showFleet ? "visible" : "none" },
        paint: {
          "circle-radius": 5,
          "circle-color": "#FB7185",
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 1.5,
          "circle-opacity": 0.95,
        },
      });
    }

    if (!map.getLayer("mf-fleet-dots")) {
      map.addLayer({
        id: "mf-fleet-dots",
        type: "circle",
        source: "mf-fleet",
        layout: { visibility: vis.showFleet ? "visible" : "none" },
        paint: {
          "circle-radius": ["get", "radius"],
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#141413",
          "circle-stroke-width": 1.5,
          "circle-opacity": 0.95,
        },
      });
    }

    if (!map.getLayer("mf-hub-pins")) {
      map.addLayer({
        id: "mf-hub-pins",
        type: "circle",
        source: "mf-hub-centers",
        layout: { visibility: vis.showHubs ? "visible" : "none" },
        paint: {
          "circle-radius": 7,
          "circle-color": "#141413",
          "circle-stroke-color": ["get", "fillColor"],
          "circle-stroke-width": 2.5,
        },
      });
    }
  }

  // Initialize MapLibre GL once
  useEffect(() => {
    let cancelled = false;
    let mapInstance: maplibregl.Map | null = null;

    import("maplibre-gl").then((ml) => {
      if (cancelled || !containerRef.current) return;
      mapInstance = new ml.Map({
        container: containerRef.current,
        style: buildBasemapStyle("satellite"),
        center: NCR_CENTER,
        zoom: NCR_DEFAULT_ZOOM,
        pitch: 46,
        bearing: -12,
        minZoom: 8.5,
        maxZoom: 16.5,
        attributionControl: false,
      });

      mapInstance.addControl(new ml.NavigationControl({ showCompass: true }), "bottom-right");
      mapInstance.addControl(
        new ml.AttributionControl({ compact: true }),
        "bottom-left"
      );

      mapInstance.on("load", () => {
        if (cancelled || !mapInstance) return;
        installOverlayLayers(mapInstance);
        setMapReady(true);
      });

      mapInstance.on("click", "mf-hub-fill", (e) => {
        const zid = e.features?.[0]?.properties?.id as string | undefined;
        if (zid) setSelectedZoneId(zid);
      });
      mapInstance.on("click", "mf-hub-extrusion", (e) => {
        const zid = e.features?.[0]?.properties?.id as string | undefined;
        if (zid) setSelectedZoneId(zid);
      });
      mapInstance.on("click", "mf-hub-pins", (e) => {
        const zid = e.features?.[0]?.properties?.id as string | undefined;
        if (zid) setSelectedZoneId(zid);
      });
      mapInstance.on("mouseenter", "mf-hub-fill", () => {
        if (mapInstance) mapInstance.getCanvas().style.cursor = "pointer";
      });
      mapInstance.on("mouseleave", "mf-hub-fill", () => {
        if (mapInstance) mapInstance.getCanvas().style.cursor = "";
      });

      mapRef.current = mapInstance;
    }).catch(() => {
      // gracefully ignore MapLibre load failure in unsupported environments
    });

    return () => {
      cancelled = true;
      setMapReady(false);
      if (mapInstance) {
        mapInstance.remove();
      }
      mapRef.current = null;
    };
  }, []);

  // Switch basemap cleanly and re-attach GeoJSON overlays
  const initialBasemapDone = useRef(false);
  useEffect(() => {
    if (!mapReady) return;
    if (!initialBasemapDone.current) {
      initialBasemapDone.current = true;
      return;
    }
    const map = mapRef.current;
    if (!map) return;
    const onStyleLoad = () => {
      installOverlayLayers(map);
    };
    map.setStyle(buildBasemapStyle(basemap));
    map.once("style.load", onStyleLoad);
    return () => {
      map.off("style.load", onStyleLoad);
    };
  }, [basemap, mapReady]);

  // Push live GeoJSON updates whenever simulation state or playback clock changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const setSrc = (id: string, data: GeoJSON.FeatureCollection) => {
      const s = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (s) s.setData(data);
    };
    setSrc("mf-corridors", geoData.corridors);
    setSrc("mf-hub-polys", geoData.hubPolys);
    setSrc("mf-hub-towers", geoData.hubTowers);
    setSrc("mf-hub-centers", geoData.hubCenters);
    setSrc("mf-routes", geoData.routes);
    setSrc("mf-fleet", geoData.fleet);
    setSrc("mf-waiting", geoData.waiting);
  }, [geoData, mapReady]);

  // Toggle layer visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const setVis = (layerId: string, on: boolean) => {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, "visibility", on ? "visible" : "none");
      }
    };
    setVis("mf-routes-line", showRoutes);
    setVis("mf-hub-fill", showHubs);
    setVis("mf-hub-outline", showHubs);
    setVis("mf-hub-extrusion", showHubs);
    setVis("mf-hub-pins", showHubs);
    setVis("mf-corridors-line", showHubs);
    setVis("mf-fleet-dots", showFleet);
    setVis("mf-waiting-dots", showFleet);
  }, [showRoutes, showHubs, showFleet, mapReady]);

  function toggle3D() {
    const next = !is3D;
    setIs3D(next);
    mapRef.current?.easeTo({
      pitch: next ? 46 : 0,
      bearing: next ? -12 : 0,
      duration: 650,
    });
  }

  function focusHub(z: ZoneInfo | null) {
    const map = mapRef.current;
    if (!z) {
      setSelectedZoneId(null);
      map?.flyTo({
        center: NCR_CENTER,
        zoom: NCR_DEFAULT_ZOOM,
        pitch: is3D ? 46 : 0,
        bearing: is3D ? -12 : 0,
        duration: 850,
      });
      return;
    }
    setSelectedZoneId(z.id);
    map?.flyTo({
      center: [z.lon, z.lat],
      zoom: 12.2,
      pitch: is3D ? 52 : 0,
      bearing: is3D ? -18 : 0,
      duration: 900,
    });
  }

  const selectedZone = zones.find((z) => z.id === selectedZoneId) ?? null;
  const selectedMetric = selectedZone ? metricById.get(selectedZone.id) : undefined;
  const activeRouteCount = geoData.routes.features.length;

  return (
    <div className="relative overflow-hidden rounded-[6px] border border-[#2B2B28] bg-[#141413]">
      {/* Real Satellite / Vector Interactive Canvas */}
      <div ref={containerRef} className={`w-full ${heightClass}`} />

      {/* Top Left: Basemap Switcher + 3D Tilt + Layer Controls */}
      <div className="pointer-events-none absolute left-3 top-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="inline-flex items-center rounded-[4px] border border-white/15 bg-[#141413]/90 p-0.5 text-[11px] font-medium text-[#CFCAC0] backdrop-blur-md">
            {(
              [
                ["satellite", "Satellite Imagery", "Real Esri World Imagery overhead photography with highway & locality labels."],
                ["dark", "Dark Vector Map", "High-contrast matte dark cartography for inspecting overlapping route density."],
                ["street", "Street Cartography", "Crisp daytime street map showing arterial road names across Delhi NCR."],
              ] as const
            ).map(([m, tipTitle, tipDesc]) => (
              <InspectorTooltip key={m} title={tipTitle} description={tipDesc} meta="MapLibre Basemap" preferredSide="bottom">
                <button
                  type="button"
                  onClick={() => setBasemap(m)}
                  className={`rounded-[3px] px-2.5 py-1 capitalize transition ${
                    basemap === m
                      ? "bg-[#EBE8E1] text-[#141413] font-semibold"
                      : "text-[#CFCAC0] hover:text-white"
                  }`}
                >
                  {m}
                </button>
              </InspectorTooltip>
            ))}
          </div>
          <InspectorTooltip
            title={is3D ? "Switch to 2D Top-Down Plan" : "Enable 3D Satellite Perspective"}
            description="Tilts the MapLibre camera to 46° pitch so 3D extruded hub load towers rise directly above Delhi NCR satellite imagery."
            meta="3D Extrusion Toggle"
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={toggle3D}
              className={`rounded-md border px-2.5 py-1.5 font-mono text-[11px] font-semibold backdrop-blur-md transition ${
                is3D
                  ? "border-[#E0441A] bg-[#E0441A] text-white"
                  : "border-white/15 bg-[#141413]/90 text-[#CFCAC0] hover:text-white"
              }`}
            >
              {is3D ? "3D Tilt" : "2D Flat"}
            </button>
          </InspectorTooltip>
        </div>

        <div className="pointer-events-auto inline-flex items-center gap-1 rounded-[4px] border border-white/15 bg-[#141413]/90 px-2 py-1 text-[11px] font-medium text-[#CFCAC0] backdrop-blur-md">
          <InspectorTooltip
            title="Toggle NCR Hub Catchments"
            description="Shows or hides the 6 geodesic industrial hub polygons, 3D extruded load columns, and corridor links."
            meta="GeoJSON Layer"
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={() => setShowHubs((v) => !v)}
              className={`rounded px-2 py-0.5 transition ${
                showHubs ? "bg-white/15 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Hubs
            </button>
          </InspectorTooltip>
          <InspectorTooltip
            title="Toggle Active Dispatch Vectors"
            description="Shows or hides matched pickup routes, loaded delivery trips, and bonus repositioning lines."
            meta={`${activeRouteCount} Active Vectors`}
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={() => setShowRoutes((v) => !v)}
              className={`rounded px-2 py-0.5 transition ${
                showRoutes ? "bg-white/15 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Routes ({activeRouteCount})
            </button>
          </InspectorTooltip>
          <InspectorTooltip
            title="Toggle Live Vehicle Fleet"
            description="Shows or hides individual interpolated delivery partner vehicles and waiting pickup pins."
            meta={`${partners.length} Online Vehicles`}
            preferredSide="bottom"
          >
            <button
              type="button"
              onClick={() => setShowFleet((v) => !v)}
              className={`rounded px-2 py-0.5 transition ${
                showFleet ? "bg-white/15 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Fleet ({partners.length})
            </button>
          </InspectorTooltip>
        </div>
      </div>

      {/* Quick NCR Hub Jump Bar (bottom-center / above attribution) */}
      {zones.length > 0 ? (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 z-10 flex max-w-[calc(100%-6rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-[4px] border border-white/15 bg-[#141413]/90 p-1 text-[11px] backdrop-blur-md">
          <button
            type="button"
            onClick={() => focusHub(null)}
            className={`shrink-0 rounded-[3px] px-2 py-1 font-medium transition ${
              selectedZoneId === null
                ? "bg-[#EBE8E1] text-[#141413] font-semibold"
                : "text-[#CFCAC0] hover:text-white"
            }`}
          >
            All NCR
          </button>
          {zones.map((z) => {
            const isSpike = spikeZone === z.id;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => focusHub(z)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[3px] px-2 py-1 font-medium transition ${
                  selectedZoneId === z.id
                    ? "bg-[#EBE8E1] text-[#141413] font-semibold"
                    : "text-[#CFCAC0] hover:text-white"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSpike ? "bg-[#E0441A]" : "bg-emerald-400"
                  }`}
                />
                {z.name}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Selected Hub Inspector Drawer */}
      <AnimatePresence>
        {selectedZone ? (
          <motion.div
            key={selectedZone.id}
            initial={{ opacity: 0, x: -16, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -12, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className="pointer-events-auto absolute left-3 top-14 z-10 w-64 rounded-[6px] border border-white/15 bg-[#141413]/94 p-3.5 text-xs text-[#EBE8E1] backdrop-blur-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  {selectedZone.id} · {selectedZone.lat.toFixed(3)}°N, {selectedZone.lon.toFixed(3)}°E
                </div>
                <div className="mt-0.5 text-sm font-semibold text-white">
                  {selectedZone.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => focusHub(null)}
                className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                aria-label="Close hub inspector"
              >
                ×
              </button>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              {selectedZone.label}
            </p>
            <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2 font-mono text-[11px] text-slate-300">
              <span>Catchment {selectedZone.radius_km ?? 3} km</span>
              <span>Congestion {selectedZone.congestion_factor}×</span>
            </div>
            {selectedMetric ? (
              <div className="mt-2 space-y-1 border-t border-white/10 pt-2 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-400">Completed</span>
                  <span className="text-emerald-400">
                    {selectedMetric.completed}/{selectedMetric.requests} (
                    {(selectedMetric.completion_rate * 100).toFixed(0)}%)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Avg / p95 Wait</span>
                  <span className="text-amber-300">
                    {Math.round(selectedMetric.avg_pickup_wait_s)}s / {Math.round(selectedMetric.p95_pickup_wait_s)}s
                  </span>
                </div>
              </div>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Minimal Floating Legend (top-right under layer pills) */}
      <div className="pointer-events-none absolute right-3 top-14 z-10 hidden sm:flex flex-col gap-1 rounded-[4px] border border-white/15 bg-[#141413]/88 px-2.5 py-2 text-[10px] font-mono text-[#EBE8E1] backdrop-blur-md">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="h-0.5 w-3.5 rounded-full"
            style={{ background: algorithm === "batched" ? "#EBE8E1" : "#E0441A" }}
          />
          {algorithm === "batched" ? "Batched pickup" : "Greedy pickup"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 rounded-full bg-emerald-400" />
          Loaded trip
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 rounded-full bg-amber-400" />
          Bonus reposition
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-400" />
          Waiting order
        </span>
      </div>
    </div>
  );
}
