import React from 'react';

interface LeanHorizonGaugeProps {
  leanDeg: number;
  maxLeftDeg: number;
  maxRightDeg: number;
}

export const LeanHorizonGauge: React.FC<LeanHorizonGaugeProps> = ({
  leanDeg,
  maxLeftDeg,
  maxRightDeg,
}) => {
  const clamped = Math.max(-55, Math.min(55, leanDeg));
  const absDeg = Math.abs(Math.round(leanDeg));
  const isWarning = absDeg >= 40;
  const sideLabel = leanDeg < -1 ? 'ESQ' : leanDeg > 1 ? 'DIR' : 'CENTRO';

  return (
    <div
      className={`rounded-2xl border p-2.5 flex items-center justify-between gap-3 transition-colors ${
        isWarning
          ? 'bg-rose-950/90 border-rose-500'
          : 'bg-slate-950/95 border-slate-800'
      }`}
    >
      {/* Horizonte Visual SVG */}
      <div className="relative w-20 h-14 rounded-xl bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
        <svg viewBox="0 0 100 70" className="w-full h-full">
          {/* Arco graduado */}
          <path
            d="M 15 55 A 38 38 0 0 1 85 55"
            fill="none"
            stroke="#334155"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {/* Marcas de 40° esquerda e direita */}
          <circle cx="20" cy="34" r="2.2" fill="#f43f5e" />
          <circle cx="80" cy="34" r="2.2" fill="#f43f5e" />
          <line x1="50" y1="14" x2="50" y2="20" stroke="#94a3b8" strokeWidth="2" />

          {/* Horizonte / Mota inclinada */}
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
            {/* Silhueta frontal simplificada da mota */}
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
      <div className="flex-1 min-w-0">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
          Inclinação (Lean)
        </div>
        <div className="flex items-baseline gap-1.5 mt-0.5">
          <span
            className={`text-2xl font-black leading-none ${
              isWarning ? 'text-rose-300' : 'text-amber-300'
            }`}
          >
            {absDeg}°
          </span>
          <span
            className={`text-xs font-extrabold ${
              isWarning ? 'text-rose-200' : 'text-slate-300'
            }`}
          >
            {sideLabel}
          </span>
        </div>
        <div className="text-[10px] font-bold text-slate-400 mt-1 truncate">
          Máx: <span className="text-sky-300">{maxLeftDeg}°E</span> /{' '}
          <span className="text-amber-300">{maxRightDeg}°D</span>
        </div>
      </div>
    </div>
  );
};
