export const NEC_STATIONS = [
  { id: 'nyp', label: 'NY Penn', coords: [-73.9935, 40.7505], zoom: 11.5 },
  { id: 'nwk', label: 'Newark', coords: [-74.1787, 40.7347], zoom: 12 },
  { id: 'phl', label: '30th St', coords: [-75.1815, 39.9557], zoom: 12 },
  { id: 'bal', label: 'Baltimore', coords: [-76.6156, 39.3072], zoom: 12 },
  { id: 'was', label: 'DC Union', coords: [-77.0064, 38.8977], zoom: 12 },
];

const TRAINS = [
  {
    id: 'acela-2151',
    name: 'Acela 2151',
    color: '#38bdf8',
    speed: 0.009,
    offset: 0.05,
    path: [
      [-73.9935, 40.7505],
      [-74.1787, 40.7347],
      [-75.1815, 39.9557],
      [-76.6156, 39.3072],
      [-77.0064, 38.8977],
    ],
  },
  {
    id: 'ner-171',
    name: 'Northeast Regional 171',
    color: '#34d399',
    speed: 0.0075,
    offset: 0.42,
    path: [
      [-77.0064, 38.8977],
      [-76.6156, 39.3072],
      [-75.1815, 39.9557],
      [-74.1787, 40.7347],
      [-73.9935, 40.7505],
    ],
  },
  {
    id: 'keystone-642',
    name: 'Keystone 642',
    color: '#fbbf24',
    speed: 0.012,
    offset: 0.71,
    path: [
      [-75.1815, 39.9557],
      [-75.355, 40.012],
      [-75.545, 40.036],
      [-75.1815, 39.9557],
    ],
  },
];

function interpolatePath(path, t) {
  const segs = path.length - 1;
  const scaled = (((t % 1) + 1) % 1) * segs;
  const i = Math.min(segs - 1, Math.floor(scaled));
  const frac = scaled - i;
  const [x1, y1] = path[i];
  const [x2, y2] = path[i + 1];
  return [x1 + (x2 - x1) * frac, y1 + (y2 - y1) * frac];
}

export function buildRoutesGeoJson() {
  return {
    type: 'FeatureCollection',
    features: TRAINS.map((train) => ({
      type: 'Feature',
      properties: { id: train.id, color: train.color },
      geometry: { type: 'LineString', coordinates: train.path },
    })),
  };
}

export function buildTrainsGeoJson(nowSec) {
  return {
    type: 'FeatureCollection',
    features: TRAINS.map((train) => ({
      type: 'Feature',
      properties: { id: train.id, name: train.name, color: train.color },
      geometry: {
        type: 'Point',
        coordinates: interpolatePath(train.path, nowSec * train.speed + train.offset),
      },
    })),
  };
}
