import { useEffect, useMemo, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';

const SUBWAY_STYLE_ID = "amtrak-subway-style";
if (typeof document !== "undefined" && !document.getElementById(SUBWAY_STYLE_ID)) {
  const style = document.createElement("style");
  style.id = SUBWAY_STYLE_ID;
  style.textContent = `
    .amtrak-subway-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: 999px;
      color: #ffffff;
      font-weight: 700;
      font-size: 11px;
      line-height: 1.15;
      letter-spacing: 0.02em;
      border: 2px solid #ffffff;
      box-shadow: 0 0 0 1.5px #090d16, 0 3px 10px rgba(0, 0, 0, 0.55);
      cursor: pointer;
      white-space: nowrap;
      user-select: none;
      margin: 0;
    }
    .amtrak-subway-pill.is-selected {
      outline: 2px solid #38bdf8;
      outline-offset: 2px;
      z-index: 10;
    }
    .amtrak-subway-arrow {
      display: inline-block;
      font-size: 9px;
      line-height: 1;
    }
    .amtrak-virtual-marker {
      position: relative;
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: transparent;
      border: 0;
      padding: 0;
      cursor: pointer;
    }
    .amtrak-virtual-label {
      margin-bottom: 2px;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(9, 13, 22, 0.92);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.75);
      font-size: 9px;
      font-weight: 700;
      line-height: 1.2;
      white-space: nowrap;
      pointer-events: none;
    }
    .amtrak-virtual-consist {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 3px 8px rgba(0, 0, 0, 0.65));
      transform-origin: center center;
    
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);
}

import { NEC_STATIONS, buildRoutesGeoJson, buildTrainsGeoJson } from './sim/amtrakSim';
import { fetchAmtrakSnapshot, interpolateTrains } from './sim/amtrakFeed';

const NEC_BOUNDS = { minLng: -79.5, maxLng: -69.5, minLat: 36.5, maxLat: 43.5 };

function isInCorridor(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return true;
  const [lng, lat] = coords;
  return (
    lng >= NEC_BOUNDS.minLng &&
    lng <= NEC_BOUNDS.maxLng &&
    lat >= NEC_BOUNDS.minLat &&
    lat <= NEC_BOUNDS.maxLat
  );
}

const OSM_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

function hasUsableWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false });
    return Boolean(gl && typeof gl.getParameter === 'function');
  } catch {
    return false;
  }
}

function projectLngLat([lng, lat], view, width, height) {
  const scale = 256 * Math.pow(2, view.zoom);
  const rad = (lat * Math.PI) / 180;
  const x = ((lng + 180) / 360) * scale;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale;

  const cRad = (view.center[1] * Math.PI) / 180;
  const cx = ((view.center[0] + 180) / 360) * scale;
  const cy = ((1 - Math.log(Math.tan(cRad) + 1 / Math.cos(cRad)) / Math.PI) / 2) * scale;

  return [width / 2 + (x - cx), height / 2 + (y - cy)];
}

function formatTime(val) {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatDelay(delayMin) {
  const n = Number(delayMin ?? 0);
  if (!Number.isFinite(n) || n === 0) return { label: "On time", color: "#34d399" };
  if (n > 0) return { label: `+${n} min late`, color: "#f87171" };
  return { label: `${Math.abs(n)} min early`, color: "#38bdf8" };
}

function distanceMiles([lng1, lat1], [lng2, lat2]) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function initialSnapshot() {
  const simGeo = buildTrainsGeoJson(Date.now() / 1000);
  return {
    source: 'sim-fallback',
    updatedAt: Date.now(),
    stations: NEC_STATIONS,
    trains: (simGeo.features || []).map((f) => ({
      id: f.properties?.id,
      number: f.properties?.number || f.properties?.id,
      name: f.properties?.name || 'NEC Train',
      route: f.properties?.route || 'Northeast Corridor',
      color: f.properties?.color || '#f59e0b',
      coords: f.geometry.coordinates,
      heading: f.properties?.heading ?? null,
      speedMph: f.properties?.speedMph ?? 95,
      delayMin: f.properties?.delayMin ?? 0,
      status: f.properties?.status || 'Simulated',
      nextStop: f.properties?.nextStop || '30th St',
      eta: f.properties?.eta || 'In transit',
      stops: f.properties?.stops || [],
    })),
  };
}

export default function App() {
  const containerRef = useRef(null);
  const canvas2dRef = useRef(null);
  const mapRef = useRef(null);
  const viewRef = useRef({ center: [-75.35, 39.95], zoom: 6.8 });

  const snapshotRef = useRef(initialSnapshot());
  const trainsRef = useRef([]);
  const pausedRef = useRef(false);
  const corridorOnlyRef = useRef(true);
  const feedModeRef = useRef("live");
  const speedRef = useRef(1);
  const userPosRef = useRef(null);

  const [selected, setSelected] = useState(null);
  const [cameraView, setCameraView] = useState("ride");
  const cameraViewRef = useRef("ride");
  const followLockedRef = useRef(true);
  const selectedIdRef = useRef(null);
  const [followLocked, setFollowLocked] = useState(true);
  const [orbitPaused, setOrbitPaused] = useState(false);
  const orbitPausedRef = useRef(false);
  const orbitAngleRef = useRef(0);
  const userInteractingRef = useRef(false);
  const [status, setStatus] = useState('Connecting...');
  const [sourceLabel, setSourceLabel] = useState('sim-fallback');
  const [trainCount, setTrainCount] = useState(snapshotRef.current.trains.length);
  const [paused, setPaused] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);
  const [boardOpen, setBoardOpen] = useState(false);
  const [corridorOnly, setCorridorOnly] = useState(true);
  const [feedMode, setFeedMode] = useState("live");
  const [refreshTick, setRefreshTick] = useState(0);
  const [boardStation, setBoardStation] = useState('PHL');
  const [userLocation, setUserLocation] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [trainsList, setTrainsList] = useState(snapshotRef.current.trains);
  const [mode, setMode] = useState(() => (hasUsableWebGL() ? 'webgl' : 'fallback2d'));

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    corridorOnlyRef.current = corridorOnly;
  }, [corridorOnly]);

  useEffect(() => {
    feedModeRef.current = feedMode;
  }, [feedMode]);

  useEffect(() => {
    speedRef.current = speedMultiplier;
  }, [speedMultiplier]);

  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      const controller = new AbortController();
      const snap = await fetchAmtrakSnapshot(controller.signal, feedMode);
      if (cancelled) return;
      snapshotRef.current = snap;
      setSourceLabel(snap.source);
      setTrainCount(snap.trains.length);
      setTrainsList(snap.trains);
      setStatus(snap.source === 'sim-fallback' ? 'Sim + Virtual' : 'Live GPS');
    };

    poll();
    const interval = setInterval(poll, 30000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let disposed = false;
    const markers = new Map();
    let followId = null;
    let userMarker = null;
    let lastListSync = 0;

    const isVirtualTrain = (props, id) =>
      /virtual|sim/i.test(String(props.status || "")) ||
      /^(ner|keystone|acela)-/i.test(String(id || ""));

    const buildMarkerMarkup = (props, id) => {
      const badgeText = String(props.number || props.id || "TR").replace(/^#/, "");
      const heading = typeof props.heading === "number" && Number.isFinite(props.heading) ? props.heading : 0;
      const color = props.color || "#f59e0b";

      if (!isVirtualTrain(props, id)) {
        return {
          className: "amtrak-subway-pill",
          background: color,
          html: `<span>${badgeText}</span><span class="amtrak-subway-arrow" style="transform:rotate(${heading}deg)">▲</span>`,
        };
      }

      const rot = heading - 90;
      return {
        className: "amtrak-virtual-marker",
        background: "transparent",
        html: `
          <span class="amtrak-virtual-label">${badgeText}</span>
          <span class="amtrak-virtual-consist" style="transform:rotate(${rot}deg)">
            <svg viewBox="0 0 112 22" width="96" height="19" aria-hidden="true">
              <rect x="2" y="3" width="108" height="16" rx="4" fill="#0b1120" opacity="0.45"/>
              <g stroke="#0f172a" stroke-width="1.2">
                <rect x="4" y="4" width="32" height="14" rx="3" fill="#cbd5e1"/>
                <rect x="38" y="4" width="34" height="14" rx="2.5" fill="#e2e8f0"/>
                <rect x="74" y="4" width="34" height="14" rx="3" fill="#cbd5e1"/>
              </g>
              <rect x="4" y="9.2" width="104" height="3.6" fill="${color}"/>
              <g fill="#1e293b">
                <rect x="9" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="16" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="23" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="9" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="16" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="23" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="43" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="50" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="57" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="64" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="43" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="50" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="57" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="64" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="79" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="86" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="93" y="6" width="5" height="2.6" rx="0.6"/>
                <rect x="79" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="86" y="13.4" width="5" height="2.6" rx="0.6"/>
                <rect x="93" y="13.4" width="5" height="2.6" rx="0.6"/>
              </g>
              <line x1="37" y1="4.5" x2="37" y2="17.5" stroke="#334155" stroke-width="1.5"/>
              <line x1="73" y1="4.5" x2="73" y2="17.5" stroke="#334155" stroke-width="1.5"/>
              <circle cx="106.5" cy="11" r="1.7" fill="#fef08a"/>
            </svg>
          </span>
        `,      };
    };

    const syncMapMarkers = (map, geojson) => {
      const seen = new Set();
      const visibleFeatures = corridorOnlyRef.current
        ? (geojson.features || []).filter((f) => isInCorridor(f.geometry?.coordinates))
        : (geojson.features || []);
      for (const feat of visibleFeatures) {
        const props = feat.properties || {};
        const id = props.id || props.number;
        const coords = feat.geometry?.coordinates;
        if (!id || !coords) continue;
        seen.add(id);

        let marker = markers.get(id);
        const markup = buildMarkerMarkup(props, id);
        const title = `${props.name || "Train"} (${props.nextStop || "En route"})`;

        if (!marker) {
          const el = document.createElement("button");
          el.type = "button";
          el.className = markup.className;
          el.title = title;
          el.style.background = markup.background;
          el.innerHTML = markup.html;
          el.addEventListener("click", (ev) => {
            ev.stopPropagation();
            const liveMarker = markers.get(id);
            const livePos = liveMarker?.getLngLat?.();
            const target = livePos ? [livePos.lng, livePos.lat] : coords;
            followId = id;
            selectedIdRef.current = id;
            followLockedRef.current = true;
            setFollowLocked(true);
            cameraViewRef.current = "ride";
            setCameraView("ride");
            setSelected({ ...props, coords: target });
          });
          marker = new map.Marker({ element: el, anchor: "center" }).setLngLat(coords).addTo(map.__instance);
          marker._heading = typeof props.heading === "number" && Number.isFinite(props.heading) ? props.heading : 0;
          markers.set(id, marker);
        } else {
          const el = marker.getElement?.();
          if (el) {
            if (el.className !== markup.className) {
              el.className = markup.className;
              el.style.background = markup.background;
              el.innerHTML = markup.html;
            } else if (markup.className === "amtrak-virtual-marker") {
              const heading = typeof props.heading === "number" && Number.isFinite(props.heading) ? props.heading : 0;
              marker._heading = heading;
              const consist = el.querySelector(".amtrak-virtual-consist");
              const z = map.__instance?.getZoom?.() ?? 10;
              const scale = z >= 15.2 ? 1.35 : z >= 13.5 ? 1.15 : 1;
              if (consist) consist.style.transform = `rotate(${heading - 90}deg) scale(${scale})`;
              const label = el.querySelector(".amtrak-virtual-label");
              const badgeText = String(props.number || props.id || "TR").replace(/^#/, "");
              if (label && label.textContent !== badgeText) label.textContent = badgeText;
            } else {
              el.style.background = markup.background;
              const arrow = el.querySelector(".amtrak-subway-arrow");
              const heading = typeof props.heading === "number" && Number.isFinite(props.heading) ? props.heading : 0;
              if (arrow) arrow.style.transform = `rotate(${heading}deg)`;
            }
            if (el.title !== title) el.title = title;
          }
          if (Array.isArray(coords) && coords.length === 2 && Number.isFinite(coords[0]) && Number.isFinite(coords[1])) {
            marker.setLngLat(coords);
          }
        }      }

      for (const [id, marker] of markers.entries()) {
        if (!seen.has(id)) {
          marker.remove();
          markers.delete(id);
        }
      }

      if (userPosRef.current) {
        if (!userMarker) {
          const el = document.createElement('div');
          el.title = 'Your GPS location';
          el.style.cssText = `
            width: 14px;
            height: 14px;
            border-radius: 999px;
            background: #22c55e;
            border: 3px solid #ffffff;
            box-shadow: 0 0 0 3px rgba(34,197,94,0.35);
          `;
          userMarker = new map.Marker({ element: el, anchor: 'center' })
            .setLngLat(userPosRef.current)
            .addTo(map.__instance);
        } else {
          userMarker.setLngLat(userPosRef.current);
        }
      }
    };

    const run2dLoop = () => {
      const draw = () => {
        if (disposed) return;
        const now = Date.now();
        const { routes, trainsGeoJson } = interpolateTrains(
          snapshotRef.current,
          now,
          speedRef.current,
          pausedRef.current
        );
        trainsRef.current = trainsGeoJson.features || [];

        const canvas = canvas2dRef.current;
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          const dpr = window.devicePixelRatio || 1;
          const w = Math.max(1, Math.floor(rect.width * dpr));
          const h = Math.max(1, Math.floor(rect.height * dpr));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }

          const ctx = canvas.getContext('2d');
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, rect.width, rect.height);
          ctx.fillStyle = '#090d16';
          ctx.fillRect(0, 0, rect.width, rect.height);

          for (const feat of routes?.features || []) {
            const coords = feat.geometry?.coordinates || [];
            if (coords.length < 2) continue;
            ctx.beginPath();
            coords.forEach((pt, i) => {
              const [x, y] = projectLngLat(pt, viewRef.current, rect.width, rect.height);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.strokeStyle = feat.properties?.color || '#38bdf8';
            ctx.lineWidth = 3.5;
            ctx.stroke();
          }

          for (const st of NEC_STATIONS) {
            const [x, y] = projectLngLat(st.coords, viewRef.current, rect.width, rect.height);
            ctx.beginPath();
            ctx.arc(x, y, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#e2e8f0';
            ctx.fill();
            ctx.font = '12px system-ui, sans-serif';
            ctx.fillStyle = '#cbd5e1';
            ctx.fillText(st.label, x + 8, y + 4);
          }

          for (const feat of trainsRef.current) {
            const [x, y] = projectLngLat(
              feat.geometry.coordinates,
              viewRef.current,
              rect.width,
              rect.height
            );
            ctx.beginPath();
            ctx.arc(x, y, 8, 0, Math.PI * 2);
            ctx.fillStyle = feat.properties?.color || '#f59e0b';
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
          }

          if (userPosRef.current) {
            const [ux, uy] = projectLngLat(
              userPosRef.current,
              viewRef.current,
              rect.width,
              rect.height
            );
            ctx.beginPath();
            ctx.arc(ux, uy, 7, 0, Math.PI * 2);
            ctx.fillStyle = '#22c55e';
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
          }
        }

        if (now - lastListSync > 2000) {
          lastListSync = now;
          setTrainsList(trainsRef.current.map((f) => ({ ...f.properties, coords: f.geometry.coordinates })));
        }

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    };

    if (mode === 'fallback2d') {
      run2dLoop();
      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
      };
    }

    (async () => {
      try {
        const maplibre = await import('maplibre-gl');
        if (disposed || !containerRef.current) return;

        const map = new maplibre.Map({
          container: containerRef.current,
          style: 'https://tiles.openfreemap.org/styles/positron',
          center: viewRef.current.center,
          zoom: viewRef.current.zoom,
          antialias: true,
          maxZoom: 18,
        });

        map.on('load', () => {
          const style = map.getStyle();
          const layers = style?.layers || [];

          // 1) Restyle OpenFreeMap Positron into Subwaze dark charcoal
          for (const layer of layers) {
            const id = (layer.id || '').toLowerCase();
            try {
              if (layer.type === 'background') {
                map.setPaintProperty(layer.id, 'background-color', '#0b0f17');
              } else if (layer.type === 'fill') {
                if (id.includes('water')) {
                  map.setPaintProperty(layer.id, 'fill-color', '#070b12');
                } else if (id.includes('park') || id.includes('green') || id.includes('wood') || id.includes('landcover')) {
                  map.setPaintProperty(layer.id, 'fill-color', '#111827');
                } else if (id.includes('building')) {
                  map.setPaintProperty(layer.id, 'fill-color', '#161e2e');
                } else {
                  map.setPaintProperty(layer.id, 'fill-color', '#0f141f');
                }
              } else if (layer.type === 'line') {
                if (id.includes('water')) {
                  map.setPaintProperty(layer.id, 'line-color', '#0a1220');
                } else if (id.includes('rail')) {
                  map.setPaintProperty(layer.id, 'line-color', '#334155');
                } else if (id.includes('motorway') || id.includes('trunk') || id.includes('primary')) {
                  map.setPaintProperty(layer.id, 'line-color', '#243044');
                } else {
                  map.setPaintProperty(layer.id, 'line-color', '#192231');
                }
              } else if (layer.type === 'symbol') {
                map.setPaintProperty(layer.id, 'text-color', '#94a3b8');
                map.setPaintProperty(layer.id, 'text-halo-color', '#0b0f17');
                map.setPaintProperty(layer.id, 'text-halo-width', 1.2);
              }
            } catch (_) {}
          }

          const labelLayer = layers.find(
            (l) => l.type === 'symbol' && l.layout && l.layout['text-field']
          );

          // 2) Add true 3D extruded buildings
          const hasVectorSource = style?.sources && style.sources.openmaptiles;
          if (hasVectorSource && !map.getLayer('3d-buildings')) {
            map.addLayer(
              {
                id: '3d-buildings',
                source: 'openmaptiles',
                'source-layer': 'building',
                type: 'fill-extrusion',
                minzoom: 12.5,
                paint: {
                  'fill-extrusion-color': [
                    'interpolate',
                    ['linear'],
                    ['coalesce', ['get', 'render_height'], ['get', 'height'], 12],
                    0, '#172030',
                    40, '#222f46',
                    120, '#314260'
                  ],
                  'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 14],
                  'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0],
                  'fill-extrusion-opacity': 0.92,
                },
              },
              labelLayer?.id
            );
          }

          // 3) Add glowing Northeast Corridor rail ribbon
          if (!map.getSource('nec-corridor')) {
            map.addSource('nec-corridor', {
              type: 'geojson',
              data: {
                type: 'Feature',
                geometry: {
                  type: 'LineString',
                  coordinates: [
                    [-73.9935, 40.7506], // NY Penn
                    [-74.0640, 40.7610], // Secaucus
                    [-74.1642, 40.7347], // Newark Penn
                    [-74.1904, 40.7044], // Newark Airport
                    [-74.3292, 40.5681], // Metropark
                    [-74.4451, 40.4964], // New Brunswick
                    [-74.6231, 40.3164], // Princeton Jct
                    [-74.7544, 40.2185], // Trenton
                    [-75.1819, 39.9557], // 30th St Philadelphia
                    [-75.5511, 39.7372], // Wilmington
                    [-76.6157, 39.3074], // Baltimore Penn
                    [-76.6939, 39.1924], // BWI
                    [-77.0064, 38.8971], // DC Union
                  ],
                },
              },
            });

            map.addLayer({
              id: 'nec-corridor-glow',
              type: 'line',
              source: 'nec-corridor',
              paint: {
                'line-color': '#38bdf8',
                'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4, 16, 14],
                'line-blur': 6,
                'line-opacity': 0.45,
              },
            }, labelLayer?.id);

            map.addLayer({
              id: 'nec-corridor-core',
              type: 'line',
              source: 'nec-corridor',
              paint: {
                'line-color': '#e0f2fe',
                'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.5, 16, 3.5],
                'line-opacity': 0.95,
              },
            }, labelLayer?.id);
          }
        });
        mapRef.current = map;

        map.on('dragstart', () => { followId = null; followLockedRef.current = false; setFollowLocked(false); });
        const onInteractStart = () => { userInteractingRef.current = true; };
        const onInteractEnd = () => { userInteractingRef.current = false; };
        map.on('mousedown', onInteractStart);
        map.on('touchstart', onInteractStart);
        map.on('wheel', onInteractStart);
        map.on('mouseup', onInteractEnd);
        map.on('touchend', onInteractEnd);
        map.on('moveend', onInteractEnd);
        map.on('load', () => {
          if (disposed) return;
          const initial = interpolateTrains(snapshotRef.current, Date.now(), 1, false);
          map.addSource('nec-routes', { type: 'geojson', data: initial.routes });
          map.addLayer({
            id: 'nec-routes-line',
            type: 'line',
            source: 'nec-routes',
            paint: { 'line-color': '#0284c7', 'line-width': 5, 'line-opacity': 0.95 },
          });

          const tick = () => {
            if (disposed) return;
            const now = Date.now();
            const { trainsGeoJson } = interpolateTrains(
              snapshotRef.current,
              now,
              speedRef.current,
              pausedRef.current
            );
            trainsRef.current = trainsGeoJson.features || [];
            syncMapMarkers({ Marker: maplibre.Marker, __instance: map }, trainsGeoJson);
            const activeFollowId = followId || selectedIdRef.current;
            if (activeFollowId && followLockedRef.current && !userInteractingRef.current) {
              followId = activeFollowId;
              const fm = markers.get(activeFollowId);
              const pos = fm?.getLngLat?.();
              if (pos) {
                const view = cameraViewRef.current;
                const rawHeading = fm?._heading ?? fm?.getRotation?.() ?? map.getBearing();
                const heading = typeof rawHeading === "number" ? rawHeading : map.getBearing();
                if (view === "orbit" && !orbitPausedRef.current) {
                  orbitAngleRef.current = (orbitAngleRef.current + 0.25) % 360;
                }
                const targetBearing =
                  view === "top" ? 0 :
                  view === "side" ? (heading + 90) % 360 :
                  view === "orbit" ? (heading + orbitAngleRef.current) % 360 :
                  heading;
                const targetPitch =
                  view === "top" ? 0 :
                  view === "side" ? 58 :
                  view === "orbit" ? 56 :
                  64;
                const targetZoom =
                  view === "top" ? 14.8 :
                  view === "side" ? 16.2 :
                  view === "orbit" ? 16.0 :
                  16.8;
                const curBearing = map.getBearing();
                const diff = ((targetBearing - curBearing + 540) % 360) - 180;
                const curCenter = map.getCenter();
                map.jumpTo({
                  center: [
                    curCenter.lng + (pos.lng - curCenter.lng) * 0.1,
                    curCenter.lat + (pos.lat - curCenter.lat) * 0.1,
                  ],
                  bearing: curBearing + diff * 0.08,
                  pitch: map.getPitch() + (targetPitch - map.getPitch()) * 0.08,
                  zoom: map.getZoom() + (targetZoom - map.getZoom()) * 0.06,
                });
              }
            }

            if (now - lastListSync > 2000) {
              lastListSync = now;
              setTrainsList(
                trainsRef.current.map((f) => ({ ...f.properties, coords: f.geometry.coordinates }))
              );
            }
            rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
        });
      } catch {
        setMode('fallback2d');
        run2dLoop();
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      for (const marker of markers.values()) marker.remove();
      markers.clear();
      userMarker?.remove();
      mapRef.current?.remove();
    };
  }, [mode]);

  const jumpTo = (station) => {
    viewRef.current = { center: station.coords, zoom: station.zoom || 9.5 };
    mapRef.current?.flyTo({ center: station.coords, zoom: station.zoom || 9.5 });
  };

  const locateNearMe = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS unsupported');
      return;
    }
    setGpsStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = [pos.coords.longitude, pos.coords.latitude];
        userPosRef.current = coords;
        setUserLocation(coords);

        let nearest = NEC_STATIONS[0];
        let bestDist = Infinity;
        for (const st of NEC_STATIONS) {
          const d = distanceMiles(coords, st.coords);
          if (d < bestDist) {
            bestDist = d;
            nearest = st;
          }
        }
        setBoardStation(nearest.id);
        setGpsStatus(`Near ${nearest.label} (${bestDist.toFixed(1)} mi)`);
        viewRef.current = { center: coords, zoom: 8.5 };
        mapRef.current?.flyTo({ center: coords, zoom: 8.5 });
      },
      () => setGpsStatus('GPS denied'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleFallbackClick = (e) => {
    if (mode !== 'fallback2d' || !canvas2dRef.current) return;
    const rect = canvas2dRef.current.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    for (const feat of trainsRef.current) {
      const [x, y] = projectLngLat(
        feat.geometry.coordinates,
        viewRef.current,
        rect.width,
        rect.height
      );
      if (Math.hypot(mx - x, my - y) <= 18) {
        setSelected({ ...feat.properties, coords: feat.geometry.coordinates });
        return;
      }
    }
  };

  const visibleTrainCount = useMemo(
    () => (corridorOnly ? trainsList.filter((t) => isInCorridor(t.coords)).length : trainsList.length),
    [trainsList, corridorOnly]
  );

  const boardTrains = useMemo(() => {
    const code = boardStation.toUpperCase();
    const matching = trainsList.filter((t) => {
      const stops = Array.isArray(t.stops) ? t.stops : [];
      const inStops = stops.some((s) => String(s?.code || '').toUpperCase() === code);
      const inNext = String(t.nextStop || '').toUpperCase().includes(code);
      return inStops || inNext;
    });
    return matching.length > 0 ? matching : trainsList;
  }, [trainsList, boardStation]);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', background: '#090d16' }}>
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          zIndex: 10,
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          flexWrap: 'wrap',
          background: 'rgba(9,13,22,0.9)',
          padding: '8px 12px',
          borderRadius: 10,
          border: '1px solid rgba(255,255,255,0.14)',
        }}
      >
        <strong style={{ color: '#fff', marginRight: 2 }}>AmtrakWay</strong>
        <span style={{ color: '#34d399', fontSize: 12 }}>{status}</span>
        <span style={{ color: '#94a3b8', fontSize: 12 }}>{sourceLabel}</span>
        <span style={{ color: '#38bdf8', fontSize: 12 }}>{trainCount} trains</span>

        <button
          onClick={() => setPaused((p) => !p)}
          style={{
            background: '#162033',
            color: '#e2e8f0',
            border: '1px solid #334155',
            borderRadius: 6,
            padding: '4px 9px',
            cursor: 'pointer',
          }}
        >
          {paused ? 'Play' : 'Pause'}
        </button>

        <button
          onClick={() => setSpeedMultiplier((s) => (s === 1 ? 3 : 1))}
          style={{
            background: speedMultiplier > 1 ? '#0369a1' : '#162033',
            color: '#e2e8f0',
            border: '1px solid #334155',
            borderRadius: 6,
            padding: '4px 9px',
            cursor: 'pointer',
          }}
        >
          {speedMultiplier}x
        </button>

        <button
          onClick={locateNearMe}
          style={{
            background: '#14532d',
            color: '#dcfce7',
            border: '1px solid #22c55e',
            borderRadius: 6,
            padding: '4px 9px',
            cursor: 'pointer',
          }}
        >
          Near Me
        </button>
        {gpsStatus && <span style={{ color: '#86efac', fontSize: 12 }}>{gpsStatus}</span>}

        <button
          onClick={() => setBoardOpen((o) => !o)}
          style={{
            background: boardOpen ? '#1d4ed8' : '#162033',
            color: '#fff',
            border: '1px solid #3b82f6',
            borderRadius: 6,
            padding: '4px 10px',
            cursor: 'pointer',
          }}
        >
          Board
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !corridorOnly;
            setCorridorOnly(next);
            if (next) jumpTo({ id: 'NEC', label: 'Corridor', coords: [-75.35, 39.95], zoom: 6.8 });
          }}
          style={{
            background: corridorOnly ? '#0f766e' : '#162033',
            color: '#fff',
            border: '1px solid #2dd4bf',
            borderRadius: 6,
            padding: '4px 9px',
            cursor: 'pointer',
          }}
        >
          {corridorOnly ? 'Corridor' : 'All US'}
        </button>
        <button
          type="button"
          onClick={() => {
            const next = feedMode === 'live' ? 'virtual' : 'live';
            if (typeof feedModeRef !== "undefined") feedModeRef.current = next;
            setFeedMode(next);
            if (next === 'virtual') {
              fetchAmtrakSnapshot(undefined, 'virtual').then((snap) => {
                snapshotRef.current = snap;
                setSourceLabel(snap.source);
                setStatus('Virtual Sim'); setSourceLabel('virtual');
                setTrainCount(snap.trains.length);
                setTrainsList(snap.trains);
              });
            } else {
              fetchAmtrakSnapshot(undefined, 'live').then((snap) => {
                snapshotRef.current = snap;
                setSourceLabel(snap.source);
                setStatus(snap.source === 'sim-fallback' ? 'Sim Fallback' : 'Live GPS');
                setTrainCount(snap.trains.length);
                setTrainsList(snap.trains);
              });
            }
            setRefreshTick((n) => n + 1);
          }}
          style={{
            background: feedMode === 'virtual' ? '#7c2d12' : '#162033',
            color: '#fff',
            border: '1px solid #fb923c',
            borderRadius: 6,
            padding: '4px 9px',
            cursor: 'pointer',
          }}
        >
          {feedMode === 'virtual' ? 'Virtual' : 'Live'}
        </button>

        {NEC_STATIONS.map((st) => (
          <button
            key={st.id}
            onClick={() => {
              setBoardStation(st.id);
              jumpTo(st);
            }}
            style={{
              background: boardStation === st.id ? '#1e3a8a' : '#162033',
              color: '#e2e8f0',
              border: '1px solid #334155',
              borderRadius: 6,
              padding: '4px 9px',
              cursor: 'pointer',
            }}
          >
            {st.label}
          </button>
        ))}
      </div>

      {boardOpen && (
        <div
          style={{
            position: 'absolute',
            top: 64,
            right: 12,
            width: 310,
            maxHeight: '72vh',
            overflowY: 'auto',
            zIndex: 10,
            background: 'rgba(9,13,22,0.94)',
            color: '#e2e8f0',
            padding: 12,
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.16)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong>Station Board · {boardStation.toUpperCase()}</strong>
            <button onClick={() => setBoardOpen(false)}>Close</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {boardTrains.slice(0, 12).map((t) => (
              <button
                key={t.id || t.number}
                onClick={() => {
                  setSelected(t);
                  if (Array.isArray(t.coords)) {
                    viewRef.current = { center: t.coords, zoom: 9 };
                    mapRef.current?.flyTo({ center: t.coords, zoom: 9 });
                  }
                }}
                style={{
                  textAlign: 'left',
                  background: '#162033',
                  color: '#f8fafc',
                  border: '1px solid #334155',
                  borderRadius: 8,
                  padding: '8px 10px',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{t.name || `#${t.number}`}</strong>
                  <span style={{ color: '#38bdf8', fontSize: 12 }}>
                    {t.speedMph ? `${t.speedMph} mph` : t.status}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                  Next: {t.nextStop || 'En route'} {formatTime(t.eta) ? `· ${formatTime(t.eta)}` : ''}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {selected && (
        <div
          style={{
            position: 'absolute',
            bottom: 16,
            left: 16,
            zIndex: 10,
            minWidth: 276,
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            color: '#f8fafc',
            padding: '14px 16px',
            borderRadius: 18,
            border: '1px solid rgba(255,255,255,0.22)',
            boxShadow: '0 20px 50px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.18)',
            fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <strong>{selected.name || `Train #${selected.number}`}</strong>
            <button onClick={() => {
              setSelected(null);
              window.dispatchEvent(new CustomEvent("amtrakway:clear-follow"));
              mapRef.current?.easeTo({ pitch: 0, bearing: 0, duration: 500 });
            }}>Close</button>
          </div>
          <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 6 }}>
            Route: {selected.route || 'Northeast Corridor'}
          </div>
          <div style={{ fontSize: 12, color: '#38bdf8', marginTop: 2 }}>
            Speed: {selected.speedMph ?? '—'} mph · Delay: {selected.delayMin ?? 0} min
          </div>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
            Next stop: {selected.nextStop || 'En route'} {formatTime(selected.eta) ? `(${formatTime(selected.eta)})` : ''}
          </div>
          
          <div style={{ display: "flex", gap: 2, marginTop: 10, padding: 3, borderRadius: 12, background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.1)" }}>
            {[
              ["ride", "Ride"],
              ["top", "Top"],
              ["side", "Side"],
              ["orbit", "360°"],
            ].map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  if (selected?.id) selectedIdRef.current = selected.id;
                  setCameraView(mode);
                  cameraViewRef.current = mode;
                  followLockedRef.current = true;
                  setFollowLocked(true);
                  orbitPausedRef.current = false;
                  setOrbitPaused(false);
                }}
                style={{
                  flex: 1,
                  padding: "5px 8px",
                  fontSize: 11,
                  borderRadius: 9,
                  border: "none",
                  background: cameraView === mode ? "rgba(255,255,255,0.92)" : "transparent",
                  color: cameraView === mode ? "#0f172a" : "#cbd5e1",
                  fontWeight: cameraView === mode ? 600 : 500,
                  boxShadow: cameraView === mode ? "0 1px 4px rgba(0,0,0,0.22)" : "none",
                  cursor: "pointer",
                  transition: "all 180ms ease",
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {cameraView === "side" && (
            <div style={{ marginTop: 8, padding: "6px 8px", borderRadius: 8, background: "rgba(15,23,42,0.85)", border: "1px solid rgba(255,255,255,0.12)" }}>
              <svg viewBox="0 0 240 44" width="100%" height="40" aria-label="Side elevation consist">
                <line x1="6" y1="39" x2="234" y2="39" stroke="#475569" strokeWidth="2"/>
                <rect x="14" y="12" width="60" height="20" rx="4" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1.5"/>
                <rect x="80" y="12" width="62" height="20" rx="4" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1.5"/>
                <path d="M148 12 H208 Q224 22 208 32 H148 Z" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.5"/>
                <rect x="14" y="21" width="198" height="4" fill={selected.color || "#38bdf8"}/>
                <circle cx="32" cy="36" r="4" fill="#1e293b"/>
                <circle cx="60" cy="36" r="4" fill="#1e293b"/>
                <circle cx="96" cy="36" r="4" fill="#1e293b"/>
                <circle cx="126" cy="36" r="4" fill="#1e293b"/>
                <circle cx="166" cy="36" r="4" fill="#1e293b"/>
                <circle cx="198" cy="36" r="4" fill="#1e293b"/>
              </svg>
            </div>
          )}
          {userLocation && Array.isArray(selected.coords) && (
            <div style={{ fontSize: 12, color: '#86efac', marginTop: 2 }}>
              Distance from you: {distanceMiles(userLocation, selected.coords).toFixed(1)} mi
            </div>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        style={{ width: '100%', height: '100%', display: mode === 'webgl' ? 'block' : 'none' }}
      />
      <canvas
        ref={canvas2dRef}
        onClick={handleFallbackClick}
        style={{ width: '100%', height: '100%', display: mode === 'fallback2d' ? 'block' : 'none' }}
      />
    </div>
  );
}
