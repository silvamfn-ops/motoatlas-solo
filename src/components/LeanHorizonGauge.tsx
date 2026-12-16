import React from 'react';

interface LeanHorizonGaugeProps {
  leanDeg: number;
  maxLeftDeg: number;
  maxRightDeg: number;
  gLongitudinal?: number;
  gLateral?: number;
}

export const LeanHorizonGauge: React.FC<LeanHorizonGaugeProps> = ({
  leanDeg,
  maxLeftDeg,
  maxRightDeg,
  gLongitudinal = 0,
  gLateral = 0,
}) => {
  const safeLean = typeof leanDeg === 'number' && Number.isFinite(leanDeg) ? leanDeg : 0;
  const safeGLong = typeof gLongitudinal === 'number' && Number.isFinite(gLongitudinal) ? gLongitudinal : 0;
  const safeGLat = typeof gLateral === 'number' && Number.isFinite(gLateral) ? gLateral : 0;
  const clamped = Math.max(-55, Math.min(55, safeLean));
  const absDeg = Math.abs(Math.round(safeLean));
  const isWarning = absDeg >= 40;
  const sideLabel = safeLean < -1 ? 'ESQ' : safeLean > 1 ? 'DIR' : 'CENTRO';

  // Posição da bolha de força G (círculo de 44x44px)
  const gX = Math.max(-14, Math.min(14, safeGLat * 14));
  const gY = Math.max(-14, Math.min(14, -safeGLong * 14)); // travagem puxa para cima (-Y)
  const isBraking = safeGLong <= -0.18;
  const isAccelerating = safeGLong >= 0.18;

  return (
    <div
      className={`rounded-2xl border p-2 sm:p-2.5 flex flex-col sm:flex-row items-center justify-between gap-1 sm:gap-2.5 transition-colors ${
        isWarning
          ? 'bg-rose-950/90 border-rose-500'
          : 'bg-slate-950/95 border-slate-800'
      }`}
    >
      {/* Horizonte Visual SVG */}
      <div className="relative w-full sm:w-20 h-10 sm:h-14 rounded-xl bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
        <svg viewBox="0 0 100 70" className="w-full h-full">
          <path
            d="M 15 55 A 38 38 0 0 1 85 55"
            fill="none"
            stroke="#334155"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="20" cy="34" r="2.2" fill="#f43f5e" />
          <circle cx="80" cy="34" r="2.2" fill="#f43f5e" />
          <line x1="50" y1="14" x2="50" y2="20" stroke="#94a3b8" strokeWidth="2" />

          <g transform={`rotate(${clamped} 50 52)`}>
            <line
              x1="14"
              y1="52"
              x2="86"
              y2="52"
              stroke={isWarning ? '#fb7185' : '#f59e0b'}
              strokeWidth="3"
              strokeLinecap="round"
            />
            <line
              x1="50"
              y1="24"
              x2="50"
              y2="52"
              stroke={isWarning ? '#fda4af' : '#38bdf8'}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle cx="50" cy="23" r="4" fill={isWarning ? '#f43f5e' : '#f59e0b'} />
          </g>
        </svg>
      </div>

      {/* Valores numéricos */}
      <div className="w-full sm:flex-1 min-w-0 text-center sm:text-left">
        <div className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-400 truncate">
          <span className="sm:hidden">Inclinação</span>
          <span className="hidden sm:inline">Inclinação (Lean)</span>
        </div>
        <div className="flex items-baseline justify-center sm:justify-start gap-1 sm:gap-1.5 mt-0.5">
          <span
            className={`text-lg sm:text-2xl font-black leading-none ${
              isWarning ? 'text-rose-300' : 'text-amber-300'
            }`}
          >
            {absDeg}°
          </span>
          <span
            className={`text-[10px] sm:text-xs font-extrabold ${
              isWarning ? 'text-rose-200' : 'text-slate-300'
            }`}
          >
            {sideLabel}
          </span>
        </div>
        <div className="text-[9px] sm:text-[10px] font-bold text-slate-400 mt-0.5 sm:mt-1 truncate">
          <span className="hidden sm:inline">Máx: </span>
          <span className="text-sky-300">{maxLeftDeg}°E</span> /{' '}
          <span className="text-amber-300">{maxRightDeg}°D</span>
        </div>
      </div>

      {/* Bolha de Força G (Longitudinal & Lateral) */}
      <div
        className="hidden sm:flex flex-col items-center justify-center shrink-0"
        title={`Força G: ${safeGLong >= 0 ? '+' : ''}${safeGLong.toFixed(2)}G Long / ${safeGLat >= 0 ? '+' : ''}${safeGLat.toFixed(2)}G Lat`}
      >
        <div className="relative w-11 h-11 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center">
          <div className="absolute inset-2 rounded-full border border-slate-800" />
          <div className="absolute w-full h-[1px] bg-slate-800" />
          <div className="absolute h-full w-[1px] bg-slate-800" />
          <div
            className={`w-2.5 h-2.5 rounded-full transition-transform duration-150 shadow ${
              isBraking
                ? 'bg-rose-500 shadow-rose-500/80'
                : isAccelerating
                ? 'bg-emerald-400 shadow-emerald-400/80'
                : 'bg-amber-400 shadow-amber-400/80'
            }`}
            style={{ transform: `translate(${gX}px, ${gY}px)` }}
          />
        </div>
        <span className="text-[9px] font-mono font-bold text-slate-400 mt-0.5">
          {Math.hypot(safeGLong, safeGLat).toFixed(2)}G
        </span>
      </div>
    </div>
  );
};
