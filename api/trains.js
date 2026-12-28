const FEED_URLS = [
  'https://api-v3.amtraker.com/v3/trains',
  'https://amtrak.io/api/trains',
];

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
                code: s?.code,
                name: s?.name || s?.code,
                arr: s?.arr || s?.schArr || null,
                dep: s?.dep || s?.schDep || null,
                status: s?.status || '',
              }))
            : [];

          const upcoming = stops.find((s) => s?.status && s.status !== 'Departed') || stops[0];

          return {
            id: item?.id || trainNum || `${lat},${lon}`,
            number: trainNum,
            name: `${item?.routeName || item?.route || 'Amtrak'} #${trainNum}`.trim(),
            route: item?.routeName || item?.route || 'Amtrak',
            color: item?.routeName?.toLowerCase().includes('acela') ? '#38bdf8' : '#f59e0b',
            coords: [lon, lat],
            heading: Number.isFinite(Number(item?.heading)) ? Number(item.heading) : null,
            speedMph: Number.isFinite(Number(item?.velocity)) ? Math.round(Number(item.velocity)) : null,
            delayMin: item?.delay || 0,
            status: item?.trainState || item?.status || 'Active',
            nextStop: upcoming?.name || item?.destName || 'En route',
            eta: upcoming?.arr || upcoming?.dep || '',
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
