const FEED_URLS = [
  'https://api-v3.amtraker.com/v3/trains',
  'https://amtrak.io/api/trains',
];

function parseDelayMinutes(rawDelay) {
  if (typeof rawDelay === 'number' && Number.isFinite(rawDelay)) return Math.round(rawDelay);
  if (typeof rawDelay === 'string') {
    const match = rawDelay.match(/-?\d+/);
    if (match) return Number(match[0]);
  }
  return 0;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=120');

  for (const url of FEED_URLS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const r = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!r.ok) continue;

      const raw = await r.json();
      const list = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.data)
          ? raw.data
          : Object.values(raw || {}).flat();

      const trains = list
        .map((item) => {
          const lat = Number(item?.lat ?? item?.latitude);
          const lon = Number(item?.lon ?? item?.lng ?? item?.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

          const trainNum = String(item?.trainNum ?? item?.number ?? item?.id ?? '');
          const stops = Array.isArray(item?.stations)
            ? item.stations.map((s) => ({
                code: s?.code || '',
                name: s?.name || s?.code || 'Stop',
                schArr: s?.schArr || null,
                estArr: s?.arr || s?.estArr || null,
                schDep: s?.schDep || null,
                estDep: s?.dep || s?.estDep || null,
                status: s?.status || '',
              }))
            : [];

          const upcoming =
            stops.find((s) => s?.status && !/departed/i.test(s.status)) || stops[0];
          const delayMin = parseDelayMinutes(item?.delay);

          return {
            id: item?.id || trainNum || `${lat},${lon}`,
            number: trainNum,
            name: `${item?.routeName || item?.route || 'Amtrak'} #${trainNum}`.trim(),
            route: item?.routeName || item?.route || 'Amtrak',
            color: item?.routeName?.toLowerCase().includes('acela') ? '#38bdf8' : '#f59e0b',
            coords: [lon, lat],
            heading: Number.isFinite(Number(item?.heading)) ? Number(item.heading) : null,
            speedMph: Number.isFinite(Number(item?.velocity))
              ? Math.round(Number(item.velocity))
              : null,
            delayMin,
            status: item?.trainState || item?.status || 'Active',
            nextStop: upcoming?.name || item?.destName || 'En route',
          nextStopEta: (typeof nextStation !== 'undefined' && (nextStation?.arr || nextStation?.schArr || nextStation?.dep || nextStation?.schDep)) || (typeof next !== 'undefined' && (next?.arr || next?.schArr || next?.dep || next?.schDep)) || null,
          heading: (typeof train !== 'undefined' && train?.heading) || (typeof t !== 'undefined' && t?.heading) || (typeof raw !== 'undefined' && raw?.heading) || (typeof item !== 'undefined' && item?.heading) || null,
            scheduledTime: upcoming?.schDep || upcoming?.schArr || '',
            eta: upcoming?.estDep || upcoming?.estArr || '',
            stops,
          };
        })
        .filter(Boolean);

      if (trains.length > 0) {
        return res.status(200).json({
          ok: true,
          source: url.includes('amtrak.io') ? 'amtrak.io' : 'amtraker-v3',
          updatedAt: Date.now(),
          trains,
        });
      }
    } catch {
      // Try next upstream
    }
  }

  return res.status(503).json({ ok: false, trains: [] });
}
