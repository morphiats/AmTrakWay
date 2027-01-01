import { useMemo, useState } from 'react';

const QUICK_STATIONS = [
  { code: 'NYP', label: 'New York Penn', match: ['nyp', 'new york', 'penn'] },
  { code: 'PHL', label: 'Philadelphia 30th St', match: ['phl', 'philadelphia', '30th'] },
  { code: 'WAS', label: 'Washington Union', match: ['was', 'washington', 'union'] },
  { code: 'BOS', label: 'Boston South', match: ['bos', 'boston'] },
  { code: 'NWK', label: 'Newark Penn', match: ['nwk', 'newark'] },
  { code: 'BAL', label: 'Baltimore Penn', match: ['bal', 'baltimore'] },
  { code: 'CHI', label: 'Chicago Union', match: ['chi', 'chicago'] },
];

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
  return haystack.includes(query);
}

export default function StationBoard({ trains = [], onSelectTrain, onClose }) {
  const [selectedCode, setSelectedCode] = useState('NYP');
  const [search, setSearch] = useState('');

  const activePreset = useMemo(
    () => (search.trim() ? null : QUICK_STATIONS.find((s) => s.code === selectedCode) || null),
    [selectedCode, search]
  );

  const matchingTrains = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trains
      .filter((t) => trainMatchesStation(t, q, activePreset))
      .sort((a, b) => (b.speedMph || 0) - (a.speedMph || 0));
  }, [trains, search, activePreset]);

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
            Station Board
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
          placeholder="Search any station (e.g. Trenton, BWI, LAX)..."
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
          {QUICK_STATIONS.map((st) => {
            const active = !search.trim() && selectedCode === st.code;
            return (
              <button
                key={st.code}
                type="button"
                onClick={() => {
                  setSearch('');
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
            No active trains currently serving this station.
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
        <span>{activePreset ? activePreset.label : `Search: "${search.trim()}"`}</span>
        <span>{matchingTrains.length} live</span>
      </div>
    </div>
  );
}
