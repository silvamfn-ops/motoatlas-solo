import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { LocalPonto, RotaCompleta } from '../services/routingService';

interface MapViewProps {
  origem: LocalPonto | null;
  destino: LocalPonto | null;
  rotas: RotaCompleta[];
  rotaAtivaId?: string;
  onSelectRota: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  layoutTrigger?: any;
}

export const FreeRideView: React.FC<MapViewProps> = ({
  origem,
  destino,
  rotas,
  rotaAtivaId,
  onSelectRota,
  onMapClick,
  layoutTrigger,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.Layer[]>([]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
    }).setView([38.75, -9.15], 10);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    if (onMapClick) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        onMapClick(e.latlng.lat, e.latlng.lng);
      });
    }

    mapInstanceRef.current = map;

    // Observa mudanças de tamanho (rotação landscape/portrait ou toggle split-screen)
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
    };
  }, [onMapClick]);

  // Força recálculo de tamanho do Leaflet sempre que alternar entre Mapa Cheio / Split-Screen
  useEffect(() => {
    const timer = setTimeout(() => {
      mapInstanceRef.current?.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [layoutTrigger]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    layersRef.current.forEach((layer) => map.removeLayer(layer));
    layersRef.current = [];

    const bounds = L.latLngBounds([]);

    if (origem) {
      const mOrigem = L.circleMarker([origem.lat, origem.lng], {
        radius: 9,
        fillColor: '#10b981',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 1,
      })
        .bindPopup(`<b>Partida:</b> ${origem.nome}`)
        .addTo(map);
      layersRef.current.push(mOrigem);
      bounds.extend([origem.lat, origem.lng]);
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
        color: isAtiva ? '#f59e0b' : '#64748b',
        weight: isAtiva ? 7 : 5,
        opacity: isAtiva ? 0.95 : 0.45,
      }).addTo(map);

      polyline.on('click', () => onSelectRota(rota.id));
      layersRef.current.push(polyline);

      if (isAtiva) {
        rota.coordenadas.forEach((coord) => bounds.extend(coord));
      }
    });

    if (bounds.isValid()) {
      map.invalidateSize();
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 14 });
    }
  }, [origem, destino, rotas, rotaAtivaId, onSelectRota]);

  return <div ref={mapContainerRef} className="w-full h-full min-h-[220px] z-0" />;
};

export default FreeRideView;
