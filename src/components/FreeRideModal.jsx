import React, { useState, useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  searchPlacesNominatim,
  buildTurnByTurnRouteFromWaypoints,
  fetchSpeedCamerasAlongRoute,
  formatRemainingKm,
  haversineMeters,
} from '../utils/turnByTurnEngine';
import {
  loadFreeRideRecents,
  saveFreeRideRecent,
  saveSavedPlace,
} from '../utils/offlineStore';

const ROUTE_PROFILES = [
  { id: 'fastest', label: '🛣️ Autoestrada / Rápido', desc: 'Trajeto mais direto e rápido' },
  { id: 'no_tolls', label: '💶 Evitar Portagens', desc: 'Sem portagens nem SCUT' },
  { id: 'national_roads', label: '🏞️ Estradas Nacionais', desc: 'Evita autoestradas e portagens' },
];

export default function FreeRideModal({
  onClose,
  onStartFreeRide,
  onPlacesUpdated,
  initialMode = 'navigate',
}) {
  const [tab, setTab] = useState('search');
  const [routeProfile, setRouteProfile] = useState('fastest');
  const [myGps, setMyGps] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('locating');
  const [gpsErrText, setGpsErrText] = useState('');

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [searchError, setSearchError] = useState('');
  const [recents, setRecents] = useState(() => loadFreeRideRecents());

  const [pickedMapDest, setPickedMapDest] = useState(null);
  const [calculating, setCalculating] = useState(false);

  const [savingPlaceTarget, setSavingPlaceTarget] = useState(null);
  const [customPlaceLabel, setCustomPlaceLabel] = useState('');
  const [customPlaceIcon, setCustomPlaceIcon] = useState('🏠');

  const mapContainerRef = useRef(null);
  const mapInstRef = useRef(null);
  const destMarkerRef = useRef(null);

  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsErrText('GPS não disponível neste dispositivo.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMyGps({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
        setGpsStatus('ready');
      },
      (err) => {
        setGpsStatus('error');
        setGpsErrText(err.message || 'Não foi possível obter a tua posição GPS.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  }, []);

  useEffect(() => {
    if (tab !== 'map' || !mapContainerRef.current) return;

    if (mapInstRef.current) {
      mapInstRef.current.remove();
      mapInstRef.current = null;
    }

    const center = myGps ? [myGps.lat, myGps.lon] : [38.7223, -9.1393];
    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView(center, myGps ? 13 : 7);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    if (myGps) {
      const originPin = L.divIcon({
        className: '',
        html: `<div style="width:22px;height:22px;border-radius:999px;background:#10b981;border:3px solid #fff;box-shadow:0 0 0 5px rgba(16,185,129,0.3);"></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      L.marker([myGps.lat, myGps.lon], { icon: originPin })
        .addTo(map)
        .bindPopup('<b>A tua posição atual</b>');
    }

    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      const destObj = {
        id: `map-${lat.toFixed(5)}-${lng.toFixed(5)}`,
        name: `Ponto no Mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        subtitle: 'Destino selecionado no mapa',
        lat,
        lon: lng,
      };
      setPickedMapDest(destObj);

      if (destMarkerRef.current) {
        destMarkerRef.current.setLatLng([lat, lng]);
      } else {
        const destPin = L.divIcon({
          className: '',
          html: `<div style="width:26px;height:26px;border-radius:999px;background:#dc2626;color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:900;box-shadow:0 3px 8px rgba(0,0,0,0.4);">🏁</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        destMarkerRef.current = L.marker([lat, lng], { icon: destPin }).addTo(map);
      }
    });

    mapInstRef.current = map;
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      if (mapInstRef.current) {
        mapInstRef.current.remove();
        mapInstRef.current = null;
      }
      destMarkerRef.current = null;
    };
  }, [tab, myGps?.lat, myGps?.lon]);

  async function handleSearchSubmit(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError('');
    try {
      const list = await searchPlacesNominatim(query, myGps);
      setResults(list);
      if (list.length === 0) {
        setSearchError('Nenhum local encontrado. Tenta incluir a localidade ou código postal.');
      }
    } catch (err) {
      setSearchError(err.message || 'Erro ao pesquisar morada.');
    } finally {
      setSearching(false);
    }
  }

  async function handleLaunchDestination(dest) {
    if (!myGps) {
      alert('Aguarda que o GPS obtenha a tua localização atual.');
      return;
    }
    setCalculating(true);
    try {
      const profileObj = ROUTE_PROFILES.find((p) => p.id === routeProfile) || ROUTE_PROFILES[0];
      const syntheticStage = {
        id: `free-ride-${Date.now()}`,
        day_number: 'A→B',
        title: dest.name,
        origin_name: 'Posição Atual',
        destination_name: dest.name,
        routeProfile,
        routeProfileLabel: profileObj.label,
        isFreeRide: true,
        freeRideDestination: dest,
      };

      const waypoints = [
        {
          id: 'free-origin',
          name: 'A minha localização',
          latitude: myGps.lat,
          longitude: myGps.lon,
          is_via_point: false,
        },
        {
          id: 'free-dest',
          name: dest.name,
          latitude: dest.lat,
          longitude: dest.lon,
          is_via_point: false,
        },
      ];

      const rawRoute = await buildTurnByTurnRouteFromWaypoints(
        waypoints,
        syntheticStage,
        routeProfile
      );
      const speedCameras = await fetchSpeedCamerasAlongRoute(rawRoute.polyline || []);
      const routeData = { ...rawRoute, speedCameras };

      saveFreeRideRecent(dest);
      setRecents(loadFreeRideRecents());
      onStartFreeRide(syntheticStage, routeData);
    } catch (err) {
      alert('Não foi possível calcular o trajeto: ' + err.message);
    } finally {
      setCalculating(false);
    }
  }

  function openSavePlacePrompt(item) {
    setSavingPlaceTarget(item);
    setCustomPlaceLabel(item.name.split(',')[0].slice(0, 22));
    setCustomPlaceIcon('🏠');
  }

  function handleConfirmSavePlace(e) {
    e.preventDefault();
    if (!savingPlaceTarget || !customPlaceLabel.trim()) return;
    const updated = saveSavedPlace({
      label: customPlaceLabel.trim(),
      icon: customPlaceIcon,
      name: savingPlaceTarget.name,
      subtitle: savingPlaceTarget.subtitle,
      lat: savingPlaceTarget.lat,
      lon: savingPlaceTarget.lon,
    });
    if (typeof onPlacesUpdated === 'function') {
      onPlacesUpdated(updated);
    }
    setSavingPlaceTarget(null);
    if (initialMode === 'add_place') {
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
      <div className="df-card w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        <div
          className="px-4 py-3 flex items-center justify-between gap-2 shrink-0"
          style={{
            background: 'linear-gradient(135deg, #11253c, #1e4466)',
            borderBottom: '1px solid rgba(255,255,255,0.14)',
          }}
        >
          <div>
            <h2 className="text-base font-extrabold text-white m-0">
              {initialMode === 'add_place'
                ? '⭐ Guardar Local Predefinido'
                : '🧭 Navegar Ponto A → B'}
            </h2>
            <div className="text-[11px] text-sky-200">
              {gpsStatus === 'ready' && myGps
                ? `📡 Origem GPS pronta (${myGps.lat.toFixed(4)}, ${myGps.lon.toFixed(4)})`
                : gpsStatus === 'locating'
                ? '⏳ A obter posição GPS atual...'
                : `⚠️ ${gpsErrText}`}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/15 text-white"
          >
            Fechar
          </button>
        </div>

        {initialMode !== 'add_place' && (
          <div className="px-4 pt-3 shrink-0 space-y-1.5">
            <div
              className="text-[10.5px] font-extrabold uppercase tracking-wider"
              style={{ color: 'var(--muted)' }}
            >
              Tipo de Percurso
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {ROUTE_PROFILES.map((prof) => {
                const active = routeProfile === prof.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => setRouteProfile(prof.id)}
                    className="p-2 rounded-xl text-left transition border"
                    style={
                      active
                        ? {
                            background: 'rgba(16, 185, 129, 0.18)',
                            borderColor: '#10b981',
                            color: '#ffffff',
                          }
                        : {
                            background: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--muted)',
                          }
                    }
                  >
                    <div className="text-[11px] font-extrabold leading-tight">{prof.label}</div>
                    <div className="text-[9.5px] opacity-80 mt-0.5 line-clamp-1">{prof.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="px-4 pt-3 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('search')}
            className="flex-1 py-2 rounded-xl text-xs font-extrabold transition"
            style={
              tab === 'search'
                ? { background: '#1E466E', color: '#fff' }
                : { background: 'var(--surface-2)', color: 'var(--muted)' }
            }
          >
            🔍 Pesquisar Morada / Local
          </button>
          <button
            type="button"
            onClick={() => setTab('map')}
            className="flex-1 py-2 rounded-xl text-xs font-extrabold transition"
            style={
              tab === 'map'
                ? { background: '#1E466E', color: '#fff' }
                : { background: 'var(--surface-2)', color: 'var(--muted)' }
            }
          >
            🗺️ Marcar no Mapa
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {savingPlaceTarget && (
            <form
              onSubmit={handleConfirmSavePlace}
              className="p-3 rounded-2xl space-y-2.5"
              style={{ background: '#13253b', border: '1.5px solid #d6ba82' }}
            >
              <div className="text-xs font-extrabold text-amber-300">
                ⭐ Guardar como Atalho Rápido
              </div>
              <div className="flex gap-2">
                <select
                  value={customPlaceIcon}
                  onChange={(e) => setCustomPlaceIcon(e.target.value)}
                  className="df-input px-2.5 py-2 text-sm font-bold"
                >
                  <option value="🏠">🏠 Casa</option>
                  <option value="💼">💼 Trabalho</option>
                  <option value="🏖️">🏖️ Férias</option>
                  <option value="🏍️">🏍️ Ponto Moto</option>
                  <option value="⛽">⛽ Posto</option>
                  <option value="📍">📍 Outro</option>
                </select>
                <input
                  type="text"
                  required
                  value={customPlaceLabel}
                  onChange={(e) => setCustomPlaceLabel(e.target.value)}
                  placeholder="Ex: Casa, Trabalho, Milfontes..."
                  className="df-input flex-1 px-3 py-2 text-xs font-bold"
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSavingPlaceTarget(null)}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-700 text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-600 text-white"
                >
                  Guardar Atalho
                </button>
              </div>
            </form>
          )}

          {tab === 'search' ? (
            <>
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Morada, localidade ou lat, lon..."
                  className="df-input flex-1 px-3.5 py-2.5 text-sm"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={searching || !query.trim()}
                  className="px-4 py-2.5 rounded-xl text-xs font-extrabold text-white shrink-0 disabled:opacity-50"
                  style={{ background: '#059669' }}
                >
                  {searching ? '⏳' : 'Procurar'}
                </button>
              </form>

              {myGps && initialMode === 'add_place' && (
                <button
                  type="button"
                  onClick={() =>
                    openSavePlacePrompt({
                      name: `Posição Atual (${myGps.lat.toFixed(4)}, ${myGps.lon.toFixed(4)})`,
                      subtitle: 'Coordenadas GPS atuais',
                      lat: myGps.lat,
                      lon: myGps.lon,
                    })
                  }
                  className="w-full py-2.5 px-3 rounded-xl text-xs font-extrabold text-amber-200 flex items-center justify-center gap-2"
                  style={{ background: 'rgba(217, 119, 6, 0.2)', border: '1px solid #d97706' }}
                >
                  📡 Guardar a minha localização GPS atual como Atalho
                </button>
              )}

              {searchError && (
                <div className="text-xs font-semibold text-amber-400">{searchError}</div>
              )}

              {results.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="text-[11px] font-extrabold uppercase tracking-wider"
                    style={{ color: 'var(--muted)' }}
                  >
                    Resultados
                  </div>
                  {results.map((item) => {
                    const straightDist = myGps
                      ? haversineMeters(myGps.lat, myGps.lon, item.lat, item.lon)
                      : null;
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl flex items-center justify-between gap-2"
                        style={{
                          background: 'var(--surface-2)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold truncate">{item.name}</div>
                          {item.subtitle && (
                            <div className="text-xs truncate" style={{ color: 'var(--muted)' }}>
                              {item.subtitle}
                            </div>
                          )}
                          {straightDist != null && (
                            <div className="text-[11px] font-bold text-sky-400 mt-0.5">
                              ~{formatRemainingKm(straightDist)}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openSavePlacePrompt(item)}
                            className="px-2.5 py-2 rounded-lg text-xs font-extrabold bg-amber-500/20 text-amber-300 border border-amber-400/30"
                            title="Guardar nos favoritos (Casa, Trabalho, etc.)"
                          >
                            ⭐
                          </button>
                          {initialMode !== 'add_place' && (
                            <button
                              type="button"
                              disabled={calculating || !myGps}
                              onClick={() => handleLaunchDestination(item)}
                              className="px-3 py-2 rounded-lg text-xs font-extrabold bg-emerald-600 text-white disabled:opacity-50"
                            >
                              {calculating ? '⏳' : '🧭 Ir'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {recents.length > 0 && initialMode !== 'add_place' && (
                <div className="space-y-2 pt-1">
                  <div
                    className="text-[11px] font-extrabold uppercase tracking-wider"
                    style={{ color: 'var(--muted)' }}
                  >
                    Destinos Recentes
                  </div>
                  {recents.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-2.5 rounded-xl flex items-center justify-between gap-2"
                      style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate">🕒 {item.name}</div>
                        {item.subtitle && (
                          <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openSavePlacePrompt(item)}
                          className="px-2 py-1.5 rounded-lg text-xs font-bold bg-amber-500/20 text-amber-300"
                          title="Guardar atalho"
                        >
                          ⭐
                        </button>
                        <button
                          type="button"
                          disabled={calculating || !myGps}
                          onClick={() => handleLaunchDestination(item)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold bg-emerald-700 text-white disabled:opacity-50"
                        >
                          🧭 Ir
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                Toca diretamente no mapa no ponto exato:
              </div>
              <div className="w-full h-56 landscape:h-40 rounded-2xl overflow-hidden border border-slate-700">
                <div ref={mapContainerRef} className="w-full h-full" />
              </div>

              {pickedMapDest && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openSavePlacePrompt(pickedMapDest)}
                    className="px-3.5 py-3 rounded-2xl text-xs font-extrabold bg-amber-600 text-white shrink-0"
                  >
                    ⭐ Guardar Atalho
                  </button>
                  {initialMode !== 'add_place' && (
                    <button
                      type="button"
                      disabled={calculating || !myGps}
                      onClick={() => handleLaunchDestination(pickedMapDest)}
                      className="flex-1 py-3 rounded-2xl text-sm font-black text-white shadow-lg disabled:opacity-50"
                      style={{ background: 'linear-gradient(135deg, #059669, #047857)' }}
                    >
                      {calculating ? '⏳ A calcular...' : '🧭 Iniciar Navegação'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
