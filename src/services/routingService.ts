import { extrairPontosAmostragem, RotaCandidata } from './aiRouteService';

export interface LocalPonto {
  nome: string;
  subtitulo?: string;
  lat: number;
  lng: number;
}

export interface RotaCompleta extends RotaCandidata {
  coordenadas: Array<[number, number]>;
  tipoVia: 'rapida' | 'sem_portagens' | 'nacionais';
}

export async function pesquisarLocal(query: string): Promise<LocalPonto[]> {
  if (!query || query.trim().length < 2) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
    query
  )}&limit=6&addressdetails=1`;
  const res = await fetch(url, {
    headers: { 'Accept-Language': 'pt-PT,pt' },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return data.map((item: any) => {
    const partes = item.display_name.split(',');
    return {
      nome: partes[0].trim(),
      subtitulo: partes.slice(1, 4).join(', ').trim(),
      lat: parseFloat(item.lat),
      lng: parseFloat(item.lon),
    };
  });
}

export async function calcularRotasAlternativas(
  origem: LocalPonto,
  destino: LocalPonto
): Promise<RotaCompleta[]> {
  const horaPartida = new Date();
  const rotas: RotaCompleta[] = [];

  const urlPrincipal = `https://router.project-osrm.org/route/v1/driving/${origem.lng},${origem.lat};${destino.lng},${destino.lat}?overview=full&geometries=geojson&alternatives=true&steps=true`;
  const urlSemPortagens = `https://router.project-osrm.org/route/v1/driving/${origem.lng},${origem.lat};${destino.lng},${destino.lat}?overview=full&geometries=geojson&exclude=toll&steps=true`;

  const [resPrincipal, resSemPortagens] = await Promise.allSettled([
    fetch(urlPrincipal).then((r) => r.json()),
    fetch(urlSemPortagens).then((r) => r.json()),
  ]);

  const processarRotaOSRM = (
    route: any,
    id: string,
    labelPrefix: string,
    temPortagens: boolean,
    tipoVia: 'rapida' | 'sem_portagens' | 'nacionais'
  ): RotaCompleta => {
    const coordsLatLng: Array<[number, number]> = route.geometry.coordinates.map(
      (c: [number, number]) => [c[1], c[0]]
    );
    const coordsObj = coordsLatLng.map(([lat, lng]) => ({ lat, lng }));
    const distanciaKm = Math.round(route.distance / 1000);
    const tempoEstimadoMin = Math.max(1, Math.round(route.duration / 60));

    const vias = Array.from(
      new Set(
        (route.legs?.[0]?.steps || [])
          .map((s: any) => s.ref || s.name)
          .filter((n: string) => n && n.length > 1)
      )
    ).slice(0, 3);

    const resumoVias = vias.length > 0 ? `Via ${vias.join(', ')}` : labelPrefix;

    return {
      id,
      resumo: resumoVias,
      distanciaKm,
      tempoEstimadoMin,
      atrasoTransitoMin: 0,
      temPortagens,
      incidentes: [],
      coordenadas: coordsLatLng,
      tipoVia,
      pontosAmostragem: extrairPontosAmostragem(coordsObj, tempoEstimadoMin, horaPartida),
    };
  };

  if (resPrincipal.status === 'fulfilled' && resPrincipal.value?.routes?.length > 0) {
    const r0 = resPrincipal.value.routes[0];
    rotas.push(processarRotaOSRM(r0, 'rota_rapida', 'Trajeto Principal', true, 'rapida'));

    if (resPrincipal.value.routes.length > 1) {
      const r1 = resPrincipal.value.routes[1];
      rotas.push(processarRotaOSRM(r1, 'rota_alt_1', 'Estradas Nacionais / Alternativa', true, 'nacionais'));
    }
  }

  if (resSemPortagens.status === 'fulfilled' && resSemPortagens.value?.routes?.length > 0) {
    const rNoToll = resSemPortagens.value.routes[0];
    const distNoToll = Math.round(rNoToll.distance / 1000);
    const jaExiste = rotas.some(
      (r) =>
        Math.abs(r.distanciaKm - distNoToll) < 2 &&
        r.tempoEstimadoMin === Math.round(rNoToll.duration / 60)
    );
    if (!jaExiste) {
      rotas.push(
        processarRotaOSRM(
          rNoToll,
          'rota_sem_portagens',
          'Sem Portagens / Nacionais',
          false,
          'sem_portagens'
        )
      );
    }
  }

  return rotas;
}
