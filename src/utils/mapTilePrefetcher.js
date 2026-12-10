const TILE_CACHE_NAME = 'motoatlas-solo-tiles-v1';

function latLonToTile(lat, lon, zoom) {
  const latRad = (lat * Math.PI) / 180;
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
  return { x, y };
}

export async function prefetchCorridorTiles(polyline = [], onProgress = null) {
  if (!('caches' in window) || !Array.isArray(polyline) || polyline.length < 2) {
    if (onProgress) onProgress(100);
    return;
  }

  const zooms = [13, 15];
  const tileUrls = new Set();

  const stride = Math.max(1, Math.floor(polyline.length / 40));
  for (let i = 0; i < polyline.length; i += stride) {
    const [lat, lon] = polyline[i];
    for (const z of zooms) {
      const { x, y } = latLonToTile(lat, lon, z);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          tileUrls.add(`https://tile.openstreetmap.org/${z}/${x + dx}/${y + dy}.png`);
        }
      }
    }
  }

  const urls = Array.from(tileUrls).slice(0, 180);
  const cache = await caches.open(TILE_CACHE_NAME);
  let done = 0;

  for (const url of urls) {
    try {
      const existing = await cache.match(url);
      if (!existing) {
        const res = await fetch(url);
        if (res.ok) {
          await cache.put(url, res);
        }
      }
    } catch {
      // Ignora falhas pontuais de rede
    }
    done += 1;
    if (onProgress) {
      onProgress(Math.round((done / urls.length) * 100));
    }
  }
}
