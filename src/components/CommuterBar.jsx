import { useState } from 'react';
import StationBoard from './StationBoard';

export function getTrainKey(train) {
  if (!train) return '';
  const match = String(train.name || '').match(/(\d{1,4})/);
  return match ? match[1] : String(train.id || '');
}

export default function CommuterBar({
  train,
  trains = [],
  isPinned,
  onTogglePin,
  onSelectTrain,
}) {
  const [copied, setCopied] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);

  if (!train) return null;

  const handleShare = async () => {
    const key = getTrainKey(train);
    const url = `${window.location.origin}/?train=${encodeURIComponent(key)}`;
    const text = `Track ${train.name} live (${train.speedMph || 0} mph, next: ${train.nextStop || 'En route'})`;

    if (navigator.share) {
      try {
        await navigator.share({ title: `${train.name} · AmtrakWay`, text, url });
        return;
      } catch {
        // User cancelled or share failed; fall back to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy live train link:', url);
    }
  };

  return (
    <>
      {boardOpen && (
        <StationBoard
          trains={trains}
          onSelectTrain={onSelectTrain}
          onClose={() => setBoardOpen(false)}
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
          onClick={() => setBoardOpen((v) => !v)}
          title="Live Station Board"
          style={{
            border: 'none',
            cursor: 'pointer',
            padding: '7px 12px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            color: boardOpen ? '#050811' : '#e2e8f0',
            background: boardOpen ? '#f8fafc' : 'rgba(255, 255, 255, 0.08)',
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
