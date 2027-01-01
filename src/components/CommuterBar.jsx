import { useState } from 'react';
import StationBoard from './StationBoard';
import TrainRoom from './TrainRoom';

export function getTrainKey(train) {
  if (!train) return '';
  const match = String(train.name || '').match(/(\d{1,4})/);
  return match ? match[1] : String(train.id || '');
}

function formatShortEta(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return ` (ETA ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`;
}

export default function CommuterBar({
  train,
  trains = [],
  isPinned,
  onTogglePin,
  onSelectTrain,
}) {
  const [copied, setCopied] = useState(false);
  const [activePanel, setActivePanel] = useState(null); // 'stations' | 'room' | null

  if (!train) return null;

  const key = getTrainKey(train);
  const shareUrl = `${window.location.origin}/?train=${encodeURIComponent(key)}`;

  const buildStatusMessage = () => {
    const speed = train.speedMph ? `${train.speedMph} mph` : 'Live';
    const status = train.status || 'Active';
    const nextStop = train.nextStop || 'En route';
    const eta = formatShortEta(train.nextStopEta);
    return `Tracking ${train.name} (${speed}, ${status}). Next stop: ${nextStop}${eta}. Watch live: ${shareUrl}`;
  };

  const handleText = () => {
    const body = encodeURIComponent(buildStatusMessage());
    window.location.href = `sms:?&body=${body}`;
  };

  const handleShare = async () => {
    const text = buildStatusMessage();

    if (navigator.share) {
      try {
        await navigator.share({ title: `${train.name} · AmtrakWay`, text, url: shareUrl });
        return;
      } catch {
        // User cancelled or share failed; fall back to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy live train link:', shareUrl);
    }
  };

  const togglePanel = (panel) => {
    setActivePanel((curr) => (curr === panel ? null : panel));
  };

  return (
    <>
      {activePanel === 'stations' && (
        <StationBoard
          trains={trains}
          onSelectTrain={onSelectTrain}
          onClose={() => setActivePanel(null)}
        />
      )}

      {activePanel === 'room' && (
        <TrainRoom
          train={train}
          trainKey={key}
          onClose={() => setActivePanel(null)}
        />
      )}

      <div
        style={{
          position: 'fixed',
          bottom: 24,
          right: 20,
          zIndex: 25,
          display: 'flex',
          gap: 6,
          padding: 6,
          borderRadius: 999,
          background: 'rgba(10, 15, 28, 0.78)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.45)',
        }}
      >
        <button
          type="button"
          onClick={() => togglePanel('room')}
          title="Live Rider Updates, Delays & Emergencies"
          style={{
            border: 'none',
            cursor: 'pointer',
            padding: '7px 12px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            color: activePanel === 'room' ? '#050811' : '#e2e8f0',
            background: activePanel === 'room' ? '#38bdf8' : 'rgba(56, 189, 248, 0.18)',
            whiteSpace: 'nowrap',
          }}
        >
          Live Feed
        </button>

        <button
          type="button"
          onClick={() => togglePanel('stations')}
          title="Live Station & Route Search"
          style={{
            border: 'none',
            cursor: 'pointer',
            padding: '7px 12px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            color: activePanel === 'stations' ? '#050811' : '#e2e8f0',
            background: activePanel === 'stations' ? '#f8fafc' : 'rgba(255, 255, 255, 0.08)',
            whiteSpace: 'nowrap',
          }}
        >
          Stations
        </button>

        <button
          type="button"
          onClick={onTogglePin}
          title={isPinned ? 'Unpin commute' : 'Pin as my commute'}
          style={{
            border: 'none',
            cursor: 'pointer',
            padding: '7px 12px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            color: isPinned ? '#050811' : '#e2e8f0',
            background: isPinned ? '#38bdf8' : 'rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            whiteSpace: 'nowrap',
          }}
        >
          <span>{isPinned ? '★' : '☆'}</span>
          <span>{isPinned ? 'Pinned' : 'Pin'}</span>
        </button>

        <button
          type="button"
          onClick={handleText}
          title="Text live train status to family & friends"
          style={{
            border: 'none',
            cursor: 'pointer',
            padding: '7px 12px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            color: '#e2e8f0',
            background: 'rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            whiteSpace: 'nowrap',
          }}
        >
          <span>💬</span>
          <span>Text</span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          title="Share live train link"
          style={{
            border: 'none',
            cursor: 'pointer',
            padding: '7px 12px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            color: copied ? '#050811' : '#e2e8f0',
            background: copied ? '#34d399' : 'rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            whiteSpace: 'nowrap',
          }}
        >
          <span>{copied ? '✓ Copied' : '↗ Share'}</span>
        </button>
      </div>
    </>
  );
}
