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

function toGeoJSON(trains, selectedId) {
  return {
    type: 'FeatureCollection',
    features: trains
      .filter((t) => Array.isArray(t.coords) && t.coords.length === 2)
      .map((t) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: t.coords,
        },
        properties: {
          id: t.id,
          name: t.name,
          service: t.service,
          color: t.color || '#38bdf8',
          speedMph: t.speedMph || 0,
          nextStop: t.nextStop || '',
          selected: t.id === selectedId ? 1 : 0,
        },
      })),
  };
}

export default function LiveRailMap({
  trains = [],
  selectedTrain,
  onSelectTrain,
  onRideIn3D,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const readyRef = useRef(false);
  const latestPropsRef = useRef({ trains, selectedTrain, onSelectTrain, onRideIn3D });

  useEffect(() => {
    latestPropsRef.current = { trains, selectedTrain, onSelectTrain, onRideIn3D };
  }, [trains, selectedTrain, onSelectTrain, onRideIn3D]);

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

    const initLayers = () => {
      if (readyRef.current || map.getSource('amtrak-trains')) return;
      readyRef.current = true;
      const { trains: curTrains, selectedTrain: curSel } = latestPropsRef.current;

      map.addSource('amtrak-trains', {
        type: 'geojson',
        data: toGeoJSON(curTrains, curSel?.id),
      });

      map.addLayer({
        id: 'trains-glow',
        type: 'circle',
        source: 'amtrak-trains',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], 1], 20, 10],
          'circle-color': ['get', 'color'],
          'circle-opacity': ['case', ['==', ['get', 'selected'], 1], 0.42, 0.24],
          'circle-blur': 0.7,
        },
      });

      map.addLayer({
        id: 'trains-dot',
        type: 'circle',
        source: 'amtrak-trains',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], 1], 8, 5],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': ['case', ['==', ['get', 'selected'], 1], 2.5, 1.3],
          'circle-stroke-color': '#f8fafc',
        },
      });

      map.on('mouseenter', 'trains-dot', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'trains-dot', () => {
        map.getCanvas().style.cursor = '';
      });

      map.on('click', 'trains-dot', (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        latestPropsRef.current.onSelectTrain?.(feat.properties.id);
      });

      map.on('dblclick', 'trains-dot', (e) => {
        e.preventDefault();
        const feat = e.features?.[0];
        if (!feat) return;
        latestPropsRef.current.onSelectTrain?.(feat.properties.id);
        latestPropsRef.current.onRideIn3D?.();
      });

      map.resize();
    };

    map.on('style.load', initLayers);
    map.on('load', initLayers);

    return () => {
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource('amtrak-trains');
    if (src) {
      src.setData(toGeoJSON(trains, selectedTrain?.id));
    }
  }, [trains, selectedTrain?.id]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedTrain?.coords) return;
    map.flyTo({
      center: selectedTrain.coords,
      zoom: Math.max(map.getZoom(), 6.4),
      duration: 900,
      essential: true,
    });
  }, [selectedTrain?.id]);

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#050811' }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
}
