import { NEC_STATIONS, buildRoutesGeoJson, buildTrainsGeoJson } from './amtrakSim.js';

const LIVE_ENDPOINT = '/api/trains';
const MAX_EXTRAPOLATION_SEC = 45;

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
      const prevCoords = t.coords || [-75.1815, 39.9557];
      const coords = paused ? prevCoords : simFeat?.geometry?.coordinates || prevCoords;

      let heading = typeof t.heading === 'number' ? t.heading : 0;
      if (!paused && path.length >= 2) {
        const dLng = coords[0] - prevCoords[0];
        const dLat = coords[1] - prevCoords[1];
        if (Math.hypot(dLng, dLat) > 1e-6) {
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
    const rawCoords = Array.isArray(t.coords) && t.coords.length === 2 ? t.coords : [-75.1815, 39.9557];
    const [lng, lat] = rawCoords;
    const speed = Number(t.speedMph ?? 0);
    const hasHeading = typeof t.heading === 'number' && Number.isFinite(t.heading);
    const shouldMove =
      hasHeading &&
      elapsedSec > 0 &&
      speed >= 5 &&
      !/predeparture/i.test(String(t.status || ''));

    let nextCoords = [lng, lat];
    if (shouldMove) {
      const headingRad = (t.heading * Math.PI) / 180;
      const degPerSec = (Math.min(speed, 150) / 3600) * 0.012 * elapsedSec;
      nextCoords = [lng + Math.sin(headingRad) * degPerSec, lat + Math.cos(headingRad) * degPerSec];
    }

    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: nextCoords },
      properties: {
        ...t,
        coords: nextCoords,
        heading: hasHeading ? t.heading : 0,
      },
    };
  });

  return {
    routes,
    trainsGeoJson: { type: 'FeatureCollection', features },
  };
}
