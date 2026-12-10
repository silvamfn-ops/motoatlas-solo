const GPX_ARCHIVE_KEY = 'ma_solo_gpx_archive_v1';
const SAVED_PLACES_KEY = 'ma_solo_saved_places_v1';
const STAGE_ROUTE_PREFIX = 'ma_solo_nav_route_v1_';
const FREE_RIDE_RECENTS_KEY = 'ma_solo_free_ride_recents_v1';

export function loadGpxArchive() {
  try {
    const raw = localStorage.getItem(GPX_ARCHIVE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveGpxToArchive(gpxItem) {
  if (!gpxItem || !gpxItem.id) return [];
  try {
    const list = loadGpxArchive();
    const updated = [gpxItem, ...list.filter((item) => item.id !== gpxItem.id)];
    localStorage.setItem(GPX_ARCHIVE_KEY, JSON.stringify(updated));
    return updated;
  } catch (e) {
    console.warn('Quota de armazenamento atingida ao guardar GPX:', e);
    throw new Error('Memória local cheia. Apaga algumas rotas GPX antigas para libertar espaço.');
  }
}

export function deleteGpxFromArchive(gpxId) {
  try {
    const list = loadGpxArchive().filter((item) => item.id !== gpxId);
    localStorage.setItem(GPX_ARCHIVE_KEY, JSON.stringify(list));
    localStorage.removeItem(`${STAGE_ROUTE_PREFIX}${gpxId}`);
    return list;
  } catch {
    return [];
  }
}

export function loadSavedPlaces() {
  try {
    const raw = localStorage.getItem(SAVED_PLACES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveSavedPlace(place) {
  if (!place || typeof place.lat !== 'number' || typeof place.lon !== 'number') return [];
  try {
    const list = loadSavedPlaces();
    const item = {
      id: place.id || `place-${Date.now()}`,
      label: place.label || 'Favorito',
      icon: place.icon || '📍',
      name: place.name || place.label,
      subtitle: place.subtitle || '',
      lat: place.lat,
      lon: place.lon,
    };
    const filtered = list.filter((x) => x.id !== item.id);
    const updated = [...filtered, item];
    localStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(updated));
    return updated;
  } catch (e) {
    console.warn('Erro ao guardar local predefinido:', e);
    return loadSavedPlaces();
  }
}

export function deleteSavedPlace(placeId) {
  try {
    const updated = loadSavedPlaces().filter((x) => x.id !== placeId);
    localStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return [];
  }
}

export function saveStageNavRoute(routeId, routeData) {
  if (!routeId || !routeData) return;
  try {
    localStorage.setItem(`${STAGE_ROUTE_PREFIX}${routeId}`, JSON.stringify(routeData));
  } catch (e) {
    console.warn('Quota atingida ao guardar rota turn-by-turn:', e);
  }
}

export function loadStageNavRoute(routeId) {
  if (!routeId) return null;
  try {
    const raw = localStorage.getItem(`${STAGE_ROUTE_PREFIX}${routeId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function loadFreeRideRecents() {
  try {
    const raw = localStorage.getItem(FREE_RIDE_RECENTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveFreeRideRecent(item) {
  if (!item || typeof item.lat !== 'number' || typeof item.lon !== 'number') return;
  try {
    const existing = loadFreeRideRecents();
    const filtered = existing.filter(
      (x) => !(Math.abs(x.lat - item.lat) < 0.0005 && Math.abs(x.lon - item.lon) < 0.0005)
    );
    const updated = [{ ...item, savedAt: new Date().toISOString() }, ...filtered].slice(0, 8);
    localStorage.setItem(FREE_RIDE_RECENTS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.warn('Erro ao guardar destino recente:', e);
  }
}
