export interface ReplayPoint {
  index: number;
  lat: number;
  lng: number;
  ele: number | null;
  timeMs: number;
  timestampISO: string;
  speedKmh: number;
  leanDeg: number;
  headingDeg: number;
  distFromStartKm: number;
}

export interface ReplaySession {
  id: string;
  fileName: string;
  title: string;
  source: 'local' | 'drive' | 'demo';
  driveFileId?: string;
  addedAtISO: string;
  startTimeISO: string;
  endTimeISO: string;
  durationSec: number;
  distanceKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  maxSpeedIndex: number;
  maxLeanLeftDeg: number;
  maxLeanLeftIndex: number;
  maxLeanRightDeg: number;
  maxLeanRightIndex: number;
  maxEleM: number | null;
  points: ReplayPoint[];
  rawXml?: string;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function calcularRumoGraus(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return (Math.round(toDeg(Math.atan2(y, x))) + 360) % 360;
}

function extrairNumeroTag(pt: Element, localNames: string[]): number | null {
  for (const name of localNames) {
    const byNS = pt.getElementsByTagNameNS('*', name);
    if (byNS.length > 0 && byNS[0].textContent) {
      const val = parseFloat(byNS[0].textContent.trim());
      if (Number.isFinite(val)) return val;
    }
    const byTag = pt.getElementsByTagName(name);
    if (byTag.length > 0 && byTag[0].textContent) {
      const val = parseFloat(byTag[0].textContent.trim());
      if (Number.isFinite(val)) return val;
    }
  }
  return null;
}

export function parseGPXForReplay(
  xmlText: string,
  fileName: string,
  source: 'local' | 'drive' | 'demo' = 'local',
  driveFileId?: string
): ReplaySession | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');

    const titleEl = doc.querySelector('trk > name, rte > name, metadata > name');
    const title =
      titleEl?.textContent?.trim() ||
      fileName.replace(/\.gpx$/i, '').replace(/[_-]+/g, ' ');

    let pts = Array.from(doc.querySelectorAll('trkpt'));
    if (pts.length === 0) pts = Array.from(doc.querySelectorAll('rtept'));
    if (pts.length < 2) return null;

    const rawPoints: Array<{
      lat: number;
      lng: number;
      ele: number | null;
      timeMs: number;
      timestampISO: string;
      speedKmh: number | null;
      leanDeg: number | null;
    }> = [];

    const fallbackStartMs = Date.now() - pts.length * 2000;

    pts.forEach((pt, idx) => {
      const lat = parseFloat(pt.getAttribute('lat') || '');
      const lng = parseFloat(pt.getAttribute('lon') || '');
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const eleEl = pt.querySelector('ele');
      const ele = eleEl?.textContent ? parseFloat(eleEl.textContent.trim()) : null;

      const timeEl = pt.querySelector('time');
      const timeStr = timeEl?.textContent?.trim() || '';
      const parsedTime = timeStr ? Date.parse(timeStr) : NaN;
      const timeMs = Number.isFinite(parsedTime) ? parsedTime : fallbackStartMs + idx * 2000;
      const timestampISO = new Date(timeMs).toISOString();

      // Speed: check `<motoatlas:speed_kmh>`, then `<speed>` / `<gpxtpx:speed>` (m/s), then `<cmt>`
      let speedKmh = extrairNumeroTag(pt, ['speed_kmh']);
      if (speedKmh === null) {
        const speedMs = extrairNumeroTag(pt, ['speed']);
        if (speedMs !== null && speedMs >= 0) {
          speedKmh = Math.round(speedMs * 3.6);
        }
      }

      // Lean angle: check `<motoatlas:lean_deg>` or `<cmt>` ("| Inclinação: 28° Esq")
      let leanDeg = extrairNumeroTag(pt, ['lean_deg']);
      const cmtText = pt.querySelector('cmt')?.textContent || '';
      if (speedKmh === null && cmtText) {
        const mSpeed = cmtText.match(/(\d+(?:\.\d+)?)\s*km\/h/i);
        if (mSpeed) speedKmh = Math.round(parseFloat(mSpeed[1]));
      }
      if (leanDeg === null && cmtText) {
        const mLean = cmtText.match(/Inclina[çc][ãa]o:\s*(\d+)°\s*(Esq|Dir)?/i);
        if (mLean) {
          const mag = parseInt(mLean[1], 10);
          const side = (mLean[2] || '').toLowerCase();
          leanDeg = side === 'esq' ? -mag : mag;
        }
      }

      rawPoints.push({
        lat,
        lng,
        ele: ele !== null && Number.isFinite(ele) ? Math.round(ele) : null,
        timeMs,
        timestampISO,
        speedKmh,
        leanDeg,
      });
    });

    if (rawPoints.length < 2) return null;

    let distAccumMeters = 0;
    let maxSpeedKmh = 0;
    let maxSpeedIndex = 0;
    let maxLeanLeftDeg = 0;
    let maxLeanLeftIndex = 0;
    let maxLeanRightDeg = 0;
    let maxLeanRightIndex = 0;
    let maxEleM: number | null = null;
    let sumSpeed = 0;

    const points: ReplayPoint[] = rawPoints.map((rp, i) => {
      let segMeters = 0;
      let headingDeg = 0;

      if (i > 0) {
        const prev = rawPoints[i - 1];
        segMeters = haversineMeters(prev.lat, prev.lng, rp.lat, rp.lng);
        distAccumMeters += segMeters;
        headingDeg = calcularRumoGraus(prev.lat, prev.lng, rp.lat, rp.lng);
      } else if (rawPoints.length > 1) {
        headingDeg = calcularRumoGraus(rp.lat, rp.lng, rawPoints[1].lat, rawPoints[1].lng);
      }

      let speedKmh = rp.speedKmh;
      if (speedKmh === null) {
        if (i > 0) {
          const dtSec = Math.max(0.5, (rp.timeMs - rawPoints[i - 1].timeMs) / 1000);
          speedKmh = Math.min(260, Math.round((segMeters / dtSec) * 3.6));
        } else {
          speedKmh = 0;
        }
      }

      const leanDeg = rp.leanDeg !== null ? Math.round(rp.leanDeg) : 0;

      if (speedKmh > maxSpeedKmh) {
        maxSpeedKmh = speedKmh;
        maxSpeedIndex = i;
      }
      if (leanDeg < 0 && Math.abs(leanDeg) > maxLeanLeftDeg) {
        maxLeanLeftDeg = Math.abs(leanDeg);
        maxLeanLeftIndex = i;
      }
      if (leanDeg > 0 && leanDeg > maxLeanRightDeg) {
        maxLeanRightDeg = leanDeg;
        maxLeanRightIndex = i;
      }
      if (rp.ele !== null && (maxEleM === null || rp.ele > maxEleM)) {
        maxEleM = rp.ele;
      }
      sumSpeed += speedKmh;

      return {
        index: i,
        lat: rp.lat,
        lng: rp.lng,
        ele: rp.ele,
        timeMs: rp.timeMs,
        timestampISO: rp.timestampISO,
        speedKmh,
        leanDeg,
        headingDeg,
        distFromStartKm: Number((distAccumMeters / 1000).toFixed(2)),
      };
    });

    const startTimeISO = points[0].timestampISO;
    const endTimeISO = points[points.length - 1].timestampISO;
    const durationSec = Math.max(
      1,
      Math.round((points[points.length - 1].timeMs - points[0].timeMs) / 1000)
    );

    return {
      id: driveFileId ? `drive_${driveFileId}` : `gpx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fileName,
      title,
      source,
      driveFileId,
      addedAtISO: new Date().toISOString(),
      startTimeISO,
      endTimeISO,
      durationSec,
      distanceKm: Number((distAccumMeters / 1000).toFixed(1)),
      avgSpeedKmh: Math.round(sumSpeed / points.length),
      maxSpeedKmh,
      maxSpeedIndex,
      maxLeanLeftDeg,
      maxLeanLeftIndex,
      maxLeanRightDeg,
      maxLeanRightIndex,
      maxEleM,
      points,
      rawXml: xmlText,
    };
  } catch {
    return null;
  }
}

/**
 * Gera uma gravação de demonstração realista na Serra de Sintra / Cabo da Roca
 * com velocidade, altitude e ângulos de inclinação esquerda/direita para testar o leitor de imediato.
 */
export function gerarSessaoDemonstracaoSintra(): ReplaySession {
  const waypoints: Array<[number, number, number, number, number]> = [
    // [lat, lng, ele, speedKmh, leanDeg]
    [38.7975, -9.3906, 215, 52, 0],
    [38.7958, -9.3942, 240, 64, -18],
    [38.7939, -9.3978, 275, 58, 26],
    [38.7915, -9.4015, 310, 72, -31],
    [38.7892, -9.4055, 345, 66, 35],
    [38.7874, -9.4102, 380, 49, -41],
    [38.7861, -9.4158, 405, 62, 22],
    [38.7852, -9.4215, 390, 78, -14],
    [38.7841, -9.4280, 355, 84, 19],
    [38.7832, -9.4355, 310, 68, -34],
    [38.7824, -9.4432, 265, 55, 38],
    [38.7819, -9.4515, 220, 74, -16],
    [38.7814, -9.4605, 185, 88, 12],
    [38.7809, -9.4702, 160, 76, -24],
    [38.7805, -9.4810, 145, 61, 29],
    [38.7804, -9.4908, 140, 38, 0],
  ];

  const baseMs = Date.now() - 18 * 60 * 1000;
  const xmlPts: string[] = [];
  let idx = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lat1, lng1, ele1, spd1, lean1] = waypoints[i];
    const [lat2, lng2, ele2, spd2, lean2] = waypoints[i + 1];
    const subSteps = 6;
    for (let s = 0; s < subSteps; s++) {
      const t = s / subSteps;
      const lat = lat1 + (lat2 - lat1) * t;
      const lng = lng1 + (lng2 - lng1) * t;
      const ele = Math.round(ele1 + (ele2 - ele1) * t);
      const spd = Math.round(spd1 + (spd2 - spd1) * t);
      const lean = Math.round(lean1 + (lean2 - lean1) * t);
      const iso = new Date(baseMs + idx * 3000).toISOString();
      xmlPts.push(
        `<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"><ele>${ele}</ele><time>${iso}</time><extensions><motoatlas:speed_kmh>${spd}</motoatlas:speed_kmh><motoatlas:lean_deg>${lean}</motoatlas:lean_deg></extensions></trkpt>`
      );
      idx++;
    }
  }

  const demoXml = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoAtlas Solo Premium v2.6.8" xmlns="http://www.topografix.com/GPX/1/1" xmlns:motoatlas="https://motoatlas.app/xmlschemas/v1">
  <metadata><name>Demo Serra de Sintra → Cabo da Roca</name></metadata>
  <trk><name>Demo Serra de Sintra → Cabo da Roca</name><trkseg>${xmlPts.join('')}</trkseg></trk>
</gpx>`;

  return parseGPXForReplay(demoXml, 'demo-sintra-cabo-da-roca.gpx', 'demo')!;
}
