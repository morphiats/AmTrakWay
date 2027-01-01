import { useEffect, useState } from 'react';

const geoCache = new Map();

function formatEta(isoString) {
  if (!isoString) return null;
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return null;

  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const diffMin = Math.round((date.getTime() - Date.now()) / 60000);

  if (diffMin <= 0) return `ETA ${timeStr} · Arriving`;
  if (diffMin < 60) return `ETA ${timeStr} · in ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `ETA ${timeStr} · in ${hrs}h ${mins}m`;
}

export default function TrainTelemetryMeta({ train }) {
  const [place, setPlace] = useState('');

  const lon = Array.isArray(train?.coords) ? train.coords[0] : null;
  const lat = Array.isArray(train?.coords) ? train.coords[1] : null;

  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      setPlace('');
      return;
    }

    const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    if (geoCache.has(key)) {
      setPlace(geoCache.get(key));
      return;
    }

    let cancelled = false;
    setPlace(`${lat.toFixed(3)}°N, ${Math.abs(lon).toFixed(3)}°W`);

    fetch(
      `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&location=${lon},${lat}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const addr = data?.address;
        const city = addr?.City || addr?.Subregion || addr?.Neighborhood || '';
        const state = addr?.RegionAbbr || addr?.Region || '';
        const label = [city, state].filter(Boolean).join(', ');
        if (label) {
          geoCache.set(key, `Near ${label}`);
          setPlace(`Near ${label}`);
        }
      })
      .catch(() => {
        // Keep coordinate fallback
      });

    return () => {
      cancelled = true;
    };
  }, [lat, lon]);

  const etaLabel = formatEta(train?.nextStopEta);
  const heading = train?.heading ? `Heading ${train.heading}` : '';
  const locationText = [place, heading].filter(Boolean).join(' · ');

  if (!locationText && !etaLabel) return null;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
        marginTop: 6,
        marginBottom: 6,
        fontSize: 11.5,
        color: '#cbd5e1',
      }}
    >
      {locationText && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{ color: '#38bdf8' }}>◎</span>
          <span>{locationText}</span>
        </div>
      )}
      {etaLabel && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            color: '#93c5fd',
            fontWeight: 600,
          }}
        >
          <span>⏱</span>
          <span>{etaLabel}</span>
        </div>
      )}
    </div>
  );
}
