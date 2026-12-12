import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { LocalPonto, RotaCompleta } from '../services/routingService';
import { PONTOS_NEGROS_ANSR } from '../data/pontosNegrosPT';
import { RadarSINCRO } from '../data/radaresPT';
import { IncidenteTransito } from '../services/trafficService';

interface MapViewProps {
  origem: LocalPonto | null;
  posicaoMoto?: { lat: number; lng: number } | null;
  headingGraus?: number;
  modoHeadingUp?: boolean;
  paragemIntermedia?: LocalPonto | null;
  destino: LocalPonto | null;
  rotas: RotaCompleta[];
  rotaAtivaId?: string;
  listaRadares?: RadarSINCRO[];
  incidentesTransito?: IncidenteTransito[];
  mostrarTransito?: boolean;
  onSelectRota: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  layoutTrigger?: any;
  modoClaro?: boolean;
  mostrarPontosNegros?: boolean;
  mostrarRadares?: boolean;
  seguirMoto?: boolean;
  onUserDragMap?: () => void;
}

function deltaAngularCurto(atual: number, alvo: number): number {
  let diff = ((alvo - atual + 540) % 360) - 180;
  if (diff === -180) diff = 180;
  return diff;
}

export const FreeRideView: React.FC<MapViewProps> = ({
  origem,
  posicaoMoto,
  headingGraus = 0,
  modoHeadingUp = false,
  paragemIntermedia,
  destino,
  rotas,
  rotaAtivaId,
  listaRadares = [],
  incidentesTransito = [],
  mostrarTransito = true,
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
  const rotationWrapperRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layersRef = useRef<L.Layer[]>([]);
  const pontosNegrosLayersRef = useRef<L.Layer[]>([]);
  const radaresLayersRef = useRef<L.Layer[]>([]);
  const transitoLayersRef = useRef<L.Layer[]>([]);
  const motoMarkerRef = useRef<L.Marker | null>(null);
  const motoArrowInnerRef = useRef<HTMLDivElement | null>(null);
  const hasFittedBoundsRef = useRef<string>('');
  const safeHeading = Number.isFinite(headingGraus) ? headingGraus : 0;

  // Refs para interpolação contínua a 60fps sem re-renders React
  const targetPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const renderedPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const targetHeadingRef = useRef<number>(safeHeading);
  const renderedHeadingRef = useRef<number>(safeHeading);
  const seguirMotoRef = useRef<boolean>(seguirMoto);
  const modoHeadingUpRef = useRef<boolean>(modoHeadingUp);

  useEffect(() => {
    targetHeadingRef.current = safeHeading;
  }, [safeHeading]);

  useEffect(() => {
    seguirMotoRef.current = seguirMoto;
  }, [seguirMoto]);

  useEffect(() => {
    modoHeadingUpRef.current = modoHeadingUp;
  }, [modoHeadingUp]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      zoomAnimation: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
    }).setView([38.75, -9.15], 12);

    const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
      keepBuffer: 4,
      updateWhenZooming: false,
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
    }, 100);
    return () => clearTimeout(timer);
  }, [layoutTrigger, modoHeadingUp]);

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

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    radaresLayersRef.current.forEach((l) => map.removeLayer(l));
    radaresLayersRef.current = [];

    if (!mostrarRadares) return;

    listaRadares.forEach((rad) => {
      const isPessoal = rad.tipo === 'pessoal';
      const isOsm = rad.tipo === 'osm_dinamico';
      const cor = isPessoal ? '#a855f7' : isOsm ? '#38bdf8' : '#f59e0b';

      const marcadorRadar = L.circleMarker([rad.lat, rad.lng], {
        radius: 6.5,
        fillColor: cor,
        color: '#ffffff',
        weight: 2,
        fillOpacity: 1,
      })
        .bindPopup(
          `<div style="font-family:sans-serif;min-width:170px;">
            <strong style="color:#d97706;">📷 RADAR (${rad.via})</strong><br/>
            <span style="font-size:12px;">${rad.local}</span><br/>
            <strong>Limite: ${rad.limiteKmh} km/h</strong>
          </div>`
        )
        .addTo(map);

      radaresLayersRef.current.push(marcadorRadar);
    });
  }, [mostrarRadares, listaRadares]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    transitoLayersRef.current.forEach((l) => map.removeLayer(l));
    transitoLayersRef.current = [];

    if (!mostrarTransito || !incidentesTransito || incidentesTransito.length === 0) return;

    incidentesTransito.forEach((inc) => {
      const cor =
        inc.tipo === 'corte_estrada'
          ? '#ef4444'
          : inc.tipo === 'acidente'
          ? '#f97316'
          : inc.tipo === 'engarrafamento'
          ? '#eab308'
          : '#38bdf8';
      const emoji =
        inc.tipo === 'corte_estrada'
          ? '⛔'
          : inc.tipo === 'acidente'
          ? '💥'
          : inc.tipo === 'engarrafamento'
          ? '🚦'
          : '🚧';

      const icon = L.divIcon({
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#0f172a;border:2.5px solid ${cor};display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 2px 8px rgba(0,0,0,0.65);">${emoji}</div>`,
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([inc.lat, inc.lng], { icon })
        .bindPopup(
          `<div style="font-family:sans-serif;min-width:190px;">
            <strong style="color:${cor};">${emoji} ${inc.titulo} (${inc.via})</strong><br/>
            <span style="font-size:12px;">${inc.descricao}</span><br/>
            ${inc.atrasoMin > 0 ? `<strong>Atraso estimado: +${inc.atrasoMin} min</strong>` : ''}
          </div>`
        )
        .addTo(map);

      transitoLayersRef.current.push(marker);
    });
  }, [mostrarTransito, incidentesTransito]);

  // Atualizar coordenada alvo da mota e criar marcador uma única vez
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !posicaoMoto || !Number.isFinite(posicaoMoto.lat) || !Number.isFinite(posicaoMoto.lng)) return;

    targetPosRef.current = { lat: posicaoMoto.lat, lng: posicaoMoto.lng };
    if (!renderedPosRef.current) {
      renderedPosRef.current = { lat: posicaoMoto.lat, lng: posicaoMoto.lng };
    }

    if (!motoMarkerRef.current) {
      const arrowSvg = `
        <div id="moto-cursor-arrow" style="width:38px;height:38px;display:flex;align-items:center;justify-content:center;will-change:transform;transform:rotate(${safeHeading}deg);">
          <svg viewBox="0 0 40 40" width="38" height="38">
            <circle cx="20" cy="20" r="17" fill="#020617" fill-opacity="0.9" stroke="#10b981" stroke-width="2.5"/>
            <polygon points="20,6 30,29 20,23 10,29" fill="#10b981"/>
          </svg>
        </div>
      `;

      const icon = L.divIcon({
        html: arrowSvg,
        className: '',
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      });

      motoMarkerRef.current = L.marker([posicaoMoto.lat, posicaoMoto.lng], { icon }).addTo(map);
      const el = motoMarkerRef.current.getElement();
      if (el) {
        motoArrowInnerRef.current = el.querySelector('#moto-cursor-arrow');
      }
    }
  }, [posicaoMoto, safeHeading]);

  // Loop contínuo a 60fps para rotação instantânea da bússola e deslizamento fluido do mapa
  useEffect(() => {
    let rafId: number;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      // Suavização exponencial independente da taxa de atualização (60Hz / 120Hz ProMotion)
      const alphaRot = 1 - Math.exp(-16 * dt);
      const alphaPos = 1 - Math.exp(-10 * dt);

      const diffAng = deltaAngularCurto(renderedHeadingRef.current, targetHeadingRef.current);
      if (Math.abs(diffAng) > 0.05) {
        renderedHeadingRef.current = (renderedHeadingRef.current + diffAng * alphaRot + 360) % 360;
      } else {
        renderedHeadingRef.current = targetHeadingRef.current;
      }

      const angAtual = renderedHeadingRef.current;

      // 1. Aplicar rotação GPU direta no contentor do mapa
      if (rotationWrapperRef.current) {
        if (modoHeadingUpRef.current && seguirMotoRef.current) {
          rotationWrapperRef.current.style.transform = `translate3d(0,0,0) scale(1.45) rotate(${-angAtual.toFixed(2)}deg)`;
        } else {
          rotationWrapperRef.current.style.transform = 'translate3d(0,0,0) scale(1) rotate(0deg)';
        }
      }

      // 2. Rodar a seta da mota em sincronia
      if (motoMarkerRef.current) {
        if (!motoArrowInnerRef.current) {
          const el = motoMarkerRef.current.getElement();
          if (el) motoArrowInnerRef.current = el.querySelector('#moto-cursor-arrow');
        }
        if (motoArrowInnerRef.current) {
          motoArrowInnerRef.current.style.transform = `rotate(${angAtual.toFixed(2)}deg)`;
        }
      }

      // 3. Interpolar posição da mota e câmara look-ahead
      const map = mapInstanceRef.current;
      const targetPos = targetPosRef.current;
      const currPos = renderedPosRef.current;

      if (map && targetPos && currPos && motoMarkerRef.current) {
        const dLat = targetPos.lat - currPos.lat;
        const dLng = targetPos.lng - currPos.lng;
        // Se for um salto grande (> ~300m, ex.: início de rota), salta direto
        if (Math.abs(dLat) > 0.003 || Math.abs(dLng) > 0.003) {
          currPos.lat = targetPos.lat;
          currPos.lng = targetPos.lng;
        } else {
          currPos.lat += dLat * alphaPos;
          currPos.lng += dLng * alphaPos;
        }

        motoMarkerRef.current.setLatLng([currPos.lat, currPos.lng]);

        if (seguirMotoRef.current) {
          const currentZoom = Number.isFinite(map.getZoom()) ? map.getZoom() : 16;
          const targetZoom = Math.max(currentZoom, 16);
          const size = map.getSize();
          if (size.y > 0) {
            const offsetPx = Math.round(size.y * 0.22);
            const motoPoint = map.project([currPos.lat, currPos.lng], targetZoom);

            if (modoHeadingUpRef.current) {
              const rad = (angAtual * Math.PI) / 180;
              const aheadPoint = L.point(
                motoPoint.x + Math.sin(rad) * offsetPx,
                motoPoint.y - Math.cos(rad) * offsetPx
              );
              const aheadLatLng = map.unproject(aheadPoint, targetZoom);
              map.setView(aheadLatLng, targetZoom, { animate: false });
            } else {
              const aheadPoint = L.point(motoPoint.x, motoPoint.y - offsetPx);
              const aheadLatLng = map.unproject(aheadPoint, targetZoom);
              map.setView(aheadLatLng, targetZoom, { animate: false });
            }
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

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
        color: isAtiva ? (rota.tipoVia === 'sinuosa' ? '#f59e0b' : '#38bdf8') : '#64748b',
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

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950">
      <div
        ref={rotationWrapperRef}
        className="w-full h-full min-h-[220px] z-0 map-heading-wrapper"
      >
        <div ref={mapContainerRef} className="w-full h-full" />
      </div>
    </div>
  );
};

export default FreeRideView;
