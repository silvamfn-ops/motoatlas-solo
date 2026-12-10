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
import SplashScreen from './components/SplashScreen';
import {
  getSavedGeminiKey,
  saveGeminiKey,
  clearGeminiKey,
  fetchLocalWeatherTelemetry,
  fetchRoadSurfaceAndWorks,
  buildSmartRoadAdvisory,
} from './utils/aiRoadCopilot';
import { prefetchCorridorTiles } from './utils/mapTilePrefetcher';

const APP_VERSION = '1.2.0';

function MotoAtlasSoloLogo({ size = 34 }) {
  return (
    <img
      src="./icon-192.png"
      alt="MotoAtlas Solo"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="block rounded-xl object-cover border border-amber-300/35 shadow-sm select-none"
    />
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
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
  const [isAppClosed, setIsAppClosed] = useState(false);

  const [startupBriefing, setStartupBriefing] = useState(null);
  const [startupBriefingLoading, setStartupBriefingLoading] = useState(false);
  const startupScanRanRef = useRef(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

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

  async function runStartupWeatherAnalysis() {
    if (!navigator.onLine || !navigator.geolocation || startupBriefingLoading) return;
    setStartupBriefingLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const [weather, roadInfo] = await Promise.all([
            fetchLocalWeatherTelemetry(lat, lon),
            fetchRoadSurfaceAndWorks(lat, lon).catch(() => ({ hasWorks: false, roadWarnings: [] })),
          ]);
          const advisory = await buildSmartRoadAdvisory({
            weather,
            roadInfo,
            currentSpeedKmh: 0,
            apiKey: getSavedGeminiKey(),
          });
          setStartupBriefing({ weather, roadInfo, advisory });
        } catch {
          // Falha silenciosa se rede móvel estiver instável
        } finally {
          setStartupBriefingLoading(false);
        }
      },
      () => {
        setStartupBriefingLoading(false);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  }

  useEffect(() => {
    if (!isOnline || startupScanRanRef.current) return;
    startupScanRanRef.current = true;
    runStartupWeatherAnalysis();
  }, [isOnline]);

  function handleSpeakStartupBriefing() {
    const text = startupBriefing?.advisory?.summaryText;
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'pt-PT';
    utter.rate = 1.02;
    window.speechSynthesis.speak(utter);
  }

  function handleExitApp() {
    if (!confirm('Encerrar o MotoAtlas Solo?')) return;
    try {
      window.close();
    } catch {
      // Ignora restrições do Safari/iOS
    }
    setIsAppClosed(true);
  }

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

  if (showSplash) {
    return <SplashScreen onDismiss={() => setShowSplash(false)} />;
  }

  if (isAppClosed) {
    return (
      <div className="app-dvh-screen flex flex-col items-center justify-center p-6 text-center bg-black text-slate-300 space-y-5">
        <MotoAtlasSoloLogo size={72} />
        <div className="space-y-1">
          <h1 className="text-lg font-extrabold text-white m-0">MotoAtlas Solo Encerrado</h1>
          <p className="text-xs text-slate-400 max-w-sm m-0">
            A navegação e o GPS foram suspensos. Podes deslizar para cima no iPhone para sair ou voltar a abrir abaixo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsAppClosed(false);
            setShowSplash(true);
            setTimeout(() => setShowSplash(false), 1400);
          }}
          className="px-6 py-3.5 rounded-2xl text-sm font-black bg-emerald-400 text-slate-950 shadow-lg active:scale-95 transition"
        >
          Reabrir MotoAtlas Solo
        </button>
      </div>
    );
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
    <div className="app-dvh-screen landscape:h-[100dvh] landscape:overflow-hidden flex flex-col pb-6 landscape:pb-2 safe-bottom">
      {/* Cabeçalho compacto em modo horizontal */}
      <header className="df2-header px-4 py-2.5 landscape:py-1.5 sticky top-0 z-30 shrink-0">
        <div className="max-w-lg sm:max-w-xl landscape:max-w-none mx-auto flex items-center justify-between gap-2 safe-x">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="df2-brandmark shrink-0">
              <MotoAtlasSoloLogo size={32} />
            </div>
            <div className="min-w-0 flex items-center gap-2.5 flex-wrap">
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
              <span className="hidden sm:inline text-[11px] text-slate-300 truncate">
                GPS Individual · GPX · Radares &amp; Copiloto IA
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="df2-version-badge">v{APP_VERSION}</span>
            <button
              type="button"
              onClick={handleExitApp}
              className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-red-600/90 hover:bg-red-600 text-white border border-red-400/40 shadow active:scale-95 transition"
              title="Encerrar aplicação"
            >
              ⏻ Encerrar
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo Principal: 1 coluna em vertical, 2 colunas assimétricas em horizontal */}
      <main className="flex-1 min-h-0 px-4 pt-3 landscape:pt-2.5 max-w-lg sm:max-w-xl landscape:max-w-none mx-auto w-full safe-x grid grid-cols-1 landscape:grid-cols-12 gap-3.5 landscape:gap-2.5">
        
        {/* COLUNA ESQUERDA (7/12): Briefing IA + Navegação Ponto A->B + Locais Predefinidos */}
        <div className="landscape:col-span-7 flex flex-col gap-2.5 min-h-0">
          {isOnline && (startupBriefingLoading || startupBriefing) && (
            <section
              className="p-3 landscape:px-3 landscape:py-2 rounded-2xl space-y-1.5 landscape:space-y-1 transition shrink-0"
              style={{
                background:
                  startupBriefing?.advisory?.riskLevel === 'danger'
                    ? 'linear-gradient(135deg, rgba(127, 29, 29, 0.55), rgba(30, 27, 46, 0.9))'
                    : startupBriefing?.advisory?.riskLevel === 'caution'
                    ? 'linear-gradient(135deg, rgba(120, 53, 15, 0.45), rgba(24, 39, 60, 0.92))'
                    : 'linear-gradient(135deg, rgba(17, 37, 60, 0.92), rgba(24, 48, 76, 0.92))',
                border:
                  startupBriefing?.advisory?.riskLevel === 'danger'
                    ? '1px solid #ef4444'
                    : startupBriefing?.advisory?.riskLevel === 'caution'
                    ? '1px solid #f59e0b'
                    : '1px solid rgba(125, 211, 252, 0.3)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base shrink-0">
                    {startupBriefing?.weather?.weatherIcon || '🤖'}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300 truncate">
                      🤖 Briefing Climático IA
                    </div>
                    {startupBriefing?.weather && (
                      <div className="text-xs font-black text-white truncate">
                        {startupBriefing.weather.tempC != null
                          ? `${startupBriefing.weather.tempC}°C`
                          : '--'}{' '}
                        · {startupBriefing.weather.weatherLabel} · 💨{' '}
                        {startupBriefing.weather.windKmh} km/h
                        {startupBriefing.weather.precipProbNext != null
                          ? ` · 🌧️ ${startupBriefing.weather.precipProbNext}%`
                          : ''}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {startupBriefing?.advisory?.summaryText && (
                    <button
                      type="button"
                      onClick={handleSpeakStartupBriefing}
                      className="px-2.5 py-1 rounded-xl text-[11px] font-extrabold bg-indigo-600 text-white"
                      title="Ouvir no intercomunicador"
                    >
                      🔊 Ouvir
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={startupBriefingLoading}
                    onClick={runStartupWeatherAnalysis}
                    className="px-2 py-1 rounded-xl text-[11px] font-bold bg-white/10 text-slate-200 disabled:opacity-50"
                    title="Atualizar meteorologia"
                  >
                    {startupBriefingLoading ? '⏳' : '🔄'}
                  </button>
                </div>
              </div>

              <div className="text-[11px] leading-snug text-slate-200 line-clamp-2">
                {startupBriefingLoading && !startupBriefing
                  ? 'A consultar meteorologia e estado das vias na tua localização...'
                  : startupBriefing?.advisory?.summaryText}
              </div>
            </section>
          )}

          <button
            type="button"
            onClick={() => setFreeRideModalMode('navigate')}
            className="w-full p-3.5 landscape:p-2.5 rounded-2xl text-left flex items-center justify-between gap-3 shadow-md transition active:scale-[0.99] shrink-0"
            style={{
              background: 'linear-gradient(135deg, #11253c, #1e466e)',
              border: '1.5px solid rgba(214,186,130,0.45)',
            }}
          >
            <div className="min-w-0">
              <div className="text-base font-black text-white leading-tight">
                🧭 Ir de Ponto A → B
              </div>
              <div className="text-xs text-sky-200 mt-0.5 truncate">
                Autoestrada, Sem Portagens ou Estradas Nacionais
              </div>
            </div>
            <span className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-400 text-slate-950 shadow shrink-0">
              Traçar Rota
            </span>
          </button>

          <section className="df-card p-3 flex flex-col flex-1 min-h-0 space-y-2">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                ⭐ Locais Predefinidos
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={quickProfile}
                  onChange={(e) => setQuickProfile(e.target.value)}
                  className="df-input px-2.5 py-1 text-xs font-bold"
                  title="Tipo de percurso para os atalhos"
                >
                  <option value="fastest">🛣️ Autoestrada</option>
                  <option value="no_tolls">💶 Sem Portagens</option>
                  <option value="national_roads">🏞️ Nacionais</option>
                </select>
                <button
                  type="button"
                  onClick={() => setFreeRideModalMode('add_place')}
                  className="px-3 py-1 rounded-xl text-xs font-black bg-emerald-400 text-slate-950 shadow-sm"
                >
                  + Adicionar
                </button>
              </div>
            </div>

            {savedPlaces.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs py-3 text-center" style={{ color: 'var(--muted)' }}>
                <span>
                  Sem locais guardados. Toca em <b>+ Adicionar</b> para guardar <b>Casa</b>, <b>Trabalho</b> ou outros destinos frequentes.
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 landscape:overflow-y-auto pr-0.5">
                {savedPlaces.map((place) => {
                  const isBusy = startingId === place.id;
                  return (
                    <div
                      key={place.id}
                      className="p-2.5 rounded-xl flex items-center justify-between gap-1.5 transition hover:border-sky-400/50"
                      style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleNavigateToSavedPlace(place)}
                        className="min-w-0 flex-1 text-left py-0.5"
                      >
                        <div className="text-sm font-extrabold truncate text-white">
                          {isBusy ? '⏳' : place.icon} {place.label}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                          {place.name}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSavedPlaces(deleteSavedPlace(place.id))}
                        className="text-xs px-2 py-1.5 rounded-lg opacity-65 hover:opacity-100 hover:bg-red-500/20 text-red-300"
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
        </div>

        {/* COLUNA DIREITA (5/12): Controlos Rápidos + Rotas GPX Arquivadas */}
        <div className="landscape:col-span-5 flex flex-col gap-2.5 min-h-0">
          <div className="df-card p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold" style={{ color: 'var(--muted)' }}>
                Excesso:
              </span>
              <select
                value={speedMarginKmh}
                onChange={(e) => setSpeedMarginKmh(Number(e.target.value))}
                className="df-input px-2 py-1 font-bold"
              >
                <option value={0}>+0 km/h</option>
                <option value={3}>+3 km/h</option>
                <option value={5}>+5 km/h</option>
                <option value={10}>+10 km/h</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowAiConfig((v) => !v)}
                className="df-input px-2.5 py-1 font-bold"
              >
                🤖 {getSavedGeminiKey() ? 'IA ✓' : 'IA'}
              </button>
              <button
                type="button"
                onClick={() => setVoiceEnabled((v) => !v)}
                className="df-input px-2.5 py-1 font-bold"
              >
                {voiceEnabled ? '🔊 Voz' : '🔇 Mudo'}
              </button>
            </div>
          </div>

          {showAiConfig && (
            <div className="df-card p-3 space-y-2 text-xs shrink-0">
              <div className="font-extrabold">🤖 Chave Google Gemini (Opcional)</div>
              <div className="flex gap-1.5">
                <input
                  type="password"
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  placeholder="AIzaSy..."
                  className="df-input flex-1 px-2.5 py-1.5 text-xs min-w-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    saveGeminiKey(geminiKeyInput);
                    setShowAiConfig(false);
                  }}
                  className="px-2.5 py-1.5 rounded-xl font-extrabold text-slate-950 bg-emerald-400 shrink-0"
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
                    className="px-2 py-1.5 rounded-xl font-bold bg-red-600/80 text-white shrink-0"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>
          )}

          <section className="df-card p-3 flex flex-col flex-1 min-h-0 space-y-2">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="text-xs font-extrabold uppercase tracking-wider truncate" style={{ color: 'var(--gold)' }}>
                📂 Rotas GPX ({gpxArchive.length})
              </div>
              <div className="shrink-0">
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
                  className="px-2.5 py-1 rounded-xl text-xs font-extrabold text-white shadow"
                  style={{ background: '#1E466E', border: '1px solid rgba(125,211,252,0.3)' }}
                >
                  📥 Carregar .GPX
                </button>
              </div>
            </div>

            {gpxArchive.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-3 text-center space-y-1.5">
                <div className="text-xl">🗺️</div>
                <div className="text-xs font-bold">Sem ficheiros GPX arquivados</div>
                <p className="text-[11px] m-0" style={{ color: 'var(--muted)' }}>
                  Carrega um ficheiro <b>.gpx</b> para navegar Turn-by-Turn com aviso de radares.
                </p>
              </div>
            ) : (
              <div className="space-y-2 landscape:overflow-y-auto pr-0.5">
                {gpxArchive.map((gpx) => {
                  const hasOfflineCache = Boolean(loadStageNavRoute(gpx.id));
                  const isStarting = startingId === gpx.id;

                  return (
                    <div
                      key={gpx.id}
                      className="p-2.5 rounded-xl space-y-2"
                      style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase" style={{ color: 'var(--gold)' }}>
                            <span>{gpx.distanceKm} km</span>
                            {hasOfflineCache && (
                              <span className="text-emerald-400">· ✓ Offline</span>
                            )}
                          </div>
                          <h3 className="text-sm font-bold m-0 truncate text-white">{gpx.title}</h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Remover "${gpx.title}" do arquivo?`)) {
                              setGpxArchive(deleteGpxFromArchive(gpx.id));
                            }
                          }}
                          className="px-1.5 py-1 rounded-lg text-xs text-red-400 hover:bg-red-500/15 shrink-0"
                          title="Eliminar GPX"
                        >
                          🗑️
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isStarting}
                          onClick={() => handleStartGpxRoute(gpx)}
                          className="flex-1 py-2 rounded-xl text-xs font-black text-slate-950 bg-emerald-400 shadow flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          {isStarting ? '⏳ A calcular...' : '🧭 Iniciar'}
                        </button>
                        <button
                          type="button"
                          disabled={!isOnline || prefetchProgress[gpx.id] != null}
                          onClick={() => handlePrefetchGpxOffline(gpx)}
                          className="df-input px-2.5 py-2 rounded-xl text-[11px] font-extrabold shrink-0 disabled:opacity-50"
                          title="Pré-descarregar mapa e radares fixos para uso offline"
                        >
                          {prefetchProgress[gpx.id] != null
                            ? prefetchProgress[gpx.id] === 100
                              ? '✅'
                              : `${prefetchProgress[gpx.id]}%`
                            : hasOfflineCache
                            ? '🗺️'
                            : '📥'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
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
