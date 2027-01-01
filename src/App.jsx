import { useEffect, useState } from 'react';
import Acela3DScene from './components/Acela3DScene';

const CORRIDOR_STOPS = [
  { code: 'NYP', name: 'New York Penn', mile: 0 },
  { code: 'NWK', name: 'Newark Penn', mile: 10 },
  { code: 'PHL', name: 'Philadelphia 30th St', mile: 91 },
  { code: 'BAL', name: 'Baltimore Penn', mile: 185 },
  { code: 'WAS', name: 'Washington Union', mile: 226 },
];

const FLEET = [
  {
    id: 'acela-2151',
    number: '2151',
    name: 'Acela 2151',
    service: 'Acela Express · Northeast Corridor',
    color: '#38bdf8',
    speedMph: 148,
    delayMin: 0,
    stopIndex: 1,
    eta: '14 min to Philadelphia 30th St',
  },
  {
    id: 'ner-171',
    number: '171',
    name: 'Northeast Regional 171',
    service: 'Regional · Boston → Roanoke',
    color: '#34d399',
    speedMph: 118,
    delayMin: 2,
    stopIndex: 2,
    eta: '22 min to Baltimore Penn',
  },
  {
    id: 'keystone-642',
    number: '642',
    name: 'Keystone 642',
    service: 'Keystone Service · Harrisburg → NYP',
    color: '#fbbf24',
    speedMph: 110,
    delayMin: 0,
    stopIndex: 3,
    eta: '19 min to Washington Union',
  },
];

const VIEWS = [
  { id: 'ride', label: 'Ride' },
  { id: 'top', label: 'Top' },
  { id: 'side', label: 'Side' },
  { id: 'orbit', label: '360°' },
];

const glass = {
  background: 'rgba(10, 15, 28, 0.62)',
  backdropFilter: 'blur(24px) saturate(160%)',
  WebkitBackdropFilter: 'blur(24px) saturate(160%)',
  border: '1px solid rgba(255, 255, 255, 0.11)',
  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
};

export default function App() {
  const [selectedId, setSelectedId] = useState(FLEET[0].id);
  const [cameraView, setCameraView] = useState('ride');
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0.34);
  const [liveCount, setLiveCount] = useState(null);

  const activeTrain = FLEET.find((t) => t.id === selectedId) || FLEET[0];

  // Quietly poll your live /api/trains endpoint to display live corridor count
  useEffect(() => {
    let active = true;
    fetch('/api/trains')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const count = Array.isArray(data?.trains)
          ? data.trains.length
          : Array.isArray(data?.features)
          ? data.features.length
          : null;
        if (count) setLiveCount(count);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Advance journey progress smoothly
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setProgress((p) => (p >= 0.98 ? 0.08 : p + 0.0018));
    }, 100);
    return () => clearInterval(timer);
  }, [paused]);

  const currentStopIdx = Math.min(
    CORRIDOR_STOPS.length - 1,
    Math.floor(progress * CORRIDOR_STOPS.length)
  );
  const nextStop = CORRIDOR_STOPS[Math.min(CORRIDOR_STOPS.length - 1, currentStopIdx + 1)];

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
        accentColor={activeTrain.color}
        speedMph={activeTrain.speedMph}
        paused={paused}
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
          zIndex: 10,
        }}
      >
        <div
          style={{
            ...glass,
            pointerEvents: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '10px 16px',
            borderRadius: 999,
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
              color: '#94a3b8',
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
            {liveCount ? `${liveCount} Live Trains` : 'NEC 3D Telemetry'}
          </span>
        </div>

        {/* Sleek Fleet Switcher */}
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
          {FLEET.map((train) => {
            const active = train.id === activeTrain.id;
            return (
              <button
                key={train.id}
                type="button"
                onClick={() => setSelectedId(train.id)}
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

      {/* Left Journey Card (Subwaze / Apple Maps Style) */}
      <aside
        style={{
          ...glass,
          position: 'fixed',
          left: 20,
          bottom: 24,
          width: 310,
          padding: 20,
          borderRadius: 22,
          zIndex: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: activeTrain.color,
                marginBottom: 4,
              }}
            >
              {activeTrain.service}
            </div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: '-0.03em' }}>
              {activeTrain.name}
            </h1>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.03em' }}>
              {paused ? 0 : activeTrain.speedMph}
              <span style={{ fontSize: 12, fontWeight: 500, color: '#94a3b8', marginLeft: 3 }}>
                mph
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: '#34d399', fontWeight: 500 }}>
              {activeTrain.delayMin === 0 ? 'On Time' : `+${activeTrain.delayMin} min`}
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
            <span>Next: {nextStop.name}</span>
            <span style={{ color: '#e2e8f0', fontWeight: 500 }}>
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
                background: activeTrain.color,
                boxShadow: `0 0 12px ${activeTrain.color}`,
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
