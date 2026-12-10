import React, { useState, useEffect, useRef } from 'react';
import L from 'leaflet';
import ManeuverGlyph from './ManeuverGlyph';
import {
  getSavedGeminiKey,
  fetchLocalWeatherTelemetry,
  fetchRoadSurfaceAndWorks,
  buildSmartRoadAdvisory,
} from '../utils/aiRoadCopilot';
import {
  haversineMeters,
  formatManeuverDistance,
  formatRemainingKm,
  formatEtaTime,
  fetchLocalRoadSpeedLimit,
  minDistanceToPolylineMeters,
  buildTurnByTurnRouteFromWaypoints,
  fetchSpeedCamerasAlongRoute,
} from '../utils/turnByTurnEngine';

function computeBearingDegrees(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function RadialSpeedArc({ speedKmh = 0, limitKmh = 50, isOver = false, isSunMode = false }) {
  const maxGauge = Math.max(140, limitKmh + 40);
  const ratio = Math.min(1, Math.max(0, speedKmh / maxGauge));
  const nearLimit = !isOver && speedKmh >= limitKmh - 5;
  const strokeColor = isOver ? '#ef4444' : nearLimit ? '#f59e0b' : '#10b981';
  const trackColor = isSunMode ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 163, 184, 0.22)';

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const totalArcLen = circumference * arcFraction;
  const activeArcLen = totalArcLen * ratio;

  return (
    <div className="relative w-28 h-24 landscape:w-24 landscape:h-20 flex items-center justify-center">
      <svg viewBox="0 0 110 100" className="w-full h-full overflow-visible">
        <defs>
          <filter id="hudSpeedGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <g transform="translate(55, 54) rotate(150)">
          <circle
            r={radius}
            cx="0"
            cy="0"
            fill="none"
            stroke={trackColor}
            strokeWidth="8"
            strokeDasharray={`${totalArcLen} ${circumference}`}
            strokeLinecap="round"
          />
          <circle
            r={radius}
            cx="0"
            cy="0"
            fill="none"
            stroke={strokeColor}
            strokeWidth="8"
            strokeDasharray={`${activeArcLen} ${circumference}`}
            strokeLinecap="round"
            filter="url(#hudSpeedGlow)"
            style={{ transition: 'stroke-dasharray 0.35s ease, stroke 0.3s ease' }}
          />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
        <div
          className="text-4xl landscape:text-3xl font-black tracking-tight leading-none"
          style={{
            color: isOver ? '#ef4444' : isSunMode ? '#0f172a' : '#ffffff',
            textShadow: isSunMode ? 'none' : `0 0 18px ${strokeColor}55`,
          }}
        >
          {speedKmh}
        </div>
        <div
          className="text-[10px] font-extrabold uppercase tracking-wider mt-0.5"
          style={{ color: isSunMode ? '#475569' : '#94a3b8' }}
        >
          km/h
        </div>
      </div>
    </div>
  );
}

export default function CockpitNavView({
  stage,
  stageWaypoints = [],
  routeData,
  onUpdateRouteData,
  onExitNavigation,
  voiceEnabled,
  onToggleVoice,
  speedMarginKmh = 3,
}) {
  const [viewMode, setViewMode] = useState('cockpit');
  const [fullscreenZone, setFullscreenZone] = useState('none');
  const [wazeFollowMode, setWazeFollowMode] = useState(true);
  const [cockpitTheme, setCockpitTheme] = useState(() => localStorage.getItem('ma_solo_cockpit_theme') || 'hud');
  const [mapHeadingDeg, setMapHeadingDeg] = useState(0);
  const lastTapTbtRef = useRef(0);
  const lastTapMapRef = useRef(0);
  const [gpsPos, setGpsPos] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [simMode, setSimMode] = useState(false);
  const [simStepIndex, setSimStepIndex] = useState(0);

  const [currentSpeedKmh, setCurrentSpeedKmh] = useState(0);
  const [roadSpeedLimit, setRoadSpeedLimit] = useState(null);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);

  const [isNetworkOnline, setIsNetworkOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const lastSpokenStepIdRef = useRef('');
  const announcedCameraIdsRef = useRef(new Set());
  const [routeCameras, setRouteCameras] = useState(() =>
    Array.isArray(routeData?.speedCameras) ? routeData.speedCameras : []
  );
  const wakeLockRef = useRef(null);
  const mapElRef = useRef(null);
  const mapInstRef = useRef(null);
  const motoMarkerRef = useRef(null);
  const radarLayerRef = useRef(null);
  const lastRerouteAtRef = useRef(0);
  const [rerouting, setRerouting] = useState(false);
  const [offRouteMeters, setOffRouteMeters] = useState(0);
  const [detourBannerDismissedAt, setDetourBannerDismissedAt] = useState(0);

  const [weatherData, setWeatherData] = useState(null);
  const [roadSurfaceData, setRoadSurfaceData] = useState(null);
  const [aiAdvisory, setAiAdvisory] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const lastAiCheckAtRef = useRef(0);
  const lastSpokenAdvisoryRef = useRef('');

  const steps = routeData?.steps || [];
  const stopsProgress = routeData?.stopsProgress || [];
  const totalDist = routeData?.totalDistanceMeters || 0;
  const totalDur = routeData?.totalDurationSeconds || 0;

  useEffect(() => {
    const onOn = () => setIsNetworkOnline(true);
    const onOff = () => setIsNetworkOnline(false);
    window.addEventListener('online', onOn);
    window.addEventListener('offline', onOff);
    return () => {
      window.removeEventListener('online', onOn);
      window.removeEventListener('offline', onOff);
    };
  }, []);

  function handleToggleFullscreenTbt() {
    setFullscreenZone((prev) => (prev === 'tbt' ? 'none' : 'tbt'));
  }

  function handleToggleFullscreenMap() {
    if (viewMode !== 'map') {
      setViewMode('map');
      setFullscreenZone('map');
    } else {
      setFullscreenZone((prev) => (prev === 'map' ? 'none' : 'map'));
    }
  }

  function handleTouchTapTbt() {
    const now = Date.now();
    if (now - lastTapTbtRef.current < 320) {
      lastTapTbtRef.current = 0;
      handleToggleFullscreenTbt();
    } else {
      lastTapTbtRef.current = now;
    }
  }

  function handleTouchTapMap() {
    const now = Date.now();
    if (now - lastTapMapRef.current < 320) {
      lastTapMapRef.current = 0;
      handleToggleFullscreenMap();
    } else {
      lastTapMapRef.current = now;
    }
  }

  useEffect(() => {
    let active = true;
    async function requestWakeLock() {
      try {
        if ('wakeLock' in navigator && active) {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        }
      } catch {}
    }
    requestWakeLock();
    return () => {
      active = false;
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (simMode) return;
    if (!navigator.geolocation) {
      setGpsError('Sensor GPS não disponível neste dispositivo.');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError('');
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const rawSpeedMs = pos.coords.speed;
        const kmh =
          typeof rawSpeedMs === 'number' && !isNaN(rawSpeedMs) && rawSpeedMs >= 0
            ? Math.round(rawSpeedMs * 3.6)
            : 0;

        setGpsPos({
          lat,
          lon,
          heading: pos.coords.heading,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setCurrentSpeedKmh(kmh);
      },
      (err) => {
        setGpsError(err.message || 'Sem sinal GPS');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 10000,
      }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [simMode]);

  useEffect(() => {
    if (!simMode || steps.length === 0) return;
    const idx = Math.min(simStepIndex, steps.length - 1);
    const st = steps[idx];
    const nxt = steps[Math.min(idx + 1, steps.length - 1)];
    if (st) {
      const simBearing =
        nxt && (nxt.lat !== st.lat || nxt.lon !== st.lon)
          ? computeBearingDegrees(st.lat, st.lon, nxt.lat, nxt.lon)
          : 0;
      setGpsPos({ lat: st.lat, lon: st.lon, heading: simBearing, accuracy: 5 });
      setCurrentSpeedKmh(st.fallbackSpeedLimit === 120 ? 118 : 64);
    }
  }, [simMode, simStepIndex, steps]);

  useEffect(() => {
    if (!gpsPos || steps.length === 0) return;

    if (simMode) {
      setCurrentStepIdx(Math.min(simStepIndex, steps.length - 1));
      return;
    }

    let bestIdx = currentStepIdx;
    let bestDist = Infinity;
    const startSearch = Math.max(0, currentStepIdx - 1);
    const endSearch = Math.min(steps.length - 1, currentStepIdx + 8);

    for (let i = startSearch; i <= endSearch; i++) {
      const d = haversineMeters(gpsPos.lat, gpsPos.lon, steps[i].lat, steps[i].lon);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    if (bestDist < 28 && bestIdx + 1 < steps.length) {
      setCurrentStepIdx(bestIdx + 1);
    } else {
      setCurrentStepIdx(bestIdx);
    }
  }, [gpsPos, steps, simMode, simStepIndex]);

  async function handleRecalculatePlannedStageDetour(isManualTrigger = false) {
    if (!gpsPos || typeof gpsPos.lat !== 'number' || rerouting) return;
    if (!isNetworkOnline) {
      if (isManualTrigger) {
        alert('Sem ligação à internet para recalcular o desvio. Continua a seguir o traçado offline.');
      }
      return;
    }

    const orderedWps =
      Array.isArray(stageWaypoints) && stageWaypoints.length >= 2
        ? stageWaypoints
        : stopsProgress;

    if (!orderedWps || orderedWps.length < 2) return;

    let nextTargetIdx = orderedWps.length - 1;
    for (let i = 1; i < orderedWps.length; i++) {
      const wp = orderedWps[i];
      const distToWp = haversineMeters(gpsPos.lat, gpsPos.lon, Number(wp.latitude), Number(wp.longitude));
      const stopProg = stopsProgress.find((sp) => sp.id === wp.id);
      const isAheadByProgress = stopProg ? stopProg.cumulativeDistMeters > coveredMeters + 120 : true;
      if (distToWp > 120 && isAheadByProgress) {
        nextTargetIdx = i;
        break;
      }
    }

    const remainingWps = orderedWps.slice(nextTargetIdx);
    if (remainingWps.length === 0) return;

    const newWaypointChain = [
      {
        id: 'detour-current-gps',
        name: 'Posição Atual (Desvio)',
        latitude: gpsPos.lat,
        longitude: gpsPos.lon,
        is_via_point: false,
      },
      ...remainingWps,
    ];

    setRerouting(true);
    try {
      const newRoute = await buildTurnByTurnRouteFromWaypoints(
        newWaypointChain,
        stage,
        stage?.routeProfile || 'fastest'
      );
      const speedCameras = await fetchSpeedCamerasAlongRoute(newRoute.polyline || []);
      if (typeof onUpdateRouteData === 'function') {
        onUpdateRouteData({ ...newRoute, speedCameras });
        setCurrentStepIdx(0);
        setOffRouteMeters(0);
        setDetourBannerDismissedAt(Date.now());
        if (voiceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const targetName = remainingWps[0]?.name || 'próximo ponto';
          const utter = new SpeechSynthesisUtterance(
            `Desvio recalculado em direção a ${targetName}.`
          );
          utter.lang = 'pt-PT';
          utter.rate = 1.02;
          window.speechSynthesis.speak(utter);
        }
      }
    } catch (err) {
      if (isManualTrigger) {
        alert('Não foi possível calcular o desvio: ' + err.message);
      }
    } finally {
      setRerouting(false);
    }
  }

  useEffect(() => {
    if (!gpsPos || simMode || rerouting) return;
    const poly = routeData?.polyline || [];
    if (poly.length < 2) return;

    const offTrackMeters = Math.round(minDistanceToPolylineMeters(gpsPos.lat, gpsPos.lon, poly));
    setOffRouteMeters(offTrackMeters);

    const now = Date.now();
    if (stage?.isFreeRide && stage?.freeRideDestination) {
      if (offTrackMeters > 65 && now - lastRerouteAtRef.current > 12000) {
        lastRerouteAtRef.current = now;
        setRerouting(true);
        const dest = stage.freeRideDestination;
        buildTurnByTurnRouteFromWaypoints(
          [
            { id: 're-origin', name: 'Posição Atual', latitude: gpsPos.lat, longitude: gpsPos.lon },
            { id: 're-dest', name: dest.name, latitude: dest.lat, longitude: dest.lon },
          ],
          stage,
          stage?.routeProfile || 'fastest'
        )
          .then(async (newRoute) => {
            const speedCameras = await fetchSpeedCamerasAlongRoute(newRoute.polyline || []).catch(() => routeCameras);
            if (typeof onUpdateRouteData === 'function') {
              onUpdateRouteData({ ...newRoute, speedCameras });
              setCurrentStepIdx(0);
              setOffRouteMeters(0);
            }
          })
          .catch(() => {})
          .finally(() => setRerouting(false));
      }
    }
  }, [gpsPos?.lat, gpsPos?.lon, stage?.isFreeRide, simMode, routeData]);

  useEffect(() => {
    if (!gpsPos) return;
    let cancelled = false;
    fetchLocalRoadSpeedLimit(gpsPos.lat, gpsPos.lon).then((osmLimit) => {
      if (!cancelled) {
        setRoadSpeedLimit(osmLimit);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [gpsPos?.lat, gpsPos?.lon]);

  const activeStep = steps[currentStepIdx] || steps[0] || null;
  const nextStep = steps[currentStepIdx + 1] || null;

  const distToManeuverMeters =
    gpsPos && activeStep
      ? Math.max(0, Math.round(haversineMeters(gpsPos.lat, gpsPos.lon, activeStep.lat, activeStep.lon)))
      : activeStep?.distance || 0;

  const coveredMeters = activeStep
    ? Math.max(0, Math.min(totalDist, activeStep.cumulativeDistEnd - distToManeuverMeters))
    : 0;
  const remainingTotalMeters = Math.max(0, totalDist - coveredMeters);
  const progressPercent =
    totalDist > 0 ? Math.min(100, Math.max(0, Math.round((coveredMeters / totalDist) * 100))) : 0;

  const avgSpeedMs = totalDur > 0 ? totalDist / totalDur : 18;
  const liveOrRouteSpeedMs = currentSpeedKmh >= 20 ? currentSpeedKmh / 3.6 : avgSpeedMs;
  const remainingTotalSeconds =
    liveOrRouteSpeedMs > 0 ? Math.round(remainingTotalMeters / liveOrRouteSpeedMs) : 0;
  const etaFinalStr = formatEtaTime(remainingTotalSeconds);

  const nextRealStop =
    stopsProgress.find(
      (st, idx) => idx > 0 && !st.is_via_point && st.cumulativeDistMeters > coveredMeters + 80
    ) ||
    stopsProgress[stopsProgress.length - 1] ||
    null;

  const distToNextStopMeters = nextRealStop
    ? Math.max(0, nextRealStop.cumulativeDistMeters - coveredMeters)
    : remainingTotalMeters;

  const secsToNextStop =
    liveOrRouteSpeedMs > 0 ? Math.round(distToNextStopMeters / liveOrRouteSpeedMs) : 0;
  const etaNextStopStr = formatEtaTime(secsToNextStop);

  useEffect(() => {
    if (Array.isArray(routeData?.speedCameras) && routeData.speedCameras.length > 0) {
      setRouteCameras(routeData.speedCameras);
      return;
    }
    const poly = routeData?.polyline || [];
    if (!isNetworkOnline || poly.length < 2) return;
    let cancelled = false;
    fetchSpeedCamerasAlongRoute(poly)
      .then((cams) => {
        if (!cancelled && Array.isArray(cams)) {
          setRouteCameras(cams);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [routeData, isNetworkOnline]);

  const effectiveSpeedLimit = roadSpeedLimit || activeStep?.fallbackSpeedLimit || 50;
  const isOverSpeedLimit = currentSpeedKmh > effectiveSpeedLimit + speedMarginKmh;

  const nearbyRadar = (() => {
    if (!gpsPos || typeof gpsPos.lat !== 'number' || !Array.isArray(routeCameras) || routeCameras.length === 0) {
      return null;
    }
    let closest = null;
    for (const cam of routeCameras) {
      const d = Math.round(haversineMeters(gpsPos.lat, gpsPos.lon, cam.lat, cam.lon));
      if (d <= 600 && (!closest || d < closest.distanceMeters)) {
        closest = { ...cam, distanceMeters: d };
      }
    }
    return closest;
  })();

  useEffect(() => {
    if (!nearbyRadar || !voiceEnabled) return;
    if (announcedCameraIdsRef.current.has(nearbyRadar.id)) return;
    announcedCameraIdsRef.current.add(nearbyRadar.id);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const distText = formatManeuverDistance(nearbyRadar.distanceMeters);
      const limitText = nearbyRadar.limitKmh ? `, limite ${nearbyRadar.limitKmh}` : '';
      const utter = new SpeechSynthesisUtterance(`Atenção, radar fixo a ${distText}${limitText}.`);
      utter.lang = 'pt-PT';
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    }
  }, [nearbyRadar?.id, nearbyRadar?.distanceMeters, nearbyRadar?.limitKmh, voiceEnabled]);

  async function runCopilotEnvironmentScan(forceSpeak = false, customQuestion = '') {
    if (!gpsPos || typeof gpsPos.lat !== 'number' || aiLoading) return;
    setAiLoading(true);
    try {
      const [wRes, rRes] = await Promise.all([
        fetchLocalWeatherTelemetry(gpsPos.lat, gpsPos.lon).catch(() => weatherData),
        fetchRoadSurfaceAndWorks(gpsPos.lat, gpsPos.lon).catch(() => roadSurfaceData),
      ]);
      if (wRes) setWeatherData(wRes);
      if (rRes) setRoadSurfaceData(rRes);

      const adv = await buildSmartRoadAdvisory({
        weather: wRes || weatherData,
        roadInfo: rRes || roadSurfaceData,
        currentSpeedKmh,
        nextManeuverText: activeStep ? `${activeStep.shortAction} ${activeStep.roadName || ''}` : '',
        customUserQuestion: customQuestion,
        apiKey: getSavedGeminiKey(),
      });
      setAiAdvisory(adv);

      if (
        voiceEnabled &&
        adv?.summaryText &&
        typeof window !== 'undefined' &&
        'speechSynthesis' in window
      ) {
        const isImportantAlert = adv.riskLevel !== 'ok' && lastSpokenAdvisoryRef.current !== adv.summaryText;
        if (forceSpeak || isImportantAlert) {
          lastSpokenAdvisoryRef.current = adv.summaryText;
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(adv.summaryText);
          utter.lang = 'pt-PT';
          utter.rate = 1.02;
          window.speechSynthesis.speak(utter);
        }
      }
    } finally {
      setAiLoading(false);
    }
  }

  useEffect(() => {
    if (!gpsPos || typeof gpsPos.lat !== 'number') return;
    const now = Date.now();
    if (now - lastAiCheckAtRef.current < 480000) return;
    lastAiCheckAtRef.current = now;
    runCopilotEnvironmentScan(false, '');
  }, [gpsPos?.lat, gpsPos?.lon]);

  useEffect(() => {
    if (!voiceEnabled || !activeStep) return;
    if (lastSpokenStepIdRef.current === activeStep.id) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    lastSpokenStepIdRef.current = activeStep.id;
    window.speechSynthesis.cancel();
    const distPhrase =
      distToManeuverMeters > 40 ? `A ${rerouting ? 'recalcular' : formatManeuverDistance(distToManeuverMeters)}, ` : '';
    const roadPhrase = activeStep.roadName ? ` para ${activeStep.roadName}` : '';
    const utter = new SpeechSynthesisUtterance(
      `${distPhrase}${activeStep.shortAction}${roadPhrase}.`
    );
    utter.lang = 'pt-PT';
    utter.rate = 1.02;
    window.speechSynthesis.speak(utter);
  }, [activeStep?.id, voiceEnabled]);

  useEffect(() => {
    if (!gpsPos) return;
    let targetHeading = null;
    if (typeof gpsPos.heading === 'number' && !isNaN(gpsPos.heading) && (currentSpeedKmh >= 6 || simMode)) {
      targetHeading = gpsPos.heading;
    } else if (activeStep && (activeStep.lat !== gpsPos.lat || activeStep.lon !== gpsPos.lon)) {
      targetHeading = computeBearingDegrees(gpsPos.lat, gpsPos.lon, activeStep.lat, activeStep.lon);
    }
    if (targetHeading != null && !isNaN(targetHeading)) {
      setMapHeadingDeg(Math.round(targetHeading));
    }
  }, [gpsPos?.lat, gpsPos?.lon, gpsPos?.heading, currentSpeedKmh, simMode, activeStep?.id]);

  useEffect(() => {
    if (viewMode !== 'map' || !mapElRef.current) return;

    if (mapInstRef.current) {
      mapInstRef.current.remove();
      mapInstRef.current = null;
    }

    const poly = routeData?.polyline || [];
    const initialCenter = gpsPos
      ? [gpsPos.lat, gpsPos.lon]
      : poly[0] || [38.7223, -9.1393];

    const map = L.map(mapElRef.current, {
      zoomControl: false,
      attributionControl: false,
      doubleClickZoom: false,
    }).setView(initialCenter, 16);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    if (poly.length >= 2) {
      L.polyline(poly, { color: '#0284c7', weight: 14, opacity: 0.28 }).addTo(map);
      L.polyline(poly, { color: '#0ea5e9', weight: 8, opacity: 0.75 }).addTo(map);
      L.polyline(poly, { color: '#67e8f9', weight: 3.5, opacity: 0.98 }).addTo(map);
    }

    stopsProgress.forEach((st, idx) => {
      if (st.is_via_point) return;
      const pin = L.divIcon({
        className: '',
        html: `<div style="width:26px;height:26px;border-radius:999px;background:#1E466E;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;box-shadow:0 2px 6px rgba(0,0,0,0.45);">${idx + 1}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker([st.latitude, st.longitude], { icon: pin })
        .addTo(map)
        .bindPopup(`<b>${st.name}</b>`);
    });

    const radarLayer = L.layerGroup().addTo(map);
    radarLayerRef.current = radarLayer;
    routeCameras.forEach((cam) => {
      const camIcon = L.divIcon({
        className: '',
        html: `<div style="width:24px;height:24px;border-radius:999px;background:#f59e0b;color:#0f172a;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;box-shadow:0 2px 6px rgba(0,0,0,0.45);">📷</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      L.marker([cam.lat, cam.lon], { icon: camIcon })
        .addTo(radarLayer)
        .bindPopup(`<b>📡 Radar Fixo</b>${cam.limitKmh ? `<br/>Limite: <b>${cam.limitKmh} km/h</b>` : ''}`);
    });

    const motoIcon = L.divIcon({
      className: '',
      html: `<div style="width:42px;height:42px;display:flex;align-items:center;justify-content:center;">
        <svg viewBox="0 0 48 48" width="42" height="42">
          <circle cx="24" cy="24" r="20" fill="rgba(16,185,129,0.22)" />
          <path d="M24 6 L39 39 L24 32 L9 39 Z" fill="#10b981" stroke="#ffffff" stroke-width="3" stroke-linejoin="round" />
        </svg>
      </div>`,
      iconSize: [42, 42],
      iconAnchor: [21, 21],
    });
    motoMarkerRef.current = L.marker(initialCenter, { icon: motoIcon, zIndexOffset: 600 }).addTo(map);

    mapInstRef.current = map;

    const handleResize = () => {
      setTimeout(() => {
        mapInstRef.current?.invalidateSize();
      }, 150);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      if (mapInstRef.current) {
        mapInstRef.current.remove();
        mapInstRef.current = null;
      }
      radarLayerRef.current = null;
    };
  }, [viewMode, routeData, routeCameras]);

  useEffect(() => {
    if (viewMode === 'map' && mapInstRef.current) {
      const t = setTimeout(() => {
        mapInstRef.current?.invalidateSize();
      }, 160);
      return () => clearTimeout(t);
    }
  }, [fullscreenZone, viewMode]);

  useEffect(() => {
    if (viewMode !== 'map' || !mapInstRef.current || !motoMarkerRef.current || !gpsPos) return;
    const map = mapInstRef.current;
    motoMarkerRef.current.setLatLng([gpsPos.lat, gpsPos.lon]);

    if (!wazeFollowMode) {
      map.panTo([gpsPos.lat, gpsPos.lon], { animate: true, duration: 0.45 });
      return;
    }

    let targetZoom = 16;
    if (currentSpeedKmh >= 105) targetZoom = 14;
    else if (currentSpeedKmh >= 75) targetZoom = 15;
    else if (currentSpeedKmh >= 40) targetZoom = 16;
    else targetZoom = 17;

    const lookAheadMeters = currentSpeedKmh >= 85 ? 360 : currentSpeedKmh >= 45 ? 210 : 110;
    const rad = (mapHeadingDeg * Math.PI) / 180;
    const dLat = (lookAheadMeters * Math.cos(rad)) / 111320;
    const dLon =
      (lookAheadMeters * Math.sin(rad)) /
      (111320 * Math.max(0.2, Math.cos((gpsPos.lat * Math.PI) / 180)));

    const aheadCenter = [gpsPos.lat + dLat, gpsPos.lon + dLon];
    if (Math.abs(map.getZoom() - targetZoom) >= 1) {
      map.setView(aheadCenter, targetZoom, { animate: true, duration: 0.65 });
    } else {
      map.panTo(aheadCenter, { animate: true, duration: 0.55 });
    }
  }, [gpsPos?.lat, gpsPos?.lon, currentSpeedKmh, mapHeadingDeg, wazeFollowMode, viewMode]);

  useEffect(() => {
    localStorage.setItem('ma_solo_cockpit_theme', cockpitTheme);
  }, [cockpitTheme]);

  const isSunMode = cockpitTheme === 'sun';
  const isFullscreenTbt = fullscreenZone === 'tbt';
  const isFullscreenMap = fullscreenZone === 'map' && viewMode === 'map';
  const isMapSplitLandscape = fullscreenZone === 'none' && viewMode === 'map';

  return (
    <div
      className={`fixed inset-0 z-50 cockpit-dvh-overlay flex flex-col ${
        isSunMode && !isFullscreenTbt ? 'cockpit-sun-mode' : ''
      } ${
        fullscreenZone === 'none'
          ? isMapSplitLandscape
            ? 'landscape-map-split-grid landscape:gap-2.5 landscape:p-2.5'
            : 'landscape:grid landscape:grid-cols-12 landscape:gap-2.5 landscape:p-2.5'
          : 'p-2'
      } select-none overflow-hidden`}
      style={{
        background: isFullscreenTbt
          ? '#000000'
          : isSunMode
          ? '#e2e8f0'
          : isMapSplitLandscape
          ? '#05070a'
          : 'radial-gradient(circle at 20% 10%, #10243e 0%, #070e18 65%, #040810 100%)',
        color: isSunMode && !isFullscreenTbt ? '#0f172a' : '#f8fafc',
      }}
    >
      {!isFullscreenMap && (
        <div
          onDoubleClick={handleToggleFullscreenTbt}
          onTouchEnd={handleTouchTapTbt}
          title="Duplo toque para Modo Foco Ecrã Inteiro"
          className={`cockpit-touch-zone ${
            isFullscreenTbt
              ? 'flex-1 w-full h-full'
              : isMapSplitLandscape
              ? 'shrink-0 landscape:shrink h-full'
              : 'landscape:col-span-7 shrink-0 landscape:shrink'
          } flex flex-col justify-between min-h-0 cursor-pointer`}
        >
          {isFullscreenTbt ? (
            <div
              className="flex-1 w-full h-full flex flex-col justify-between p-4 sm:p-6"
              style={{ background: '#000000' }}
            >
              <div className="flex-1 flex items-center gap-5 sm:gap-8 min-h-0">
                {activeStep ? (
                  <>
                    <div
                      className="w-24 h-24 xs:w-28 xs:h-28 sm:w-44 sm:h-44 rounded-3xl flex items-center justify-center shrink-0"
                      style={{ background: '#090d14', border: '2px solid #1e293b' }}
                    >
                      <ManeuverGlyph
                        iconKind={activeStep.iconKind}
                        exitNumber={activeStep.exitNumber}
                        size={128}
                        color="#ffffff"
                      />
                    </div>

                    <div className="min-w-0 flex-1 flex flex-col justify-center">
                      <div className="text-4xl xs:text-6xl sm:text-8xl font-black tracking-tight text-emerald-400 leading-none">
                        {rerouting ? '🔄 ...' : formatManeuverDistance(distToManeuverMeters)}
                      </div>
                      <div className="text-xl xs:text-3xl sm:text-5xl font-black text-white leading-tight mt-2 line-clamp-2">
                        {activeStep.shortAction}
                      </div>
                      {activeStep.roadName && (
                        <div className="text-xl sm:text-2xl font-bold text-sky-300 truncate mt-1.5">
                          {activeStep.roadName}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-2xl font-bold text-slate-300">A calcular manobras...</div>
                )}
              </div>

              {nextStep && (
                <div
                  className="px-5 py-3.5 rounded-2xl flex items-center justify-between gap-4 my-3 shrink-0"
                  style={{ background: '#0a0f17', border: '1.5px solid #1e293b' }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-base sm:text-lg font-black uppercase tracking-wider text-slate-400 shrink-0">
                      A seguir:
                    </span>
                    <ManeuverGlyph
                      iconKind={nextStep.iconKind}
                      exitNumber={nextStep.exitNumber}
                      size={38}
                      color="#f8fafc"
                    />
                    <span className="text-xl sm:text-2xl font-extrabold text-white truncate">
                      {nextStep.shortAction}
                      {nextStep.roadName ? ` (${nextStep.roadName})` : ''}
                    </span>
                  </div>
                  <span className="text-xl sm:text-2xl font-mono font-black text-amber-300 shrink-0">
                    +{formatManeuverDistance(activeStep?.distance || 0)}
                  </span>
                </div>
              )}

              <div className="shrink-0 pt-1">
                <div className="flex items-center justify-between text-lg sm:text-xl mb-1.5">
                  <span className="font-black text-emerald-400">{progressPercent}% concluído</span>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Duplo toque para modo normal
                  </span>
                </div>
                <div className="w-full h-4 rounded-full overflow-hidden bg-neutral-900 border border-neutral-800">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${progressPercent}%`,
                      background: 'linear-gradient(90deg, #10b981, #38bdf8)',
                    }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              <div
                className={`flex-1 flex flex-col justify-between min-h-0 px-4 pt-3 pb-3 ${
                  isMapSplitLandscape ? 'landscape:p-3' : 'landscape:p-4'
                } landscape:rounded-2xl ${
                  isMapSplitLandscape ? 'border border-neutral-800' : 'hud-glass-tbt'
                }`}
                style={
                  isMapSplitLandscape
                    ? { background: '#0b0e14', boxShadow: '0 10px 28px rgba(0,0,0,0.85)' }
                    : undefined
                }
              >
                <div className="flex landscape:hidden flex-wrap items-center justify-between gap-1.5 mb-2 shrink-0">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 truncate max-w-[42%]">
                    {stage?.day_number} · {stage?.title}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isNetworkOnline && (
                      <span className="px-2 py-1 rounded-lg text-[10px] font-black bg-amber-500/25 text-amber-300 border border-amber-400/40">
                        🚇 Offline
                      </span>
                    )}
                    {!stage?.isFreeRide && (
                      <button
                        type="button"
                        disabled={rerouting}
                        onClick={() => handleRecalculatePlannedStageDetour(true)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-extrabold text-white border border-amber-400/40 disabled:opacity-50"
                        style={{ background: offRouteMeters > 350 ? '#d97706' : 'rgba(255,255,255,0.1)' }}
                      >
                        {rerouting ? '⏳' : '🚧 Desvio'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCockpitTheme((t) => (t === 'hud' ? 'sun' : 'hud'))}
                      className="px-2 py-1.5 rounded-lg text-xs font-bold bg-white/10 text-white border border-white/15"
                    >
                      {isSunMode ? '🌙' : '☀️'}
                    </button>
                    <button
                      type="button"
                      onClick={onToggleVoice}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white/10 text-white border border-white/15"
                    >
                      {voiceEnabled ? '🔊' : '🔇'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode(viewMode === 'cockpit' ? 'map' : 'cockpit')}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-white/10 text-white border border-white/15"
                    >
                      {viewMode === 'cockpit' ? '🗺️ Mapa' : '🧭 Cockpit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                          window.speechSynthesis.cancel();
                        }
                        onExitNavigation();
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-red-600/85 text-white"
                    >
                      Sair
                    </button>
                  </div>
                </div>

                {activeStep ? (
                  <div className="flex-1 flex items-center gap-3.5 landscape:gap-4 min-h-0 my-auto">
                    <div
                      className={`${
                        isMapSplitLandscape
                          ? 'w-20 h-20 landscape:w-20 landscape:h-20'
                          : 'w-20 h-20 landscape:w-28 landscape:h-28'
                      } rounded-2xl flex items-center justify-center shrink-0`}
                      style={{
                        background: isMapSplitLandscape ? '#141923' : 'rgba(9,18,29,0.55)',
                        border: '1.5px solid rgba(255,255,255,0.18)',
                      }}
                    >
                      <ManeuverGlyph
                        iconKind={activeStep.iconKind}
                        exitNumber={activeStep.exitNumber}
                        size={isMapSplitLandscape ? 60 : 88}
                        color="#ffffff"
                      />
                    </div>

                    <div className="min-w-0 flex-1 flex flex-col justify-center">
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`${
                            isMapSplitLandscape
                              ? 'text-3xl landscape:text-4xl'
                              : 'text-4xl landscape:text-6xl'
                          } font-black tracking-tight text-emerald-400 leading-none`}
                        >
                          {rerouting ? '🔄 A recalcular...' : formatManeuverDistance(distToManeuverMeters)}
                        </div>
                        <span className="hidden landscape:inline-block text-[10px] font-extrabold uppercase tracking-wider text-amber-300 truncate max-w-[130px]">
                          {stage?.routeProfileLabel || stage?.day_number}
                        </span>
                      </div>
                      <div
                        className={`${
                          isMapSplitLandscape
                            ? 'text-base landscape:text-lg'
                            : 'text-xl landscape:text-2xl'
                        } font-extrabold text-white leading-tight mt-1.5 line-clamp-2`}
                      >
                        {activeStep.shortAction}
                      </div>
                      {activeStep.roadName && (
                        <div
                          className={`${
                            isMapSplitLandscape
                              ? 'text-xs landscape:text-xs'
                              : 'text-sm landscape:text-base'
                          } font-semibold text-sky-200 truncate mt-1`}
                        >
                          {activeStep.roadName}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex items-center text-sm font-bold text-slate-300 py-4">
                    A calcular manobras...
                  </div>
                )}

                {!stage?.isFreeRide &&
                  offRouteMeters > 350 &&
                  Date.now() - detourBannerDismissedAt > 30000 && (
                    <div
                      className="mt-2 px-3 py-2 rounded-xl flex items-center justify-between gap-2 shrink-0"
                      style={{ background: 'rgba(180, 83, 9, 0.85)', border: '1.5px solid #fbbf24' }}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-black uppercase text-amber-200">
                          ⚠️ Fora da rota ({formatRemainingKm(offRouteMeters)})
                        </div>
                        <div className="text-[11px] text-white truncate">
                          Via cortada ou engano? Recalcular?
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={rerouting}
                          onClick={() => handleRecalculatePlannedStageDetour(true)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-black bg-emerald-600 text-white shadow"
                        >
                          {rerouting ? '⏳...' : '🔄 Recalcular'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetourBannerDismissedAt(Date.now())}
                          className="px-2 py-1.5 rounded-lg text-xs font-bold bg-black/40 text-amber-100"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )}

                {nextStep && (
                  <div
                    className={`mt-2 px-3 ${
                      isMapSplitLandscape ? 'py-1.5' : 'py-2 landscape:py-2.5'
                    } rounded-xl flex items-center justify-between gap-2 shrink-0`}
                    style={{
                      background: isMapSplitLandscape ? '#141923' : 'rgba(9,18,29,0.68)',
                      border: '1px solid rgba(255,255,255,0.14)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] landscape:text-xs font-extrabold uppercase text-slate-400 shrink-0">
                        A seguir:
                      </span>
                      <ManeuverGlyph
                        iconKind={nextStep.iconKind}
                        exitNumber={nextStep.exitNumber}
                        size={isMapSplitLandscape ? 22 : 26}
                        color="#cbd5e1"
                      />
                      <span className="text-xs landscape:text-sm font-bold text-slate-100 truncate">
                        {nextStep.shortAction}
                        {nextStep.roadName ? ` (${nextStep.roadName})` : ''}
                      </span>
                    </div>
                    <span className="text-xs landscape:text-sm font-mono font-bold text-amber-300 shrink-0">
                      +{formatManeuverDistance(activeStep?.distance || 0)}
                    </span>
                  </div>
                )}
              </div>

              <div
                className={`hidden landscape:flex flex-col justify-between p-3 rounded-2xl mt-2 shrink-0 ${
                  isMapSplitLandscape ? 'border border-neutral-800' : 'hud-glass-panel'
                }`}
                style={
                  isMapSplitLandscape
                    ? { background: '#0b0e14', boxShadow: '0 8px 22px rgba(0,0,0,0.8)' }
                    : undefined
                }
              >
                {nextRealStop && (
                  <div
                    className="px-3 py-2 rounded-xl flex items-center justify-between gap-2 mb-2"
                    style={{
                      background: isMapSplitLandscape ? '#141923' : '#1a283a',
                      border: isMapSplitLandscape ? '1px solid #263042' : '1px solid #2b3f57',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                        📍 Destino / Próximo Ponto
                      </div>
                      <div className="text-sm font-bold text-white truncate">{nextRealStop.name}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-sky-300">
                        {formatRemainingKm(distToNextStopMeters)}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-400">
                        ETA {etaNextStopStr}
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-emerald-400">
                      {progressPercent}% concluído{' '}
                      <span className="text-slate-400 font-semibold">
                        ({formatRemainingKm(remainingTotalMeters)} restantes)
                      </span>
                    </span>
                    <span className="font-extrabold text-white">🏁 Chegada {etaFinalStr}</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full overflow-hidden bg-slate-800 border border-slate-700">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${progressPercent}%`,
                        background: 'linear-gradient(90deg, #10b981, #5b9bd5)',
                      }}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {!isFullscreenTbt && (
        <div
          className={`${
            isFullscreenMap
              ? 'flex-1 w-full h-full p-0'
              : isMapSplitLandscape
              ? 'flex-1 px-4 py-2 landscape:p-0 h-full'
              : 'flex-1 landscape:col-span-5 px-4 py-2 landscape:p-0'
          } flex flex-col justify-between min-h-0`}
        >
          <div className="hidden landscape:flex flex-wrap items-center justify-between gap-1.5 mb-2 shrink-0">
            {!stage?.isFreeRide && (
              <button
                type="button"
                disabled={rerouting}
                onClick={() => handleRecalculatePlannedStageDetour(true)}
                className="px-2.5 py-2 rounded-xl text-xs font-extrabold text-white border border-amber-400/40 disabled:opacity-50"
                style={{ background: offRouteMeters > 350 ? '#d97706' : '#1e293b' }}
              >
                {rerouting ? '⏳' : '🚧 Desvio'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setCockpitTheme((t) => (t === 'hud' ? 'sun' : 'hud'))}
              className="px-2.5 py-2 rounded-xl text-xs font-extrabold hud-glass-panel"
            >
              {isSunMode ? '🌙 HUD' : '☀️ Sol'}
            </button>

            <button
              type="button"
              onClick={onToggleVoice}
              className="px-2.5 py-2 rounded-xl text-xs font-bold bg-slate-800 text-white border border-slate-700"
            >
              {voiceEnabled ? '🔊' : '🔇'}
            </button>

            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'cockpit' ? 'map' : 'cockpit')}
              className="flex-1 py-2 px-2.5 rounded-xl text-xs font-extrabold text-white flex items-center justify-center gap-1.5 border border-slate-700"
              style={{ background: viewMode === 'map' ? '#1E466E' : '#131e2c' }}
            >
              <span>{viewMode === 'cockpit' ? '🗺️ Mapa Rota' : '🧭 Velocímetro'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
                onExitNavigation();
              }}
              className="px-3 py-2 rounded-xl text-xs font-extrabold bg-red-600/90 text-white"
            >
              Sair
            </button>
          </div>

          {viewMode === 'map' ? (
            <div
              onDoubleClick={handleToggleFullscreenMap}
              onTouchEnd={handleTouchTapMap}
              title="Duplo toque para alternar Mapa em Ecrã Inteiro"
              className={`cockpit-touch-zone relative flex-1 w-full rounded-2xl overflow-hidden min-h-0 waze-map-viewport hud-horizon-glow ${
                isSunMode ? 'border border-slate-300' : 'hud-night-tiles border border-sky-400/35'
              }`}
            >
              <div
                className="waze-map-rotator"
                style={{
                  transform: wazeFollowMode
                    ? `rotateX(22deg) rotateZ(${-mapHeadingDeg}deg)`
                    : 'rotateX(0deg) rotateZ(0deg)',
                }}
              >
                <div ref={mapElRef} className="w-full h-full" />
              </div>

              {isFullscreenMap && activeStep && (
                <div
                  className="absolute top-2 left-2 z-[420] px-3 py-2 rounded-2xl flex items-center gap-2.5 shadow-xl max-w-[68%]"
                  style={{
                    background: 'linear-gradient(135deg, rgba(17,37,60,0.95), rgba(30,68,102,0.95))',
                    border: '1.5px solid rgba(255,255,255,0.2)',
                  }}
                >
                  <ManeuverGlyph
                    iconKind={activeStep.iconKind}
                    exitNumber={activeStep.exitNumber}
                    size={34}
                    color="#ffffff"
                  />
                  <div className="min-w-0">
                    <div className="text-base font-black text-emerald-400 leading-none">
                      {formatManeuverDistance(distToManeuverMeters)}
                    </div>
                    <div className="text-xs font-extrabold text-white truncate mt-0.5">
                      {activeStep.shortAction}
                      {activeStep.roadName ? ` · ${activeStep.roadName}` : ''}
                    </div>
                  </div>
                </div>
              )}

              <div
                className={`absolute ${
                  isFullscreenMap ? 'top-16 left-2 right-2' : 'top-2 left-2 right-2'
                } z-[400] px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-1.5 shadow-lg`}
                style={{ background: 'rgba(13,21,32,0.92)', border: '1px solid rgba(255,255,255,0.16)' }}
              >
                <div className="min-w-0">
                  <div className="text-[10.5px] font-extrabold text-amber-300 truncate">
                    🧭 {stage?.title || 'Rota Ativa'}
                  </div>
                  <div className="text-[10px] text-slate-300">
                    📷 {routeCameras.length} radar(es) na rota
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setWazeFollowMode((v) => !v);
                    }}
                    className="px-2 py-1 rounded-lg text-[10.5px] font-extrabold text-white"
                    style={{ background: wazeFollowMode ? '#0284c7' : '#334155' }}
                  >
                    {wazeFollowMode ? '🧭 3D' : '🗺️ N'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFullscreenMap();
                    }}
                    className="px-2 py-1 rounded-lg text-[10.5px] font-extrabold bg-slate-700 text-white"
                  >
                    {isFullscreenMap ? '⤡' : '⤢'}
                  </button>
                </div>
              </div>

              <div
                className={`absolute bottom-2.5 left-2.5 z-[400] px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 shadow-lg ${
                  isOverSpeedLimit ? 'speed-limit-exceeded' : ''
                }`}
                style={{ background: 'rgba(13,21,32,0.92)', border: '1.5px solid #334155' }}
              >
                <div>
                  <div className="text-xl font-black leading-none">{currentSpeedKmh}</div>
                  <div className="text-[9px] font-bold text-slate-400">km/h</div>
                </div>
                <div
                  className="w-10 h-10 rounded-full bg-white text-slate-950 flex items-center justify-center font-black text-sm shrink-0"
                  style={{ border: '3.5px solid #dc2626' }}
                >
                  {effectiveSpeedLimit}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-2 my-auto landscape:my-0 min-h-0">
              {gpsError && !simMode && (
                <div className="px-3 py-1 rounded-xl text-[11px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30 text-center">
                  📡 {gpsError}
                </div>
              )}

              <div
                className={`flex-1 w-full rounded-3xl landscape:rounded-2xl p-3 landscape:p-2.5 flex items-center justify-around gap-2 transition hud-glass-panel ${
                  isOverSpeedLimit ? 'speed-limit-exceeded' : ''
                }`}
              >
                <RadialSpeedArc
                  speedKmh={currentSpeedKmh}
                  limitKmh={effectiveSpeedLimit}
                  isOver={isOverSpeedLimit}
                  isSunMode={isSunMode}
                />

                <div className="flex flex-col items-center">
                  <div
                    className="w-22 h-22 landscape:w-20 landscape:h-20 rounded-full bg-white text-slate-950 flex items-center justify-center"
                    style={{
                      border: '6.5px solid #dc2626',
                      boxShadow: isOverSpeedLimit
                        ? '0 0 22px rgba(239, 68, 68, 0.75)'
                        : '0 6px 16px rgba(0, 0, 0, 0.45)',
                    }}
                  >
                    <span className="text-3xl landscape:text-2xl font-black tracking-tighter">
                      {effectiveSpeedLimit}
                    </span>
                  </div>
                  <span
                    className="text-[10px] font-extrabold uppercase mt-1.5 text-center"
                    style={{
                      color: isOverSpeedLimit ? '#ef4444' : isSunMode ? '#475569' : '#94a3b8',
                    }}
                  >
                    {isOverSpeedLimit ? '⚠️ ACIMA LIMITE' : 'Limite Via'}
                  </span>
                  {nearbyRadar && (
                    <div
                      className="radar-proximity-blink mt-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide flex items-center gap-1"
                      style={{
                        background: 'rgba(245, 158, 11, 0.22)',
                        color: '#fbbf24',
                        border: '1.5px solid #f59e0b',
                      }}
                    >
                      <span>📡 Radar</span>
                      <span>{formatManeuverDistance(nearbyRadar.distanceMeters)}</span>
                      {nearbyRadar.limitKmh ? <span>· {nearbyRadar.limitKmh}</span> : null}
                    </div>
                  )}
                </div>
              </div>

              <div
                className="w-full px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-xs shrink-0"
                style={{
                  background:
                    aiAdvisory?.riskLevel === 'danger'
                      ? 'rgba(127, 29, 29, 0.45)'
                      : aiAdvisory?.riskLevel === 'caution'
                      ? 'rgba(120, 53, 15, 0.35)'
                      : '#131e2c',
                  border:
                    aiAdvisory?.riskLevel === 'danger'
                      ? '1px solid #ef4444'
                      : aiAdvisory?.riskLevel === 'caution'
                      ? '1px solid #f59e0b'
                      : '1px solid #223244',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowAiDrawer(true)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5 font-extrabold text-white">
                    <span>{weatherData?.weatherIcon || '🤖'}</span>
                    <span>
                      {weatherData?.tempC != null ? `${weatherData.tempC}°C` : 'Clima IA'}
                    </span>
                    {weatherData?.windKmh != null && (
                      <span className="text-sky-300 font-bold">
                        · 💨 {weatherData.windKmh} km/h
                      </span>
                    )}
                    {roadSurfaceData?.roadWarnings?.length > 0 && (
                      <span className="text-amber-300 font-bold">· ⚠️ Via</span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-slate-300 truncate mt-0.5">
                    {aiLoading
                      ? 'A analisar clima e estado da via...'
                      : aiAdvisory?.summaryText || 'Toca para ver análise IA da zona'}
                  </div>
                </button>

                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => runCopilotEnvironmentScan(true, '')}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-indigo-600/85 text-white shrink-0 disabled:opacity-50"
                >
                  {aiLoading ? '⏳' : '🤖 Ouvir'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold text-sky-300"
                  style={{ background: '#131e2c', border: '1px solid #223244' }}
                >
                  🗺️ Ver Mapa ({routeCameras.length} radares)
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSimMode(!simMode);
                      setSimStepIndex(0);
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold"
                    style={{
                      background: simMode ? 'rgba(214,186,130,0.22)' : 'rgba(255,255,255,0.06)',
                      color: simMode ? '#f3dfae' : '#94a3b8',
                      border: '1px solid rgba(255,255,255,0.1)',
                    }}
                  >
                    {simMode ? '🧪 Sair Sim' : '🧪 Simular'}
                  </button>
                  {simMode && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSimStepIndex((i) => Math.max(0, i - 1))}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800 text-white"
                      >
                        ◀
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimStepIndex((i) => Math.min(steps.length - 1, i + 1))}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold bg-emerald-700 text-white"
                      >
                        ▶
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="landscape:hidden px-4 pt-3 pb-3.5 shrink-0 hud-glass-panel rounded-t-3xl">
        <div className="max-w-lg mx-auto space-y-2.5">
          {nextRealStop && (
            <div
              className="px-3 py-2 rounded-xl flex items-center justify-between gap-2"
              style={{ background: '#1a283a', border: '1px solid #2b3f57' }}
            >
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  📍 Destino / Próximo Ponto
                </div>
                <div className="text-sm font-bold text-white truncate">{nextRealStop.name}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-black text-sky-300">
                  {formatRemainingKm(distToNextStopMeters)}
                </div>
                <div className="text-[11px] font-semibold text-slate-400">
                  ETA {etaNextStopStr}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold text-emerald-400">
                {progressPercent}% concluído{' '}
                <span className="text-slate-400 font-semibold">
                  ({formatRemainingKm(remainingTotalMeters)} restantes)
                </span>
              </span>
              <span className="font-extrabold text-white">🏁 Chegada {etaFinalStr}</span>
            </div>

            <div className="w-full h-3 rounded-full overflow-hidden bg-slate-800 border border-slate-700">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${progressPercent}%`,
                  background: 'linear-gradient(90deg, #10b981, #5b9bd5)',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {showAiDrawer && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
          <div
            className="w-full max-w-md rounded-2xl p-4 space-y-3 shadow-2xl"
            style={{ background: '#131e2c', border: '1.5px solid #2b3f57', color: '#f8fafc' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold m-0 text-white">
                  🤖 Copiloto IA · Clima &amp; Via
                </h3>
                <div className="text-[11px] text-slate-400">
                  {aiAdvisory?.source === 'gemini'
                    ? 'Síntese ativa via Gemini AI'
                    : 'Análise meteorológica & OSM em tempo real'}
                  {aiAdvisory?.updatedAt ? ` · ${aiAdvisory.updatedAt}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAiDrawer(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 text-slate-200"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Temperatura</div>
                <div className="text-lg font-black text-white mt-0.5">
                  {weatherData?.tempC != null ? `${weatherData.tempC}°C` : '--'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Vento / Rajadas</div>
                <div className="text-sm font-black text-sky-300 mt-1">
                  {weatherData?.windKmh != null
                    ? `${weatherData.windKmh}/${weatherData.gustsKmh} km/h`
                    : '--'}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                <div className="text-[10px] uppercase text-slate-400 font-bold">Chuva 1h</div>
                <div className="text-lg font-black text-emerald-400 mt-0.5">
                  {weatherData?.precipProbNext != null ? `${weatherData.precipProbNext}%` : '0%'}
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-700 text-xs leading-relaxed text-slate-100">
              {aiAdvisory?.summaryText || 'Toca em Atualizar para analisar a zona atual.'}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!aiQuestion.trim()) return;
                runCopilotEnvironmentScan(true, aiQuestion.trim());
                setAiQuestion('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Ex: Há risco de vento forte ou piso molhado?"
                className="flex-1 px-3 py-2 rounded-xl text-xs bg-slate-900 text-white border border-slate-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={aiLoading || !aiQuestion.trim()}
                className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 text-white disabled:opacity-50"
              >
                Perguntar
              </button>
            </form>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => runCopilotEnvironmentScan(true, '')}
                className="flex-1 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-600 text-white disabled:opacity-50"
              >
                {aiLoading ? '⏳ A atualizar...' : '🔄 Atualizar & Ouvir no Capacete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
