import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const DARK_RASTER_STYLE = {
  version: 8,
  sources: {
    'esri-dark-base': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
    },
    'esri-dark-labels': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
    },
  },
  layers: [
    {
      id: 'esri-dark-base-layer',
      type: 'raster',
      source: 'esri-dark-base',
      minzoom: 0,
      maxzoom: 16,
    },
    {
      id: 'esri-dark-labels-layer',
      type: 'raster',
      source: 'esri-dark-labels',
      minzoom: 0,
      maxzoom: 16,
    },
  ],
};

export default function LiveRailMap({
  trains = [],
  selectedTrain,
  onSelectTrain,
  onRideIn3D,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const latestCallbacksRef = useRef({ onSelectTrain, onRideIn3D });

  useEffect(() => {
    latestCallbacksRef.current = { onSelectTrain, onRideIn3D };
  }, [onSelectTrain, onRideIn3D]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const MapClass = maplibregl.Map || maplibregl.default?.Map;
    if (!MapClass) return;

    const initialCenter = selectedTrain?.coords || [-75.1652, 39.9526];
    const map = new MapClass({
      container,
      style: DARK_RASTER_STYLE,
      center: initialCenter,
      zoom: selectedTrain?.coords ? 6.2 : 4.2,
      attributionControl: false,
    });
    mapRef.current = map;

    map.on('load', () => map.resize());

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Render glowing DOM markers for all live trains + selected train
  useEffect(() => {
    const map = mapRef.current;
    const MarkerClass = maplibregl.Marker || maplibregl.default?.Marker;
    if (!map || !MarkerClass) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const list = [...trains];
    if (
      selectedTrain?.coords &&
      !list.some((t) => t.id === selectedTrain.id)
    ) {
      list.push(selectedTrain);
    }

    const nextMarkers = [];
    for (const train of list) {
      if (!Array.isArray(train.coords) || train.coords.length !== 2) continue;
      const [lon, lat] = train.coords;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;

      const isSelected = train.id === selectedTrain?.id;
      const color = train.color || '#38bdf8';

      const el = document.createElement('button');
      el.type = 'button';
      el.title = `${train.name} · ${train.speedMph || 0} mph`;
      el.style.cssText = isSelected
        ? `
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 4px 10px;
            border-radius: 999px;
            border: 2px solid #f8fafc;
            background: rgba(10, 15, 28, 0.92);
            color: #f8fafc;
            font-size: 11px;
            font-weight: 600;
            letter-spacing: -0.01em;
            white-space: nowrap;
            cursor: pointer;
            box-shadow: 0 0 18px ${color}, 0 4px 12px rgba(0,0,0,0.6);
            z-index: 10;
          `
        : `
            width: 11px;
            height: 11px;
            padding: 0;
            border-radius: 50%;
            border: 1.5px solid #f8fafc;
            background: ${color};
            cursor: pointer;
            box-shadow: 0 0 10px ${color};
          `;

      if (isSelected) {
        const dot = document.createElement('span');
        dot.style.cssText = `
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: ${color};
          box-shadow: 0 0 8px ${color};
          flex-shrink: 0;
        `;
        const label = document.createElement('span');
        label.textContent = train.name;
        el.appendChild(dot);
        el.appendChild(label);
      }

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        latestCallbacksRef.current.onSelectTrain?.(train.id);
      });
      el.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        latestCallbacksRef.current.onSelectTrain?.(train.id);
        latestCallbacksRef.current.onRideIn3D?.();
      });

      const marker = new MarkerClass({ element: el, anchor: 'center' })
        .setLngLat([lon, lat])
        .addTo(map);
      nextMarkers.push(marker);
    }

    markersRef.current = nextMarkers;
  }, [trains, selectedTrain?.id]);

  // Smoothly fly to newly selected train
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedTrain?.coords) return;
    map.flyTo({
      center: selectedTrain.coords,
      zoom: Math.max(map.getZoom(), 6.4),
      duration: 850,
      essential: true,
    });
  }, [selectedTrain?.id]);

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#050811' }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
}
