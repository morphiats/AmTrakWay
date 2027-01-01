import { useMemo, useState } from 'react';

const STATION_ALIASES = {
  nyp: ['nyp', 'nyc', 'new york', 'penn'],
  nyc: ['nyp', 'nyc', 'new york', 'penn'],
  phl: ['phl', 'philly', 'philadelphia', '30th'],
  philly: ['phl', 'philly', 'philadelphia', '30th'],
  was: ['was', 'dc', 'washington', 'union'],
  dc: ['was', 'dc', 'washington', 'union'],
  bos: ['bos', 'boston', 'south station'],
  nwk: ['nwk', 'newark'],
  bal: ['bal', 'baltimore'],
  bwi: ['bwi', 'baltimore airport'],
  wil: ['wil', 'wilmington'],
  tre: ['tre', 'trenton'],
  nhv: ['nhv', 'new haven'],
  pvd: ['pvd', 'providence'],
  chi: ['chi', 'chicago'],
};

const QUICK_STATIONS = [
  { code: 'NYP', label: 'New York Penn', match: STATION_ALIASES.nyp },
  { code: 'PHL', label: 'Philadelphia 30th St', match: STATION_ALIASES.phl },
  { code: 'WAS', label: 'Washington Union', match: STATION_ALIASES.was },
  { code: 'BOS', label: 'Boston South', match: STATION_ALIASES.bos },
  { code: 'NWK', label: 'Newark Penn', match: STATION_ALIASES.nwk },
  { code: 'BAL', label: 'Baltimore Penn', match: STATION_ALIASES.bal },
  { code: 'CHI', label: 'Chicago Union', match: STATION_ALIASES.chi },
];

function expandTerms(raw) {
  const clean = raw.trim().toLowerCase();
  if (!clean) return [];
  return STATION_ALIASES[clean] || [clean];
}

function haversineMiles(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseRouteQuery(query) {
  const match = query.trim().match(/^(.+?)\s+(?:to|->|→|-)\s+(.+)$/i);
  if (!match) return null;
  const from = match[1].trim();
  const to = match[2].trim();
  if (!from || !to) return null;
  return { from, to, fromTerms: expandTerms(from), toTerms: expandTerms(to) };
}

function trainMatchesRoute(train, route) {
  const stops = Array.isArray(train.stops) ? train.stops.map((s) => String(s).toLowerCase()) : [];
  const haystack = [train.nextStop, train.service, train.name, ...stops]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const hasFrom = route.fromTerms.some((term) => haystack.includes(term));
  const hasTo = route.toTerms.some((term) => haystack.includes(term));
  if (!hasFrom || !hasTo) return false;

  if (stops.length >= 2) {
    const fromIdx = stops.findIndex((s) => route.fromTerms.some((t) => s.includes(t)));
    const toIdx = stops.findIndex((s) => route.toTerms.some((t) => s.includes(t)));
    if (fromIdx !== -1 && toIdx !== -1 && fromIdx > toIdx) {
      return false;
    }
  }
  return true;
}

function trainMatchesStation(train, query, quickPreset) {
  const haystack = [
    train.nextStop,
    train.service,
    train.name,
    ...(Array.isArray(train.stops) ? train.stops : []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (quickPreset) {
    return quickPreset.match.some((term) => haystack.includes(term));
  }
  if (!query) return true;
  const terms = expandTerms(query);
  return terms.some((term) => haystack.includes(term));
}

export default function StationBoard({ trains = [], onSelectTrain, onClose }) {
  const [selectedCode, setSelectedCode] = useState('NYP');
  const [search, setSearch] = useState('');
  const [userCoords, setUserCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [nearMeMode, setNearMeMode] = useState(false);

  const routeQuery = useMemo(() => parseRouteQuery(search), [search]);

  const activePreset = useMemo(
    () =>
      search.trim() || nearMeMode
        ? null
        : QUICK_STATIONS.find((s) => s.code === selectedCode) || null,
    [selectedCode, search, nearMeMode]
  );

  const handleNearMe = () => {
    if (userCoords) {
      setNearMeMode((v) => !v);
      return;
    }
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setNearMeMode(true);
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const matchingTrains = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = trains.filter((t) => {
      if (routeQuery) return trainMatchesRoute(t, routeQuery);
      if (q) return trainMatchesStation(t, q, null);
      if (nearMeMode) return Array.isArray(t.coords) && t.coords.length === 2;
      return trainMatchesStation(t, '', activePreset);
    });

    const withDist = filtered.map((t) => {
      let distanceMi = null;
      if (userCoords && Array.isArray(t.coords) && t.coords.length === 2) {
        const [lon, lat] = t.coords;
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          distanceMi = haversineMiles(userCoords.lat, userCoords.lon, lat, lon);
        }
      }
      return { ...t, distanceMi };
    });

    return withDist.sort((a, b) => {
      if (userCoords && (nearMeMode || routeQuery || q)) {
        const da = a.distanceMi ?? Number.POSITIVE_INFINITY;
        const db = b.distanceMi ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
      }
      return (b.speedMph || 0) - (a.speedMph || 0);
    });
  }, [trains, search, routeQuery, activePreset, nearMeMode, userCoords]);

  const footerLabel = routeQuery
    ? `${routeQuery.from.toUpperCase()} → ${routeQuery.to.toUpperCase()}${userCoords ? ' · Nearest first' : ''}`
    : nearMeMode
      ? 'Nearest live trains'
      : activePreset
        ? activePreset.label
        : `Search: "${search.trim()}"`;

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        bottom: 78,
        right: 20,
        zIndex: 30,
        width: 'min(360px, calc(100vw - 40px))',
        height: 'min(440px, 58vh)',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 18,
        background: 'rgba(10, 15, 28, 0.9)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
        color: '#f8fafc',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '12px 14px 10px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '-0.01em' }}>
            Station & Route Search
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: 'rgba(255, 255, 255, 0.08)',
              color: '#cbd5e1',
              borderRadius: 999,
              padding: '3px 9px',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Try 'PHL to NYC', 'DC to NY', or any station..."
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '7px 10px',
            borderRadius: 10,
            border: '1px solid rgba(255, 255, 255, 0.12)',
            background: 'rgba(15, 23, 42, 0.85)',
            color: '#f8fafc',
            fontSize: 12,
            outline: 'none',
          }}
        />

        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleNearMe}
            style={{
              border: 'none',
              cursor: 'pointer',
              padding: '4px 9px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              background: nearMeMode ? '#38bdf8' : 'rgba(56, 189, 248, 0.16)',
              color: nearMeMode ? '#050811' : '#7dd3fc',
            }}
          >
            {locating ? 'Locating…' : '◎ Near Me'}
          </button>

          {QUICK_STATIONS.map((st) => {
            const active = !search.trim() && !nearMeMode && selectedCode === st.code;
            return (
              <button
                key={st.code}
                type="button"
                onClick={() => {
                  setSearch('');
                  setNearMeMode(false);
                  setSelectedCode(st.code);
                }}
                style={{
                  border: 'none',
                  cursor: 'pointer',
                  padding: '4px 9px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 600,
                  background: active ? '#f8fafc' : 'rgba(255, 255, 255, 0.08)',
                  color: active ? '#050811' : '#cbd5e1',
                }}
              >
                {st.code}
              </button>
            );
          })}
        </div>
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'scroll',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'thin',
          scrollbarColor: 'rgba(148, 163, 184, 0.5) transparent',
          padding: 8,
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
        }}
      >
        {matchingTrains.length === 0 ? (
          <div style={{ padding: 18, textAlign: 'center', fontSize: 12, color: '#94a3b8' }}>
            No active trains currently matching this route or station.
          </div>
        ) : (
          matchingTrains.map((train) => (
            <button
              key={train.id}
              type="button"
              onClick={() => {
                onSelectTrain?.(train.id);
                onClose?.();
              }}
              style={{
                border: '1px solid rgba(255, 255, 255, 0.07)',
                background: 'rgba(255, 255, 255, 0.04)',
                borderRadius: 12,
                padding: '9px 11px',
                color: '#f8fafc',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                textAlign: 'left',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: train.color || '#38bdf8',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {train.name}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: '#94a3b8',
                    marginTop: 2,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Next: {train.nextStop || 'En route'}
                  {train.distanceMi != null ? ` · ${train.distanceMi.toFixed(1)} mi away` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0' }}>
                  {train.speedMph || 0} mph
                </div>
                <div style={{ fontSize: 10, color: '#34d399' }}>
                  {train.status || 'Active'}
                </div>
              </div>
            </button>
          ))
        )}
      </div>

      <div
        style={{
          padding: '7px 14px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          fontSize: 10.5,
          color: '#94a3b8',
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        <span>{footerLabel}</span>
        <span>{matchingTrains.length} live</span>
      </div>
    </div>
  );
}
