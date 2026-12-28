import { NEC_STATIONS, buildRoutesGeoJson, buildTrainsGeoJson } from './amtrakSim.js';

const LIVE_ENDPOINT = '/api/trains';
const MAX_EXTRAPOLATION_SEC = 45;

export async function fetchAmtrakSnapshot(signal) {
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
    const nowSec = Date.now() / 1000;
    const simGeo = buildTrainsGeoJson(nowSec);
    return {
      source: 'sim-fallback',
      updatedAt: Date.now(),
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
      stations: NEC_STATIONS,
    };
  }
}

export function interpolateTrains(snapshot, nowMs, speedMultiplier = 1, paused = false) {
  const routes = buildRoutesGeoJson();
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
      snapshot.source !== 'sim-fallback' &&
      speed >= 5 &&
      !/predeparture/i.test(String(t.status || ''));

    const degPerSec = (Math.min(speed, 150) / 3600) * 0.012 * elapsedSec;
    const nextCoords = shouldMove
      ? [lng + Math.sin(headingRad) * degPerSec, lat + Math.cos(headingRad) * degPerSec]
      : [lng, lat];

    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: nextCoords },
      properties: { ...t },
    };
  });

  return {
    routes,
    trainsGeoJson: { type: 'FeatureCollection', features },
  };
}
