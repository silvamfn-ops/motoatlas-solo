import React, { useEffect, useRef } from 'react';
import { LocalPonto, RotaCompleta } from '../services/routingService';

declare global {
  interface Window {
    L: any;
  }
}

interface MapViewProps {
  origem: LocalPonto | null;
  destino: LocalPonto | null;
  rotas: RotaCompleta[];
  rotaAtivaId?: string;
  onSelectRota: (id: string) => void;
}

export const MapView: React.FC<MapViewProps> = ({
  origem,
  destino,
  rotas,
  rotaAtivaId,
  onSelectRota,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const layersRef = useRef<any[]>([]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current || !window.L) return;

    const L = window.L;
    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
    }).setView([38.75, -9.15], 10);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    mapInstanceRef.current = map;
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const L = window.L;
    if (!map || !L) return;

    // Limpar camadas anteriores
    layersRef.current.forEach((layer) => map.removeLayer(layer));
    layersRef.current = [];

    const bounds = L.latLngBounds([]);

    if (origem) {
      const mOrigem = L.circleMarker([origem.lat, origem.lng], {
        radius: 7,
        fillColor: '#10b981',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 1,
      })
        .bindPopup(`<b>Partida:</b> ${origem.nome}`)
        .addTo(map);
      layersRef.current.push(mOrigem);
      bounds.extend([origem.lat, origem.lng]);
    }

    if (destino) {
      const mDestino = L.circleMarker([destino.lat, destino.lng], {
        radius: 8,
        fillColor: '#f59e0b',
        color: '#ffffff',
        weight: 2,
        fillOpacity: 1,
      })
        .bindPopup(`<b>Destino:</b> ${destino.nome}`)
        .addTo(map);
      layersRef.current.push(mDestino);
      bounds.extend([destino.lat, destino.lng]);
    }

    // Desenhar primeiro as rotas não selecionadas (a cinzento) e depois a ativa (a dourado/âmbar)
    const rotasOrdenadas = [...rotas].sort((a, b) =>
      a.id === rotaAtivaId ? 1 : b.id === rotaAtivaId ? -1 : 0
    );

    rotasOrdenadas.forEach((rota) => {
      const isAtiva = rota.id === rotaAtivaId;
      const polyline = L.polyline(rota.coordenadas, {
        color: isAtiva ? '#f59e0b' : '#64748b',
        weight: isAtiva ? 6 : 4,
        opacity: isAtiva ? 0.95 : 0.45,
      }).addTo(map);

      polyline.on('click', () => onSelectRota(rota.id));
      layersRef.current.push(polyline);

      if (isAtiva) {
        rota.coordenadas.forEach((coord) => bounds.extend(coord));
      }
    });

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    }
  }, [origem, destino, rotas, rotaAtivaId, onSelectRota]);

  return <div ref={mapContainerRef} className="w-full h-full z-0" />;
};
