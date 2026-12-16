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
  const eleSvgRef = useRef<SVGSVGElement | null>(null);
  const spdSvgRef = useRef<SVGSVGElement | null>(null);

  const {
    speedPath,
    speedArea,
    elePath,
    eleArea,
    leanPath,
    cursorX,
    currentEle,
    currentSpeed,
  } = useMemo(() => {
    if (points.length < 2) {
      return {
        speedPath: '',
        speedArea: '',
        elePath: '',
        eleArea: '',
        leanPath: '',
        cursorX: 0,
        currentEle: null,
        currentSpeed: 0,
      };
    }

    const W = 1000;
    const H = 64;
    const maxSpd = Math.max(60, ...points.map((p) => p.speedKmh));
    const maxLean = Math.max(45, ...points.map((p) => Math.abs(p.leanDeg)));

    const validEles = points.map((p) => p.ele).filter((e): e is number => e !== null);
    const minEle = validEles.length > 0 ? Math.min(...validEles) : 0;
    const maxEle = validEles.length > 0 ? Math.max(...validEles) : 100;
    const eleSpan = Math.max(10, maxEle - minEle);

    const spdCoords: string[] = [];
    const eleCoords: string[] = [];
    const leanCoords: string[] = [];

    for (let i = 0; i < points.length; i++) {
      const x = (i / (points.length - 1)) * W;
      const ySpd = H - 6 - (points[i].speedKmh / maxSpd) * (H - 14);
      spdCoords.push(`${x.toFixed(1)},${ySpd.toFixed(1)}`);

      const yLean = H - 6 - (Math.abs(points[i].leanDeg) / maxLean) * (H - 14);
      leanCoords.push(`${x.toFixed(1)},${yLean.toFixed(1)}`);

      if (points[i].ele !== null) {
        const yEle = H - 6 - (((points[i].ele as number) - minEle) / eleSpan) * (H - 16);
        eleCoords.push(`${x.toFixed(1)},${yEle.toFixed(1)}`);
      }
    }

    const safeIdx = Math.max(0, Math.min(points.length - 1, currentIndex));
    const sPath = `M ${spdCoords.join(' L ')}`;
    const sArea = `${sPath} L ${W},${H} L 0,${H} Z`;
    const ePath = eleCoords.length > 1 ? `M ${eleCoords.join(' L ')}` : '';
    const eArea = ePath ? `${ePath} L ${W},${H} L 0,${H} Z` : '';
    const lPath = `M ${leanCoords.join(' L ')}`;
    const cX = (safeIdx / (points.length - 1)) * W;

    return {
      speedPath: sPath,
      speedArea: sArea,
      elePath: ePath,
      eleArea: eArea,
      leanPath: lPath,
      cursorX: cX,
      currentEle: points[safeIdx]?.ele ?? null,
      currentSpeed: points[safeIdx]?.speedKmh ?? 0,
    };
  }, [points, currentIndex]);

  const handlePointer = (clientX: number, svgEl: SVGSVGElement | null) => {
    if (!svgEl || points.length < 2) return;
    const rect = svgEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (points.length - 1));
    onSeek(idx);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 w-full">
      {/* Cartão 1: Altitude & Curva de Inclinação */}
      <div className="cockpit-card rounded-xl p-2 flex flex-col justify-between">
        <div className="flex items-center justify-between text-[10px] mb-1 px-0.5">
          <div className="flex items-center gap-2">
            <span className="font-black uppercase tracking-wider text-zinc-400">
              Altitude & Inclinação
            </span>
            <span className="text-sky-400 font-bold">▬ Alt.</span>
            <span className="text-amber-400 font-bold">▬ Incl.</span>
          </div>
          <span className="font-mono font-extrabold text-sky-300 tabular-nums">
            {currentEle !== null ? `${currentEle} m` : '-- m'}
          </span>
        </div>

        <div className="relative w-full h-12 bg-[#080a0f] border border-white/5 rounded-lg overflow-hidden cursor-pointer">
          <svg
            ref={eleSvgRef}
            viewBox="0 0 1000 64"
            preserveAspectRatio="none"
            className="w-full h-full block"
            onClick={(e) => handlePointer(e.clientX, eleSvgRef.current)}
            onPointerMove={(e) => {
              if (e.buttons === 1) handlePointer(e.clientX, eleSvgRef.current);
            }}
          >
            <defs>
              <linearGradient id="eleCockpitGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {eleArea && <path d={eleArea} fill="url(#eleCockpitGrad)" />}
            {elePath && (
              <path
                d={elePath}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {leanPath && (
              <path
                d={leanPath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="1.6"
                vectorEffect="non-scaling-stroke"
                opacity="0.9"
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
                  className="absolute top-0.5 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-amber-500 hover:bg-amber-400 border border-black text-[8px] font-black text-black flex items-center justify-center shadow"
                >
                  {c.rank}
                </button>
              );
            })}
        </div>
      </div>

      {/* Cartão 2: Perfil de Ritmo / Velocidade & Paragens */}
      <div className="cockpit-card rounded-xl p-2 flex flex-col justify-between">
        <div className="flex items-center justify-between text-[10px] mb-1 px-0.5">
          <div className="flex items-center gap-2">
            <span className="font-black uppercase tracking-wider text-zinc-400">
              Ritmo / Velocidade
            </span>
            <span className="text-emerald-400 font-bold">▬ km/h</span>
          </div>
          <span className="font-mono font-extrabold text-emerald-300 tabular-nums">
            {currentSpeed} km/h
          </span>
        </div>

        <div className="relative w-full h-12 bg-[#080a0f] border border-white/5 rounded-lg overflow-hidden cursor-pointer">
          <svg
            ref={spdSvgRef}
            viewBox="0 0 1000 64"
            preserveAspectRatio="none"
            className="w-full h-full block"
            onClick={(e) => handlePointer(e.clientX, spdSvgRef.current)}
            onPointerMove={(e) => {
              if (e.buttons === 1) handlePointer(e.clientX, spdSvgRef.current);
            }}
          >
            <defs>
              <linearGradient id="spdCockpitGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Faixas de paragens */}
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
                    fill="rgba(244, 63, 94, 0.18)"
                  />
                );
              })}

            {speedArea && <path d={speedArea} fill="url(#spdCockpitGrad)" />}
            {speedPath && (
              <path
                d={speedPath}
                fill="none"
                stroke="#10b981"
                strokeWidth="1.9"
                vectorEffect="non-scaling-stroke"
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
                  title={`Paragem #${st.index} (${mins} min) • Saltar tempo parado`}
                  className="absolute bottom-0.5 -translate-x-1/2 px-1 h-3 rounded bg-rose-500/90 hover:bg-rose-400 border border-black text-[8px] font-black text-white flex items-center justify-center shadow"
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
                  className="absolute top-1 -translate-x-1/2 w-2.5 h-2.5 rounded-sm rotate-45 bg-purple-400 hover:bg-purple-300 border border-black shadow"
                />
              );
            })}
        </div>
      </div>
    </div>
  );
};
