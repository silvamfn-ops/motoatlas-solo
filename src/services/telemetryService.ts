import { calcularDistanciaMetros } from '../data/pontosNegrosPT';

export interface PontoTelemetria {
  lat: number;
  lng: number;
  alt: number | null;
  speedKmh: number;
  timestampISO: string;
}

export interface ViagemGravada {
  id: string;
  nome: string;
  dataInicio: string;
  duracaoMin: number;
  distanciaKm: number;
  velocidadeMediaKmh: number;
  velocidadeMaxKmh: number;
  altitudeMaxM: number | null;
  pontos: PontoTelemetria[];
}

export function gerarConteudoGPX(viagem: ViagemGravada): string {
  const trkpts = viagem.pontos
    .map((p) => {
      const eleTag = p.alt !== null ? `<ele>${Math.round(p.alt)}</ele>` : '';
      return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">${eleTag}<time>${p.timestampISO}</time></trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MotoAtlas Solo Premium v1.5.0" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${viagem.nome.replace(/[<>&'"]/g, '')}</name>
    <time>${viagem.pontos[0]?.timestampISO || new Date().toISOString()}</time>
  </metadata>
  <trk>
    <name>${viagem.nome.replace(/[<>&'"]/g, '')}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

export function descarregarFicheiroGPX(viagem: ViagemGravada): void {
  const xml = gerarConteudoGPX(viagem);
  const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = viagem.nome
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  a.href = url;
  a.download = `motoatlas-${slug || 'passeio'}.gpx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function resumirTelemetria(
  nome: string,
  pontos: PontoTelemetria[],
  inicioMs: number
): ViagemGravada | null {
  if (pontos.length < 2) return null;

  let distMetros = 0;
  let velMax = 0;
  let somaVel = 0;
  let altMax: number | null = null;

  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i];
    if (p.speedKmh > velMax) velMax = p.speedKmh;
    somaVel += p.speedKmh;
    if (p.alt !== null && (altMax === null || p.alt > altMax)) {
      altMax = Math.round(p.alt);
    }
    if (i > 0) {
      distMetros += calcularDistanciaMetros(
        pontos[i - 1].lat,
        pontos[i - 1].lng,
        p.lat,
        p.lng
      );
    }
  }

  const duracaoMin = Math.max(1, Math.round((Date.now() - inicioMs) / 60000));
  const distanciaKm = Number((distMetros / 1000).toFixed(1));
  const velocidadeMediaKmh = Math.round(somaVel / pontos.length);

  return {
    id: `trip_${Date.now()}`,
    nome: nome || `Passeio ${new Date().toLocaleDateString('pt-PT')}`,
    dataInicio: new Date(inicioMs).toLocaleString('pt-PT', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
    duracaoMin,
    distanciaKm,
    velocidadeMediaKmh,
    velocidadeMaxKmh: Math.round(velMax),
    altitudeMaxM: altMax,
    pontos,
  };
}
