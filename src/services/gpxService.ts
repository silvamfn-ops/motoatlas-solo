import { extrairPontosAmostragem } from './aiRouteService';
import { calcularDistanciaMetros, detetarPontosNegrosNaRota } from '../data/pontosNegrosPT';
import { detetarRadaresNaRota, RadarSINCRO, RADARES_SINCRO_PT } from '../data/radaresPT';
import { RotaCompleta } from './routingService';

export interface RotaGPXSalva {
  id: string;
  nome: string;
  dataImportacao: string;
  distanciaKm: number;
  coordenadas: Array<[number, number]>;
}

export function parseGPXParaRota(xmlText: string, fileName: string): RotaGPXSalva | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');

    const nameEl = doc.querySelector('trk > name, rte > name, metadata > name');
    const nome =
      nameEl?.textContent?.trim() ||
      fileName.replace(/\.gpx$/i, '').replace(/[_-]+/g, ' ');

    let pts = Array.from(doc.querySelectorAll('trkpt'));
    if (pts.length === 0) {
      pts = Array.from(doc.querySelectorAll('rtept'));
    }
    if (pts.length === 0) {
      pts = Array.from(doc.querySelectorAll('wpt'));
    }

    const coordenadas: Array<[number, number]> = [];
    for (const pt of pts) {
      const lat = parseFloat(pt.getAttribute('lat') || '');
      const lon = parseFloat(pt.getAttribute('lon') || '');
      if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
        coordenadas.push([lat, lon]);
      }
    }

    if (coordenadas.length < 2) return null;

    let distMetros = 0;
    for (let i = 1; i < coordenadas.length; i++) {
      distMetros += calcularDistanciaMetros(
        coordenadas[i - 1][0],
        coordenadas[i - 1][1],
        coordenadas[i][0],
        coordenadas[i][1]
      );
    }

    return {
      id: `gpx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      nome,
      dataImportacao: new Date().toLocaleDateString('pt-PT'),
      distanciaKm: Math.max(1, Math.round(distMetros / 1000)),
      coordenadas,
    };
  } catch {
    return null;
  }
}

export function converterGPXParaRotaCompleta(
  gpx: RotaGPXSalva,
  listaRadares: RadarSINCRO[] = RADARES_SINCRO_PT
): RotaCompleta {
  const tempoEstimadoMin = Math.max(5, Math.round((gpx.distanciaKm / 65) * 60));
  const pontosNegrosRota = detetarPontosNegrosNaRota(gpx.coordenadas);
  const radaresRota = detetarRadaresNaRota(gpx.coordenadas, listaRadares);
  const viasPontosNegros = Array.from(new Set(pontosNegrosRota.map((p) => p.via)));
  const coordsObj = gpx.coordenadas.map(([lat, lng]) => ({ lat, lng }));

  const passos = [];
  const total = gpx.coordenadas.length;
  const numWaypoints = Math.min(12, Math.max(2, Math.floor(total / 15)));
  const stepIdx = Math.max(1, Math.floor((total - 1) / numWaypoints));

  for (let i = 0; i < total; i += stepIdx) {
    const isUltimo = i + stepIdx >= total - 1;
    const proxIdx = isUltimo ? total - 1 : i + stepIdx;
    const dist = calcularDistanciaMetros(
      gpx.coordenadas[i][0],
      gpx.coordenadas[i][1],
      gpx.coordenadas[proxIdx][0],
      gpx.coordenadas[proxIdx][1]
    );
    passos.push({
      instrucao: isUltimo ? 'Chegada ao fim do trilho GPX' : 'Seguir trilho GPX',
      rua: gpx.nome,
      distanciaMetros: dist,
      tipoManobra: isUltimo ? 'arrive' : 'straight',
      coordenada: gpx.coordenadas[proxIdx],
      limiteViaKmh: 90,
      faixas: [{ direcao: 'straight' as const, ativa: true }],
    });
    if (isUltimo) break;
  }

  return {
    id: gpx.id,
    resumo: `Trilho GPX: ${gpx.nome}`,
    distanciaKm: gpx.distanciaKm,
    tempoEstimadoMin,
    atrasoTransitoMin: 0,
    temPortagens: false,
    indiceSinuosidade: 75,
    incidentes: [],
    coordenadas: gpx.coordenadas,
    tipoVia: 'sinuosa',
    passos,
    pontosNegrosRota,
    radaresRota,
    incidentesTransitoRota: [],
    nivelTransito: 'livre',
    pontosNegrosCount: pontosNegrosRota.length,
    pontosNegrosVias: viasPontosNegros,
    pontosAmostragem: extrairPontosAmostragem(coordsObj, tempoEstimadoMin, new Date()),
  };
}
