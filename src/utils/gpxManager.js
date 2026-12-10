import { haversineMeters } from './turnByTurnEngine';

function simplifyTrackPoints(points, maxPoints = 22) {
  if (!Array.isArray(points) || points.length <= maxPoints) {
    return points;
  }
  const result = [points[0]];
  const totalLen = points.length;
  const step = (totalLen - 1) / (maxPoints - 1);

  for (let i = 1; i < maxPoints - 1; i++) {
    const idx = Math.round(i * step);
    result.push(points[idx]);
  }
  result.push(points[totalLen - 1]);
  return result;
}

function computePolylineDistanceMeters(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
  }
  return total;
}

export function parseGpxFileContent(xmlText, fileName = 'Rota.gpx') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');

  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('O ficheiro GPX selecionado não é um XML válido.');
  }

  const metaName =
    doc.querySelector('trk > name')?.textContent?.trim() ||
    doc.querySelector('rte > name')?.textContent?.trim() ||
    doc.querySelector('metadata > name')?.textContent?.trim() ||
    fileName.replace(/\.gpx$/i, '');

  let rawNodeList = Array.from(doc.querySelectorAll('trkpt'));
  if (rawNodeList.length === 0) {
    rawNodeList = Array.from(doc.querySelectorAll('rtept'));
  }

  const wptNodes = Array.from(doc.querySelectorAll('wpt'));
  const explicitWaypoints = wptNodes
    .map((node, idx) => {
      const lat = parseFloat(node.getAttribute('lat'));
      const lon = parseFloat(node.getAttribute('lon'));
      if (isNaN(lat) || isNaN(lon)) return null;
      const name = node.querySelector('name')?.textContent?.trim() || `Ponto ${idx + 1}`;
      return {
        id: `wpt-${idx}-${lat.toFixed(4)}`,
        name,
        latitude: lat,
        longitude: lon,
        is_via_point: false,
      };
    })
    .filter(Boolean);

  const trackCoords = rawNodeList
    .map((node) => {
      const lat = parseFloat(node.getAttribute('lat'));
      const lon = parseFloat(node.getAttribute('lon'));
      if (isNaN(lat) || isNaN(lon)) return null;
      return [lat, lon];
    })
    .filter(Boolean);

  if (trackCoords.length < 2 && explicitWaypoints.length < 2) {
    throw new Error('O ficheiro GPX não contém pontos de trajeto suficientes.');
  }

  let routingWaypoints = [];
  let distanceKm = 0;

  if (trackCoords.length >= 2) {
    distanceKm = Math.round((computePolylineDistanceMeters(trackCoords) / 1000) * 10) / 10;
    const sampled = simplifyTrackPoints(trackCoords, 22);
    routingWaypoints = sampled.map(([lat, lon], idx) => {
      const isStart = idx === 0;
      const isEnd = idx === sampled.length - 1;
      return {
        id: `gpx-pt-${idx}`,
        name: isStart ? 'Partida GPX' : isEnd ? 'Destino GPX' : `Via ${idx}`,
        latitude: lat,
        longitude: lon,
        is_via_point: !isStart && !isEnd,
      };
    });
  } else {
    routingWaypoints = explicitWaypoints;
    const coords = explicitWaypoints.map((w) => [w.latitude, w.longitude]);
    distanceKm = Math.round((computePolylineDistanceMeters(coords) / 1000) * 10) / 10;
  }

  return {
    id: `gpx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: metaName,
    fileName,
    createdAt: new Date().toISOString(),
    distanceKm,
    rawPolyline: trackCoords,
    waypoints: routingWaypoints,
    explicitStops: explicitWaypoints,
  };
}
