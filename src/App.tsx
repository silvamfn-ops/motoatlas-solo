import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import maplibregl from 'maplibre-gl';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Upload,
  FolderOpen,
  Cloud,
  CloudUpload,
  Trash2,
  Gauge,
  Compass,
  Mountain,
  Clock,
  Navigation,
  Layers,
  Flame,
  Zap,
  ChevronLeft,
  ChevronRight,
  Search,
  CheckCircle2,
  AlertCircle,
  Bike,
} from 'lucide-react';
import {
  gerarSessaoDemonstracaoSintra,
  parseGPXForReplay,
  ReplayPoint,
  ReplaySession,
} from './services/gpxReplayParser';
import {
  arquivarGpxNoDrive,
  autenticarGoogleDrive,
  descarregarConteudoGpxDrive,
  listarFicheirosGpxNoDrive,
  DriveGpxFileItem,
} from './services/googleDriveGpxService';
import { LeanHorizonGauge } from './components/LeanHorizonGauge';

type ColorMode = 'lean' | 'speed';
type MapStyleMode = 'dark' | 'streets' | 'satellite';

const STORAGE_SESSIONS_KEY = 'motoatlas_replay_sessions_v1';
const STORAGE_DRIVE_CLIENT_KEY = 'motoatlas_replay_google_client_id';
const STORAGE_DRIVE_FOLDER_KEY = 'motoatlas_replay_google_folder';

function formatarDuracaoSegundos(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

function formatarHoraCurta(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-PT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '--:--:--';
  }
}

function formatarDataCurta(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function corSegmento(pt: ReplayPoint, mode: ColorMode): string {
  if (mode === 'lean') {
    const abs = Math.abs(pt.leanDeg);
    if (abs >= 40) return '#f43f5e'; // Vermelho vivo (>= 40°)
    if (abs >= 28) return '#f59e0b'; // Âmbar (28° - 39°)
    if (abs >= 15) return '#38bdf8'; // Azul céu (15° - 27°)
    return '#10b981'; // Verde (reta / < 15°)
  } else {
    const v = pt.speedKmh;
    if (v >= 120) return '#f43f5e';
    if (v >= 90) return '#f59e0b';
    if (v >= 60) return '#38bdf8';
    return '#10b981';
  }
}

function buildColoredGeoJSON(points: ReplayPoint[], mode: ColorMode) {
  const features: any[] = [];
  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1];
    const p2 = points[i];
    features.push({
      type: 'Feature',
      properties: {
        color: corSegmento(p2, mode),
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [p1.lng, p1.lat],
          [p2.lng, p2.lat],
        ],
      },
    });
  }
  return {
    type: 'FeatureCollection',
    features,
  };
}

export default function App() {
  // Biblioteca de gravações guardadas localmente
  const [sessions, setSessions] = useState<ReplaySession[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SESSIONS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ReplaySession[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [gerarSessaoDemonstracaoSintra()];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => sessions[0]?.id || '');
  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0] || null,
    [sessions, activeSessionId]
  );

  // Estado do leitor NVR
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(5); // 1x, 2x, 5x, 10x, 20x
  const [colorMode, setColorMode] = useState<ColorMode>('lean');
  const [mapStyleMode, setMapStyleMode] = useState<MapStyleMode>('dark');
  const [followCamera, setFollowCamera] = useState<boolean>(true);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  // Integração Google Drive opcional
  const [driveModalOpen, setDriveModalOpen] = useState<boolean>(false);
  const [googleClientId, setGoogleClientId] = useState<string>(
    () =>
      localStorage.getItem(STORAGE_DRIVE_CLIENT_KEY) ||
      import.meta.env.VITE_GOOGLE_CLIENT_ID ||
      ''
  );
  const [driveFolderName, setDriveFolderName] = useState<string>(
    () => localStorage.getItem(STORAGE_DRIVE_FOLDER_KEY) || 'MotoAtlas_Logs'
  );
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveGpxFileItem[]>([]);
  const [driveBusy, setDriveBusy] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const motoMarkerRef = useRef<maplibregl.Marker | null>(null);
  const motoArrowRef = useRef<HTMLDivElement | null>(null);
  const peakMarkersRef = useRef<maplibregl.Marker[]>([]);

  // Persistir sessões (sem rawXml gigante se ultrapassar quota)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(sessions.slice(0, 25)));
    } catch {
      try {
        const slim = sessions.slice(0, 15).map((s) => ({ ...s, rawXml: undefined }));
        localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(slim));
      } catch {}
    }
  }, [sessions]);

  useEffect(() => {
    localStorage.setItem(STORAGE_DRIVE_CLIENT_KEY, googleClientId);
  }, [googleClientId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_DRIVE_FOLDER_KEY, driveFolderName);
  }, [driveFolderName]);

  // Reiniciar cursor ao mudar de gravação
  useEffect(() => {
    setCurrentIndex(0);
    setIsPlaying(false);
  }, [activeSessionId]);

  const currentPoint: ReplayPoint | null = useMemo(() => {
    if (!activeSession || activeSession.points.length === 0) return null;
    const safeIdx = Math.max(0, Math.min(activeSession.points.length - 1, currentIndex));
    return activeSession.points[safeIdx];
  }, [activeSession, currentIndex]);

  // Motor de reprodução NVR com multiplicador de velocidade (1x..20x)
  useEffect(() => {
    if (!isPlaying || !activeSession || activeSession.points.length < 2) return;

    let rafId = 0;
    let lastFrameMs = performance.now();
    let virtualTimeMs = activeSession.points[currentIndex]?.timeMs || activeSession.points[0].timeMs;
    let cursor = currentIndex;

    const tick = (now: number) => {
      const dtRealMs = Math.min(120, now - lastFrameMs);
      lastFrameMs = now;
      virtualTimeMs += dtRealMs * playbackRate;

      const pts = activeSession.points;
      while (cursor < pts.length - 1 && pts[cursor + 1].timeMs <= virtualTimeMs) {
        cursor++;
      }

      if (cursor !== currentIndex) {
        setCurrentIndex(cursor);
      }

      if (cursor >= pts.length - 1) {
        setIsPlaying(false);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackRate, activeSession, currentIndex]);

  // Construção do estilo de mapa base
  const getMapStyleObject = useCallback((mode: MapStyleMode): any => {
    if (mode === 'satellite') {
      return {
        version: 8,
        sources: {
          esri: {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            ],
            tileSize: 256,
            attribution: '© Esri World Imagery',
          },
        },
        layers: [{ id: 'base-layer', type: 'raster', source: 'esri' }],
      };
    }
    if (mode === 'streets') {
      return {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© OpenStreetMap',
          },
        },
        layers: [{ id: 'base-layer', type: 'raster', source: 'osm' }],
      };
    }
    return {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {
        openmaptiles: {
          type: 'vector',
          url: 'https://tiles.openfreemap.org/planet',
          attribution: '© OpenStreetMap • OpenFreeMap',
        },
      },
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': '#090d16' } },
        { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': '#0f172a' } },
        { id: 'landuse', type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse', paint: { 'fill-color': '#0d1424', 'fill-opacity': 0.6 } },
        { id: 'park', type: 'fill', source: 'openmaptiles', 'source-layer': 'park', paint: { 'fill-color': '#0b1922', 'fill-opacity': 0.5 } },
        { id: 'roads-minor', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', filter: ['!in', 'class', 'motorway', 'trunk', 'primary'], paint: { 'line-color': '#1e293b', 'line-width': 1 } },
        { id: 'roads-secondary', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', filter: ['in', 'class', 'primary', 'trunk'], paint: { 'line-color': '#334155', 'line-width': 1.8 } },
        { id: 'roads-major', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', filter: ['==', 'class', 'motorway'], paint: { 'line-color': '#475569', 'line-width': 2.5 } },
        {
          id: 'road-labels',
          type: 'symbol',
          source: 'openmaptiles',
          'source-layer': 'transportation_name',
          layout: {
            'symbol-placement': 'line',
            'text-field': '{name:latin}',
            'text-font': ['Noto Sans Regular'],
            'text-size': 10,
          },
          paint: { 'text-color': '#64748b', 'text-halo-color': '#090d16', 'text-halo-width': 1 },
        },
        {
          id: 'place-labels',
          type: 'symbol',
          source: 'openmaptiles',
          'source-layer': 'place',
          layout: {
            'text-field': '{name:latin}',
            'text-font': ['Noto Sans Regular'],
            'text-size': 12,
          },
          paint: { 'text-color': '#94a3b8', 'text-halo-color': '#090d16', 'text-halo-width': 1.2 },
        },
      ],
    };
  }, []);

  // Desenhar camadas do percurso no mapa
  const sincronizarCamadasPercurso = useCallback(
    (map: maplibregl.Map) => {
      if (!activeSession || activeSession.points.length < 2) return;

      const geojson = buildColoredGeoJSON(activeSession.points, colorMode);

      if (!map.getSource('replay-route')) {
        map.addSource('replay-route', {
          type: 'geojson',
          data: geojson as any,
        });
        map.addLayer({
          id: 'replay-route-casing',
          type: 'line',
          source: 'replay-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#020617',
            'line-width': 9,
            'line-opacity': 0.85,
          },
        });
        map.addLayer({
          id: 'replay-route-colored',
          type: 'line',
          source: 'replay-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 5,
          },
        });
      } else {
        const src = map.getSource('replay-route') as maplibregl.GeoJSONSource;
        src.setData(geojson as any);
      }

      // Marcadores de picos (Velocidade Máxima & Inclinação Máxima)
      peakMarkersRef.current.forEach((m) => m.remove());
      peakMarkersRef.current = [];

      const pts = activeSession.points;
      const maxSpeedPt = pts[activeSession.maxSpeedIndex];
      if (maxSpeedPt && activeSession.maxSpeedKmh > 0) {
        const el = document.createElement('button');
        el.type = 'button';
        el.title = `Velocidade Máxima: ${activeSession.maxSpeedKmh} km/h (clicar para saltar)`;
        el.style.cssText =
          'background:#020617;color:#38bdf8;border:2px solid #38bdf8;border-radius:9999px;padding:2px 7px;font-size:10px;font-weight:900;box-shadow:0 4px 12px rgba(0,0,0,0.6);cursor:pointer;';
        el.textContent = `⚡ ${activeSession.maxSpeedKmh} km/h`;
        el.onclick = () => {
          setIsPlaying(false);
          setCurrentIndex(activeSession.maxSpeedIndex);
        };
        const mk = new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([maxSpeedPt.lng, maxSpeedPt.lat])
          .addTo(map);
        peakMarkersRef.current.push(mk);
      }

      const maxLeanIdx =
        activeSession.maxLeanLeftDeg >= activeSession.maxLeanRightDeg
          ? activeSession.maxLeanLeftIndex
          : activeSession.maxLeanRightIndex;
      const maxLeanVal = Math.max(
        activeSession.maxLeanLeftDeg,
        activeSession.maxLeanRightDeg
      );
      const maxLeanPt = pts[maxLeanIdx];
      if (maxLeanPt && maxLeanVal > 5) {
        const el = document.createElement('button');
        el.type = 'button';
        el.title = `Inclinação Máxima: ${maxLeanVal}° (clicar para saltar)`;
        el.style.cssText =
          'background:#020617;color:#fbbf24;border:2px solid #f59e0b;border-radius:9999px;padding:2px 7px;font-size:10px;font-weight:900;box-shadow:0 4px 12px rgba(0,0,0,0.6);cursor:pointer;';
        el.textContent = `🏍️ ${maxLeanVal}°`;
        el.onclick = () => {
          setIsPlaying(false);
          setCurrentIndex(maxLeanIdx);
        };
        const mk = new maplibregl.Marker({ element: el, anchor: 'top' })
          .setLngLat([maxLeanPt.lng, maxLeanPt.lat])
          .addTo(map);
        peakMarkersRef.current.push(mk);
      }
    },
    [activeSession, colorMode]
  );

  // Inicializar instância MapLibre
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialPt = activeSession?.points[0];
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: getMapStyleObject(mapStyleMode),
      center: initialPt ? [initialPt.lng, initialPt.lat] : [-9.3906, 38.7975],
      zoom: 13,
      attributionControl: false,
    });

    const el = document.createElement('div');
    el.style.cssText =
      'width:38px;height:38px;border-radius:9999px;background:#f59e0b;border:3px solid #ffffff;box-shadow:0 0 20px rgba(245,158,11,0.95);display:flex;align-items:center;justify-content:center;';
    const arrow = document.createElement('div');
    arrow.innerHTML = '▲';
    arrow.style.cssText =
      'color:#020617;font-size:16px;font-weight:900;line-height:1;transition:transform 0.15s linear;';
    el.appendChild(arrow);
    motoArrowRef.current = arrow;

    const marker = new maplibregl.Marker({ element: el })
      .setLngLat(initialPt ? [initialPt.lng, initialPt.lat] : [-9.3906, 38.7975])
      .addTo(map);

    map.on('load', () => {
      sincronizarCamadasPercurso(map);
    });

    mapRef.current = map;
    motoMarkerRef.current = marker;

    return () => {
      peakMarkersRef.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
      motoMarkerRef.current = null;
    };
  }, []);

  // Mudar estilo de mapa base
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(getMapStyleObject(mapStyleMode));
    map.once('styledata', () => {
      sincronizarCamadasPercurso(map);
    });
  }, [mapStyleMode, getMapStyleObject, sincronizarCamadasPercurso]);

  // Atualizar traçado colorido e enquadrar percurso quando muda a sessão ou modo de cor
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeSession || activeSession.points.length < 2) return;

    if (map.isStyleLoaded()) {
      sincronizarCamadasPercurso(map);
    }

    const bounds = new maplibregl.LngLatBounds();
    activeSession.points.forEach((p) => bounds.extend([p.lng, p.lat]));
    map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 600 });
  }, [activeSession, colorMode, sincronizarCamadasPercurso]);

  // Mover marcador da mota conforme o cursor da timeline
  useEffect(() => {
    const map = mapRef.current;
    const marker = motoMarkerRef.current;
    if (!map || !marker || !currentPoint) return;

    marker.setLngLat([currentPoint.lng, currentPoint.lat]);
    if (motoArrowRef.current) {
      motoArrowRef.current.style.transform = `rotate(${currentPoint.headingDeg}deg)`;
    }

    if (followCamera) {
      map.easeTo({
        center: [currentPoint.lng, currentPoint.lat],
        duration: isPlaying ? 140 : 300,
      });
    }
  }, [currentPoint, followCamera, isPlaying]);

  // Importação de ficheiros GPX locais (múltiplos)
  const processarFicheirosLocais = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    let importados = 0;
    let ultimoId = '';

    for (const file of Array.from(fileList)) {
      if (!file.name.toLowerCase().endsWith('.gpx')) continue;
      const text = await file.text();
      const parsed = parseGPXForReplay(text, file.name, 'local');
      if (parsed) {
        importados++;
        ultimoId = parsed.id;
        setSessions((prev) => {
          const filtered = prev.filter((s) => s.fileName !== parsed.fileName);
          return [parsed, ...filtered];
        });
      }
    }

    if (importados > 0) {
      setActiveSessionId(ultimoId);
      setStatusBanner({
        type: 'ok',
        text: `${importados} ficheiro(s) GPX carregado(s) para o arquivo.`,
      });
    } else {
      setStatusBanner({
        type: 'err',
        text: 'Nenhum ponto válido encontrado no ficheiro .GPX selecionado.',
      });
    }
  };

  // Ações Google Drive
  const handleConectarDrive = async () => {
    setDriveBusy(true);
    setStatusBanner(null);
    try {
      const token = await autenticarGoogleDrive(googleClientId);
      setDriveToken(token);
      const lista = await listarFicheirosGpxNoDrive(token, driveFolderName);
      setDriveFiles(lista);
      setStatusBanner({
        type: 'ok',
        text: `Ligado ao Google Drive (${lista.length} ficheiro(s) GPX na pasta "${driveFolderName}").`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'err',
        text: err?.message || 'Erro ao ligar ao Google Drive.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleAbrirGpxDoDrive = async (item: DriveGpxFileItem) => {
    if (!driveToken) return;
    setDriveBusy(true);
    try {
      const xml = await descarregarConteudoGpxDrive(driveToken, item.id);
      const parsed = parseGPXForReplay(xml, item.name, 'drive', item.id);
      if (!parsed) throw new Error('O ficheiro GPX do Drive não contém pontos válidos.');

      setSessions((prev) => {
        const filtered = prev.filter((s) => s.id !== parsed.id);
        return [parsed, ...filtered];
      });
      setActiveSessionId(parsed.id);
      setDriveModalOpen(false);
      setStatusBanner({
        type: 'ok',
        text: `Gravação "${item.name}" carregada do Google Drive.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'err',
        text: err?.message || 'Falha ao abrir GPX do Drive.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleArquivarSessaoNoDrive = async () => {
    if (!activeSession?.rawXml) {
      setStatusBanner({
        type: 'err',
        text: 'Esta gravação não tem XML bruto disponível para envio.',
      });
      return;
    }
    setDriveBusy(true);
    try {
      const token = driveToken || (await autenticarGoogleDrive(googleClientId));
      setDriveToken(token);
      await arquivarGpxNoDrive(
        token,
        driveFolderName,
        activeSession.fileName,
        activeSession.rawXml
      );
      const lista = await listarFicheirosGpxNoDrive(token, driveFolderName);
      setDriveFiles(lista);
      setStatusBanner({
        type: 'ok',
        text: `Arquivado no Google Drive em "${driveFolderName}/${activeSession.fileName}".`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'err',
        text: err?.message || 'Erro ao arquivar no Google Drive.',
      });
    } finally {
      setDriveBusy(false);
    }
  };

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.fileName.toLowerCase().includes(q)
    );
  }, [sessions, searchQuery]);

  const elapsedSec = useMemo(() => {
    if (!activeSession || !currentPoint) return 0;
    return Math.max(0, Math.round((currentPoint.timeMs - activeSession.points[0].timeMs) / 1000));
  }, [activeSession, currentPoint]);

  return (
    <div
      className="fixed inset-0 bg-slate-950 text-slate-50 flex flex-col overflow-hidden select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        void processarFicheirosLocais(e.dataTransfer.files);
      }}
    >
      {/* Overlay de Drag & Drop */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 border-4 border-dashed border-amber-400 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <Upload className="w-14 h-14 text-amber-400 animate-bounce" />
          <div className="text-xl font-black text-white">
            Larga aqui os ficheiros .GPX da MotoAtlas Solo
          </div>
        </div>
      )}

      {/* Barra Superior estilo NVR / Videovigilância */}
      <header className="bg-slate-900 border-b border-slate-800 px-3 py-2 flex items-center justify-between gap-2 z-30 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 shrink-0"
            title="Mostrar/ocultar arquivo de gravações"
          >
            {sidebarOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          <img
            src="./logo.png"
            alt="MotoAtlas"
            className="w-8 h-8 rounded-lg object-cover border border-slate-700 shrink-0"
          />

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-amber-400">
                MotoAtlas Replay • NVR
              </span>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300">
                v1.0
              </span>
            </div>
            <div className="text-sm font-extrabold text-white truncate">
              {activeSession?.title || 'Sem gravação selecionada'}
            </div>
          </div>
        </div>

        {/* Botões de Ação: Abrir GPX Local + Google Drive */}
        <div className="flex items-center gap-1.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".gpx,application/gpx+xml"
            multiple
            className="hidden"
            onChange={(e) => {
              void processarFicheirosLocais(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md active:scale-95"
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span>Abrir GPX</span>
          </button>

          <button
            type="button"
            onClick={() => setDriveModalOpen(true)}
            className={`px-3 py-2 rounded-xl border font-extrabold text-xs flex items-center gap-1.5 active:scale-95 ${
              driveToken
                ? 'bg-emerald-950/90 border-emerald-500 text-emerald-200'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
            }`}
          >
            <Cloud className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Google Drive</span>
          </button>
        </div>
      </header>

      {/* Banner de Feedback */}
      {statusBanner && (
        <div
          className={`px-3 py-1.5 text-xs font-bold flex items-center justify-between gap-2 border-b z-20 ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-950/90 border-emerald-600/60 text-emerald-200'
              : 'bg-rose-950/90 border-rose-600/60 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-1.5 truncate">
            {statusBanner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span className="truncate">{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[11px] font-black opacity-80 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Área Central: Biblioteca Lateral + Mapa + Telemetria */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Painel Esquerdo: Arquivo de Gravações */}
        {sidebarOpen && (
          <aside className="w-72 sm:w-80 bg-slate-900/95 border-r border-slate-800 flex flex-col shrink-0 z-20">
            <div className="p-2.5 border-b border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                  Arquivo de Logs ({sessions.length})
                </span>
                {activeSession && activeSession.source === 'local' && googleClientId.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleArquivarSessaoNoDrive()}
                    disabled={driveBusy}
                    className="px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 text-[10px] font-extrabold flex items-center gap-1"
                    title="Enviar esta gravação para a pasta no Google Drive"
                  >
                    <CloudUpload className="w-3 h-3" />
                    <span>Guardar Drive</span>
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar percursos..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {filteredSessions.map((item) => {
                const selected = item.id === activeSession?.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setActiveSessionId(item.id)}
                    className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                      selected
                        ? 'bg-slate-800 border-amber-400 shadow-md'
                        : 'bg-slate-950/80 border-slate-800/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                              item.source === 'drive'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : item.source === 'demo'
                                ? 'bg-purple-500/20 text-purple-300'
                                : 'bg-sky-500/20 text-sky-300'
                            }`}
                          >
                            {item.source === 'drive'
                              ? 'Drive'
                              : item.source === 'demo'
                              ? 'Demo'
                              : 'GPX'}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400">
                            {formatarDataCurta(item.startTimeISO)}
                          </span>
                        </div>
                        <div className="text-xs font-extrabold text-white truncate mt-1">
                          {item.title}
                        </div>
                      </div>

                      {sessions.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSessions((prev) => prev.filter((s) => s.id !== item.id));
                          }}
                          className="p-1 text-slate-500 hover:text-rose-400 shrink-0"
                          title="Remover do arquivo local"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1 mt-2 pt-1.5 border-t border-slate-800/80 text-[10px] font-bold">
                      <div className="text-slate-300">
                        📏 <span className="text-white">{item.distanceKm} km</span>
                      </div>
                      <div className="text-sky-300">
                        ⚡ <span className="text-white">{item.maxSpeedKmh}</span> km/h
                      </div>
                      <div className="text-amber-300 text-right">
                        🏍️ {item.maxLeanLeftDeg}°/{item.maxLeanRightDeg}°
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* Viewport Principal: Mapa + Instrumentos Sobrepostos */}
        <main className="flex-1 relative min-w-0 bg-slate-950">
          <div ref={mapContainerRef} className="w-full h-full" />

          {/* Controlos flutuantes no canto superior esquerdo do mapa */}
          <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5">
            {/* Modo de Cor do Traçado: Inclinação vs Velocidade */}
            <div className="bg-slate-900/95 border border-slate-700 rounded-xl p-1 flex items-center gap-1 shadow-lg">
              <button
                type="button"
                onClick={() => setColorMode('lean')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 ${
                  colorMode === 'lean'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Cor: Inclinação</span>
              </button>
              <button
                type="button"
                onClick={() => setColorMode('speed')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 ${
                  colorMode === 'speed'
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Cor: Velocidade</span>
              </button>
            </div>

            {/* Estilo do Mapa Base */}
            <div className="bg-slate-900/95 border border-slate-700 rounded-xl p-1 flex items-center gap-1 shadow-lg">
              <Layers className="w-3.5 h-3.5 text-slate-400 ml-1.5" />
              {(
                [
                  { id: 'dark', label: 'Noite' },
                  { id: 'streets', label: 'Mapa' },
                  { id: 'satellite', label: 'Satélite' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setMapStyleMode(st.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold ${
                    mapStyleMode === st.id
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* Câmara a seguir mota */}
            <button
              type="button"
              onClick={() => setFollowCamera((f) => !f)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border shadow-lg flex items-center gap-1.5 ${
                followCamera
                  ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                  : 'bg-slate-900/95 border-slate-700 text-slate-300'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{followCamera ? 'Seguir Mota' : 'Câmara Livre'}</span>
            </button>
          </div>

          {/* Legenda compacta da escala de cores no canto inferior esquerdo do mapa */}
          <div className="absolute bottom-3 left-3 z-10 bg-slate-900/90 border border-slate-800 rounded-xl px-2.5 py-1.5 text-[10px] font-bold text-slate-300 flex items-center gap-2.5 shadow-lg">
            {colorMode === 'lean' ? (
              <>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> &lt;15°
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" /> 15–27°
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> 28–39°
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> ≥40°
                </span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> &lt;60
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" /> 60–89
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> 90–119
                </span>
                <span className="flex items-center gap-1">
                  <i className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> ≥120 km/h
                </span>
              </>
            )}
          </div>
        </main>
      </div>

      {/* Consola Inferior estilo NVR / Videovigilância: Timeline + Telemetria Sincronizada */}
      {activeSession && currentPoint && (
        <section className="bg-slate-900 border-t border-slate-800 p-2.5 sm:p-3 space-y-2.5 z-30 shrink-0">
          {/* Linha 1: Barra de progresso interativa (Scrubber) com marcadores de picos */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <strong>{formatarHoraCurta(currentPoint.timestampISO)}</strong>
                <span className="text-slate-500">
                  ({formatarDuracaoSegundos(elapsedSec)} /{' '}
                  {formatarDuracaoSegundos(activeSession.durationSec)})
                </span>
              </span>
              <span>
                {currentPoint.distFromStartKm.toFixed(1)} km / {activeSession.distanceKm} km
              </span>
            </div>

            <div className="relative flex items-center h-6">
              <input
                type="range"
                min={0}
                max={Math.max(0, activeSession.points.length - 1)}
                value={currentIndex}
                onChange={(e) => {
                  setIsPlaying(false);
                  setCurrentIndex(Number(e.target.value));
                }}
                className="w-full accent-amber-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
            </div>
          </div>

          {/* Linha 2: Controlos de Reprodução (Play, Velocidade 1x..20x, Saltar Picos) + Mostradores */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
            {/* Controlos NVR */}
            <div className="lg:col-span-5 flex flex-wrap items-center justify-between sm:justify-start gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setCurrentIndex(0);
                }}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Início do percurso"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (currentIndex >= activeSession.points.length - 1) {
                    setCurrentIndex(0);
                  }
                  setIsPlaying((p) => !p);
                }}
                className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md active:scale-95"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isPlaying ? 'Pausa' : 'Reproduzir'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setCurrentIndex(activeSession.points.length - 1);
                }}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
                title="Fim do percurso"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              {/* Seletor de Velocidade de Reprodução (1x, 2x, 5x, 10x, 20x) */}
              <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 gap-0.5">
                {[1, 2, 5, 10, 20].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-black ${
                      playbackRate === rate
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            {/* Mostradores Telemetria em Tempo Real */}
            <div className="lg:col-span-7 grid grid-cols-3 gap-2">
              {/* Velocímetro */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-2.5 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Gauge className="w-3.5 h-3.5 text-sky-400" />
                    <span>Velocidade</span>
                  </div>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="text-2xl sm:text-3xl font-black text-white leading-none">
                      {currentPoint.speedKmh}
                    </span>
                    <span className="text-[11px] font-bold text-slate-400">km/h</span>
                  </div>
                  <div className="text-[10px] font-bold text-slate-400 mt-1">
                    Máx: <span className="text-sky-300">{activeSession.maxSpeedKmh} km/h</span>
                  </div>
                </div>
              </div>

              {/* Horizonte / Inclinação */}
              <LeanHorizonGauge
                leanDeg={currentPoint.leanDeg}
                maxLeftDeg={activeSession.maxLeanLeftDeg}
                maxRightDeg={activeSession.maxLeanRightDeg}
              />

              {/* Altitude & Rumo */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-2.5 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Mountain className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Altitude</span>
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-emerald-300 mt-0.5 leading-none">
                    {currentPoint.ele !== null ? `${currentPoint.ele} m` : '-- m'}
                  </div>
                </div>
                <div className="text-[10px] font-bold text-slate-400 flex items-center gap-1 mt-1">
                  <Compass className="w-3 h-3 text-amber-400" />
                  <span>Rumo {currentPoint.headingDeg}°</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Modal de Ligação Direta ao Google Drive */}
      {driveModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-slate-700 rounded-3xl p-5 w-full max-w-lg space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Cloud className="w-5 h-5 text-sky-400" />
                <h2 className="text-base font-black text-white">
                  Arquivo GPX no Google Drive
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDriveModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-extrabold"
              >
                Fechar ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-extrabold text-slate-200 block">
                  Pasta no Google Drive
                </label>
                <input
                  type="text"
                  value={driveFolderName}
                  onChange={(e) => setDriveFolderName(e.target.value)}
                  placeholder="MotoAtlas_Logs"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-extrabold text-slate-200 block">
                  Google OAuth Client ID (Web)
                </label>
                <input
                  type="text"
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                  placeholder="1234567890-xxxx.apps.googleusercontent.com"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
                <p className="text-[11px] text-slate-400 leading-snug">
                  Se usares o Google Drive sincronizado no PC ou a app Ficheiros no iPhone, também podes abrir diretamente pelo botão{' '}
                  <strong className="text-amber-300">Abrir GPX</strong> sem precisar de Client ID.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleConectarDrive()}
                disabled={driveBusy}
                className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-2"
              >
                <Cloud className="w-4 h-4" />
                <span>
                  {driveBusy
                    ? 'A sincronizar com Google Drive...'
                    : driveToken
                    ? 'Atualizar Lista do Drive'
                    : 'Ligar ao Google Drive'}
                </span>
              </button>

              {driveFiles.length > 0 && (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pt-2 border-t border-slate-800">
                  <div className="text-[11px] font-extrabold uppercase text-slate-400">
                    Ficheiros GPX encontrados ({driveFiles.length})
                  </div>
                  {driveFiles.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{f.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {f.modifiedTime ? formatarDataCurta(f.modifiedTime) : ''} •{' '}
                          {Math.max(1, Math.round(f.sizeBytes / 1024))} KB
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleAbrirGpxDoDrive(f)}
                        disabled={driveBusy}
                        className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] shrink-0"
                      >
                        Carregar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
