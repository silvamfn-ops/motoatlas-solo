import React, { useEffect, useRef, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { ReplaySession } from '../services/gpxReplayParser';

interface ShareSummaryModalProps {
  session: ReplaySession;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}

export const ShareSummaryModal: React.FC<ShareSummaryModalProps> = ({ session, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    // Fundo escuro premium
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.5, '#0f172a');
    bgGrad.addColorStop(1, '#020617');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Moldura dourada
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 36, W - 72, H - 72);

    // Cabeçalho
    ctx.fillStyle = '#f59e0b';
    ctx.font = '900 28px sans-serif';
    ctx.fillText('MOTOATLAS REPLAY • TELEMETRIA', 76, 108);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px sans-serif';
    const titleTrunc = session.title.length > 34 ? session.title.slice(0, 34) + '…' : session.title;
    ctx.fillText(titleTrunc, 76, 168);

    const dateStr = new Date(session.startTimeISO).toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    const envParts: string[] = [dateStr];
    if (typeof session.avgTempC === 'number') {
      envParts.push(`${session.avgTempC}°C${session.dominantWeather ? ` (${session.dominantWeather})` : ''}`);
    } else if (session.dominantWeather) {
      envParts.push(session.dominantWeather);
    }
    if (session.dominantTraffic) {
      envParts.push(`Tráfego ${session.dominantTraffic}`);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 24px sans-serif';
    ctx.fillText(envParts.join(' • '), 76, 212);

    // Caixa do traçado vetorial
    const boxX = 76;
    const boxY = 250;
    const boxW = W - 152;
    const boxH = 560;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    // Desenhar traçado GPX colorido por inclinação
    const pts = session.points;
    if (pts.length > 1) {
      let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
      pts.forEach((p) => {
        if (p.lat < minLat) minLat = p.lat;
        if (p.lat > maxLat) maxLat = p.lat;
        if (p.lng < minLng) minLng = p.lng;
        if (p.lng > maxLng) maxLng = p.lng;
      });
      const pad = 56;
      const spanLng = Math.max(0.001, maxLng - minLng);
      const spanLat = Math.max(0.001, maxLat - minLat);
      const scale = Math.min((boxW - pad * 2) / spanLng, (boxH - pad * 2) / spanLat);
      const offsetX = boxX + (boxW - spanLng * scale) / 2;
      const offsetY = boxY + (boxH - spanLat * scale) / 2;

      const toXY = (lat: number, lng: number) => ({
        x: offsetX + (lng - minLng) * scale,
        y: offsetY + (maxLat - lat) * scale,
      });

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < pts.length; i++) {
        const p1 = toXY(pts[i - 1].lat, pts[i - 1].lng);
        const p2 = toXY(pts[i].lat, pts[i].lng);
        const abs = Math.abs(pts[i].leanDeg);
        ctx.strokeStyle =
          abs >= 40 ? '#f43f5e' : abs >= 28 ? '#f59e0b' : abs >= 15 ? '#38bdf8' : '#10b981';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      // Partida e Chegada
      const startXY = toXY(pts[0].lat, pts[0].lng);
      const endXY = toXY(pts[pts.length - 1].lat, pts[pts.length - 1].lng);
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(startXY.x, startXY.y, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(endXY.x, endXY.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    // Grelha de Estatísticas (6 cartões)
    const stats = [
      { label: 'DISTÂNCIA', value: `${session.distanceKm} km`, color: '#ffffff' },
      { label: 'DURAÇÃO', value: formatDuration(session.durationSec), color: '#e2e8f0' },
      { label: 'VEL. MÁXIMA', value: `${session.maxSpeedKmh} km/h`, color: '#38bdf8' },
      { label: 'VEL. MÉDIA', value: `${session.avgSpeedKmh} km/h`, color: '#94a3b8' },
      {
        label: 'INCLINAÇÃO MÁX',
        value: `${session.maxLeanLeftDeg}°E / ${session.maxLeanRightDeg}°D`,
        color: '#fbbf24',
      },
      {
        label: 'ALTITUDE MÁX / SUBIDA',
        value: `${session.maxEleM ?? '--'} m (+${session.elevGainM} m)`,
        color: '#34d399',
      },
    ];

    const colW = (boxW - 24) / 2;
    const rowH = 128;
    stats.forEach((st, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = boxX + col * (colW + 24);
      const y = 845 + row * (rowH + 20);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x, y, colW, rowH);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, colW, rowH);

      ctx.fillStyle = '#64748b';
      ctx.font = '800 20px sans-serif';
      ctx.fillText(st.label, x + 24, y + 42);

      ctx.fillStyle = st.color;
      ctx.font = '900 36px sans-serif';
      ctx.fillText(st.value, x + 24, y + 96);
    });

    setDataUrl(canvas.toDataURL('image/png'));
  }, [session]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `motoatlas-resumo-${session.fileName.replace(/\.gpx$/i, '')}.png`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border-2 border-slate-700 rounded-3xl p-4 sm:p-5 w-full max-w-md space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Share2 className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm font-black text-white">Cartão de Telemetria da Volta</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <canvas ref={canvasRef} className="hidden" />

        {dataUrl && (
          <div className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 max-h-[60vh] flex items-center justify-center">
            <img src={dataUrl} alt="Resumo da Volta" className="max-h-[60vh] w-auto object-contain" />
          </div>
        )}

        <button
          type="button"
          onClick={handleDownload}
          className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg"
        >
          <Download className="w-4 h-4" />
          <span>Descarregar Imagem PNG (Partilhar)</span>
        </button>
      </div>
    </div>
  );
};
