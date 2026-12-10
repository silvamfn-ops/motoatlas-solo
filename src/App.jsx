import React, { useState, useEffect, useRef } from 'react';
import {
  loadGpxArchive,
  saveGpxToArchive,
  deleteGpxFromArchive,
  loadSavedPlaces,
  deleteSavedPlace,
  saveStageNavRoute,
  loadStageNavRoute,
} from './utils/offlineStore';
import { parseGpxFileContent } from './utils/gpxManager';
import {
  buildTurnByTurnRouteFromWaypoints,
  fetchSpeedCamerasAlongRoute,
} from './utils/turnByTurnEngine';
import CockpitNavView from './components/CockpitNavView';
import FreeRideModal from './components/FreeRideModal';
import { getSavedGeminiKey, saveGeminiKey, clearGeminiKey } from './utils/aiRoadCopilot';
import { prefetchCorridorTiles } from './utils/mapTilePrefetcher';

const APP_VERSION = '1.0.0';

function MotoAtlasSoloLogo({ size = 34 }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className="block">
      <defs>
        <linearGradient id="rBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#09121d" />
          <stop offset="100%" stopColor="#173653" />
        </linearGradient>
        <linearGradient id="rGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f3dfae" />
          <stop offset="100%" stopColor="#b8934f" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#rBg)" />
      <path d="M21 50 L28 16 H36 L43 50 Z" fill="#1e293b" stroke="url(#rGold)" strokeWidth="2" />
      <path d="M32 20 V26 M32 31 V37 M32 42 V47" stroke="#f3dfae" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M32 9 L39 18 H25 Z" fill="#10b981" />
    </svg>
  );
}

export default function App() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [gpxArchive, setGpxArchive] = useState(() => loadGpxArchive());
  const [savedPlaces, setSavedPlaces] = useState(() => loadSavedPlaces());
  const [quickProfile, setQuickProfile] = useState('fastest');

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speedMarginKmh, setSpeedMarginKmh] = useState(() =>
    Number(localStorage.getItem('ma_solo_speed_margin') || 3)
  );

  const [startingId, setStartingId] = useState(null);
  const [prefetchProgress, setPrefetchProgress] = useState({});
  const [activeNavStage, setActiveNavStage] = useState(null);
  const [activeNavRoute, setActiveNavRoute] = useState(null);

  const [freeRideModalMode, setFreeRideModalMode] = useState(null);
  const [showAiConfig, setShowAiConfig] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState(() => getSavedGeminiKey());

  const fileInputRef = useRef(null);

  useEffect(() => {
    localStorage.setItem('ma_solo_speed_margin', String(speedMarginKmh));
  }, [speedMarginKmh]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  async function handleGpxFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsedGpx = parseGpxFileContent(text, file.name);
      const updated = saveGpxToArchive(parsedGpx);
      setGpxArchive(updated);
    } catch (err) {
      alert('Erro ao importar GPX: ' + err.message);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleNavigateToSavedPlace(place) {
    if (!navigator.geolocation) {
      alert('GPS não disponível neste dispositivo.');
      return;
    }
    setStartingId(place.id);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const syntheticStage = {
            id: `place-nav-${place.id}`,
            day_number: place.icon,
            title: place.label,
            origin_name: 'Posição Atual',
            destination_name: place.name,
            routeProfile: quickProfile,
            isFreeRide: true,
            freeRideDestination: place,
          };

          const waypoints = [
            {
              id: 'origin-gps',
              name: 'A minha localização',
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              is_via_point: false,
            },
            {
              id: place.id,
              name: place.label,
              latitude: place.lat,
              longitude: place.lon,
              is_via_point: false,
            },
          ];

          const rawRoute = await buildTurnByTurnRouteFromWaypoints(
            waypoints,
            syntheticStage,
            quickProfile
          );
          const speedCameras = await fetchSpeedCamerasAlongRoute(rawRoute.polyline || []);
          const routeObj = { ...rawRoute, speedCameras };

          setActiveNavStage(syntheticStage);
          setActiveNavRoute(routeObj);
        } catch (err) {
          alert('Erro ao calcular rota: ' + err.message);
        } finally {
          setStartingId(null);
        }
      },
      (err) => {
        setStartingId(null);
        alert('Não foi possível obter a posição GPS atual: ' + err.message);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handlePrefetchGpxOffline(gpxItem) {
    if (!isOnline) {
      alert('Precisas de ligação à internet para descarregar o mapa e radares offline.');
      return;
    }
    if (!gpxItem.waypoints || gpxItem.waypoints.length < 2) return;
    setPrefetchProgress((prev) => ({ ...prev, [gpxItem.id]: 5 }));
    try {
      const stageStub = {
        id: gpxItem.id,
        day_number: 'GPX',
        title: gpxItem.title,
      };
      const routeObj = await buildTurnByTurnRouteFromWaypoints(gpxItem.waypoints, stageStub, 'fastest');
      const speedCameras = await fetchSpeedCamerasAlongRoute(routeObj.polyline || []);
      const enrichedRouteObj = { ...routeObj, speedCameras };
      saveStageNavRoute(gpxItem.id, enrichedRouteObj);
      setPrefetchProgress((prev) => ({ ...prev, [gpxItem.id]: 20 }));

      await prefetchCorridorTiles(routeObj.polyline || [], (pct) => {
        const mapped = 20 + Math.round(pct * 0.8);
        setPrefetchProgress((prev) => ({ ...prev, [gpxItem.id]: mapped }));
      });

      setPrefetchProgress((prev) => ({ ...prev, [gpxItem.id]: 100 }));
      setTimeout(() => {
        setPrefetchProgress((prev) => {
          const next = { ...prev };
          delete next[gpxItem.id];
          return next;
        });
      }, 2200);
    } catch (err) {
      setPrefetchProgress((prev) => {
        const next = { ...prev };
        delete next[gpxItem.id];
        return next;
      });
      alert('Erro ao preparar rota GPX offline: ' + err.message);
    }
  }

  async function handleStartGpxRoute(gpxItem) {
    setStartingId(gpxItem.id);
    const stageStub = {
      id: gpxItem.id,
      day_number: 'GPX',
      title: gpxItem.title,
      origin_name: 'Início GPX',
      destination_name: gpxItem.title,
    };

    try {
      let routeObj = null;
      if (isOnline) {
        routeObj = await buildTurnByTurnRouteFromWaypoints(gpxItem.waypoints, stageStub, 'fastest');
        const speedCameras = await fetchSpeedCamerasAlongRoute(routeObj.polyline || []);
        routeObj = { ...routeObj, speedCameras };
        saveStageNavRoute(gpxItem.id, routeObj);
        prefetchCorridorTiles(routeObj.polyline || []).catch(() => {});
      } else {
        routeObj = loadStageNavRoute(gpxItem.id);
        if (!routeObj) {
          throw new Error(
            'Sem ligação à internet e este GPX ainda não foi guardado para uso offline.'
          );
        }
      }

      setActiveNavStage(stageStub);
      setActiveNavRoute(routeObj);
    } catch (err) {
      alert('Erro ao iniciar navegação GPX: ' + err.message);
    } finally {
      setStartingId(null);
    }
  }

  if (activeNavStage && activeNavRoute) {
    return (
      <CockpitNavView
        stage={activeNavStage}
        stageWaypoints={
          gpxArchive.find((g) => g.id === activeNavStage.id)?.waypoints || []
        }
        routeData={activeNavRoute}
        onUpdateRouteData={(newRoute) => setActiveNavRoute(newRoute)}
        voiceEnabled={voiceEnabled}
        onToggleVoice={() => setVoiceEnabled((v) => !v)}
        speedMarginKmh={speedMarginKmh}
        onExitNavigation={() => {
          setActiveNavStage(null);
          setActiveNavRoute(null);
        }}
      />
    );
  }

  return (
    <div className="app-dvh-screen flex flex-col pb-8 safe-bottom">
      <header className="df2-header px-4 py-3.5 sticky top-0 z-30">
        <div className="max-w-lg sm:max-w-xl landscape:max-w-5xl mx-auto flex items-center justify-between gap-2 safe-x">
          <div className="flex items-center gap-2.5">
            <div className="df2-brandmark">
              <MotoAtlasSoloLogo size={32} />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-sm text-white">MotoAtlas Solo</span>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style={
                    isOnline
                      ? { background: 'rgba(102,187,154,0.2)', color: '#86efac' }
                      : { background: 'rgba(230,162,60,0.25)', color: '#fde68a' }
                  }
                >
                  {isOnline ? '● Online' : '● Offline'}
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                GPS Individual · GPX · Radares &amp; Copiloto IA
              </div>
            </div>
          </div>

          <span className="df2-version-badge">v{APP_VERSION}</span>
        </div>
      </header>

      <main className="flex-1 px-4 pt-4 max-w-lg sm:max-w-xl landscape:max-w-5xl mx-auto w-full space-y-4 safe-x">
        <button
          type="button"
          onClick={() => setFreeRideModalMode('navigate')}
          className="w-full p-4 rounded-2xl text-left flex items-center justify-between gap-3 shadow-md transition active:scale-[0.99]"
          style={{
            background: 'linear-gradient(135deg, #11253c, #1e466e)',
            border: '1.5px solid rgba(214,186,130,0.45)',
          }}
        >
          <div>
            <div className="text-base font-black text-white">
              🧭 Ir de Ponto A → B
            </div>
            <div className="text-xs text-sky-200 mt-0.5">
              Escolhe destino e tipo de estrada (Autoestrada, Sem Portagens, Nacionais)
            </div>
          </div>
          <span className="px-3.5 py-2.5 rounded-xl text-xs font-black bg-emerald-600 text-white shrink-0">
            Traçar Rota
          </span>
        </button>

        <section className="df-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
              ⭐ Locais Predefinidos
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={quickProfile}
                onChange={(e) => setQuickProfile(e.target.value)}
                className="df-input px-2 py-1 text-[11px] font-bold"
                title="Tipo de percurso para os atalhos"
              >
                <option value="fastest">🛣️ Autoestrada</option>
                <option value="no_tolls">💶 Sem Portagens</option>
                <option value="national_roads">🏞️ Nacionais</option>
              </select>
              <button
                type="button"
                onClick={() => setFreeRideModalMode('add_place')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-600 text-white"
              >
                + Adicionar
              </button>
            </div>
          </div>

          {savedPlaces.length === 0 ? (
            <div className="text-xs py-2 text-center" style={{ color: 'var(--muted)' }}>
              Ainda não tens locais guardados. Toca em <b>+ Adicionar</b> para guardar <b>Casa</b>, <b>Trabalho</b> ou outros destinos frequentes.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {savedPlaces.map((place) => {
                const isBusy = startingId === place.id;
                return (
                  <div
                    key={place.id}
                    className="p-2.5 rounded-xl flex items-center justify-between gap-1.5"
                    style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
                  >
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleNavigateToSavedPlace(place)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="text-sm font-extrabold truncate">
                        {isBusy ? '⏳' : place.icon} {place.label}
                      </div>
                      <div className="text-[10px] truncate" style={{ color: 'var(--muted)' }}>
                        {place.name}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSavedPlaces(deleteSavedPlace(place.id))}
                      className="text-[11px] px-1.5 py-1 rounded opacity-60 hover:opacity-100"
                      title="Remover atalho"
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="df-card p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold" style={{ color: 'var(--muted)' }}>
              Alerta excesso:
            </span>
            <select
              value={speedMarginKmh}
              onChange={(e) => setSpeedMarginKmh(Number(e.target.value))}
              className="df-input px-2 py-1 font-bold"
            >
              <option value={0}>Exacto (+0 km/h)</option>
              <option value={3}>+3 km/h</option>
              <option value={5}>+5 km/h</option>
              <option value={10}>+10 km/h</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAiConfig((v) => !v)}
              className="df-input px-2.5 py-1.5 font-bold"
            >
              🤖 {getSavedGeminiKey() ? 'IA Gemini ✓' : 'IA Clima'}
            </button>
            <button
              type="button"
              onClick={() => setVoiceEnabled((v) => !v)}
              className="df-input px-3 py-1.5 font-bold"
            >
              {voiceEnabled ? '🔊 Voz' : '🔇 Mudo'}
            </button>
          </div>
        </div>

        {showAiConfig && (
          <div className="df-card p-3.5 space-y-2 text-xs">
            <div className="font-extrabold">🤖 Copiloto IA · Chave Google Gemini (Opcional)</div>
            <p className="m-0" style={{ color: 'var(--muted)' }}>
              O clima, temperatura, vento e estado da via funcionam automaticamente sem chave. Insere uma chave gratuita do Google AI Studio para síntese de voz avançada e perguntas livres.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={geminiKeyInput}
                onChange={(e) => setGeminiKeyInput(e.target.value)}
                placeholder="AIzaSy..."
                className="df-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  saveGeminiKey(geminiKeyInput);
                  setShowAiConfig(false);
                }}
                className="px-3 py-2 rounded-xl font-extrabold text-white"
                style={{ background: '#059669' }}
              >
                Guardar
              </button>
              {getSavedGeminiKey() && (
                <button
                  type="button"
                  onClick={() => {
                    clearGeminiKey();
                    setGeminiKeyInput('');
                  }}
                  className="px-2.5 py-2 rounded-xl font-bold bg-red-600/80 text-white"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>
        )}

        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
              📂 Rotas GPX Arquivadas ({gpxArchive.length})
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".gpx,application/gpx+xml"
                onChange={handleGpxFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl text-xs font-extrabold text-white shadow"
                style={{ background: '#1E466E' }}
              >
                📥 Carregar Ficheiro .GPX
              </button>
            </div>
          </div>

          {gpxArchive.length === 0 ? (
            <div className="df-card p-6 text-center space-y-2">
              <div className="text-2xl">🗺️</div>
              <h2 className="text-sm font-bold m-0">Sem ficheiros GPX arquivados</h2>
              <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                Carrega um ficheiro <b>.gpx</b> exportado do Google Maps ou MyMaps para o guardar no aparelho e navegar Turn-by-Turn com aviso de radares.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {gpxArchive.map((gpx) => {
                const hasOfflineCache = Boolean(loadStageNavRoute(gpx.id));
                const isStarting = startingId === gpx.id;

                return (
                  <div key={gpx.id} className="df-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[10.5px] font-extrabold uppercase" style={{ color: 'var(--gold)' }}>
                          <span>GPX · {gpx.distanceKm} km</span>
                          {hasOfflineCache && (
                            <span className="text-emerald-400">· ✓ Offline &amp; Radares</span>
                          )}
                        </div>
                        <h3 className="text-base font-bold m-0 mt-0.5 truncate">{gpx.title}</h3>
                        <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--muted)' }}>
                          {gpx.fileName} · {new Date(gpx.createdAt).toLocaleDateString('pt-PT')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Remover "${gpx.title}" do arquivo?`)) {
                            setGpxArchive(deleteGpxFromArchive(gpx.id));
                          }
                        }}
                        className="px-2 py-1 rounded-lg text-xs text-red-400 hover:bg-red-500/10"
                        title="Eliminar GPX"
                      >
                        🗑️
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isStarting}
                        onClick={() => handleStartGpxRoute(gpx)}
                        className="flex-1 py-3 rounded-2xl text-sm font-black text-white shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
                        style={{ background: 'linear-gradient(135deg, #059669, #047857)' }}
                      >
                        {isStarting ? '⏳ A calcular...' : '🧭 Iniciar Rota'}
                      </button>
                      <button
                        type="button"
                        disabled={!isOnline || prefetchProgress[gpx.id] != null}
                        onClick={() => handlePrefetchGpxOffline(gpx)}
                        className="df-input px-3 py-3 rounded-2xl text-xs font-extrabold shrink-0 disabled:opacity-50"
                        title="Pré-descarregar mapa e radares fixos para uso offline"
                      >
                        {prefetchProgress[gpx.id] != null
                          ? prefetchProgress[gpx.id] === 100
                            ? '✅ 100%'
                            : `📥 ${prefetchProgress[gpx.id]}%`
                          : hasOfflineCache
                          ? '🗺️ Atualizar'
                          : '📥 Offline'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {freeRideModalMode && (
        <FreeRideModal
          initialMode={freeRideModalMode}
          onClose={() => setFreeRideModalMode(null)}
          onPlacesUpdated={(updatedPlaces) => setSavedPlaces(updatedPlaces)}
          onStartFreeRide={(stageObj, routeObj) => {
            setFreeRideModalMode(null);
            setActiveNavStage(stageObj);
            setActiveNavRoute(routeObj);
          }}
        />
      )}
    </div>
  );
}
