export type NivelTrafegoReplay = 'livre' | 'moderado' | 'lento' | 'parado';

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
  gLongitudinal: number;
  gLateral: number;
  tempC: number | null;
  windKmh: number | null;
  humidityPct: number | null;
  weatherCode: number | null;
  weatherText: string | null;
  trafficLevel: NivelTrafegoReplay | null;
  trafficSource: string | null;
}

export interface ReplayWaypoint {
  id: string;
  lat: number;
  lng: number;
  name: string;
  desc: string;
  sym: string;
  nearestPointIndex: number;
  distFromStartKm: number;
}

export interface ReplayCorner {
  rank: number;
  pointIndex: number;
  lat: number;
  lng: number;
  leanDeg: number;
  side: 'Esq' | 'Dir';
  speedKmh: number;
  distFromStartKm: number;
}

export interface ReplayStop {
  id: string;
  index: number;
  startPointIndex: number;
  endPointIndex: number;
  lat: number;
  lng: number;
  durationSec: number;
  distFromStartKm: number;
}

export interface RideDistributionStats {
  leanStraightPct: number;
  leanMildPct: number;
  leanSportPct: number;
  leanExtremePct: number;
  speedLowPct: number;
  speedMidPct: number;
  speedHighPct: number;
  speedTopPct: number;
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
  movingTimeSec: number;
  stoppedTimeSec: number;
  distanceKm: number;
  avgSpeedKmh: number;
  movingAvgSpeedKmh: number;
  maxSpeedKmh: number;
  maxSpeedIndex: number;
  maxLeanLeftDeg: number;
  maxLeanLeftIndex: number;
  maxLeanRightDeg: number;
  maxLeanRightIndex: number;
  maxEleM: number | null;
  minEleM: number | null;
  elevGainM: number;
  avgTempC?: number | null;
  minTempC?: number | null;
  maxTempC?: number | null;
  maxWindKmh?: number | null;
  dominantWeather?: string | null;
  dominantTraffic?: NivelTrafegoReplay | null;
  hasWeatherData?: boolean;
  hasTrafficData?: boolean;
  isCleaned?: boolean;
  points: ReplayPoint[];
  waypoints: ReplayWaypoint[];
  topCorners: ReplayCorner[];
  stops: ReplayStop[];
  distribution: RideDistributionStats;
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

function extrairTextoTag(pt: Element, localNames: string[]): string | null {
  for (const name of localNames) {
    const byNS = pt.getElementsByTagNameNS('*', name);
    if (byNS.length > 0 && byNS[0].textContent) {
      const txt = byNS[0].textContent.trim();
      if (txt) return txt;
    }
    const byTag = pt.getElementsByTagName(name);
    if (byTag.length > 0 && byTag[0].textContent) {
      const txt = byTag[0].textContent.trim();
      if (txt) return txt;
    }
  }
  return null;
}

function normalizarNivelTrafego(raw: string | null): NivelTrafegoReplay | null {
  if (!raw) return null;
  const norm = raw.trim().toLowerCase();
  if (norm === 'livre' || norm === 'moderado' || norm === 'lento' || norm === 'parado') {
    return norm;
  }
  return null;
}

function detetarTopCurvas(points: ReplayPoint[]): ReplayCorner[] {
  const candidates: Array<{ idx: number; absLean: number }> = [];
  for (let i = 1; i < points.length - 1; i++) {
    const cur = Math.abs(points[i].leanDeg);
    const prev = Math.abs(points[i - 1].leanDeg);
    const next = Math.abs(points[i + 1].leanDeg);
    if (cur >= 20 && cur >= prev && cur >= next) {
      candidates.push({ idx: i, absLean: cur });
    }
  }

  candidates.sort((a, b) => b.absLean - a.absLean);

  const selected: ReplayCorner[] = [];
  for (const cand of candidates) {
    if (selected.length >= 5) break;
    const pt = points[cand.idx];
    const tooClose = selected.some((s) => Math.abs(s.distFromStartKm - pt.distFromStartKm) < 0.25);
    if (!tooClose) {
      selected.push({
        rank: selected.length + 1,
        pointIndex: cand.idx,
        lat: pt.lat,
        lng: pt.lng,
        leanDeg: Math.abs(pt.leanDeg),
        side: pt.leanDeg < 0 ? 'Esq' : 'Dir',
        speedKmh: pt.speedKmh,
        distFromStartKm: pt.distFromStartKm,
      });
    }
  }
  return selected;
}

export function detetarParagens(points: ReplayPoint[]): ReplayStop[] {
  const stops: ReplayStop[] = [];
  let stopStart: number | null = null;

  for (let i = 0; i < points.length; i++) {
    const isStopped = points[i].speedKmh <= 3;
    if (isStopped && stopStart === null) {
      stopStart = i;
    } else if ((!isStopped || i === points.length - 1) && stopStart !== null) {
      const endIdx = isStopped ? i : i - 1;
      const durSec = Math.round((points[endIdx].timeMs - points[stopStart].timeMs) / 1000);
      if (durSec >= 60) {
        const midIdx = Math.floor((stopStart + endIdx) / 2);
        stops.push({
          id: `stop_${stops.length + 1}_${stopStart}`,
          index: stops.length + 1,
          startPointIndex: stopStart,
          endPointIndex: endIdx,
          lat: points[midIdx].lat,
          lng: points[midIdx].lng,
          durationSec: durSec,
          distFromStartKm: points[midIdx].distFromStartKm,
        });
      }
      stopStart = null;
    }
  }
  return stops;
}

export function calcularDistribuicao(points: ReplayPoint[]): RideDistributionStats {
  const total = Math.max(1, points.length);
  let lStraight = 0, lMild = 0, lSport = 0, lExtreme = 0;
  let sLow = 0, sMid = 0, sHigh = 0, sTop = 0;

  for (const p of points) {
    const absL = Math.abs(p.leanDeg);
    if (absL >= 40) lExtreme++;
    else if (absL >= 28) lSport++;
    else if (absL >= 15) lMild++;
    else lStraight++;

    if (p.speedKmh >= 120) sTop++;
    else if (p.speedKmh >= 90) sHigh++;
    else if (p.speedKmh >= 60) sMid++;
    else sLow++;
  }

  return {
    leanStraightPct: Math.round((lStraight / total) * 100),
    leanMildPct: Math.round((lMild / total) * 100),
    leanSportPct: Math.round((lSport / total) * 100),
    leanExtremePct: Math.round((lExtreme / total) * 100),
    speedLowPct: Math.round((sLow / total) * 100),
    speedMidPct: Math.round((sMid / total) * 100),
    speedHighPct: Math.round((sHigh / total) * 100),
    speedTopPct: Math.round((sTop / total) * 100),
  };
}

function construirSessaoDePontosBrutos(
  rawPoints: Array<{
    lat: number;
    lng: number;
    ele: number | null;
    timeMs: number;
    timestampISO: string;
    speedKmh: number | null;
    leanDeg: number | null;
    tempC?: number | null;
    windKmh?: number | null;
    humidityPct?: number | null;
    weatherCode?: number | null;
    weatherText?: string | null;
    trafficLevel?: NivelTrafegoReplay | null;
    trafficSource?: string | null;
  }>,
  meta: {
    id: string;
    fileName: string;
    title: string;
    source: 'local' | 'drive' | 'demo';
    driveFileId?: string;
    addedAtISO: string;
    isCleaned?: boolean;
    rawXml?: string;
  },
  rawWaypoints: Array<{ lat: number; lng: number; name: string; desc: string; sym: string }>
): ReplaySession {
  let distAccumMeters = 0;
  let maxSpeedKmh = 0;
  let maxSpeedIndex = 0;
  let maxLeanLeftDeg = 0;
  let maxLeanLeftIndex = 0;
  let maxLeanRightDeg = 0;
  let maxLeanRightIndex = 0;
  let maxEleM: number | null = null;
  let minEleM: number | null = null;
  let elevGainM = 0;
  let sumSpeed = 0;
  let movingTimeSec = 0;
  let stoppedTimeSec = 0;
  let movingDistMeters = 0;
  let sumTempC = 0;
  let countTempC = 0;
  let minTempC: number | null = null;
  let maxTempC: number | null = null;
  let maxWindKmh: number | null = null;
  const weatherFreq: Record<string, number> = {};
  const trafficFreq: Record<NivelTrafegoReplay, number> = {
    livre: 0,
    moderado: 0,
    lento: 0,
    parado: 0,
  };

  const baseSpeeds: number[] = [];
  for (let i = 0; i < rawPoints.length; i++) {
    let spd = rawPoints[i].speedKmh;
    if (spd === null) {
      if (i > 0) {
        const prev = rawPoints[i - 1];
        const segM = haversineMeters(prev.lat, prev.lng, rawPoints[i].lat, rawPoints[i].lng);
        const dtSec = Math.max(0.5, (rawPoints[i].timeMs - prev.timeMs) / 1000);
        spd = Math.min(260, Math.round((segM / dtSec) * 3.6));
      } else {
        spd = 0;
      }
    }
    baseSpeeds.push(spd);
  }

  const points: ReplayPoint[] = rawPoints.map((rp, i) => {
    let segMeters = 0;
    let headingDeg = 0;
    let gLong = 0;

    if (i > 0) {
      const prev = rawPoints[i - 1];
      segMeters = haversineMeters(prev.lat, prev.lng, rp.lat, rp.lng);
      distAccumMeters += segMeters;

      const dtSec = Math.max(0.2, (rp.timeMs - prev.timeMs) / 1000);
      if (baseSpeeds[i] > 3) {
        movingTimeSec += dtSec;
        movingDistMeters += segMeters;
      } else {
        stoppedTimeSec += dtSec;
      }

      // Janela de avanço (~28m) para evitar ruído GPS ponto-a-ponto no rumo
      let targetIdx = i;
      let lookAheadDist = 0;
      while (targetIdx < rawPoints.length - 1 && lookAheadDist < 28) {
        lookAheadDist += haversineMeters(
          rawPoints[targetIdx].lat,
          rawPoints[targetIdx].lng,
          rawPoints[targetIdx + 1].lat,
          rawPoints[targetIdx + 1].lng
        );
        targetIdx++;
      }
      const refFrom = i > 1 ? rawPoints[i - 1] : rp;
      const refTo = targetIdx > i ? rawPoints[targetIdx] : rp;
      headingDeg = calcularRumoGraus(refFrom.lat, refFrom.lng, refTo.lat, refTo.lng);

      const dvMs = (baseSpeeds[i] - baseSpeeds[i - 1]) / 3.6;
      gLong = Number(Math.max(-1.2, Math.min(1.2, dvMs / Math.max(0.5, dtSec) / 9.81)).toFixed(2));

      if (rp.ele !== null && prev.ele !== null && rp.ele > prev.ele) {
        elevGainM += rp.ele - prev.ele;
      }
    } else if (rawPoints.length > 1) {
      headingDeg = calcularRumoGraus(rp.lat, rp.lng, rawPoints[1].lat, rawPoints[1].lng);
    }

    const speedKmh = baseSpeeds[i];
    const leanDeg = rp.leanDeg !== null ? Math.round(rp.leanDeg) : 0;
    const clampedRad = (Math.max(-55, Math.min(55, leanDeg)) * Math.PI) / 180;
    const gLat = Number(Math.max(-1.3, Math.min(1.3, Math.tan(clampedRad))).toFixed(2));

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
    if (rp.ele !== null) {
      if (maxEleM === null || rp.ele > maxEleM) maxEleM = rp.ele;
      if (minEleM === null || rp.ele < minEleM) minEleM = rp.ele;
    }
    sumSpeed += speedKmh;

    const tempC = typeof rp.tempC === 'number' && Number.isFinite(rp.tempC) ? rp.tempC : null;
    const windKmh = typeof rp.windKmh === 'number' && Number.isFinite(rp.windKmh) ? Math.round(rp.windKmh) : null;
    const humidityPct =
      typeof rp.humidityPct === 'number' && Number.isFinite(rp.humidityPct)
        ? Math.round(rp.humidityPct)
        : null;
    const weatherCode =
      typeof rp.weatherCode === 'number' && Number.isFinite(rp.weatherCode)
        ? Math.round(rp.weatherCode)
        : null;
    const weatherText = rp.weatherText || null;
    const trafficLevel = rp.trafficLevel || null;
    const trafficSource = rp.trafficSource || null;

    if (tempC !== null) {
      sumTempC += tempC;
      countTempC++;
      if (minTempC === null || tempC < minTempC) minTempC = tempC;
      if (maxTempC === null || tempC > maxTempC) maxTempC = tempC;
    }
    if (windKmh !== null && (maxWindKmh === null || windKmh > maxWindKmh)) {
      maxWindKmh = windKmh;
    }
    if (weatherText) {
      weatherFreq[weatherText] = (weatherFreq[weatherText] || 0) + 1;
    }
    if (trafficLevel && trafficFreq[trafficLevel] !== undefined) {
      trafficFreq[trafficLevel]++;
    }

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
      gLongitudinal: gLong,
      gLateral: gLat,
      tempC,
      windKmh,
      humidityPct,
      weatherCode,
      weatherText,
      trafficLevel,
      trafficSource,
    };
  });

  // Suavização circular do rumo (EMA)
  let smoothSin = Math.sin((points[0].headingDeg * Math.PI) / 180);
  let smoothCos = Math.cos((points[0].headingDeg * Math.PI) / 180);
  const alpha = 0.28;
  for (let i = 1; i < points.length; i++) {
    const rad = (points[i].headingDeg * Math.PI) / 180;
    smoothSin = alpha * Math.sin(rad) + (1 - alpha) * smoothSin;
    smoothCos = alpha * Math.cos(rad) + (1 - alpha) * smoothCos;
    points[i].headingDeg =
      (Math.round((Math.atan2(smoothSin, smoothCos) * 180) / Math.PI) + 360) % 360;
  }

  const waypoints: ReplayWaypoint[] = [];
  rawWaypoints.forEach((w, wIdx) => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < points.length; i++) {
      const d = haversineMeters(w.lat, w.lng, points[i].lat, points[i].lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestDist <= 600) {
      waypoints.push({
        id: `wpt_${wIdx}_${bestIdx}`,
        lat: w.lat,
        lng: w.lng,
        name: w.name,
        desc: w.desc,
        sym: w.sym,
        nearestPointIndex: bestIdx,
        distFromStartKm: points[bestIdx].distFromStartKm,
      });
    }
  });

  const topCorners = detetarTopCurvas(points);
  const stops = detetarParagens(points);
  const distribution = calcularDistribuicao(points);
  const startTimeISO = points[0].timestampISO;
  const endTimeISO = points[points.length - 1].timestampISO;
  const durationSec = Math.max(
    1,
    Math.round((points[points.length - 1].timeMs - points[0].timeMs) / 1000)
  );
  const movSecRounded = Math.max(1, Math.round(movingTimeSec));
  const movingAvgSpeedKmh =
    movingTimeSec > 5
      ? Math.round((movingDistMeters / 1000) / (movingTimeSec / 3600))
      : Math.round(sumSpeed / points.length);

  return {
    ...meta,
    startTimeISO,
    endTimeISO,
    durationSec,
    movingTimeSec: movSecRounded,
    stoppedTimeSec: Math.max(0, Math.round(stoppedTimeSec)),
    distanceKm: Number((distAccumMeters / 1000).toFixed(1)),
    avgSpeedKmh: Math.round(sumSpeed / points.length),
    movingAvgSpeedKmh,
    maxSpeedKmh,
    maxSpeedIndex,
    maxLeanLeftDeg,
    maxLeanLeftIndex,
    maxLeanRightDeg,
    maxLeanRightIndex,
    maxEleM,
    minEleM,
    elevGainM: Math.round(elevGainM),
    avgTempC: countTempC > 0 ? Number((sumTempC / countTempC).toFixed(1)) : null,
    minTempC,
    maxTempC,
    maxWindKmh,
    dominantWeather:
      Object.entries(weatherFreq).sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    dominantTraffic:
      (Object.entries(trafficFreq) as Array<[NivelTrafegoReplay, number]>)
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    hasWeatherData: countTempC > 0 || Object.keys(weatherFreq).length > 0,
    hasTrafficData: Object.values(trafficFreq).some((v) => v > 0),
    points,
    waypoints,
    topCorners,
    stops,
    distribution,
  };
}

export function limparRuidoGPSSessao(session: ReplaySession): ReplaySession {
  const pts = session.points;
  if (pts.length < 4) return session;

  const cleanedRaw: Array<{
    lat: number;
    lng: number;
    ele: number | null;
    timeMs: number;
    timestampISO: string;
    speedKmh: number | null;
    leanDeg: number | null;
    tempC?: number | null;
    windKmh?: number | null;
    humidityPct?: number | null;
    weatherCode?: number | null;
    weatherText?: string | null;
    trafficLevel?: NivelTrafegoReplay | null;
    trafficSource?: string | null;
  }> = [];

  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i];
    const prev = i > 0 ? pts[i - 1] : null;
    const next = i < pts.length - 1 ? pts[i + 1] : null;

    let lat = cur.lat;
    let lng = cur.lng;
    if (prev && next && cur.speedKmh > 5) {
      lat = prev.lat * 0.22 + cur.lat * 0.56 + next.lat * 0.22;
      lng = prev.lng * 0.22 + cur.lng * 0.56 + next.lng * 0.22;
    } else if (prev && cur.speedKmh <= 3) {
      lat = cleanedRaw[cleanedRaw.length - 1]?.lat ?? cur.lat;
      lng = cleanedRaw[cleanedRaw.length - 1]?.lng ?? cur.lng;
    }

    let speedKmh = cur.speedKmh;
    if (prev && next) {
      const avgNeighbor = (prev.speedKmh + next.speedKmh) / 2;
      if (Math.abs(speedKmh - avgNeighbor) > 42) {
        speedKmh = Math.round(avgNeighbor);
      } else {
        speedKmh = Math.round(prev.speedKmh * 0.2 + cur.speedKmh * 0.6 + next.speedKmh * 0.2);
      }
    }

    let leanDeg = cur.leanDeg;
    if (prev && next) {
      leanDeg = Math.round(prev.leanDeg * 0.2 + cur.leanDeg * 0.6 + next.leanDeg * 0.2);
    }

    cleanedRaw.push({
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      ele: cur.ele,
      timeMs: cur.timeMs,
      timestampISO: cur.timestampISO,
      speedKmh,
      leanDeg,
      tempC: cur.tempC,
      windKmh: cur.windKmh,
      humidityPct: cur.humidityPct,
      weatherCode: cur.weatherCode,
      weatherText: cur.weatherText,
      trafficLevel: cur.trafficLevel,
      trafficSource: cur.trafficSource,
    });
  }

  const rebuilt = construirSessaoDePontosBrutos(
    cleanedRaw,
    {
      id: session.id,
      fileName: session.fileName,
      title: session.title,
      source: session.source,
      driveFileId: session.driveFileId,
      addedAtISO: session.addedAtISO,
      isCleaned: true,
      rawXml: session.rawXml,
    },
    session.waypoints.map((w) => ({
      lat: w.lat,
      lng: w.lng,
      name: w.name,
      desc: w.desc,
      sym: w.sym,
    }))
  );

  rebuilt.rawXml = gerarXmlGpxDeSessao(rebuilt);
  return rebuilt;
}

export function gerarXmlGpxDeSessao(session: ReplaySession): string {
  const wptsXml = session.waypoints
    .map(
      (w) =>
        `  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lng.toFixed(6)}"><name>${w.name
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')}</name>${
          w.desc
            ? `<desc>${w.desc.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</desc>`
            : ''
        }</wpt>`
    )
    .join('\n');

  const trkptsXml = session.points
    .map((p) => {
      const wTags = [
        p.tempC !== null ? `<motoatlas:temp_c>${p.tempC.toFixed(1)}</motoatlas:temp_c>` : '',
        p.windKmh !== null ? `<motoatlas:wind_kmh>${p.windKmh}</motoatlas:wind_kmh>` : '',
        p.humidityPct !== null ? `<motoatlas:humidity_pct>${p.humidityPct}</motoatlas:humidity_pct>` : '',
        p.weatherCode !== null ? `<motoatlas:weather_code>${p.weatherCode}</motoatlas:weather_code>` : '',
        p.weatherText ? `<motoatlas:weather_text>${p.weatherText.replace(/[<>&'"]/g, '')}</motoatlas:weather_text>` : '',
        p.trafficLevel ? `<motoatlas:traffic_level>${p.trafficLevel}</motoatlas:traffic_level>` : '',
        p.trafficSource ? `<motoatlas:traffic_source>${p.trafficSource.replace(/[<>&'"]/g, '')}</motoatlas:traffic_source>` : '',
      ].join('');
      return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">${
        p.ele !== null ? `<ele>${p.ele}</ele>` : ''
      }<time>${p.timestampISO}</time><extensions><motoatlas:speed_kmh>${p.speedKmh}</motoatlas:speed_kmh><motoatlas:lean_deg>${p.leanDeg}</motoatlas:lean_deg>${wTags}</extensions></trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoAtlas Replay Studio v3.2.0" xmlns="http://www.topografix.com/GPX/1/1" xmlns:motoatlas="https://motoatlas.app/xmlschemas/v1">
  <metadata><name>${session.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</name></metadata>
${wptsXml}
  <trk>
    <name>${session.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</name>
    <trkseg>
${trkptsXml}
    </trkseg>
  </trk>
</gpx>`;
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
      tempC: number | null;
      windKmh: number | null;
      humidityPct: number | null;
      weatherCode: number | null;
      weatherText: string | null;
      trafficLevel: NivelTrafegoReplay | null;
      trafficSource: string | null;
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

      let speedKmh = extrairNumeroTag(pt, ['speed_kmh']);
      if (speedKmh === null) {
        const speedMs = extrairNumeroTag(pt, ['speed']);
        if (speedMs !== null && speedMs >= 0) {
          speedKmh = Math.round(speedMs * 3.6);
        }
      }

      let leanDeg = extrairNumeroTag(pt, ['lean_deg']);
      let tempC = extrairNumeroTag(pt, ['temp_c']);
      const windKmh = extrairNumeroTag(pt, ['wind_kmh']);
      const humidityPct = extrairNumeroTag(pt, ['humidity_pct']);
      const weatherCode = extrairNumeroTag(pt, ['weather_code']);
      let weatherText = extrairTextoTag(pt, ['weather_text']);
      let trafficLevel = normalizarNivelTrafego(extrairTextoTag(pt, ['traffic_level']));
      const trafficSource = extrairTextoTag(pt, ['traffic_source']);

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
      if (tempC === null && cmtText) {
        const mTemp = cmtText.match(/(-?\d+(?:\.\d+)?)°C\s*\(([^)]+)\)/i);
        if (mTemp) {
          tempC = parseFloat(mTemp[1]);
          if (!weatherText) weatherText = mTemp[2].trim();
        }
      }
      if (trafficLevel === null && cmtText) {
        const mTraf = cmtText.match(/Tr[áa]fego:\s*(livre|moderado|lento|parado)/i);
        if (mTraf) trafficLevel = normalizarNivelTrafego(mTraf[1]);
      }

      rawPoints.push({
        lat,
        lng,
        ele: ele !== null && Number.isFinite(ele) ? Math.round(ele) : null,
        timeMs,
        timestampISO,
        speedKmh,
        leanDeg,
        tempC,
        windKmh,
        humidityPct,
        weatherCode,
        weatherText,
        trafficLevel,
        trafficSource,
      });
    });

    if (rawPoints.length < 2) return null;

    const wptEls = Array.from(doc.querySelectorAll('wpt'));
    const rawWaypoints = wptEls
      .map((wEl, wIdx) => {
        const lat = parseFloat(wEl.getAttribute('lat') || '');
        const lng = parseFloat(wEl.getAttribute('lon') || '');
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return {
          lat,
          lng,
          name: wEl.querySelector('name')?.textContent?.trim() || `Ponto ${wIdx + 1}`,
          desc:
            wEl.querySelector('desc')?.textContent?.trim() ||
            wEl.querySelector('cmt')?.textContent?.trim() ||
            '',
          sym: wEl.querySelector('sym')?.textContent?.trim() || 'pin',
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return construirSessaoDePontosBrutos(
      rawPoints,
      {
        id: driveFileId
          ? `drive_${driveFileId}`
          : `gpx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fileName,
        title,
        source,
        driveFileId,
        addedAtISO: new Date().toISOString(),
        rawXml: xmlText,
      },
      rawWaypoints
    );
  } catch {
    return null;
  }
}

export function gerarSessaoDemonstracaoSintra(): ReplaySession {
  const waypoints: Array<[number, number, number, number, number]> = [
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
      const tempDemo = (20.5 - (ele - 140) * 0.012).toFixed(1);
      const windDemo = Math.round(14 + (ele - 140) * 0.06);
      const humDemo = Math.round(62 + (ele - 140) * 0.05);
      const wTextDemo = ele > 340 ? 'Neblina na Serra' : 'Céu Limpo';
      const wCodeDemo = ele > 340 ? 45 : 0;
      const trafDemo = spd < 45 ? 'moderado' : 'livre';
      xmlPts.push(
        `<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"><ele>${ele}</ele><time>${iso}</time><extensions><motoatlas:speed_kmh>${spd}</motoatlas:speed_kmh><motoatlas:lean_deg>${lean}</motoatlas:lean_deg><motoatlas:temp_c>${tempDemo}</motoatlas:temp_c><motoatlas:wind_kmh>${windDemo}</motoatlas:wind_kmh><motoatlas:humidity_pct>${humDemo}</motoatlas:humidity_pct><motoatlas:weather_code>${wCodeDemo}</motoatlas:weather_code><motoatlas:weather_text>${wTextDemo}</motoatlas:weather_text><motoatlas:traffic_level>${trafDemo}</motoatlas:traffic_level><motoatlas:traffic_source>Open-Meteo + Telemetria</motoatlas:traffic_source></extensions></trkpt>`
      );
      idx++;
    }
  }

  const demoXml = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoAtlas Solo Premium v2.7.0" xmlns="http://www.topografix.com/GPX/1/1" xmlns:motoatlas="https://motoatlas.app/xmlschemas/v1">
  <metadata><name>Demo Serra de Sintra → Cabo da Roca</name></metadata>
  <wpt lat="38.7975" lon="-9.3906"><name>Partida • Vila de Sintra</name><desc>Início da subida da serra</desc></wpt>
  <wpt lat="38.7874" lon="-9.4102"><name>Curva Técnica da Peninha</name><desc>Gancho fechado a 41° de inclinação</desc></wpt>
  <wpt lat="38.7861" lon="-9.4158"><name>Miradouro Alto da Serra</name><desc>Ponto mais alto do percurso (405 m)</desc></wpt>
  <wpt lat="38.7804" lon="-9.4908"><name>Chegada • Cabo da Roca</name><desc>Ponto mais ocidental da Europa continental</desc></wpt>
  <trk><name>Demo Serra de Sintra → Cabo da Roca</name><trkseg>${xmlPts.join('')}</trkseg></trk>
</gpx>`;

  return parseGPXForReplay(demoXml, 'demo-sintra-cabo-da-roca.gpx', 'demo')!;
}
