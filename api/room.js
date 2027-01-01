const REDIS_URL =
  process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
const REDIS_TOKEN =
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';

async function redisPipeline(commands) {
  const res = await fetch(`${REDIS_URL}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!res.ok) {
    throw new Error(`Upstash error: ${res.status}`);
  }
  return res.json();
}

function getKeys(trainKey) {
  const day = new Date().toISOString().slice(0, 10);
  const safeTrain = String(trainKey || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return {
    reportsKey: `amtrakway:${day}:${safeTrain}:reports`,
    ridersKey: `amtrakway:${day}:${safeTrain}:riders`,
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (!REDIS_URL || !REDIS_TOKEN) {
    return res.status(200).json({ mode: 'local', reports: [], riders: 0 });
  }

  try {
    if (req.method === 'GET') {
      const trainKey = req.query?.train;
      if (!trainKey) return res.status(400).json({ error: 'Missing train' });

      const { reportsKey, ridersKey } = getKeys(trainKey);
      const data = await redisPipeline([
        ['LRANGE', reportsKey, 0, 49],
        ['SCARD', ridersKey],
      ]);

      const rawReports = Array.isArray(data?.[0]?.result) ? data[0].result : [];
      const reports = rawReports
        .map((item) => {
          try {
            return typeof item === 'string' ? JSON.parse(item) : item;
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      const riders = Number(data?.[1]?.result) || 0;
      return res.status(200).json({ mode: 'live', reports, riders });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const { train, action, entry, clientId } = body;
      if (!train) return res.status(400).json({ error: 'Missing train' });

      const { reportsKey, ridersKey } = getKeys(train);
      const ttl = 86400; // Auto-expire after 24 hours

      if (action === 'post' && entry) {
        const cleanEntry = {
          id: String(entry.id || `${Date.now()}`).slice(0, 40),
          type: String(entry.type || 'delay').slice(0, 20),
          icon: String(entry.icon || '🔴').slice(0, 8),
          label: String(entry.label || 'Update').slice(0, 32),
          color: String(entry.color || '#38bdf8').slice(0, 20),
          author: String(entry.author || 'Rider').slice(0, 24),
          text: String(entry.text || '').slice(0, 240),
          ts: Number(entry.ts) || Date.now(),
        };

        await redisPipeline([
          ['LPUSH', reportsKey, JSON.stringify(cleanEntry)],
          ['LTRIM', reportsKey, 0, 49],
          ['EXPIRE', reportsKey, ttl],
        ]);
        return res.status(200).json({ ok: true, mode: 'live' });
      }

      if ((action === 'checkin' || action === 'checkout') && clientId) {
        const safeClient = String(clientId).slice(0, 48);
        const cmd = action === 'checkin' ? 'SADD' : 'SREM';
        const data = await redisPipeline([
          [cmd, ridersKey, safeClient],
          ['EXPIRE', ridersKey, ttl],
          ['SCARD', ridersKey],
        ]);
        const riders = Number(data?.[2]?.result) || 0;
        return res.status(200).json({ ok: true, mode: 'live', riders });
      }

      return res.status(400).json({ error: 'Invalid action' });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Room sync failed' });
  }
}
