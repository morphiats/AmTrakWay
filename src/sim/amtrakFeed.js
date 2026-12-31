import { NEC_STATIONS, buildRoutesGeoJson, buildTrainsGeoJson } from './amtrakSim.js';

const LIVE_ENDPOINT = '/api/trains';
const MAX_EXTRAPOLATION_SEC = 45;
const prevCoordsById = new Map();

function computeBearingDeg(prev, next) {
  if (!Array.isArray(prev) || !Array.isArray(next) || prev.length < 2 || next.length < 2) return null;
  const [lng1, lat1] = prev;
  const [lng2, lat2] = next;
  const dLng = lng2 - lng1;
  const dLat = lat2 - lat1;
  if (Math.hypot(dLng, dLat) < 1e-6) return null;
  return (Math.atan2(dLng, dLat) * 180) / Math.PI;
}

function buildSimSnapshot(source = 'sim-fallback') {
  const nowSec = Date.now() / 1000;
  const simGeo = buildTrainsGeoJson(nowSec);
  return {
    source,
    updatedAt: Date.now(),
    trains: (simGeo.features || []).map((f, idx) => ({
      id: f.properties?.id || `sim-${idx}`,
      number: f.properties?.number || f.properties?.id || `SIM${idx + 1}`,
      name: f.properties?.name || `Virtual Train #${idx + 1}`,
      route: f.properties?.route || 'Northeast Corridor (Sim)',
      color: f.properties?.color || '#f59e0b',
      coords: f.geometry.coordinates,
      heading: f.properties?.heading ?? null,
      speedMph: f.properties?.speedMph ?? 110,
      delayMin: f.properties?.delayMin ?? 0,
      status: source === 'virtual' ? 'Virtual Sim' : 'Simulated',
      nextStop: f.properties?.nextStop || '30th St',
      eta: f.properties?.eta || 'In transit',
      stops: f.properties?.stops || [],
    })),
    stations: NEC_STATIONS,
  };
}

export async function fetchAmtrakSnapshot(signal, mode = 'live') {
  if (mode === 'virtual') {
    return buildSimSnapshot('virtual');
  }

  try {
    const res = await fetch(LIVE_ENDPOINT, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    if (!payload?.ok || !Array.isArray(payload.trains) || payload.trains.length === 0) {
      throw new Error('Empty live feed');
    }
    return {
      source: payload.source || 'live',
      updatedAt: payload.updatedAt || Date.now(),
      trains: payload.trains,
      stations: payload.stations || NEC_STATIONS,
    };
  } catch {
    return buildSimSnapshot('sim-fallback');
  }
}

export function interpolateTrains(snapshot, nowMs, speedMultiplier = 1, paused = false) {
  const routes = buildRoutesGeoJson();

  if (snapshot.source === 'virtual' || snapshot.source === 'sim-fallback') {
    const simGeo = buildTrainsGeoJson(nowMs / 1000);
    const routeById = new Map(
      (routes.features || []).map((r) => [r.properties?.id, r.geometry?.coordinates || []])
    );

    const features = (snapshot.trains || []).map((t, idx) => {
      const simFeat = simGeo.features?.[idx];
      const path = routeById.get(t.id) || [];
      const coords = paused
        ? t.coords
        : simFeat?.geometry?.coordinates || t.coords || [-75.1815, 39.9557];

      let heading = t.heading;
      if (!paused && path.length >= 2) {
        const [lng, lat] = coords;
        const [prevLng, prevLat] = t.coords || coords;
        const dLng = lng - prevLng;
        const dLat = lat - prevLat;
        if (Math.abs(dLng) > 1e-7 || Math.abs(dLat) > 1e-7) {
          heading = (Math.atan2(dLng, dLat) * 180) / Math.PI;
        }
      }

      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coords },
        properties: {
          ...t,
          coords,
          heading,
          speedMph: paused ? 0 : Math.round((t.speedMph || 110) * speedMultiplier),
        },
      };
    });

    for (const f of features) {
        const id = f.properties?.id || f.properties?.number;
        if (id && Array.isArray(f.geometry?.coordinates)) {
          prevCoordsById.set(id, f.geometry.coordinates);
        }
      }
      return {
      routes,
      trainsGeoJson: { type: 'FeatureCollection', features },
    };
  }

  const rawElapsed = paused
    ? 0
    : Math.max(0, (nowMs - snapshot.updatedAt) / 1000) * speedMultiplier;
  const elapsedSec = Math.min(rawElapsed, MAX_EXTRAPOLATION_SEC);

  const features = (snapshot.trains || []).map((t) => {
    const [lng, lat] = t.coords || [-75.1815, 39.9557];
    const headingRad = typeof t.heading === 'number' ? (t.heading * Math.PI) / 180 : null;
    const speed = Number(t.speedMph ?? 0);
    const shouldMove =
      headingRad !== null &&
      speed >= 5 &&
      !/predeparture/i.test(String(t.status || ''));

    const degPerSec = (Math.min(speed, 150) / 3600) * 0.012 * elapsedSec;
    const computed = computeBearingDeg(prevCoordsById.get(t.id), [lng, lat]);
    const nextCoords = shouldMove
      ? [lng + Math.sin(headingRad) * degPerSec, lat + Math.cos(headingRad) * degPerSec]
      : [lng, lat];

    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: nextCoords },
      properties: {
        ...t,
        heading: computed ?? (typeof t.heading === "number" ? t.heading : 0),
      },
    };
  });

  for (const f of features) {
        const id = f.properties?.id || f.properties?.number;
        if (id && Array.isArray(f.geometry?.coordinates)) {
          prevCoordsById.set(id, f.geometry.coordinates);
        }
      }
      return {
    routes,
    trainsGeoJson: { type: 'FeatureCollection', features },
  };
}
