import React, { useMemo, useRef } from 'react';
import {
  ReplayCorner,
  ReplayPoint,
  ReplayStop,
  ReplayWaypoint,
} from '../services/gpxReplayParser';

interface TelemetryTimelineProps {
  points: ReplayPoint[];
  currentIndex: number;
  waypoints: ReplayWaypoint[];
  topCorners: ReplayCorner[];
  stops?: ReplayStop[];
  onSeek: (index: number) => void;
}

export const TelemetryTimeline: React.FC<TelemetryTimelineProps> = ({
  points,
  currentIndex,
  waypoints,
  topCorners,
  stops = [],
  onSeek,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { speedPath, speedArea, elePath, cursorX } = useMemo(() => {
    if (points.length < 2) {
      return { speedPath: '', speedArea: '', elePath: '', cursorX: 0 };
    }

    const W = 1000;
    const H = 64;
    const maxSpd = Math.max(60, ...points.map((p) => p.speedKmh));

    const validEles = points.map((p) => p.ele).filter((e): e is number => e !== null);
    const minEle = validEles.length > 0 ? Math.min(...validEles) : 0;
    const maxEle = validEles.length > 0 ? Math.max(...validEles) : 100;
    const eleSpan = Math.max(10, maxEle - minEle);

    const spdCoords: string[] = [];
    const eleCoords: string[] = [];

    for (let i = 0; i < points.length; i++) {
      const x = (i / (points.length - 1)) * W;
      const ySpd = H - 6 - (points[i].speedKmh / maxSpd) * (H - 14);
      spdCoords.push(`${x.toFixed(1)},${ySpd.toFixed(1)}`);

      if (points[i].ele !== null) {
        const yEle = H - 6 - (((points[i].ele as number) - minEle) / eleSpan) * (H - 16);
        eleCoords.push(`${x.toFixed(1)},${yEle.toFixed(1)}`);
      }
    }

    const sPath = `M ${spdCoords.join(' L ')}`;
    const sArea = `${sPath} L ${W},${H} L 0,${H} Z`;
    const ePath = eleCoords.length > 1 ? `M ${eleCoords.join(' L ')}` : '';
    const cX = (Math.max(0, Math.min(points.length - 1, currentIndex)) / (points.length - 1)) * W;

    return { speedPath: sPath, speedArea: sArea, elePath: ePath, cursorX: cX };
  }, [points, currentIndex]);

  const handlePointer = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || points.length < 2) return;
    const rect = svg.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (points.length - 1));
    onSeek(idx);
  };

  return (
    <div className="relative w-full h-14 bg-slate-950 border border-slate-800 rounded-xl overflow-hidden cursor-pointer group">
      <svg
        ref={svgRef}
        viewBox="0 0 1000 64"
        preserveAspectRatio="none"
        className="w-full h-full block"
        onClick={(e) => handlePointer(e.clientX)}
        onPointerMove={(e) => {
          if (e.buttons === 1) handlePointer(e.clientX);
        }}
      >
        <defs>
          <linearGradient id="speedGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Faixas sombreadas de paragens detetadas */}
        {points.length > 1 &&
          stops.map((st) => {
            const x1 = (st.startPointIndex / (points.length - 1)) * 1000;
            const x2 = (st.endPointIndex / (points.length - 1)) * 1000;
            const w = Math.max(4, x2 - x1);
            return (
              <rect
                key={st.id}
                x={x1}
                y="0"
                width={w}
                height="64"
                fill="rgba(244, 63, 94, 0.16)"
              />
            );
          })}

        {speedArea && <path d={speedArea} fill="url(#speedGrad)" />}
        {speedPath && (
          <path
            d={speedPath}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {elePath && (
          <path
            d={elePath}
            fill="none"
            stroke="#10b981"
            strokeWidth="1.6"
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
            opacity="0.85"
          />
        )}

        <rect x="0" y="0" width={cursorX} height="64" fill="rgba(245, 158, 11, 0.08)" />

        <line
          x1={cursorX}
          y1="0"
          x2={cursorX}
          y2="64"
          stroke="#f59e0b"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {/* Pinos clicáveis das Top Curvas */}
      {points.length > 1 &&
        topCorners.map((c) => {
          const leftPct = (c.pointIndex / (points.length - 1)) * 100;
          return (
            <button
              key={`tc_${c.rank}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSeek(c.pointIndex);
              }}
              style={{ left: `${leftPct}%` }}
              title={`Curva #${c.rank}: ${c.leanDeg}° ${c.side} a ${c.speedKmh} km/h`}
              className="absolute top-1 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-amber-500/90 hover:bg-amber-400 border border-slate-950 text-[8px] font-black text-slate-950 flex items-center justify-center shadow"
            >
              {c.rank}
            </button>
          );
        })}

      {/* Pinos clicáveis das Paragens */}
      {points.length > 1 &&
        stops.map((st) => {
          const leftPct = (st.endPointIndex / (points.length - 1)) * 100;
          const mins = Math.max(1, Math.round(st.durationSec / 60));
          return (
            <button
              key={st.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSeek(st.endPointIndex);
              }}
              style={{ left: `${leftPct}%` }}
              title={`Paragem #${st.index} (${mins} min) • Clicar para saltar o tempo parado`}
              className="absolute bottom-1 -translate-x-1/2 px-1 h-3 rounded bg-rose-500/90 hover:bg-rose-400 border border-slate-950 text-[8px] font-black text-white flex items-center justify-center shadow"
            >
              P{st.index}
            </button>
          );
        })}

      {/* Pinos clicáveis dos Waypoints */}
      {points.length > 1 &&
        waypoints.map((w) => {
          const leftPct = (w.nearestPointIndex / (points.length - 1)) * 100;
          return (
            <button
              key={w.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSeek(w.nearestPointIndex);
              }}
              style={{ left: `${leftPct}%` }}
              title={`Waypoint: ${w.name}`}
              className="absolute bottom-1 -translate-x-1/2 w-2.5 h-2.5 rounded-sm rotate-45 bg-purple-400 hover:bg-purple-300 border border-slate-950 shadow"
            />
          );
        })}

      <div className="absolute top-1 right-2 pointer-events-none flex items-center gap-2 text-[9px] font-bold bg-slate-950/75 px-1.5 py-0.5 rounded">
        <span className="text-sky-300">▬ Velocidade</span>
        <span className="text-emerald-300">┄ Altitude</span>
      </div>
    </div>
  );
};
