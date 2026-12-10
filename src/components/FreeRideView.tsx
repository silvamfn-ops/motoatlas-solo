import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { LocalPonto, RotaCompleta } from '../services/routingService';
import { PONTOS_NEGROS_ANSR } from '../data/pontosNegrosPT';
import { RADARES_SINCRO_PT } from '../data/radaresPT';

interface MapViewProps {
  origem: LocalPonto | null;
  posicaoMoto?: { lat: number; lng: number } | null;
  paragemIntermedia?: LocalPonto | null;
  destino: LocalPonto | null;
  rotas: RotaCompleta[];
  rotaAtivaId?: string;
  onSelectRota: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  layoutTrigger?: any;
  modoClaro?: boolean;
  mostrarPontosNegros?: boolean;
  mostrarRadares?: boolean;
  seguirMoto?: boolean;
  onUserDragMap?: () => void;
}

export const FreeRideView: React.FC<MapViewProps> = ({
  origem,
  posicaoMoto,
  paragemIntermedia,
  destino,
  rotas,
  rotaAtivaId,
  onSelectRota,
  onMapClick,
  layoutTrigger,
  modoClaro = false,
  mostrarPontosNegros = true,
  mostrarRadares = true,
  seguirMoto = false,
  onUserDragMap,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layersRef = useRef<L.Layer[]>([]);
  const pontosNegrosLayersRef = useRef<L.Layer[]>([]);
  const radaresLayersRef = useRef<L.Layer[]>([]);
  const motoMarkerRef = useRef<L.CircleMarker | null>(null);
  const hasFittedBoundsRef = useRef<string>('');

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
    }).setView([38.75, -9.15], 12);

    const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
      className: modoClaro ? '' : 'osm-dark-tiles',
    }).addTo(map);

    tileLayerRef.current = tileLayer;

    if (onMapClick) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onMapClick(e.latlng.lat, e.latlng.lng);
      });
    }

    if (onUserDragMap) {
      map.on('dragstart', () => {
        onUserDragMap();
      });
    }

    mapInstanceRef.current = map;

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(mapContainerRef.current);

    return () => {
      observer.disconnect();
    };
  }, [onMapClick, onUserDragMap]);

  useEffect(() => {
    const container = tileLayerRef.current?.getContainer();
    if (!container) return;
    if (modoClaro) {
      container.classList.remove('osm-dark-tiles');
    } else {
      container.classList.add('osm-dark-tiles');
    }
  }, [modoClaro]);

  useEffect(() => {
    const timer = setTimeout(() => {
      mapInstanceRef.current?.invalidateSize();
    }, 120);
    return () => clearTimeout(timer);
  }, [layoutTrigger]);

  // Camada de Pontos Negros ANSR
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    pontosNegrosLayersRef.current.forEach((l) => map.removeLayer(l));
    pontosNegrosLayersRef.current = [];

    if (!mostrarPontosNegros) return;

    PONTOS_NEGROS_ANSR.forEach((pn) => {
      const zonaCirculo = L.circle([pn.lat, pn.lng], {
        radius: pn.raioAlertaMetros,
        color: '#ef4444',
        weight: 1.5,
        fillColor: '#ef4444',
        fillOpacity: 0.14,
      }).addTo(map);

      const marcadorCentro = L.circleMarker([pn.lat, pn.lng], {
        radius: 5.5,
        fillColor: '#dc2626',
        color: '#fef08a',
        weight: 2,
        fillOpacity: 1,
      })
        .bindPopup(
          `<div style="font-family:sans-serif;min-width:180px;">
            <strong style="color:#dc2626;">⚠️ PONTO NEGRO ANSR (${pn.via})</strong><br/>
            <span style="font-size:12px;">${pn.zona}</span><br/>
            <em style="font-size:11px;color:#334155;">${pn.riscoMotociclistas}</em>
          </div>`
        )
        .addTo(map);

      pontosNegrosLayersRef.current.push(zonaCirculo, marcadorCentro);
    });
  }, [mostrarPontosNegros]);

  // Camada de Radares SINCRO (âmbar/azul)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    radaresLayersRef.current.forEach((l) => map.removeLayer(l));
    radaresLayersRef.current = [];

    if (!mostrarRadares) return;

    RADARES_SINCRO_PT.forEach((rad) => {
      const marcadorRadar = L.circleMarker([rad.lat, rad.lng], {
        radius: 6.5,
        fillColor: '#f59e0b',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 1,
      })
        .bindPopup(
          `<div style="font-family:sans-serif;min-width:170px;">
            <strong style="color:#d97706;">📷 RADAR SINCRO (${rad.via})</strong><br/>
            <span style="font-size:12px;">${rad.local}</span><br/>
            <strong>Limite: ${rad.limiteKmh} km/h</strong> (${
            rad.tipo === 'velocidade_media' ? 'Velocidade Média' : 'Radar Fixo'
          })
          </div>`
        )
        .addTo(map);

      radaresLayersRef.current.push(marcadorRadar);
    });
  }, [mostrarRadares]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !posicaoMoto) return;

    if (motoMarkerRef.current) {
      motoMarkerRef.current.setLatLng([posicaoMoto.lat, posicaoMoto.lng]);
    } else {
      motoMarkerRef.current = L.circleMarker([posicaoMoto.lat, posicaoMoto.lng], {
        radius: 10,
        fillColor: '#10b981',
        color: '#ffffff',
        weight: 3,
        fillOpacity: 1,
      })
        .bindPopup('<b>A tua Mota</b>')
        .addTo(map);
    }

    if (seguirMoto) {
      const targetZoom = Math.max(map.getZoom(), 16);
      map.setView([posicaoMoto.lat, posicaoMoto.lng], targetZoom, { animate: true });
    }
  }, [posicaoMoto, seguirMoto]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    map.invalidateSize();
    layersRef.current.forEach((layer) => map.removeLayer(layer));
    layersRef.current = [];

    const bounds = L.latLngBounds([]);

    if (origem) {
      const mOrigem = L.circleMarker([origem.lat, origem.lng], {
        radius: 8,
        fillColor: '#10b981',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 0.9,
      })
        .bindPopup(`<b>Partida:</b> ${origem.nome}`)
        .addTo(map);
      layersRef.current.push(mOrigem);
      bounds.extend([origem.lat, origem.lng]);
    }

    if (paragemIntermedia) {
      const mParagem = L.circleMarker([paragemIntermedia.lat, paragemIntermedia.lng], {
        radius: 9,
        fillColor: '#06b6d4',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 1,
      })
        .bindPopup(`<b>Paragem:</b> ${paragemIntermedia.nome}`)
        .addTo(map);
      layersRef.current.push(mParagem);
      bounds.extend([paragemIntermedia.lat, paragemIntermedia.lng]);
    }

    if (destino) {
      const mDestino = L.circleMarker([destino.lat, destino.lng], {
        radius: 10,
        fillColor: '#f59e0b',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 1,
      })
        .bindPopup(`<b>Destino:</b> ${destino.nome}`)
        .addTo(map);
      layersRef.current.push(mDestino);
      bounds.extend([destino.lat, destino.lng]);
    }

    const rotasOrdenadas = [...rotas].sort((a, b) =>
      a.id === rotaAtivaId ? 1 : b.id === rotaAtivaId ? -1 : 0
    );

    rotasOrdenadas.forEach((rota) => {
      const isAtiva = rota.id === rotaAtivaId;
      const polyline = L.polyline(rota.coordenadas, {
        color: isAtiva ? '#38bdf8' : '#64748b',
        weight: isAtiva ? 7 : 5,
        opacity: isAtiva ? 0.95 : 0.45,
      }).addTo(map);

      polyline.on('click', () => onSelectRota(rota.id));
      layersRef.current.push(polyline);

      if (isAtiva) {
        rota.coordenadas.forEach((coord) => bounds.extend(coord));
      }
    });

    const routeKey = `${destino?.lat}-${destino?.lng}-${paragemIntermedia?.lat}-${rotaAtivaId}-${rotas.length}`;
    if (bounds.isValid() && hasFittedBoundsRef.current !== routeKey && !seguirMoto) {
      hasFittedBoundsRef.current = routeKey;
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 15 });
    }
  }, [origem, paragemIntermedia, destino, rotas, rotaAtivaId, onSelectRota, seguirMoto]);

  return <div ref={mapContainerRef} className="w-full h-full min-h-[220px] z-0" />;
};

export default FreeRideView;
