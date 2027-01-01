import { useEffect, useMemo, useState } from 'react';
import Acela3DScene from './components/Acela3DScene';
import LiveRailMap from './components/LiveRailMap';
import CommuterBar, { getTrainKey } from './components/CommuterBar';
import TrainTelemetryMeta from './components/TrainTelemetryMeta';
import { Analytics } from '@vercel/analytics/react';

const CORRIDOR_STOPS = [
  { code: 'NYP', name: 'New York Penn' },
  { code: 'NWK', name: 'Newark Penn' },
  { code: 'PHL', name: 'Philadelphia 30th St' },
  { code: 'BAL', name: 'Baltimore Penn' },
  { code: 'WAS', name: 'Washington Union' },
];

const FEATURED_FLEET = [
  {
    id: 'acela-2151',
    number: '2151',
    name: 'Acela 2151',
    service: 'Acela Express · Northeast Corridor',
    color: '#38bdf8',
    speedMph: 148,
    status: 'On Time',
    nextStop: 'Philadelphia 30th St',
    coords: [-75.182, 39.9557],
    stops: CORRIDOR_STOPS,
    liveProgress: null,
    isLive: false,
  },
  {
    id: 'ner-171',
    number: '171',
    name: 'Northeast Regional 171',
    service: 'Regional · Boston → Roanoke',
    color: '#34d399',
    speedMph: 118,
    status: 'On Time',
    nextStop: 'Baltimore Penn',
    coords: [-76.6157, 39.3074],
    stops: CORRIDOR_STOPS,
    liveProgress: null,
    isLive: false,
  },
  {
    id: 'keystone-642',
    number: '642',
    name: 'Keystone 642',
    service: 'Keystone Service · Harrisburg → NYP',
    color: '#fbbf24',
    speedMph: 110,
    status: 'On Time',
    nextStop: 'Washington Union',
    coords: [-77.0064, 38.8971],
    stops: CORRIDOR_STOPS,
    liveProgress: null,
    isLive: false,
  },
];

const VIEWS = [
  { id: 'ride', label: 'Ride' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
  { id: 'orbit', label: '360°' },
  { id: 'map', label: 'Map' },
];

const glass = {
  background: 'rgba(10, 15, 28, 0.66)',
  backdropFilter: 'blur(24px) saturate(160%)',
  WebkitBackdropFilter: 'blur(24px) saturate(160%)',
  border: '1px solid rgba(255, 255, 255, 0.11)',
  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
};

function getRouteColor(routeName = '') {
  const r = routeName.toLowerCase();
  if (r.includes('acela')) return '#38bdf8';
  if (r.includes('regional')) return '#34d399';
  if (r.includes('keystone')) return '#fbbf24';
  if (r.includes('silver') || r.includes('empire') || r.includes('zephyr')) return '#a78bfa';
  return '#60a5fa';
}

function sampleStops(stops) {
  if (!Array.isArray(stops) || stops.length < 2) return CORRIDOR_STOPS;
  const picks =
    stops.length <= 5
      ? stops
      : [
          stops[0],
          stops[Math.floor(stops.length * 0.25)],
          stops[Math.floor(stops.length * 0.5)],
          stops[Math.floor(stops.length * 0.75)],
          stops[stops.length - 1],
        ];
  return picks.map((s, i) => ({
    code: (s.code || s.name || `S${i + 1}`).slice(0, 4).toUpperCase(),
    name: s.name || s.code || `Stop ${i + 1}`,
  }));
}

function computeLiveProgress(stops) {
  if (!Array.isArray(stops) || stops.length < 2) return 0.5;
  const departedCount = stops.filter((s) => /departed/i.test(s.status || '')).length;
  return Math.max(0.05, Math.min(0.98, departedCount / (stops.length - 1)));
}

function normalizeLiveTrains(data) {
  const rawList = Array.isArray(data?.trains) ? data.trains : [];

  return rawList
    .map((item, idx) => {
      const route = item.route || 'Amtrak';
      const stops = Array.isArray(item.stops) ? item.stops : [];
      const orig = stops[0]?.name || '';
      const dest = stops[stops.length - 1]?.name || '';
      const routeLine = orig && dest && orig !== dest ? `${route} · ${orig} → ${dest}` : route;
      const speedMph = Number.isFinite(item.speedMph) && item.speedMph > 0 ? item.speedMph : 0;
      const delayMin = Number.isFinite(item.delayMin) ? item.delayMin : 0;
      const status = delayMin > 0 ? `+${delayMin} min` : 'On Time';

      return {
        id: `live-${item.id || item.number}-${idx}`,
        number: String(item.number || item.id || ''),
        name: item.name || `${route} #${item.number || ''}`.trim(),
        service: routeLine,
        color: getRouteColor(route),
        speedMph,
        status,
        nextStop: item.nextStop || dest || 'En route',
        coords: Array.isArray(item.coords) && item.coords.length === 2 ? item.coords : null,
        nextStopEta: item.nextStopEta || null,
        heading: item.heading || null,
        stops: sampleStops(stops),
        liveProgress: computeLiveProgress(stops),
        isLive: true,
      };
    })
    .sort((a, b) => b.speedMph - a.speedMph);
}

export default function App() {
  const [selectedId, setSelectedId] = useState(FEATURED_FLEET[0].id);
  const [cameraView, setCameraView] = useState('ride');
  const [paused, setPaused] = useState(false);
  const [simProgress, setSimProgress] = useState(0.34);
  const [liveTrains, setLiveTrains] = useState([]);
  const [feedMeta, setFeedMeta] = useState({ source: 'amtraker-v3', updatedAt: null });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [routeFilter, setRouteFilter] = useState('all');
  const [, setClockTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setClockTick((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const getAutoTimeOfDay = () => {
    const hr = new Date().getHours();
    if (hr >= 6 && hr < 17) return 'day';
    if ((hr >= 17 && hr < 19) || (hr >= 5 && hr < 6)) return 'sunset';
    return 'night';
  };

  const activeTimeOfDay = getAutoTimeOfDay();
  const [pinnedKey, setPinnedKey] = useState(() => {
    try {
      return localStorage.getItem('amtrakway_pinned_train') || '';
    } catch {
      return '';
    }
  });
  const [initialLinkApplied, setInitialLinkApplied] = useState(false);

  useEffect(() => {
    if (initialLinkApplied || liveTrains.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const target = (params.get('train') || pinnedKey || '').trim().toLowerCase();
    if (target) {
      const match = liveTrains.find(
        (t) =>
          t.id.toLowerCase() === target ||
          getTrainKey(t).toLowerCase() === target ||
          t.name.toLowerCase().includes(target)
      );
      if (match) {
        setSelectedId(match.id);
      }
    }
    setInitialLinkApplied(true);
  }, [liveTrains, initialLinkApplied, pinnedKey]);

  const handleTogglePin = () => {
    const key = getTrainKey(selectedTrain);
    const next = pinnedKey === key ? '' : key;
    setPinnedKey(next);
    try {
      if (next) localStorage.setItem('amtrakway_pinned_train', next);
      else localStorage.removeItem('amtrakway_pinned_train');
    } catch {
      // ignore storage errors
    }
  };
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    let active = true;
    const loadTrains = () => {
      fetch('/api/trains')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !data?.ok) return;
          const normalized = normalizeLiveTrains(data);
          if (normalized.length) {
            setLiveTrains(normalized);
            setFeedMeta({
              source: data.source || 'amtraker-v3',
              updatedAt: data.updatedAt || Date.now(),
            });
          }
        })
        .catch(() => {});
    };
    loadTrains();
    const poll = setInterval(loadTrains, 30000);
    return () => {
      active = false;
      clearInterval(poll);
    };
  }, []);

  // Resolve selected train from either featured fleet or auto-synced live trains
  const selectedTrain = useMemo(() => {
    return (
      FEATURED_FLEET.find((t) => t.id === selectedId) ||
      liveTrains.find((t) => t.id === selectedId) ||
      FEATURED_FLEET[0]
    );
  }, [selectedId, liveTrains]);

  // Only advance simulated progress bar for featured demo trains
  useEffect(() => {
    if (paused || selectedTrain.isLive) return;
    const timer = setInterval(() => {
      setSimProgress((p) => (p >= 0.98 ? 0.08 : p + 0.0018));
    }, 100);
    return () => clearInterval(timer);
  }, [paused, selectedTrain.isLive]);

  const filteredLiveTrains = useMemo(() => {
    const q = search.trim().toLowerCase();
    return liveTrains.filter((t) => {
      const text = `${t.name} ${t.service} ${t.nextStop}`.toLowerCase();
      if (routeFilter === 'acela' && !text.includes('acela')) return false;
      if (routeFilter === 'regional' && !text.includes('regional')) return false;
      if (routeFilter === 'keystone' && !text.includes('keystone')) return false;
      if (
        routeFilter === 'long' &&
        (text.includes('acela') || text.includes('regional') || text.includes('keystone'))
      ) {
        return false;
      }
      if (!q) return true;
      return text.includes(q);
    });
  }, [liveTrains, search, routeFilter]);

  const activeStops =
    selectedTrain.stops && selectedTrain.stops.length >= 2
      ? selectedTrain.stops
      : CORRIDOR_STOPS;

  const progress = selectedTrain.isLive
    ? selectedTrain.liveProgress ?? 0.5
    : simProgress;

  const currentStopIdx = Math.min(
    activeStops.length - 1,
    Math.floor(progress * activeStops.length)
  );
  const displayNextStop = selectedTrain.isLive
    ? selectedTrain.nextStop
    : activeStops[Math.min(activeStops.length - 1, currentStopIdx + 1)].name;

  const sceneSpeed = selectedTrain.speedMph > 0 ? selectedTrain.speedMph : 18;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", Inter, system-ui, sans-serif',
        color: '#f8fafc',
        userSelect: 'none',
        overflow: 'hidden',
      }}
    >
      <Analytics />
      <CommuterBar
        train={selectedTrain}
        trains={liveTrains}
        isPinned={Boolean(pinnedKey) && getTrainKey(selectedTrain) === pinnedKey}
        onTogglePin={handleTogglePin}
        onSelectTrain={(id) => setSelectedId(id)}
      />

      {cameraView === 'map' ? (
        <LiveRailMap
          trains={liveTrains}
          selectedTrain={selectedTrain}
          onSelectTrain={(id) => setSelectedId(id)}
          onRideIn3D={() => setCameraView('ride')}
        />
      ) : (
        <Acela3DScene
          timeOfDay={activeTimeOfDay}
          cameraView={cameraView}
          accentColor={selectedTrain.color}
          speedMph={sceneSpeed}
          paused={paused}
          stationName={displayNextStop}
        />
      )}

      {/* Minimal Top Bar */}
      <header
        style={{
          position: 'fixed',
          top: isMobile ? 12 : 20,
          left: isMobile ? 12 : 20,
          right: isMobile ? 12 : 20,
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          alignItems: isMobile ? 'stretch' : 'center',
          justifyContent: 'space-between',
          gap: isMobile ? 8 : 12,
          pointerEvents: 'none',
          zIndex: 20,
        }}
      >
        <button
          type="button"
          onClick={() => setDrawerOpen((o) => !o)}
          style={{
            ...glass,
            pointerEvents: 'auto',
            cursor: 'pointer',
            color: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: isMobile ? 'space-between' : 'flex-start',
            gap: 12,
            padding: isMobile ? '9px 14px' : '10px 16px',
            borderRadius: 999,
            outline: 'none',
          }}
        >
          <span style={{ fontWeight: 600, fontSize: 15, letterSpacing: '-0.02em' }}><span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><img src="/logo-icon.png" alt="AmtrakWay" style={{ width: 30, height: 30, borderRadius: 8, objectFit: "cover", flexShrink: 0, filter: "drop-shadow(0 0 6px rgba(56, 189, 248, 0.55))" }} /><span>AmtrakWay</span></span></span>
          {!isMobile && (
            <span style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.16)' }} />
          )}
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: drawerOpen ? '#f8fafc' : '#94a3b8',
              fontWeight: 500,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: '#34d399',
                boxShadow: '0 0 10px #34d399',
              }}
            />
            {liveTrains.length ? `${liveTrains.length} Live Trains` : 'Connecting feed…'}
            <span style={{ fontSize: 10, opacity: 0.7, marginLeft: 2 }}>
              {drawerOpen ? '▲' : '▼'}
            </span>
          </span>
        </button>

        {/* Sleek Featured Fleet Switcher */}
        <div
          style={{
            ...glass,
            pointerEvents: 'auto',
            display: 'flex',
            gap: 4,
            padding: 4,
            borderRadius: 999,
            overflowX: 'auto',
            maxWidth: '100%',
          }}
        >
          {FEATURED_FLEET.map((train) => {
            const active = train.id === selectedTrain.id;
            return (
              <button
                key={train.id}
                type="button"
                onClick={() => setSelectedId(train.id)}
                style={{
                  border: 'none',
                  cursor: 'pointer',
                  padding: isMobile ? '6px 11px' : '7px 14px',
                  borderRadius: 999,
                  fontSize: isMobile ? 11.5 : 12.5,
                  fontWeight: 500,
                  letterSpacing: '-0.01em',
                  color: active ? '#050811' : '#cbd5e1',
                  background: active ? '#f8fafc' : 'transparent',
                  transition: 'all 180ms ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: train.color,
                  }}
                />
                {train.name}
              </button>
            );
          })}
        </div>
      </header>

      {/* Frosted-Glass Live Trains Drawer */}
      {drawerOpen && (
        <aside
          style={{
            ...glass,
            position: 'fixed',
            top: isMobile ? 106 : 76,
            left: isMobile ? 12 : 20,
            right: isMobile ? 12 : 'auto',
            width: isMobile ? 'auto' : 344,
            height: isMobile ? '52vh' : 'min(500px, calc(100vh - 280px))',
            borderRadius: 22,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            zIndex: 25,
          }}
        >
          <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search train #, route, or city..."
              style={{
                width: '100%',
                boxSizing: 'border-box',
                background: 'rgba(255,255,255,0.07)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 12,
                padding: '9px 12px',
                color: '#f8fafc',
                fontSize: 13,
                outline: 'none',
              }}
            />
            <div style={{ display: 'flex', gap: 6, marginTop: 10, overflowX: 'auto' }}>
              {[
                { id: 'all', label: 'All' },
                { id: 'acela', label: 'Acela' },
                { id: 'regional', label: 'Regional' },
                { id: 'keystone', label: 'Keystone' },
                { id: 'long', label: 'Other' },
              ].map((chip) => {
                const active = routeFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setRouteFilter(chip.id)}
                    style={{
                      border: 'none',
                      cursor: 'pointer',
                      padding: '5px 10px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 500,
                      color: active ? '#050811' : '#cbd5e1',
                      background: active ? '#f8fafc' : 'rgba(255,255,255,0.08)',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginTop: 8,
                fontSize: 11,
                color: '#64748b',
              }}
            >
              <span>
                Showing {filteredLiveTrains.length} of {liveTrains.length} · {feedMeta.source} · Unofficial tracker
              </span>
              <span>
                {feedMeta.updatedAt
                  ? `Synced ${new Date(feedMeta.updatedAt).toLocaleTimeString([], {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}`
                  : 'Syncing…'}
              </span>
            </div>
          </div>

          <div
            onWheel={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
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
              gap: 4,
            }}
          >
            {filteredLiveTrains.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: '#94a3b8' }}>
                {liveTrains.length === 0 ? 'Loading live Amtrak feed…' : 'No matching trains'}
              </div>
            ) : (
              filteredLiveTrains.map((train) => {
                const active = train.id === selectedTrain.id;
                return (
                  <button
                    key={train.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(train.id);
                      setDrawerOpen(false);
                    }}
                    style={{
                      border: 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: 14,
                      background: active ? 'rgba(255,255,255,0.14)' : 'transparent',
                      color: '#f8fafc',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      transition: 'background 150ms ease',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          fontSize: 13.5,
                          fontWeight: 600,
                          letterSpacing: '-0.01em',
                        }}
                      >
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: train.color,
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {train.name}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: '#94a3b8',
                          marginTop: 2,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {train.service}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>
                        {train.speedMph} <span style={{ fontSize: 10.5, color: '#94a3b8' }}>mph</span>
                      </div>
                      <div style={{ fontSize: 10.5, color: '#34d399' }}>{train.status}</div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Left Journey Card */}
      <aside
        style={{
          ...glass,
          position: 'fixed',
          left: isMobile ? 12 : 20,
          right: isMobile ? 12 : 'auto',
          bottom: isMobile ? 76 : 24,
          width: isMobile ? 'auto' : 322,
          padding: isMobile ? 16 : 20,
          borderRadius: 22,
          zIndex: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: selectedTrain.color,
                marginBottom: 4,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {selectedTrain.isLive ? 'Live GPS · ' : ''}
              {selectedTrain.service}
            </div>
            <h1
              style={{
                margin: 0,
                fontSize: isMobile ? 19 : 21,
                fontWeight: 600,
                letterSpacing: '-0.03em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {selectedTrain.name}
            </h1>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: isMobile ? 20 : 22, fontWeight: 600, letterSpacing: '-0.03em' }}>
              {paused ? 0 : selectedTrain.speedMph}
              <span style={{ fontSize: 12, fontWeight: 500, color: '#94a3b8', marginLeft: 3 }}>
                mph
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: '#34d399', fontWeight: 500 }}>
              {selectedTrain.status}
            </div>
          </div>
        </div>

        {/* Dynamic Route Progress Bar */}
        <div style={{ marginTop: isMobile ? 14 : 18 }}>
          <TrainTelemetryMeta train={selectedTrain} />
            <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              color: '#94a3b8',
              marginBottom: 8,
            }}
          >
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Next: {displayNextStop}
            </span>
            <span style={{ color: '#e2e8f0', fontWeight: 500, marginLeft: 8 }}>
              {Math.round(progress * 100)}%
            </span>
          </div>
          <div
            style={{
              height: 4,
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.12)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progress * 100}%`,
                height: '100%',
                borderRadius: 999,
                background: selectedTrain.color,
                boxShadow: `0 0 12px ${selectedTrain.color}`,
                transition: 'width 180ms ease',
              }}
            />
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 10,
              fontSize: 11,
              fontWeight: 500,
              color: '#64748b',
            }}
          >
            {activeStops.map((stop, idx) => (
              <span
                key={`${stop.code}-${idx}`}
                style={{
                  color: idx <= currentStopIdx ? '#e2e8f0' : '#64748b',
                  transition: 'color 200ms ease',
                }}
              >
                {stop.code}
              </span>
            ))}
          </div>
        </div>
      </aside>

      {/* Bottom Segmented Camera Dock */}
      <nav
        style={{
          ...glass,
          position: 'fixed',
          bottom: isMobile ? 14 : 24,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: isMobile ? 2 : 4,
          padding: isMobile ? 4 : 5,
          borderRadius: 999,
          zIndex: 10,
          maxWidth: 'calc(100vw - 24px)',
        }}
      >
        {VIEWS.map((view) => {
          const active = cameraView === view.id;
          return (
            <button
              key={view.id}
              type="button"
              onClick={() => setCameraView(view.id)}
              style={{
                border: 'none',
                cursor: 'pointer',
                padding: isMobile ? '8px 13px' : '9px 18px',
                borderRadius: 999,
                fontSize: isMobile ? 12 : 13,
                fontWeight: 500,
                color: active ? '#050811' : '#cbd5e1',
                background: active ? '#f8fafc' : 'transparent',
                transition: 'all 180ms ease',
                whiteSpace: 'nowrap',
              }}
            >
              {view.label}
            </button>
          );
        })}
        <span style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.14)', margin: '0 4px' }} />
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          style={{
            border: 'none',
            cursor: 'pointer',
            padding: isMobile ? '8px 12px' : '9px 16px',
            borderRadius: 999,
            fontSize: isMobile ? 12 : 13,
            fontWeight: 500,
            color: '#e2e8f0',
            background: 'rgba(255,255,255,0.08)',
            whiteSpace: 'nowrap',
          }}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
      </nav>
    </div>
  );
}
