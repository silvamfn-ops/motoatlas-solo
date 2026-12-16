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
  Sparkles,
  Share2,
  Ghost,
  Box,
  MapPin,
  Wand2,
  Download,
  BarChart3,
  Video,
  Square,
  Coffee,
  Keyboard,
  Building2,
  CloudSun,
  Wind,
  Activity,
} from 'lucide-react';
import {
  calcularDistribuicao,
  detetarParagens,
  gerarSessaoDemonstracaoSintra,
  gerarXmlGpxDeSessao,
  limparRuidoGPSSessao,
  parseGPXForReplay,
  ReplayPoint,
  ReplaySession,
  ReplayWaypoint,
} from './services/gpxReplayParser';
import {
  arquivarGpxNoDrive,
  autenticarGoogleDrive,
  descarregarConteudoGpxDrive,
  listarFicheirosGpxNoDrive,
  DriveGpxFileItem,
} from './services/googleDriveGpxService';
import { LeanHorizonGauge } from './components/LeanHorizonGauge';
import { TelemetryTimeline } from './components/TelemetryTimeline';
import { ShareSummaryModal } from './components/ShareSummaryModal';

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
    if (abs >= 40) return '#f43f5e';
    if (abs >= 28) return '#f59e0b';
    if (abs >= 15) return '#38bdf8';
    return '#10b981';
  } else {
    const v = pt.speedKmh;
    if (v >= 120) return '#f43f5e';
    if (v >= 90) return '#f59e0b';
    if (v >= 60) return '#38bdf8';
    return '#10b981';
  }
}

function buildColoredGeoJSON(points: ReplayPoint[], mode: ColorMode, maxIndex?: number) {
  const limit = maxIndex !== undefined ? Math.min(points.length - 1, maxIndex) : points.length - 1;
  const features: any[] = [];
  for (let i = 1; i <= limit; i++) {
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

function buildGhostLineGeoJSON(points: ReplayPoint[], maxIndex: number) {
  const limit = Math.min(points.length - 1, maxIndex);
  if (limit < 1) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: points.slice(0, limit + 1).map((p) => [p.lng, p.lat]),
        },
      },
    ],
  };
}

export default function App() {
  const [sessions, setSessions] = useState<ReplaySession[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SESSIONS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ReplaySession[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Garantir retrocompatibilidade com sessões antigas guardadas
          return parsed.map((s) => {
            const pts = (Array.isArray(s.points) ? s.points : []).map((p, idx) => ({
              ...p,
              index: typeof p.index === 'number' ? p.index : idx,
              ele: typeof p.ele === 'number' ? p.ele : null,
              speedKmh: typeof p.speedKmh === 'number' ? p.speedKmh : 0,
              leanDeg: typeof p.leanDeg === 'number' ? p.leanDeg : 0,
              headingDeg: typeof p.headingDeg === 'number' ? p.headingDeg : 0,
              distFromStartKm: typeof p.distFromStartKm === 'number' ? p.distFromStartKm : 0,
              gLongitudinal: typeof p.gLongitudinal === 'number' ? p.gLongitudinal : 0,
              gLateral: typeof p.gLateral === 'number' ? p.gLateral : 0,
              tempC: typeof p.tempC === 'number' ? p.tempC : null,
              windKmh: typeof p.windKmh === 'number' ? p.windKmh : null,
              humidityPct: typeof p.humidityPct === 'number' ? p.humidityPct : null,
              weatherCode: typeof p.weatherCode === 'number' ? p.weatherCode : null,
              weatherText: p.weatherText ?? null,
              trafficLevel: p.trafficLevel ?? null,
              trafficSource: p.trafficSource ?? null,
            }));
            const stops = s.stops ?? detetarParagens(pts);
            const distribution = s.distribution ?? calcularDistribuicao(pts);
            return {
              ...s,
              movingTimeSec: s.movingTimeSec ?? s.durationSec,
              stoppedTimeSec: s.stoppedTimeSec ?? 0,
              movingAvgSpeedKmh: s.movingAvgSpeedKmh ?? s.avgSpeedKmh,
              minEleM: s.minEleM ?? null,
              elevGainM: s.elevGainM ?? 0,
              waypoints: s.waypoints ?? [],
              topCorners: s.topCorners ?? [],
              stops,
              distribution,
              points: pts,
            };
          });
        }
      }
    } catch {}
    return [gerarSessaoDemonstracaoSintra()];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => sessions[0]?.id || '');
  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0] || null,
    [sessions, activeSessionId]
  );

  // Sessão Fantasma (Ghost Mode)
  const [ghostSessionId, setGhostSessionId] = useState<string | null>(null);
  const ghostSession = useMemo(
    () => (ghostSessionId ? sessions.find((s) => s.id === ghostSessionId) || null : null),
    [sessions, ghostSessionId]
  );

  // Estado do leitor NVR
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(5);
  const [highlightsMode, setHighlightsMode] = useState<boolean>(false);
  const [colorMode, setColorMode] = useState<ColorMode>('lean');
  const [mapStyleMode, setMapStyleMode] = useState<MapStyleMode>('dark');
  const [followCamera, setFollowCamera] = useState<boolean>(true);
  const [camera3D, setCamera3D] = useState<boolean>(false);
  const [buildings3D, setBuildings3D] = useState<boolean>(true);
  const [trailingGlow, setTrailingGlow] = useState<boolean>(true);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [mobileLegendOpen, setMobileLegendOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [statsModalOpen, setStatsModalOpen] = useState<boolean>(false);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState<boolean>(false);
  const [activeWaypointCard, setActiveWaypointCard] = useState<ReplayWaypoint | null>(null);
  const [subStepProgress, setSubStepProgress] = useState<number>(0);
  const [isRecordingClip, setIsRecordingClip] = useState<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Integração Google Drive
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
  const motoOuterElRef = useRef<HTMLDivElement | null>(null);
  const motoArrowRef = useRef<HTMLDivElement | null>(null);
  const ghostMarkerRef = useRef<maplibregl.Marker | null>(null);
  const peakMarkersRef = useRef<maplibregl.Marker[]>([]);
  const smoothedBearingRef = useRef<number | null>(null);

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

  useEffect(() => {
    setCurrentIndex(0);
    setSubStepProgress(0);
    setIsPlaying(false);
    setActiveWaypointCard(null);
    if (ghostSessionId === activeSessionId) {
      setGhostSessionId(null);
    }
  }, [activeSessionId]);

  // Ponto interpolado sub-segundo (60 fps sedosos entre pontos GPS consecutivos)
  const currentPoint: ReplayPoint | null = useMemo(() => {
    if (!activeSession || activeSession.points.length === 0) return null;
    const pts = activeSession.points;
    const safeIdx = Math.max(0, Math.min(pts.length - 1, currentIndex));
    const p1 = pts[safeIdx];
    if (safeIdx >= pts.length - 1 || subStepProgress <= 0.001) {
      return p1;
    }
    const p2 = pts[safeIdx + 1];
    const t = Math.max(0, Math.min(1, subStepProgress));
    const headingDiff = ((p2.headingDeg - p1.headingDeg + 540) % 360) - 180;
    const interpHeading = (Math.round(p1.headingDeg + headingDiff * t) + 360) % 360;

    return {
      ...p1,
      lat: p1.lat + (p2.lat - p1.lat) * t,
      lng: p1.lng + (p2.lng - p1.lng) * t,
      ele:
        p1.ele !== null && p2.ele !== null
          ? Math.round(p1.ele + (p2.ele - p1.ele) * t)
          : p1.ele,
      timeMs: Math.round(p1.timeMs + (p2.timeMs - p1.timeMs) * t),
      speedKmh: Math.round(p1.speedKmh + (p2.speedKmh - p1.speedKmh) * t),
      leanDeg: Math.round(p1.leanDeg + (p2.leanDeg - p1.leanDeg) * t),
      headingDeg: interpHeading,
      distFromStartKm: Number(
        ((p1.distFromStartKm ?? 0) + ((p2.distFromStartKm ?? 0) - (p1.distFromStartKm ?? 0)) * t).toFixed(2)
      ),
      gLongitudinal: Number(
        ((p1.gLongitudinal ?? 0) + ((p2.gLongitudinal ?? 0) - (p1.gLongitudinal ?? 0)) * t).toFixed(2)
      ),
      gLateral: Number(
        ((p1.gLateral ?? 0) + ((p2.gLateral ?? 0) - (p1.gLateral ?? 0)) * t).toFixed(2)
      ),
    };
  }, [activeSession, currentIndex, subStepProgress]);

  const elapsedSec = useMemo(() => {
    if (!activeSession || !currentPoint) return 0;
    return Math.max(0, Math.round((currentPoint.timeMs - activeSession.points[0].timeMs) / 1000));
  }, [activeSession, currentPoint]);

  // Ponto sincronizado da mota Fantasma (pelo tempo decorrido desde a partida)
  const ghostPoint: ReplayPoint | null = useMemo(() => {
    if (!ghostSession || ghostSession.points.length === 0) return null;
    const gStart = ghostSession.points[0].timeMs;
    const targetTime = gStart + elapsedSec * 1000;
    let best = ghostSession.points[0];
    for (let i = 1; i < ghostSession.points.length; i++) {
      if (ghostSession.points[i].timeMs <= targetTime) {
        best = ghostSession.points[i];
      } else {
        break;
      }
    }
    return best;
  }, [ghostSession, elapsedSec]);

  // Motor de reprodução NVR contínuo a 60fps com Modo Highlights Automático
  useEffect(() => {
    if (!isPlaying || !activeSession || activeSession.points.length < 2) return;

    let rafId = 0;
    let lastFrameMs = performance.now();
    const pts = activeSession.points;
    const startIdx = Math.max(0, Math.min(pts.length - 1, currentIndex));
    const pStart = pts[startIdx];
    const pNext = startIdx < pts.length - 1 ? pts[startIdx + 1] : pStart;
    let virtualTimeMs = pStart.timeMs + (pNext.timeMs - pStart.timeMs) * subStepProgress;
    let cursor = startIdx;

    const tick = (now: number) => {
      const dtRealMs = Math.min(100, now - lastFrameMs);
      lastFrameMs = now;

      const curPt = pts[cursor];

      // Velocidade dinâmica no Modo Highlights: abranda em curvas >22° ou perto da vel. máxima, acelera nas retas
      let effectiveRate = playbackRate;
      if (highlightsMode && curPt) {
        const isHighLean = Math.abs(curPt.leanDeg) >= 22;
        const isNearTopSpeed =
          activeSession.maxSpeedKmh > 0 && curPt.speedKmh >= activeSession.maxSpeedKmh * 0.9;
        if (isHighLean || isNearTopSpeed) {
          effectiveRate = 1.5;
        } else {
          effectiveRate = Math.max(12, Math.round(activeSession.durationSec / 28));
        }
      }

      virtualTimeMs += dtRealMs * effectiveRate;

      while (cursor < pts.length - 1 && pts[cursor + 1].timeMs <= virtualTimeMs) {
        cursor++;
      }

      if (cursor >= pts.length - 1) {
        setCurrentIndex(pts.length - 1);
        setSubStepProgress(0);
        setIsPlaying(false);
        return;
      }

      const segSpan = Math.max(1, pts[cursor + 1].timeMs - pts[cursor].timeMs);
      const frac = Math.max(0, Math.min(0.999, (virtualTimeMs - pts[cursor].timeMs) / segSpan));

      setCurrentIndex(cursor);
      setSubStepProgress(frac);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackRate, highlightsMode, activeSession]);

  // Pop-up automático ao passar por um Waypoint
  useEffect(() => {
    if (!activeSession || !activeSession.waypoints.length) return;
    const hit = activeSession.waypoints.find(
      (w) => Math.abs(w.nearestPointIndex - currentIndex) <= 1
    );
    if (hit && activeWaypointCard?.id !== hit.id) {
      setActiveWaypointCard(hit);
    }
  }, [currentIndex, activeSession, activeWaypointCard]);

  // Construção do estilo de mapa base (com Edifícios 3D via OpenFreeMap)
  const getMapStyleObject = useCallback(
    (mode: MapStyleMode, show3DBuildings: boolean): any => {
      const building3DLayer: any = {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 13.5,
        layout: {
          visibility: show3DBuildings ? 'visible' : 'none',
        },
        paint: {
          'fill-extrusion-color':
            mode === 'dark'
              ? [
                  'interpolate',
                  ['linear'],
                  ['coalesce', ['get', 'render_height'], 8],
                  0,
                  '#162033',
                  25,
                  '#1e293b',
                  60,
                  '#334155',
                ]
              : mode === 'satellite'
              ? '#cbd5e1'
              : [
                  'interpolate',
                  ['linear'],
                  ['coalesce', ['get', 'render_height'], 8],
                  0,
                  '#cbd5e1',
                  30,
                  '#94a3b8',
                ],
          'fill-extrusion-height': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13.5,
            0,
            14.2,
            ['coalesce', ['get', 'render_height'], 6],
          ],
          'fill-extrusion-base': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13.5,
            0,
            14.2,
            ['coalesce', ['get', 'render_min_height'], 0],
          ],
          'fill-extrusion-opacity': mode === 'satellite' ? 0.52 : mode === 'streets' ? 0.72 : 0.84,
        },
      };

      if (mode === 'satellite') {
        return {
          version: 8,
          light: { anchor: 'viewport', color: '#ffffff', intensity: 0.45 },
          sources: {
            esri: {
              type: 'raster',
              tiles: [
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              ],
              tileSize: 256,
              attribution: '© Esri World Imagery',
            },
            openmaptiles: {
              type: 'vector',
              url: 'https://tiles.openfreemap.org/planet',
              attribution: '© OpenStreetMap • OpenFreeMap',
            },
          },
          layers: [{ id: 'base-layer', type: 'raster', source: 'esri' }, building3DLayer],
        };
      }
      if (mode === 'streets') {
        return {
          version: 8,
          light: { anchor: 'viewport', color: '#ffffff', intensity: 0.4 },
          sources: {
            osm: {
              type: 'raster',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              attribution: '© OpenStreetMap',
            },
            openmaptiles: {
              type: 'vector',
              url: 'https://tiles.openfreemap.org/planet',
              attribution: '© OpenStreetMap • OpenFreeMap',
            },
          },
          layers: [{ id: 'base-layer', type: 'raster', source: 'osm' }, building3DLayer],
        };
      }
      return {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        light: { anchor: 'viewport', color: '#93c5fd', intensity: 0.35 },
        sources: {
          openmaptiles: {
            type: 'vector',
            url: 'https://tiles.openfreemap.org/planet',
            attribution: '© OpenStreetMap • OpenFreeMap',
          },
        },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#090d16' } },
          {
            id: 'water',
            type: 'fill',
            source: 'openmaptiles',
            'source-layer': 'water',
            paint: { 'fill-color': '#0f172a' },
          },
          {
            id: 'landuse',
            type: 'fill',
            source: 'openmaptiles',
            'source-layer': 'landuse',
            paint: { 'fill-color': '#0d1424', 'fill-opacity': 0.6 },
          },
          {
            id: 'park',
            type: 'fill',
            source: 'openmaptiles',
            'source-layer': 'park',
            paint: { 'fill-color': '#0b1922', 'fill-opacity': 0.5 },
          },
          {
            id: 'roads-minor',
            type: 'line',
            source: 'openmaptiles',
            'source-layer': 'transportation',
            filter: ['!in', 'class', 'motorway', 'trunk', 'primary'],
            paint: { 'line-color': '#1e293b', 'line-width': 1 },
          },
          {
            id: 'roads-secondary',
            type: 'line',
            source: 'openmaptiles',
            'source-layer': 'transportation',
            filter: ['in', 'class', 'primary', 'trunk'],
            paint: { 'line-color': '#334155', 'line-width': 1.8 },
          },
          {
            id: 'roads-major',
            type: 'line',
            source: 'openmaptiles',
            'source-layer': 'transportation',
            filter: ['==', 'class', 'motorway'],
            paint: { 'line-color': '#475569', 'line-width': 2.5 },
          },
          building3DLayer,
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
    },
    []
  );

  // Desenhar camadas do percurso, rasto dinâmico, sessão fantasma e marcadores no mapa
  const sincronizarCamadasPercurso = useCallback(
    (map: maplibregl.Map) => {
      if (!activeSession || activeSession.points.length < 2) return;

      const fullGeojson = buildColoredGeoJSON(activeSession.points, colorMode);
      const progressGeojson = trailingGlow
        ? buildColoredGeoJSON(activeSession.points, colorMode, currentIndex)
        : fullGeojson;

      // 1. Traçado futuro / base tracejada
      if (!map.getSource('replay-route-base')) {
        map.addSource('replay-route-base', {
          type: 'geojson',
          data: fullGeojson as any,
        });
        map.addLayer({
          id: 'replay-route-future',
          type: 'line',
          source: 'replay-route-base',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#475569',
            'line-width': 3,
            'line-dasharray': [2, 2],
            'line-opacity': trailingGlow ? 0.5 : 0,
          },
        });
      } else {
        (map.getSource('replay-route-base') as maplibregl.GeoJSONSource).setData(fullGeojson as any);
        map.setPaintProperty('replay-route-future', 'line-opacity', trailingGlow ? 0.5 : 0);
      }

      // 2. Traçado ativo colorido (Rasto Dinâmico com brilho)
      if (!map.getSource('replay-route')) {
        map.addSource('replay-route', {
          type: 'geojson',
          data: progressGeojson as any,
        });
        map.addLayer({
          id: 'replay-route-casing',
          type: 'line',
          source: 'replay-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#020617',
            'line-width': 10,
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
            'line-width': 5.5,
          },
        });
      } else {
        (map.getSource('replay-route') as maplibregl.GeoJSONSource).setData(progressGeojson as any);
      }

      // 3. Traçado da Sessão Fantasma (Ghost Mode)
      const ghostGeo =
        ghostSession && ghostPoint
          ? buildGhostLineGeoJSON(ghostSession.points, ghostPoint.index)
          : { type: 'FeatureCollection', features: [] };

      if (!map.getSource('ghost-route')) {
        map.addSource('ghost-route', {
          type: 'geojson',
          data: ghostGeo as any,
        });
        map.addLayer({
          id: 'ghost-route-line',
          type: 'line',
          source: 'ghost-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#c084fc',
            'line-width': 4,
            'line-dasharray': [1.5, 1.5],
            'line-opacity': 0.85,
          },
        });
      } else {
        (map.getSource('ghost-route') as maplibregl.GeoJSONSource).setData(ghostGeo as any);
      }
    },
    [activeSession, colorMode, trailingGlow, currentIndex, ghostSession, ghostPoint]
  );

  // Atualizar marcadores fixos da sessão (Picos, Top Curvas e Waypoints)
  const sincronizarMarcadoresSessao = useCallback(
    (map: maplibregl.Map) => {
      peakMarkersRef.current.forEach((m) => m.remove());
      peakMarkersRef.current = [];
      if (!activeSession || activeSession.points.length < 2) return;

      const pts = activeSession.points;

      // Velocidade Máxima
      const maxSpeedPt = pts[activeSession.maxSpeedIndex];
      if (maxSpeedPt && activeSession.maxSpeedKmh > 0) {
        const el = document.createElement('button');
        el.type = 'button';
        el.title = `Velocidade Máxima: ${activeSession.maxSpeedKmh} km/h`;
        el.style.cssText =
          'background:#020617;color:#38bdf8;border:2px solid #38bdf8;border-radius:9999px;padding:2px 7px;font-size:10px;font-weight:900;box-shadow:0 4px 12px rgba(0,0,0,0.6);cursor:pointer;';
        el.textContent = `⚡ ${activeSession.maxSpeedKmh} km/h`;
        el.onclick = () => {
          setIsPlaying(false);
          setCurrentIndex(activeSession.maxSpeedIndex);
        };
        peakMarkersRef.current.push(
          new maplibregl.Marker({ element: el, anchor: 'bottom' })
            .setLngLat([maxSpeedPt.lng, maxSpeedPt.lat])
            .addTo(map)
        );
      }

      // Top Curvas (1 a 5)
      activeSession.topCorners.forEach((corner) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.title = `Curva #${corner.rank}: ${corner.leanDeg}° ${corner.side} a ${corner.speedKmh} km/h`;
        el.style.cssText =
          'background:#020617;color:#fbbf24;border:2px solid #f59e0b;border-radius:9999px;padding:1px 6px;font-size:10px;font-weight:900;box-shadow:0 4px 12px rgba(0,0,0,0.6);cursor:pointer;';
        el.textContent = `#${corner.rank} • ${corner.leanDeg}°`;
        el.onclick = () => {
          setIsPlaying(false);
          setCurrentIndex(corner.pointIndex);
        };
        peakMarkersRef.current.push(
          new maplibregl.Marker({ element: el, anchor: 'top' })
            .setLngLat([corner.lng, corner.lat])
            .addTo(map)
        );
      });

      // Waypoints do GPX
      activeSession.waypoints.forEach((wpt) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.title = `${wpt.name}${wpt.desc ? ` — ${wpt.desc}` : ''}`;
        el.style.cssText =
          'background:#3b0764;color:#e9d5ff;border:2px solid #c084fc;border-radius:8px;padding:2px 6px;font-size:10px;font-weight:800;box-shadow:0 4px 12px rgba(0,0,0,0.6);cursor:pointer;';
        el.textContent = `📍 ${wpt.name}`;
        el.onclick = () => {
          setIsPlaying(false);
          setCurrentIndex(wpt.nearestPointIndex);
          setActiveWaypointCard(wpt);
        };
        peakMarkersRef.current.push(
          new maplibregl.Marker({ element: el, anchor: 'bottom' })
            .setLngLat([wpt.lng, wpt.lat])
            .addTo(map)
        );
      });
    },
    [activeSession]
  );

  // Inicializar instância MapLibre
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialPt = activeSession?.points[0];
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: getMapStyleObject(mapStyleMode, buildings3D),
      center: initialPt ? [initialPt.lng, initialPt.lat] : [-9.3906, 38.7975],
      zoom: 13,
      attributionControl: false,
    });

    const el = document.createElement('div');
    el.style.cssText =
      'width:56px;height:56px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 4px 12px rgba(0,0,0,0.8));cursor:pointer;z-index:100;';
    el.innerHTML = `
      <div id="moto-hud-container" style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;transition:transform 0.12s linear;">
        <div id="moto-aura" style="position:absolute;inset:-4px;border-radius:50%;background:radial-gradient(circle, rgba(245,158,11,0.4) 0%, rgba(245,158,11,0) 72%);transition:all 0.2s ease;"></div>
        <svg viewBox="0 0 64 64" style="width:100%;height:100%;overflow:visible;">
          <circle cx="32" cy="32" r="24" fill="rgba(15,23,42,0.88)" stroke="rgba(245,158,11,0.45)" stroke-width="1.5" />
          <circle cx="32" cy="32" r="20" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1" stroke-dasharray="2 3" />
          <polygon points="32,3 27,9 37,9" fill="#f59e0b" />
          <g id="moto-bike-group" style="transform-origin:32px 32px;transition:transform 0.12s ease-out;">
            <rect x="30" y="42" width="4" height="12" rx="2" fill="#0f172a" stroke="#64748b" stroke-width="1" />
            <line x1="28" y1="44" x2="28" y2="49" stroke="#94a3b8" stroke-width="1.5" />
            <line x1="34" y1="45" x2="35" y2="50" stroke="#f43f5e" stroke-width="1.2" />
            <path d="M 27,24 C 27,15 30,13 32,13 C 34,13 37,15 37,24 C 37,30 35,34 35,42 L 29,42 C 29,34 27,30 27,24 Z" fill="#f59e0b" stroke="#ffffff" stroke-width="1.2" />
            <path d="M 29,32 L 35,32 L 34,40 L 30,40 Z" fill="#1e293b" />
            <ellipse cx="32" cy="23" rx="3.5" ry="5" fill="#d97706" />
            <line x1="22" y1="18" x2="42" y2="18" stroke="#1e293b" stroke-width="2.2" stroke-linecap="round" />
            <circle cx="21" cy="18" r="1.5" fill="#f59e0b" />
            <circle cx="43" cy="18" r="1.5" fill="#f59e0b" />
            <rect x="30" y="10" width="4" height="10" rx="1.8" fill="#0f172a" stroke="#64748b" stroke-width="1" />
            <path d="M 29,15 L 32,12 L 35,15 Z" fill="rgba(56,189,248,0.8)" />
          </g>
        </svg>
      </div>
    `;
    motoOuterElRef.current = el;

    const marker = new maplibregl.Marker({ element: el })
      .setLngLat(initialPt ? [initialPt.lng, initialPt.lat] : [-9.3906, 38.7975])
      .addTo(map);

    map.on('load', () => {
      sincronizarCamadasPercurso(map);
      sincronizarMarcadoresSessao(map);
    });

    mapRef.current = map;
    motoMarkerRef.current = marker;

    return () => {
      peakMarkersRef.current.forEach((m) => m.remove());
      ghostMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      motoMarkerRef.current = null;
      ghostMarkerRef.current = null;
    };
  }, []);

  // Mudar estilo de mapa base
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(getMapStyleObject(mapStyleMode, buildings3D));
    map.once('styledata', () => {
      sincronizarCamadasPercurso(map);
    });
  }, [mapStyleMode, getMapStyleObject]);

  // Alternar visibilidade dos Edifícios 3D instantaneamente
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer('buildings-3d')) return;
    map.setLayoutProperty('buildings-3d', 'visibility', buildings3D ? 'visible' : 'none');
  }, [buildings3D]);

  // Atualizar traçado quando muda o cursor (rasto dinâmico), cor ou ghost
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    sincronizarCamadasPercurso(map);
  }, [sincronizarCamadasPercurso]);

  // Enquadrar percurso e atualizar marcadores fixos quando muda a sessão
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeSession || activeSession.points.length < 2) return;

    if (map.isStyleLoaded()) {
      sincronizarMarcadoresSessao(map);
    }

    const bounds = new maplibregl.LngLatBounds();
    activeSession.points.forEach((p) => bounds.extend([p.lng, p.lat]));
    map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 600 });
  }, [activeSession, sincronizarMarcadoresSessao]);

  // Alternar modo Câmara 3D Perseguição vs Vista Aérea 2D
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (camera3D) {
      setFollowCamera(true);
      const initialBearing = currentPoint?.headingDeg || 0;
      smoothedBearingRef.current = initialBearing;
      map.easeTo({
        pitch: 55,
        bearing: initialBearing,
        zoom: Math.max(map.getZoom(), 15),
        duration: 500,
      });
    } else {
      smoothedBearingRef.current = null;
      map.easeTo({
        pitch: 0,
        bearing: 0,
        duration: 450,
      });
    }
  }, [camera3D]);

  // Mover marcador da mota (com aura de travagem/aceleração), marcador Fantasma e Câmara 3D Estabilizada
  useEffect(() => {
    const map = mapRef.current;
    const marker = motoMarkerRef.current;
    if (!map || !marker || !currentPoint) return;

    marker.setLngLat([currentPoint.lng, currentPoint.lat]);

    // Calcular rumo amortecido da câmara 3D (interpolação angular pelo caminho mais curto + zona morta de 2.5°)
    let activeCamBearing = currentPoint.headingDeg;
    if (camera3D) {
      if (smoothedBearingRef.current === null) {
        smoothedBearingRef.current = currentPoint.headingDeg;
      } else {
        const diff = ((currentPoint.headingDeg - smoothedBearingRef.current + 540) % 360) - 180;
        if (Math.abs(diff) > 2.5) {
          const damping = isPlaying ? 0.14 : 0.35;
          smoothedBearingRef.current = (smoothedBearingRef.current + diff * damping + 360) % 360;
        }
      }
      activeCamBearing = smoothedBearingRef.current;
    }

    const hudContainer = document.getElementById('moto-hud-container');
    const bikeGroup = document.getElementById('moto-bike-group');
    const aura = document.getElementById('moto-aura');

    if (hudContainer && bikeGroup && aura) {
      // Em 3D estabilizado, o HUD absorve a diferença residual entre o rumo instantâneo e a câmara
      const bearingRot = camera3D
        ? ((currentPoint.headingDeg - activeCamBearing + 540) % 360) - 180
        : currentPoint.headingDeg;
      hudContainer.style.transform = `rotate(${bearingRot}deg)`;
      bikeGroup.style.transform = `rotate(${currentPoint.leanDeg}deg)`;

      if (currentPoint.gLongitudinal <= -0.18) {
        aura.style.background =
          'radial-gradient(circle, rgba(244,63,94,0.65) 0%, rgba(244,63,94,0) 75%)';
        aura.style.transform = 'scale(1.25)';
      } else if (currentPoint.gLongitudinal >= 0.18) {
        aura.style.background =
          'radial-gradient(circle, rgba(16,185,129,0.6) 0%, rgba(16,185,129,0) 75%)';
        aura.style.transform = 'scale(1.2)';
      } else {
        aura.style.background =
          'radial-gradient(circle, rgba(245,158,11,0.4) 0%, rgba(245,158,11,0) 72%)';
        aura.style.transform = 'scale(1)';
      }
    }

    // Marcador da Mota Fantasma
    if (ghostPoint) {
      if (!ghostMarkerRef.current) {
        const gEl = document.createElement('div');
        gEl.style.cssText =
          'width:30px;height:30px;border-radius:9999px;background:rgba(192,132,252,0.85);border:2px dashed #ffffff;box-shadow:0 0 14px rgba(192,132,252,0.8);display:flex;align-items:center;justify-content:center;font-size:13px;';
        gEl.textContent = '👻';
        ghostMarkerRef.current = new maplibregl.Marker({ element: gEl })
          .setLngLat([ghostPoint.lng, ghostPoint.lat])
          .addTo(map);
      } else {
        ghostMarkerRef.current.setLngLat([ghostPoint.lng, ghostPoint.lat]);
      }
    } else if (ghostMarkerRef.current) {
      ghostMarkerRef.current.remove();
      ghostMarkerRef.current = null;
    }

    if (followCamera) {
      if (isPlaying) {
        // Atualização direta sem conflitos de fila de animação durante o replay
        map.jumpTo({
          center: [currentPoint.lng, currentPoint.lat],
          ...(camera3D ? { bearing: activeCamBearing, pitch: 55 } : {}),
        });
      } else {
        map.easeTo({
          center: [currentPoint.lng, currentPoint.lat],
          ...(camera3D ? { bearing: activeCamBearing, pitch: 55 } : {}),
          duration: 280,
        });
      }
    }
  }, [currentPoint, ghostPoint, followCamera, camera3D, isPlaying]);

  // Limpar ruído GPS da sessão ativa (Kalman/Média Móvel + remoção de drift parado e picos)
  const handleLimparRuidoGPS = () => {
    if (!activeSession) return;
    setIsPlaying(false);
    const cleaned = limparRuidoGPSSessao(activeSession);
    setSessions((prev) => prev.map((s) => (s.id === cleaned.id ? cleaned : s)));
    setSubStepProgress(0);
    setStatusBanner({
      type: 'ok',
      text: 'Filtro anti-ruído GPS aplicado! Traçado, velocidades e paragens estabilizados.',
    });
  };

  // Exportar ficheiro .GPX limpo para o dispositivo
  const handleExportarGPXLimpo = () => {
    if (!activeSession) return;
    const xml = gerarXmlGpxDeSessao(activeSession);
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const baseName = activeSession.fileName.replace(/\.gpx$/i, '');
    a.download = `${baseName}_limpo.gpx`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusBanner({
      type: 'ok',
      text: `Ficheiro ${baseName}_limpo.gpx descarregado com sucesso.`,
    });
  };

  // Gravar clipe de vídeo do ecrã / reprodução (WebM / MP4)
  const handleToggleGravacaoClipe = async () => {
    if (isRecordingClip) {
      mediaRecorderRef.current?.stop();
      setIsRecordingClip(false);
      return;
    }

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        setStatusBanner({
          type: 'err',
          text: 'O teu navegador não suporta gravação direta de clipe.',
        });
        return;
      }

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: false,
      });

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';

      const recorder = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsRecordingClip(false);
        if (recordedChunksRef.current.length > 0) {
          const blob = new Blob(recordedChunksRef.current, { type: mimeType });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `MotoAtlas_Replay_${Date.now()}.webm`;
          a.click();
          URL.revokeObjectURL(url);
          setStatusBanner({
            type: 'ok',
            text: 'Clipe de vídeo guardado! Pronto a partilhar.',
          });
        }
      };

      stream.getVideoTracks()[0].onended = () => {
        if (recorder.state !== 'inactive') recorder.stop();
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingClip(true);

      // Iniciar reprodução automaticamente se estiver em pausa
      if (!isPlaying && activeSession) {
        if (currentIndex >= activeSession.points.length - 1) {
          setCurrentIndex(0);
          setSubStepProgress(0);
        }
        setIsPlaying(true);
      }

      setStatusBanner({
        type: 'ok',
        text: 'A gravar clipe do Replay... Clica em "Parar Clipe" quando quiseres guardar.',
      });
    } catch {
      setStatusBanner({
        type: 'err',
        text: 'Gravação cancelada ou não autorizada.',
      });
    }
  };

  // Atalhos de Teclado estilo NVR (Espaço, Setas, 1-5, 3, H)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!activeSession) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (currentIndex >= activeSession.points.length - 1) {
          setCurrentIndex(0);
          setSubStepProgress(0);
        }
        setIsPlaying((p) => !p);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setSubStepProgress(0);
        setCurrentIndex((idx) => Math.min(activeSession.points.length - 1, idx + 3));
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setSubStepProgress(0);
        setCurrentIndex((idx) => Math.max(0, idx - 3));
      } else if (e.key === '1') {
        setHighlightsMode(false);
        setPlaybackRate(1);
      } else if (e.key === '2') {
        setHighlightsMode(false);
        setPlaybackRate(2);
      } else if (e.key === '3') {
        setHighlightsMode(false);
        setPlaybackRate(5);
      } else if (e.key === '4') {
        setHighlightsMode(false);
        setPlaybackRate(10);
      } else if (e.key === '5') {
        setHighlightsMode(false);
        setPlaybackRate(20);
      } else if (e.key.toLowerCase() === 'd') {
        setCamera3D((c) => !c);
      } else if (e.key.toLowerCase() === 'h') {
        setHighlightsMode((h) => !h);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSession, currentIndex]);

  // Importação de ficheiros GPX locais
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

      {/* Barra Superior */}
      <header className="bg-slate-900 border-b border-slate-800 px-2.5 sm:px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 z-30 shrink-0">
        <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-2.5 min-w-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className={`px-2.5 py-2 sm:p-2 rounded-xl border font-extrabold text-xs flex items-center gap-1.5 shrink-0 transition-colors ${
                sidebarOpen
                  ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-300'
              }`}
              title="Mostrar/ocultar arquivo de gravações"
            >
              {sidebarOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              <span className="md:hidden">Logs ({sessions.length})</span>
            </button>

            <img
              src="./logo.png"
              alt="MotoAtlas"
              className="w-8 h-8 rounded-lg object-cover border border-slate-700 shrink-0"
            />

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-amber-400 truncate">
                  <span className="sm:hidden">MotoAtlas Replay</span>
                  <span className="hidden sm:inline">MotoAtlas Replay • Studio</span>
                </span>
                <span className="px-1.5 sm:px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-amber-300 shrink-0">
                  v3.4
                </span>
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                {activeSession?.title || 'Sem gravação selecionada'}
              </div>
            </div>
          </div>

          {/* Atalho rápido Abrir GPX no canto direito da 1.ª linha em telemóvel */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1 shadow-md active:scale-95"
              title="Abrir ficheiro GPX"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>GPX</span>
            </button>
          </div>
        </div>

        {/* Botões de Ação (faixa deslizável horizontal no telemóvel; linha normal no PC) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 shrink-0">
          {activeSession && (
            <>
              <button
                type="button"
                onClick={() => setStatsModalOpen(true)}
                className="px-2.5 py-1.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 font-extrabold text-xs flex items-center gap-1.5 active:scale-95 shrink-0"
                title="Análise de condução: tempo em movimento, distribuição de ângulos e paragens"
              >
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span className="sm:hidden xl:inline">Análise</span>
              </button>

              <button
                type="button"
                onClick={handleLimparRuidoGPS}
                className={`px-2.5 py-1.5 sm:py-2 rounded-xl border font-extrabold text-xs flex items-center gap-1.5 active:scale-95 shrink-0 ${
                  activeSession.isCleaned
                    ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
                }`}
                title="Suavizar ruído GPS do iPhone e eliminar picos irreais"
              >
                <Wand2 className="w-4 h-4 shrink-0" />
                <span className="sm:hidden xl:inline">
                  {activeSession.isCleaned ? 'GPS Limpo' : 'Limpar GPS'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportarGPXLimpo}
                className="px-2.5 py-1.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-extrabold text-xs flex items-center gap-1.5 active:scale-95 shrink-0"
                title="Descarregar ficheiro .GPX limpo"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="sm:hidden 2xl:inline">Exportar</span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleGravacaoClipe()}
                className={`px-2.5 py-1.5 sm:py-2 rounded-xl border font-extrabold text-xs flex items-center gap-1.5 active:scale-95 shrink-0 ${
                  isRecordingClip
                    ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-rose-300'
                }`}
                title="Gravar clipe de vídeo do Replay (WebM)"
              >
                {isRecordingClip ? (
                  <>
                    <Square className="w-3.5 h-3.5 shrink-0 fill-current" />
                    <span className="md:inline">Parar</span>
                  </>
                ) : (
                  <>
                    <Video className="w-4 h-4 shrink-0" />
                    <span className="sm:hidden lg:inline">Clipe</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="px-2.5 py-1.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-extrabold text-xs flex items-center gap-1.5 active:scale-95 shrink-0"
                title="Gerar cartão de resumo PNG para partilhar"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span className="sm:hidden md:inline">Partilhar</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShortcutsHelpOpen((v) => !v)}
            className="hidden sm:flex p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-white shrink-0"
            title="Atalhos de teclado NVR"
          >
            <Keyboard className="w-4 h-4" />
          </button>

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
            className="hidden sm:flex px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs items-center gap-1.5 shadow-md active:scale-95 shrink-0"
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span>Abrir GPX</span>
          </button>

          <button
            type="button"
            onClick={() => setDriveModalOpen(true)}
            className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border font-extrabold text-xs flex items-center gap-1.5 active:scale-95 shrink-0 ${
              driveToken
                ? 'bg-emerald-950/90 border-emerald-500 text-emerald-200'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
            }`}
          >
            <Cloud className="w-4 h-4 shrink-0" />
            <span>Drive</span>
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

      {/* Área Central */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Backdrop escuro em mobile quando a gaveta de logs está aberta */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] z-20 md:hidden"
          />
        )}

        {/* Painel Esquerdo: Gaveta sobreposta em Mobile (<md) | Painel fixo em Desktop (md+) */}
        {sidebarOpen && (
          <aside className="absolute md:static inset-y-0 left-0 w-[86vw] max-w-xs md:w-80 bg-slate-900/98 md:bg-slate-900/95 border-r border-slate-800 flex flex-col shrink-0 z-30 md:z-20 shadow-2xl md:shadow-none">
            <div className="p-2.5 border-b border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                  Arquivo de Logs ({sessions.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="md:hidden px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-black"
                >
                  Fechar ✕
                </button>
                {activeSession && activeSession.source === 'local' && googleClientId.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleArquivarSessaoNoDrive()}
                    disabled={driveBusy}
                    className="px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/50 text-sky-300 text-[10px] font-extrabold flex items-center gap-1"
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
                const isGhost = item.id === ghostSessionId;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setActiveSessionId(item.id);
                      if (window.innerWidth < 768) setSidebarOpen(false);
                    }}
                    className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                      selected
                        ? 'bg-slate-800 border-amber-400 shadow-md'
                        : isGhost
                        ? 'bg-purple-950/40 border-purple-500'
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

                      <div className="flex items-center gap-1 shrink-0">
                        {/* Botão Comparar como Fantasma (Ghost Mode) */}
                        {!selected && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setGhostSessionId((prev) => (prev === item.id ? null : item.id));
                            }}
                            className={`p-1 rounded-lg border text-[10px] font-bold ${
                              isGhost
                                ? 'bg-purple-500 text-slate-950 border-purple-300'
                                : 'bg-slate-900 text-purple-300 border-slate-700 hover:border-purple-400'
                            }`}
                            title="Comparar como Mota Fantasma em simultâneo"
                          >
                            <Ghost className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {sessions.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (ghostSessionId === item.id) setGhostSessionId(null);
                              setSessions((prev) => prev.filter((s) => s.id !== item.id));
                            }}
                            className="p-1 text-slate-500 hover:text-rose-400"
                            title="Remover do arquivo local"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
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

              {/* Secção Top 5 Curvas da Volta Ativa */}
              {activeSession && activeSession.topCorners.length > 0 && (
                <div className="pt-2 mt-2 border-t border-slate-800 space-y-1.5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-400 px-1">
                    Top Curvas Técnicas ({activeSession.topCorners.length})
                  </div>
                  {activeSession.topCorners.map((c) => (
                    <button
                      key={`corner_${c.rank}`}
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setCurrentIndex(c.pointIndex);
                        if (window.innerWidth < 768) setSidebarOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-800 text-[11px] transition-colors"
                    >
                      <span className="font-extrabold text-amber-300">
                        #{c.rank} • {c.leanDeg}° {c.side}
                      </span>
                      <span className="text-slate-400 font-mono text-[10px]">
                        {c.speedKmh} km/h • km {c.distFromStartKm}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Secção Paragens Detetadas Automaticamente */}
              {activeSession && activeSession.stops && activeSession.stops.length > 0 && (
                <div className="pt-2 mt-2 border-t border-slate-800 space-y-1.5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-rose-400 px-1 flex items-center gap-1">
                    <Coffee className="w-3 h-3" />
                    <span>Paragens Detetadas ({activeSession.stops.length})</span>
                  </div>
                  {activeSession.stops.map((st) => {
                    const mins = Math.max(1, Math.round(st.durationSec / 60));
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setSubStepProgress(0);
                          setCurrentIndex(st.endPointIndex);
                          if (window.innerWidth < 768) setSidebarOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-800 text-[11px] transition-colors"
                        title="Saltar diretamente para a retomada após esta paragem"
                      >
                        <span className="font-extrabold text-rose-300">
                          Paragem #{st.index} • {mins} min
                        </span>
                        <span className="text-slate-400 font-mono text-[10px]">
                          km {st.distFromStartKm} → Saltar
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Viewport Principal: Mapa + Controlos */}
        <main className="flex-1 relative min-w-0 bg-slate-950">
          <div ref={mapContainerRef} className="w-full h-full" />

          {/* Controlos flutuantes no canto superior esquerdo (scroll horizontal limpo no telemóvel) */}
          <div className="absolute top-2.5 sm:top-3 left-2.5 sm:left-3 right-2.5 sm:right-3 z-10 flex items-center sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pointer-events-auto sm:pointer-events-none pb-1 sm:pb-0">
            {/* Cor do Traçado */}
            <div className="bg-slate-900/95 border border-slate-700 rounded-xl p-1 flex items-center gap-1 shadow-lg pointer-events-auto">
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
                <span>Inclinação</span>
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
                <span>Velocidade</span>
              </button>
            </div>

            {/* Estilo do Mapa Base */}
            <div className="bg-slate-900/95 border border-slate-700 rounded-xl p-1 flex items-center gap-1 shadow-lg pointer-events-auto">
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

            {/* Câmara Perseguição 3D */}
            <button
              type="button"
              onClick={() => setCamera3D((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border shadow-lg flex items-center gap-1.5 pointer-events-auto ${
                camera3D
                  ? 'bg-amber-400 border-amber-200 text-slate-950'
                  : 'bg-slate-900/95 border-slate-700 text-slate-300 hover:text-white'
              }`}
              title="Alternar entre Vista Aérea 2D e Perseguição 3D"
            >
              <Box className="w-3.5 h-3.5" />
              <span>{camera3D ? 'Câmara 3D' : 'Vista 2D'}</span>
            </button>

            {/* Edifícios 3D Volumétricos */}
            <button
              type="button"
              onClick={() => setBuildings3D((b) => !b)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border shadow-lg flex items-center gap-1.5 pointer-events-auto ${
                buildings3D
                  ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                  : 'bg-slate-900/95 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
              title="Ativar ou desativar edifícios volumétricos 3D no mapa"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Edifícios 3D</span>
            </button>

            {/* Seguir Mota */}
            <button
              type="button"
              onClick={() => setFollowCamera((f) => !f)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border shadow-lg flex items-center gap-1.5 pointer-events-auto ${
                followCamera
                  ? 'bg-emerald-500 border-emerald-300 text-slate-950'
                  : 'bg-slate-900/95 border-slate-700 text-slate-300'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{followCamera ? 'Seguir Mota' : 'Livre'}</span>
            </button>

            {/* Rasto Dinâmico */}
            <button
              type="button"
              onClick={() => setTrailingGlow((t) => !t)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border shadow-lg pointer-events-auto ${
                trailingGlow
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-slate-900/95 border-slate-700 text-slate-400'
              }`}
              title="Desenhar o percurso progressivamente à medida que a mota avança"
            >
              <span>{trailingGlow ? 'Rasto Progressivo' : 'Traçado Completo'}</span>
            </button>
          </div>

          {/* Cartão Pop-up de Waypoint quando a mota passa por um ponto */}
          {activeWaypointCard && (
            <div className="absolute top-16 right-3 z-20 max-w-xs bg-slate-900/95 border-2 border-purple-500 rounded-2xl p-3 shadow-2xl space-y-1">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 text-purple-300 font-black text-xs">
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span>{activeWaypointCard.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveWaypointCard(null)}
                  className="text-slate-400 hover:text-white text-xs font-black"
                >
                  ✕
                </button>
              </div>
              {activeWaypointCard.desc && (
                <p className="text-[11px] text-slate-300 leading-snug">{activeWaypointCard.desc}</p>
              )}
              <div className="text-[10px] font-mono text-purple-300/80">
                km {Number(activeWaypointCard.distFromStartKm ?? 0).toFixed(1)}
              </div>
            </div>
          )}

          {/* Banner Comparação Fantasma Ativa */}
          {ghostSession && ghostPoint && currentPoint && (
            <div className="absolute bottom-12 left-3 z-10 bg-purple-950/95 border border-purple-500 rounded-xl px-3 py-1.5 text-[11px] font-bold text-purple-200 flex items-center gap-2.5 shadow-lg">
              <span>👻 Fantasma: {ghostSession.title}</span>
              <span className="font-mono text-white">
                {ghostPoint.speedKmh} km/h ({currentPoint.speedKmh - ghostPoint.speedKmh >= 0 ? '+' : ''}
                {currentPoint.speedKmh - ghostPoint.speedKmh} km/h)
              </span>
              <button
                type="button"
                onClick={() => setGhostSessionId(null)}
                className="text-purple-300 hover:text-white font-black"
              >
                ✕
              </button>
            </div>
          )}

          {/* Botão compacto para abrir/fechar legenda no telemóvel */}
          <button
            type="button"
            onClick={() => setMobileLegendOpen((v) => !v)}
            className="sm:hidden absolute bottom-2.5 left-2.5 z-10 bg-slate-900/95 border border-slate-700 rounded-xl px-2.5 py-1.5 text-[10px] font-extrabold text-slate-200 flex items-center gap-1.5 shadow-lg"
          >
            <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
            <span>{mobileLegendOpen ? 'Ocultar Legenda' : 'Legenda'}</span>
          </button>

          {/* Legenda compacta da escala de cores + aura travagem/aceleração */}
          <div
            className={`${
              mobileLegendOpen ? 'flex bottom-11 left-2.5 right-2.5' : 'hidden'
            } sm:flex absolute sm:bottom-3 sm:left-3 sm:right-auto z-10 bg-slate-900/95 sm:bg-slate-900/90 border border-slate-800 rounded-xl px-2.5 py-1.5 text-[10px] font-bold text-slate-300 flex-wrap items-center gap-2 sm:gap-2.5 shadow-lg`}
          >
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
            <span className="text-slate-600">|</span>
            <span className="text-slate-400">
              Aura: <span className="text-emerald-400">Acel.</span> /{' '}
              <span className="text-rose-400">Travagem</span>
            </span>
          </div>
        </main>
      </div>

      {/* Consola Inferior: Gráfico de Perfil Interativo + Controlos + Mostradores */}
      {activeSession && currentPoint && (
        <section className="bg-slate-900 border-t border-slate-800 p-2 sm:p-3 space-y-2 sm:space-y-2.5 z-30 shrink-0">
          {/* Linha 1: Cabeçalho temporal + Gráfico Interativo de Velocidade e Altitude */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <strong>{formatarHoraCurta(currentPoint.timestampISO)}</strong>
                <span className="text-slate-500">
                  ({formatarDuracaoSegundos(elapsedSec)} /{' '}
                  {formatarDuracaoSegundos(activeSession.durationSec)})
                </span>
              </span>

              {/* Badges Dinâmicos de Clima & Tráfego Registados no GPX */}
              {(typeof currentPoint.tempC === 'number' ||
                currentPoint.weatherText ||
                currentPoint.trafficLevel) && (
                <div className="flex flex-wrap items-center gap-1.5 font-sans">
                  {(typeof currentPoint.tempC === 'number' || currentPoint.weatherText) && (
                    <span
                      className="px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-400/40 text-sky-200 text-[10px] font-extrabold flex items-center gap-1"
                      title={`Meteorologia registada${
                        typeof currentPoint.humidityPct === 'number'
                          ? ` • Humidade: ${currentPoint.humidityPct}%`
                          : ''
                      }`}
                    >
                      <CloudSun className="w-3 h-3 text-sky-300 shrink-0" />
                      <span>
                        {typeof currentPoint.tempC === 'number' ? `${currentPoint.tempC.toFixed(1)}°C` : ''}
                        {currentPoint.weatherText ? ` • ${currentPoint.weatherText}` : ''}
                      </span>
                      {typeof currentPoint.windKmh === 'number' && (
                        <span className="inline-flex items-center gap-0.5 text-sky-300/90 ml-1">
                          <Wind className="w-2.5 h-2.5" />
                          {currentPoint.windKmh} km/h
                        </span>
                      )}
                    </span>
                  )}

                  {currentPoint.trafficLevel && (
                    <span
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold flex items-center gap-1 capitalize ${
                        currentPoint.trafficLevel === 'livre'
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                          : currentPoint.trafficLevel === 'moderado'
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                      }`}
                      title={
                        currentPoint.trafficSource
                          ? `Fonte: ${currentPoint.trafficSource}`
                          : 'Estado do tráfego registado'
                      }
                    >
                      <Activity className="w-3 h-3 shrink-0" />
                      <span>Tráfego {currentPoint.trafficLevel}</span>
                    </span>
                  )}
                </div>
              )}

              <span>
                {Number(currentPoint.distFromStartKm ?? 0).toFixed(1)} km / {Number(activeSession.distanceKm ?? 0)} km
              </span>
            </div>

            <TelemetryTimeline
              points={activeSession.points}
              currentIndex={currentIndex}
              waypoints={activeSession.waypoints}
              topCorners={activeSession.topCorners}
              stops={activeSession.stops}
              onSeek={(idx) => {
                setIsPlaying(false);
                setSubStepProgress(0);
                setCurrentIndex(idx);
              }}
            />
          </div>

          {/* Linha 2: Controlos de Reprodução + Highlights + Mostradores */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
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

              {/* Modo Highlights Automático */}
              <button
                type="button"
                onClick={() => {
                  setHighlightsMode((h) => !h);
                  if (!isPlaying) {
                    if (currentIndex >= activeSession.points.length - 1) setCurrentIndex(0);
                    setIsPlaying(true);
                  }
                }}
                className={`px-2.5 py-2 rounded-xl border text-[11px] font-black flex items-center gap-1 transition-all ${
                  highlightsMode
                    ? 'bg-purple-500 border-purple-300 text-slate-950 shadow-md'
                    : 'bg-slate-950 border-slate-800 text-purple-300 hover:border-purple-500'
                }`}
                title="Acelera nas retas e abranda automaticamente nas curvas e picos de velocidade"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Highlights</span>
              </button>

              {/* Seletor de Velocidade Manual */}
              <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 gap-0.5">
                {[1, 2, 5, 10, 20].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      setHighlightsMode(false);
                      setPlaybackRate(rate);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-black ${
                      !highlightsMode && playbackRate === rate
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            {/* Mostradores Telemetria */}
            <div className="lg:col-span-7 grid grid-cols-3 gap-1.5 sm:gap-2">
              {/* Velocímetro */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-2 sm:p-2.5 flex flex-col sm:flex-row items-center justify-between text-center sm:text-left">
                <div className="w-full">
                  <div className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center justify-center sm:justify-start gap-1">
                    <Gauge className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-sky-400 shrink-0" />
                    <span>Velocidade</span>
                  </div>
                  <div className="flex items-baseline justify-center sm:justify-start gap-1 mt-1 sm:mt-0.5">
                    <span className="text-xl sm:text-3xl font-black text-white leading-none">
                      {currentPoint.speedKmh}
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-bold text-slate-400">km/h</span>
                  </div>
                  <div className="text-[9px] sm:text-[10px] font-bold text-slate-400 mt-1 truncate">
                    Máx: <span className="text-sky-300">{activeSession.maxSpeedKmh}</span>
                  </div>
                </div>
              </div>

              {/* Horizonte / Inclinação + Força G */}
              <LeanHorizonGauge
                leanDeg={currentPoint.leanDeg}
                maxLeftDeg={activeSession.maxLeanLeftDeg}
                maxRightDeg={activeSession.maxLeanRightDeg}
                gLongitudinal={currentPoint.gLongitudinal}
                gLateral={currentPoint.gLateral}
              />

              {/* Altitude & Rumo */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-2 sm:p-2.5 flex flex-col justify-between text-center sm:text-left">
                <div>
                  <div className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center justify-center sm:justify-start gap-1">
                    <Mountain className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 shrink-0" />
                    <span>Altitude</span>
                  </div>
                  <div className="text-lg sm:text-2xl font-black text-emerald-300 mt-1 sm:mt-0.5 leading-none">
                    {currentPoint.ele !== null ? `${currentPoint.ele} m` : '-- m'}
                  </div>
                </div>
                <div className="text-[9px] sm:text-[10px] font-bold text-slate-400 flex items-center justify-center sm:justify-between gap-1.5 mt-1">
                  <span className="flex items-center gap-0.5 sm:gap-1">
                    <Compass className="w-3 h-3 text-amber-400" />
                    {currentPoint.headingDeg}°
                  </span>
                  {activeSession.elevGainM > 0 && (
                    <span className="text-emerald-400/90">+{activeSession.elevGainM}m</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Popover Atalhos de Teclado NVR */}
      {shortcutsHelpOpen && (
        <div className="fixed top-16 right-4 z-50 bg-slate-900/95 border border-slate-700 rounded-2xl p-4 shadow-2xl w-72 space-y-2 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-black text-amber-400 uppercase tracking-wider text-[11px]">
              Atalhos de Teclado NVR
            </span>
            <button
              type="button"
              onClick={() => setShortcutsHelpOpen(false)}
              className="text-slate-400 hover:text-white font-black"
            >
              ✕
            </button>
          </div>
          <div className="space-y-1.5 text-[11px] text-slate-300">
            <div className="flex justify-between">
              <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded text-white">Espaço</span>
              <span>Reproduzir / Pausa</span>
            </div>
            <div className="flex justify-between">
              <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded text-white">← / →</span>
              <span>Recuar / Avançar traçado</span>
            </div>
            <div className="flex justify-between">
              <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded text-white">1 .. 5</span>
              <span>Velocidade (1x a 20x)</span>
            </div>
            <div className="flex justify-between">
              <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded text-white">D</span>
              <span>Alternar Vista 2D / Câmara 3D</span>
            </div>
            <div className="flex justify-between">
              <span className="font-mono bg-slate-800 px-1.5 py-0.5 rounded text-white">H</span>
              <span>Ativar Modo Highlights</span>
            </div>
          </div>
        </div>
      )}

      {/* Modal Análise de Condução & Setores */}
      {statsModalOpen && activeSession && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-slate-700 rounded-3xl p-5 w-full max-w-xl space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-emerald-400" />
                <div>
                  <h2 className="text-base font-black text-white">
                    Análise de Condução & Ritmo
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate max-w-xs sm:max-w-md">
                    {activeSession.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStatsModalOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-extrabold"
              >
                Fechar ✕
              </button>
            </div>

            {/* Tempo em Movimento vs Tempo Parado */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Em Movimento</div>
                <div className="text-base font-black text-emerald-400 mt-0.5">
                  {formatarDuracaoSegundos(activeSession.movingTimeSec)}
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Tempo Parado</div>
                <div className="text-base font-black text-rose-400 mt-0.5">
                  {formatarDuracaoSegundos(activeSession.stoppedTimeSec)}
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Média Real</div>
                <div className="text-base font-black text-sky-400 mt-0.5">
                  {activeSession.movingAvgSpeedKmh} km/h
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Média Global</div>
                <div className="text-base font-black text-slate-200 mt-0.5">
                  {activeSession.avgSpeedKmh} km/h
                </div>
              </div>
            </div>

            {/* Distribuição de Ângulos de Inclinação */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
              <div className="text-xs font-black text-amber-300 uppercase tracking-wider">
                Distribuição de Ângulos de Inclinação
              </div>
              <div className="w-full h-4 rounded-full overflow-hidden flex bg-slate-900">
                <div
                  style={{ width: `${activeSession.distribution.leanStraightPct}%` }}
                  className="bg-emerald-500 h-full"
                  title={`Reta (<15°): ${activeSession.distribution.leanStraightPct}%`}
                />
                <div
                  style={{ width: `${activeSession.distribution.leanMildPct}%` }}
                  className="bg-sky-400 h-full"
                  title={`Curva Fluida (15-27°): ${activeSession.distribution.leanMildPct}%`}
                />
                <div
                  style={{ width: `${activeSession.distribution.leanSportPct}%` }}
                  className="bg-amber-500 h-full"
                  title={`Curva Técnica (28-39°): ${activeSession.distribution.leanSportPct}%`}
                />
                <div
                  style={{ width: `${activeSession.distribution.leanExtremePct}%` }}
                  className="bg-rose-500 h-full"
                  title={`Inclinação Extrema (≥40°): ${activeSession.distribution.leanExtremePct}%`}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-bold">
                <div className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-lg">
                  <span className="text-emerald-400">&lt;15° Reta</span>
                  <span className="text-white">{activeSession.distribution.leanStraightPct}%</span>
                </div>
                <div className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-lg">
                  <span className="text-sky-400">15–27° Fluida</span>
                  <span className="text-white">{activeSession.distribution.leanMildPct}%</span>
                </div>
                <div className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-lg">
                  <span className="text-amber-400">28–39° Técnica</span>
                  <span className="text-white">{activeSession.distribution.leanSportPct}%</span>
                </div>
                <div className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-lg">
                  <span className="text-rose-400">≥40° Extrema</span>
                  <span className="text-white">{activeSession.distribution.leanExtremePct}%</span>
                </div>
              </div>
            </div>

            {/* Distribuição de Faixas de Velocidade */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
              <div className="text-xs font-black text-sky-300 uppercase tracking-wider">
                Distribuição de Ritmo / Velocidade
              </div>
              <div className="w-full h-4 rounded-full overflow-hidden flex bg-slate-900">
                <div
                  style={{ width: `${activeSession.distribution.speedLowPct}%` }}
                  className="bg-emerald-500 h-full"
                />
                <div
                  style={{ width: `${activeSession.distribution.speedMidPct}%` }}
                  className="bg-sky-400 h-full"
                />
                <div
                  style={{ width: `${activeSession.distribution.speedHighPct}%` }}
                  className="bg-amber-500 h-full"
                />
                <div
                  style={{ width: `${activeSession.distribution.speedTopPct}%` }}
                  className="bg-rose-500 h-full"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-bold">
                <div className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-lg">
                  <span className="text-emerald-400">&lt;60 km/h</span>
                  <span className="text-white">{activeSession.distribution.speedLowPct}%</span>
                </div>
                <div className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-lg">
                  <span className="text-sky-400">60–89 km/h</span>
                  <span className="text-white">{activeSession.distribution.speedMidPct}%</span>
                </div>
                <div className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-lg">
                  <span className="text-amber-400">90–119 km/h</span>
                  <span className="text-white">{activeSession.distribution.speedHighPct}%</span>
                </div>
                <div className="flex items-center justify-between bg-slate-900/90 px-2 py-1 rounded-lg">
                  <span className="text-rose-400">≥120 km/h</span>
                  <span className="text-white">{activeSession.distribution.speedTopPct}%</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cartão de Resumo PNG */}
      {shareModalOpen && activeSession && (
        <ShareSummaryModal session={activeSession} onClose={() => setShareModalOpen(false)} />
      )}

      {/* Modal Google Drive */}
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
