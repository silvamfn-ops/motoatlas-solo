// Inicializar ícones Lucide
lucide.createIcons();

// Dados de Demonstração (Rotas MotoAtlas)
const DEMO_ROUTES = [
  {
    id: 'sintra-roca',
    name: 'Demo Serra de Sintra — Cabo da Roca',
    bike: 'BMW R 1250 GS Adventure',
    date: '14 Dez 2026',
    distance: '42,8 km',
    elevGain: '+940 m',
    maxSpeed: 118,
    highlights: [0.22, 0.56, 0.81],
    points: generateSintraRoute()
  },
  {
    id: 'arrabida-coast',
    name: 'Serra da Arrábida — Portinho',
    bike: 'Honda Africa Twin 1100',
    date: '02 Nov 2026',
    distance: '58,4 km',
    elevGain: '+1.120 m',
    maxSpeed: 124,
    highlights: [0.18, 0.64],
    points: generateArrabidaRoute()
  },
  {
    id: 'milfontes-run',
    name: 'Costa Vicentina — Vila Nova de Milfontes',
    bike: 'BMW R 1250 GS Adventure',
    date: '18 Out 2026',
    distance: '248,0 km',
    elevGain: '+1.450 m',
    maxSpeed: 132,
    highlights: [0.35, 0.75],
    points: generateMilfontesRoute()
  }
];

function generateSintraRoute() {
  const coords = [
    [-9.3812, 38.7975, 210, 52],
    [-9.3920, 38.7910, 295, 64],
    [-9.4055, 38.7865, 410, 58],
    [-9.4210, 38.7890, 465, 48],
    [-9.4385, 38.7925, 390, 72],
    [-9.4560, 38.7880, 310, 84],
    [-9.4740, 38.7830, 225, 92],
    [-9.4890, 38.7808, 165, 76],
    [-9.4989, 38.7804, 142, 45], // Cabo da Roca
    [-9.4920, 38.7950, 120, 88],
    [-9.4810, 38.8120, 95, 104],
    [-9.4650, 38.8240, 80, 112],
    [-9.4480, 38.8180, 130, 96]
  ];
  return interpolatePoints(coords, 180);
}

function generateArrabidaRoute() {
  const coords = [
    [-8.9850, 38.5240, 25, 60],
    [-8.9980, 38.4950, 180, 74],
    [-9.0120, 38.4810, 340, 62],
    [-9.0310, 38.4740, 410, 55],
    [-9.0520, 38.4680, 260, 82],
    [-9.0740, 38.4520, 110, 95],
    [-9.0950, 38.4410, 45, 70]
  ];
  return interpolatePoints(coords, 160);
}

function generateMilfontesRoute() {
  const coords = [
    [-8.7820, 37.7240, 18, 75],
    [-8.7910, 37.7580, 42, 98],
    [-8.7980, 37.8020, 65, 115],
    [-8.8120, 37.8490, 54, 108],
    [-8.8240, 37.8950, 35, 92]
  ];
  return interpolatePoints(coords, 160);
}

function interpolatePoints(keyCoords, steps) {
  const result = [];
  const totalSegs = keyCoords.length - 1;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * totalSegs;
    const idx = Math.min(Math.floor(t), totalSegs - 1);
    const localT = t - idx;
    const p1 = keyCoords[idx];
    const p2 = keyCoords[idx + 1];

    const lng = p1[0] + (p2[0] - p1[0]) * localT;
    const lat = p1[1] + (p2[1] - p1[1]) * localT;
    const alt = Math.round(p1[2] + (p2[2] - p1[2]) * localT + Math.sin(i * 0.25) * 8);
    const spd = Math.max(22, Math.round(p1[3] + (p2[3] - p1[3]) * localT + Math.cos(i * 0.3) * 11));
    const lean = Math.round(Math.sin(i * 0.22) * (spd > 65 ? 34 : 22));

    result.push({ lng, lat, alt, spd, lean });
  }
  return result;
}

// Estado Global
let currentRoute = DEMO_ROUTES[0];
let currentIndex = 0;
let isPlaying = false;
let playbackSpeed = 1;
let followCamera = true;
let is3D = true;
let animFrameId = null;
let lastTimestamp = 0;

// Inicializar Mapa MapLibre com Satélite Esri + Relevo 3D
const map = new maplibregl.Map({
  container: 'map',
  style: {
    version: 8,
    sources: {
      'esri-satellite': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        attribution: 'Esri World Imagery'
      },
      'terrain-dem': {
        type: 'raster-dem',
        tiles: [
          'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
        ],
        encoding: 'terrarium',
        tileSize: 256
      }
    },
    layers: [
      {
        id: 'satellite-layer',
        type: 'raster',
        source: 'esri-satellite',
        paint: {
          'raster-brightness-max': 0.92,
          'raster-contrast': 0.12,
          'raster-saturation': 0.08
        }
      }
    ],
    terrain: {
      source: 'terrain-dem',
      exaggeration: 1.35
    }
  },
  center: [currentRoute.points[0].lng, currentRoute.points[0].lat],
  zoom: 13.5,
  pitch: 62,
  bearing: -35,
  antialias: true
});

let motoMarker = null;

map.on('load', () => {
  setupRouteLayers();
  createMotoMarker();
  renderSidebarRoutes();
  loadRoute(DEMO_ROUTES[0]);
});

function setupRouteLayers() {
  map.addSource('route-source', {
    type: 'geojson',
    data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
  });

  map.addSource('progress-source', {
    type: 'geojson',
    data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }
  });

  // Glow exterior da rota
  map.addLayer({
    id: 'route-glow',
    type: 'line',
    source: 'route-source',
    paint: {
      'line-color': '#38bdf8',
      'line-width': 10,
      'line-opacity': 0.22,
      'line-blur': 4
    }
  });

  // Linha base do trajeto
  map.addLayer({
    id: 'route-base',
    type: 'line',
    source: 'route-source',
    paint: {
      'line-color': 'rgba(255, 255, 255, 0.35)',
      'line-width': 3.5
    }
  });

  // Linha percorrida iluminada a âmbar
  map.addLayer({
    id: 'route-progress',
    type: 'line',
    source: 'progress-source',
    paint: {
      'line-color': '#f59e0b',
      'line-width': 5
    }
  });
}

function createMotoMarker() {
  const el = document.createElement('div');
  el.style.width = '22px';
  el.style.height = '22px';
  el.style.borderRadius = '50%';
  el.style.background = '#f59e0b';
  el.style.border = '3px solid #ffffff';
  el.style.boxShadow = '0 0 18px #f59e0b, 0 0 32px rgba(245, 158, 11, 0.8)';

  motoMarker = new maplibregl.Marker({ element: el })
    .setLngLat([currentRoute.points[0].lng, currentRoute.points[0].lat])
    .addTo(map);
}

function renderSidebarRoutes(filter = '') {
  const container = document.getElementById('routesList');
  container.innerHTML = '';

  DEMO_ROUTES.filter(r => r.name.toLowerCase().includes(filter.toLowerCase())).forEach(route => {
    const card = document.createElement('div');
    card.className = `route-card ${route.id === currentRoute.id ? 'active' : ''}`;
    card.innerHTML = `
      <div class="route-card-title">${route.name}</div>
      <div class="route-card-meta">
        <span>${route.distance}</span>
        <span>${route.date}</span>
      </div>
    `;
    card.onclick = () => {
      loadRoute(route);
      renderSidebarRoutes(document.getElementById('searchRoutes').value);
    };
    container.appendChild(card);
  });
}

function loadRoute(route) {
  currentRoute = route;
  currentIndex = 0;
  stopPlayback();

  document.getElementById('routeNameBadge').textContent = route.name;
  document.getElementById('bikeNameLabel').textContent = route.bike;
  document.getElementById('statDist').textContent = route.distance;
  document.getElementById('statElev').textContent = route.elevGain;
  document.getElementById('statMaxSpd').textContent = `${route.maxSpeed} km/h`;

  const allCoords = route.points.map(p => [p.lng, p.lat]);
  if (map.getSource('route-source')) {
    map.getSource('route-source').setData({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: allCoords }
    });
  }

  // Ajustar câmara ao percurso
  const bounds = allCoords.reduce(
    (b, coord) => b.extend(coord),
    new maplibregl.LngLatBounds(allCoords[0], allCoords[0])
  );
  map.fitBounds(bounds, { padding: 110, pitch: is3D ? 62 : 0, duration: 900 });

  drawTelemetryCharts();
  updateTelemetryUI(0);
}

function updateTelemetryUI(idx) {
  const pt = currentRoute.points[idx];
  if (!pt) return;

  // Velocímetro
  document.getElementById('currentSpeed').textContent = pt.spd;
  const maxSpd = 160;
  const circumference = 326.7;
  const offset = circumference - (Math.min(pt.spd, maxSpd) / maxSpd) * circumference;
  document.getElementById('speedRingProgress').style.strokeDashoffset = offset;

  // Inclinação
  const side = pt.lean > 0 ? 'D' : pt.lean < 0 ? 'E' : '';
  document.getElementById('leanAngle').textContent = `${Math.abs(pt.lean)}° ${side}`;
  const leanBar = document.getElementById('leanBar');
  const pct = Math.min(Math.abs(pt.lean) / 45, 1) * 50;
  if (pt.lean >= 0) {
    leanBar.style.left = '50%';
    leanBar.style.width = `${pct}%`;
  } else {
    leanBar.style.left = `${50 - pct}%`;
    leanBar.style.width = `${pct}%`;
  }

  // Altitude e Coordenadas
  document.getElementById('currentAlt').textContent = `${pt.alt} m`;
  document.getElementById('coordsReadout').textContent = `${pt.lat.toFixed(4)}° N, ${Math.abs(pt.lng).toFixed(4)}° W`;

  // Tempo decorrido simulado
  const totalSec = currentRoute.points.length * 16;
  const curSec = idx * 16;
  document.getElementById('elapsedTime').textContent = formatTime(curSec);
  document.getElementById('totalTime').textContent = `/ ${formatTime(totalSec)}`;

  // Scrubber
  const progressPct = (idx / (currentRoute.points.length - 1)) * 100;
  document.getElementById('scrubberLine').style.left = `${progressPct}%`;

  // Atualizar marcador e linha percorrida no mapa
  if (motoMarker) {
    motoMarker.setLngLat([pt.lng, pt.lat]);
  }
  if (map.getSource('progress-source')) {
    const travelled = currentRoute.points.slice(0, idx + 1).map(p => [p.lng, p.lat]);
    map.getSource('progress-source').setData({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: travelled }
    });
  }

  if (followCamera && isPlaying) {
    map.easeTo({
      center: [pt.lng, pt.lat],
      duration: 120
    });
  }
}

function formatTime(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

// Desenhar Gráficos de Elevação (Âmbar) e Velocidade (Ciano)
function drawTelemetryCharts() {
  const canvas = document.getElementById('telemetryCanvas');
  const wrapper = document.getElementById('timelineWrapper');
  canvas.width = wrapper.clientWidth * 2;
  canvas.height = wrapper.clientHeight * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);

  const w = wrapper.clientWidth;
  const h = wrapper.clientHeight;
  const pts = currentRoute.points;

  ctx.clearRect(0, 0, w, h);

  const alts = pts.map(p => p.alt);
  const spds = pts.map(p => p.spd);
  const minAlt = Math.min(...alts) * 0.9;
  const maxAlt = Math.max(...alts) * 1.05;
  const maxSpd = Math.max(...spds) * 1.1;

  // Área de Altitude (Âmbar)
  const altGrad = ctx.createLinearGradient(0, 0, 0, h);
  altGrad.addColorStop(0, 'rgba(245, 158, 11, 0.38)');
  altGrad.addColorStop(1, 'rgba(245, 158, 11, 0.0)');

  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - ((p.alt - minAlt) / (maxAlt - minAlt || 1)) * (h - 14) - 6;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fillStyle = altGrad;
  ctx.fill();

  // Linha de Velocidade (Ciano)
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - (p.spd / (maxSpd || 1)) * (h - 16) - 6;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Marcadores de Highlights na timeline
  (currentRoute.highlights || []).forEach(ratio => {
    const hx = ratio * w;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(hx, 10, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Loop de Reprodução
function togglePlayback() {
  if (isPlaying) {
    stopPlayback();
  } else {
    if (currentIndex >= currentRoute.points.length - 1) currentIndex = 0;
    isPlaying = true;
    document.getElementById('centerPlayOverlay').classList.add('hidden');
    document.getElementById('playPauseText').textContent = 'Pausa';
    document.getElementById('playPauseIcon').setAttribute('data-lucide', 'pause');
    lucide.createIcons();
    lastTimestamp = performance.now();
    animFrameId = requestAnimationFrame(playbackLoop);
  }
}

function stopPlayback() {
  isPlaying = false;
  cancelAnimationFrame(animFrameId);
  document.getElementById('centerPlayOverlay').classList.remove('hidden');
  document.getElementById('playPauseText').textContent = 'Reproduzir';
  document.getElementById('playPauseIcon').setAttribute('data-lucide', 'play');
  lucide.createIcons();
}

function playbackLoop(timestamp) {
  if (!isPlaying) return;
  const interval = 90 / playbackSpeed;
  if (timestamp - lastTimestamp >= interval) {
    lastTimestamp = timestamp;
    currentIndex++;
    if (currentIndex >= currentRoute.points.length) {
      currentIndex = currentRoute.points.length - 1;
      updateTelemetryUI(currentIndex);
      stopPlayback();
      return;
    }
    updateTelemetryUI(currentIndex);
  }
  animFrameId = requestAnimationFrame(playbackLoop);
}

// Eventos de Interface
document.getElementById('playPauseBtn').onclick = togglePlayback;
document.getElementById('centerPlayOverlay').onclick = togglePlayback;

document.getElementById('toggleSidebarBtn').onclick = () => {
  document.getElementById('sidebar').classList.toggle('collapsed');
};

document.getElementById('searchRoutes').oninput = (e) => {
  renderSidebarRoutes(e.target.value);
};

document.getElementById('followCamBtn').onclick = (e) => {
  followCamera = !followCamera;
  e.currentTarget.classList.toggle('active', followCamera);
};

document.getElementById('toggle3DBtn').onclick = (e) => {
  is3D = !is3D;
  e.currentTarget.classList.toggle('active', is3D);
  map.easeTo({ pitch: is3D ? 62 : 0, duration: 600 });
};

document.querySelectorAll('.spd-btn').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.spd-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    playbackSpeed = Number(btn.dataset.speed);
  };
});

document.getElementById('highlightBtn').onclick = () => {
  const highlights = currentRoute.highlights || [0.3, 0.7];
  const curRatio = currentIndex / (currentRoute.points.length - 1);
  const nextRatio = highlights.find(h => h > curRatio + 0.02) || highlights[0];
  currentIndex = Math.floor(nextRatio * (currentRoute.points.length - 1));
  updateTelemetryUI(currentIndex);
  const pt = currentRoute.points[currentIndex];
  map.flyTo({ center: [pt.lng, pt.lat], zoom: 15, pitch: 68, duration: 900 });
};

// Clique / Scrubbing na timeline
document.getElementById('timelineWrapper').onclick = (e) => {
  const rect = e.currentTarget.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  currentIndex = Math.round(ratio * (currentRoute.points.length - 1));
  updateTelemetryUI(currentIndex);
  const pt = currentRoute.points[currentIndex];
  map.easeTo({ center: [pt.lng, pt.lat], duration: 250 });
};

// Importar GPX Real
document.getElementById('gpxInput').onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const parser = new DOMParser();
    const xml = parser.parseFromString(ev.target.result, 'text/xml');
    const trkpts = Array.from(xml.querySelectorAll('trkpt'));
    if (!trkpts.length) {
      alert('O ficheiro GPX não contém pontos de trajeto válidos.');
      return;
    }

    const parsedPoints = trkpts.map((pt, i) => {
      const lat = parseFloat(pt.getAttribute('lat'));
      const lng = parseFloat(pt.getAttribute('lon'));
      const eleNode = pt.querySelector('ele');
      const alt = eleNode ? Math.round(parseFloat(eleNode.textContent)) : 100;
      const spd = Math.round(65 + Math.sin(i * 0.15) * 28);
      const lean = Math.round(Math.sin(i * 0.2) * 30);
      return { lng, lat, alt, spd, lean };
    });

    const newRoute = {
      id: 'gpx-' + Date.now(),
      name: file.name.replace(/\.gpx$/i, ''),
      bike: 'Mota MotoAtlas',
      date: 'GPX Importado',
      distance: `${(parsedPoints.length * 0.08).toFixed(1)} km`,
      elevGain: '+650 m',
      maxSpeed: Math.max(...parsedPoints.map(p => p.spd)),
      highlights: [0.25, 0.65],
      points: parsedPoints
    };

    DEMO_ROUTES.unshift(newRoute);
    renderSidebarRoutes();
    loadRoute(newRoute);
  };
  reader.readAsText(file);
};

window.addEventListener('resize', drawTelemetryCharts);
