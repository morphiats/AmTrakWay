import { useEffect, useMemo, useState } from 'react';
import Acela3DScene from './components/Acela3DScene';

const CORRIDOR_STOPS = [
  { code: 'NYP', name: 'New York Penn', mile: 0 },
  { code: 'NWK', name: 'Newark Penn', mile: 10 },
  { code: 'PHL', name: 'Philadelphia 30th St', mile: 91 },
  { code: 'BAL', name: 'Baltimore Penn', mile: 185 },
  { code: 'WAS', name: 'Washington Union', mile: 226 },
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
    isLive: false,
  },
];

const VIEWS = [
  { id: 'ride', label: 'Ride' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
  { id: 'orbit', label: '360°' },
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

function normalizeLiveTrains(data) {
  const rawList = Array.isArray(data)
    ? data
    : Array.isArray(data?.trains)
    ? data.trains
    : Array.isArray(data?.features)
    ? data.features.map((f) => ({ ...(f.properties || {}), id: f.id || f.properties?.id }))
    : [];

  return rawList
    .map((item, idx) => {
      const num = String(item.trainNum || item.trainNumber || item.number || item.id || idx);
      const route = item.routeName || item.route || item.service || 'Amtrak Service';
      const rawSpeed = Number(item.velocity ?? item.speed ?? item.speedMph ?? 0);
      const speedMph = Number.isFinite(rawSpeed) && rawSpeed > 0 ? Math.round(rawSpeed) : 0;
      const orig = item.origName || item.origin || '';
      const dest = item.destName || item.destination || '';
      const routeLine = orig && dest ? `${route} · ${orig} → ${dest}` : route;
      const nextStop =
        item.eventName ||
        item.nextStop ||
        dest ||
        'In Transit';
      const status =
        item.statusMsg ||
        item.trainTimely ||
        (item.delayMin > 0 ? `+${item.delayMin} min` : 'On Time');

      return {
        id: `live-${num}-${idx}`,
        number: num,
        name: `${route} ${num}`.trim(),
        service: routeLine,
        color: getRouteColor(route),
        speedMph,
        status,
        nextStop,
        isLive: true,
      };
    })
    .sort((a, b) => b.speedMph - a.speedMph);
}

export default function App() {
  const [selectedTrain, setSelectedTrain] = useState(FEATURED_FLEET[0]);
  const [cameraView, setCameraView] = useState('ride');
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0.34);
  const [liveTrains, setLiveTrains] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    const loadTrains = () => {
      fetch('/api/trains')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !data) return;
          const normalized = normalizeLiveTrains(data);
          if (normalized.length) setLiveTrains(normalized);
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

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setProgress((p) => (p >= 0.98 ? 0.08 : p + 0.0018));
    }, 100);
    return () => clearInterval(timer);
  }, [paused]);

  const filteredLiveTrains = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return liveTrains.slice(0, 60);
    return liveTrains
      .filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.service.toLowerCase().includes(q) ||
          t.nextStop.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [liveTrains, search]);

  const currentStopIdx = Math.min(
    CORRIDOR_STOPS.length - 1,
    Math.floor(progress * CORRIDOR_STOPS.length)
  );
  const displayNextStop = selectedTrain.isLive
    ? selectedTrain.nextStop
    : CORRIDOR_STOPS[Math.min(CORRIDOR_STOPS.length - 1, currentStopIdx + 1)].name;

  // Keep a gentle cruise speed in 3D if a live train is currently stopped at a platform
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
      <Acela3DScene
        cameraView={cameraView}
        accentColor={selectedTrain.color}
        speedMph={sceneSpeed}
        paused={paused}
        stationName={displayNextStop}
      />

      {/* Minimal Top Bar */}
      <header
        style={{
          position: 'fixed',
          top: 20,
          left: 20,
          right: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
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
            gap: 12,
            padding: '10px 16px',
            borderRadius: 999,
            outline: 'none',
          }}
        >
          <span style={{ fontWeight: 600, fontSize: 15, letterSpacing: '-0.02em' }}>
            AmtrakWay
          </span>
          <span style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.16)' }} />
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
            {liveTrains.length ? `${liveTrains.length} Live Trains` : 'NEC 3D Telemetry'}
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
          }}
        >
          {FEATURED_FLEET.map((train) => {
            const active = train.id === selectedTrain.id;
            return (
              <button
                key={train.id}
                type="button"
                onClick={() => setSelectedTrain(train)}
                style={{
                  border: 'none',
                  cursor: 'pointer',
                  padding: '7px 14px',
                  borderRadius: 999,
                  fontSize: 12.5,
                  fontWeight: 500,
                  letterSpacing: '-0.01em',
                  color: active ? '#050811' : '#cbd5e1',
                  background: active ? '#f8fafc' : 'transparent',
                  transition: 'all 180ms ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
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
            top: 76,
            left: 20,
            width: 340,
            maxHeight: 'calc(100vh - 280px)',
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
          </div>

          <div style={{ overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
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
                      setSelectedTrain(train);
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
          left: 20,
          bottom: 24,
          width: 318,
          padding: 20,
          borderRadius: 22,
          zIndex: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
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
              {selectedTrain.isLive ? 'Live Telemetry · ' : ''}
              {selectedTrain.service}
            </div>
            <h1
              style={{
                margin: 0,
                fontSize: 21,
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
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.03em' }}>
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

        {/* Corridor Progress Bar */}
        <div style={{ marginTop: 18 }}>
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
                transition: 'width 120ms linear',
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
            {CORRIDOR_STOPS.map((stop, idx) => (
              <span
                key={stop.code}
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
          bottom: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: 5,
          borderRadius: 999,
          zIndex: 10,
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
                padding: '9px 18px',
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 500,
                color: active ? '#050811' : '#cbd5e1',
                background: active ? '#f8fafc' : 'transparent',
                transition: 'all 180ms ease',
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
            padding: '9px 16px',
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 500,
            color: '#e2e8f0',
            background: 'rgba(255,255,255,0.08)',
          }}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
      </nav>
    </div>
  );
}
