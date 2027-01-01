import { useCallback, useEffect, useMemo, useState } from 'react';

const QUICK_PINGS = [
  { id: 'seats', label: 'Seats Open', icon: '🟢', color: '#34d399', bg: 'rgba(52, 211, 153, 0.16)' },
  { id: 'crowded', label: 'Crowded', icon: '🟠', color: '#fb923c', bg: 'rgba(251, 146, 60, 0.16)' },
  { id: 'delay', label: 'Delay / Stopped', icon: '🔴', color: '#f87171', bg: 'rgba(248, 113, 113, 0.16)' },
  { id: 'emergency', label: 'Emergency', icon: '🚨', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.22)' },
  { id: 'track', label: 'Track Posted', icon: '🚉', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  { id: 'wifi', label: 'Wi-Fi Issue', icon: '📶', color: '#c084fc', bg: 'rgba(192, 132, 252, 0.16)' },
];

function getTodayKey(trainKey) {
  const day = new Date().toISOString().slice(0, 10);
  return `amtrakway_room_${day}_${trainKey}`;
}

function getClientId() {
  let id = localStorage.getItem('amtrakway_client_id');
  if (!id) {
    id = `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      localStorage.setItem('amtrakway_client_id', id);
    } catch {
      // Ignore
    }
  }
  return id;
}

function timeAgo(ts) {
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ago`;
}

export default function TrainRoom({ train, trainKey, onClose }) {
  const roomKey = trainKey || 'default';
  const storageKey = useMemo(() => getTodayKey(roomKey), [roomKey]);
  const clientId = useMemo(() => getClientId(), []);

  const [reports, setReports] = useState([]);
  const [liveRiders, setLiveRiders] = useState(0);
  const [syncMode, setSyncMode] = useState('local');
  const [checkedIn, setCheckedIn] = useState(false);
  const [handle, setHandle] = useState(() => localStorage.getItem('amtrakway_handle') || '');
  const [note, setNote] = useState('');
  const [selectedTag, setSelectedTag] = useState('delay');

  const fetchRoom = useCallback(async () => {
    try {
      const res = await fetch(`/api/room?train=${encodeURIComponent(roomKey)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.mode === 'live') {
        setSyncMode('live');
        setReports(Array.isArray(data.reports) ? data.reports : []);
        setLiveRiders(Number(data.riders) || 0);
      }
    } catch {
      // Keep local fallback
    }
  }, [roomKey]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      setReports(Array.isArray(saved) ? saved : []);
    } catch {
      setReports([]);
    }
    setCheckedIn(localStorage.getItem(`${storageKey}_checkin`) === '1');

    fetchRoom();
    const timer = setInterval(fetchRoom, 5000);
    return () => clearInterval(timer);
  }, [storageKey, fetchRoom]);

  const persistLocal = (next) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next.slice(0, 50)));
    } catch {
      // Ignore
    }
  };

  const toggleCheckIn = async () => {
    const next = !checkedIn;
    setCheckedIn(next);
    try {
      localStorage.setItem(`${storageKey}_checkin`, next ? '1' : '0');
    } catch {
      // Ignore
    }

    try {
      const res = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          train: roomKey,
          action: next ? 'checkin' : 'checkout',
          clientId,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.mode === 'live') {
          setSyncMode('live');
          setLiveRiders(Number(data.riders) || 0);
        }
      }
    } catch {
      // Ignore
    }
  };

  const saveHandle = (val) => {
    setHandle(val);
    try {
      localStorage.setItem('amtrakway_handle', val);
    } catch {
      // Ignore
    }
  };

  const pushReport = async (ping, customText = '') => {
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: ping.id,
      icon: ping.icon,
      label: ping.label,
      color: ping.color,
      author: handle.trim() || 'Rider',
      text: customText.trim(),
      ts: Date.now(),
    };

    const next = [entry, ...reports];
    setReports(next);
    persistLocal(next);

    try {
      const res = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          train: roomKey,
          action: 'post',
          entry,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.mode === 'live') {
          setSyncMode('live');
          fetchRoom();
        }
      }
    } catch {
      // Already saved locally
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    const ping = QUICK_PINGS.find((p) => p.id === selectedTag) || QUICK_PINGS[2];
    pushReport(ping, note);
    setNote('');
  };

  const riderCount =
    syncMode === 'live'
      ? Math.max(liveRiders, checkedIn ? 1 : 0)
      : (checkedIn ? 1 : 0) + new Set(reports.map((r) => r.author)).size;

  return (
    <div
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        bottom: 78,
        right: 20,
        zIndex: 30,
        width: 'min(370px, calc(100vw - 40px))',
        height: 'min(480px, 64vh)',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 18,
        background: 'rgba(10, 15, 28, 0.92)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 13.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {train?.name || 'Train Room'}
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: 999,
                  background: syncMode === 'live' ? 'rgba(52, 211, 153, 0.18)' : 'rgba(148, 163, 184, 0.18)',
                  color: syncMode === 'live' ? '#34d399' : '#94a3b8',
                  flexShrink: 0,
                }}
              >
                {syncMode === 'live' ? '● LIVE' : 'LOCAL'}
              </span>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>
              {riderCount > 0 ? `${riderCount} rider${riderCount === 1 ? '' : 's'} on board` : 'Be the first rider to report'}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <a
              href="https://www.amtrak.com/home.html"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                textDecoration: 'none',
                background: 'rgba(56, 189, 248, 0.16)',
                color: '#7dd3fc',
                borderRadius: 999,
                padding: '4px 9px',
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              Fares ↗
            </a>
            <button
              type="button"
              onClick={onClose}
              style={{
                border: 'none',
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#cbd5e1',
                borderRadius: 999,
                padding: '4px 9px',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            onClick={toggleCheckIn}
            style={{
              border: 'none',
              cursor: 'pointer',
              padding: '6px 10px',
              borderRadius: 10,
              fontSize: 11.5,
              fontWeight: 700,
              background: checkedIn ? '#34d399' : 'rgba(255, 255, 255, 0.08)',
              color: checkedIn ? '#050811' : '#e2e8f0',
              whiteSpace: 'nowrap',
            }}
          >
            {checkedIn ? '✓ On This Train' : '+ I’m On Board'}
          </button>

          <input
            type="text"
            value={handle}
            onChange={(e) => saveHandle(e.target.value)}
            placeholder="Your name / handle"
            maxLength={24}
            style={{
              flex: 1,
              minWidth: 0,
              padding: '6px 9px',
              borderRadius: 10,
              border: '1px solid rgba(255, 255, 255, 0.1)',
              background: 'rgba(15, 23, 42, 0.8)',
              color: '#f8fafc',
              fontSize: 11.5,
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {QUICK_PINGS.map((ping) => (
            <button
              key={ping.id}
              type="button"
              onClick={() => {
                setSelectedTag(ping.id);
                pushReport(ping);
              }}
              title={`Tap to report: ${ping.label}`}
              style={{
                border: '1px solid rgba(255, 255, 255, 0.08)',
                cursor: 'pointer',
                padding: '4px 8px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 600,
                background: ping.bg,
                color: ping.color,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span>{ping.icon}</span>
              <span>{ping.label}</span>
            </button>
          ))}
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
          padding: 10,
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
        }}
      >
        {reports.length === 0 ? (
          <div style={{ padding: '22px 12px', textAlign: 'center', fontSize: 12, color: '#94a3b8', lineHeight: 1.5 }}>
            Tap a quick status above or post a live update below—track numbers, open seats, delays, or emergencies.
          </div>
        ) : (
          reports.map((item) => (
            <div
              key={item.id}
              style={{
                border: '1px solid rgba(255, 255, 255, 0.08)',
                background: item.type === 'emergency' ? 'rgba(239, 68, 68, 0.14)' : 'rgba(255, 255, 255, 0.04)',
                borderRadius: 12,
                padding: '8px 10px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: item.color }}>
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </div>
                <span style={{ fontSize: 10.5, color: '#94a3b8' }}>
                  {item.author} · {timeAgo(item.ts)}
                </span>
              </div>
              {item.text && (
                <div style={{ fontSize: 12, color: '#e2e8f0', marginTop: 4, lineHeight: 1.4 }}>
                  {item.text}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        style={{
          padding: '8px 10px',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          gap: 6,
        }}
      >
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Post delay, emergency, track #, or seat update..."
          style={{
            flex: 1,
            minWidth: 0,
            padding: '7px 10px',
            borderRadius: 10,
            border: '1px solid rgba(255, 255, 255, 0.12)',
            background: 'rgba(15, 23, 42, 0.85)',
            color: '#f8fafc',
            fontSize: 12,
            outline: 'none',
          }}
        />
        <button
          type="submit"
          style={{
            border: 'none',
            cursor: 'pointer',
            padding: '7px 12px',
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 700,
            background: '#38bdf8',
            color: '#050811',
          }}
        >
          Post
        </button>
      </form>
    </div>
  );
}
