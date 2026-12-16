import React from 'react';

interface LeanHorizonGaugeProps {
  leanDeg: number;
  maxLeftDeg: number;
  maxRightDeg: number;
  gLongitudinal?: number;
  gLateral?: number;
  speedKmh?: number;
  maxSpeedKmh?: number;
}

export const LeanHorizonGauge: React.FC<LeanHorizonGaugeProps> = ({
  leanDeg = 0,
  maxLeftDeg = 0,
  maxRightDeg = 0,
  gLongitudinal = 0,
  gLateral = 0,
  speedKmh = 0,
  maxSpeedKmh = 200,
}) => {
  // Arco graduado TFT de 240°
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const totalArc = circumference * arcFraction;
  const safeMax = Math.max(120, maxSpeedKmh);
  const clampedSpeed = Math.min(Math.max(speedKmh, 0), safeMax);
  const progress = clampedSpeed / safeMax;
  const strokeDashoffset = totalArc - progress * totalArc;

  const absLean = Math.abs(Math.round(leanDeg));
  const sideLabel = leanDeg < -1 ? 'E' : leanDeg > 1 ? 'D' : '';

  return (
    <div className="flex items-center gap-2.5 w-full">
      {/* Mostrador Circular TFT de Velocidade */}
      <div className="relative flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#090b0f] shadow-[inset_0_2px_12px_rgba(0,0,0,0.85)]">
        <svg className="h-full w-full -rotate-[210deg]" viewBox="0 0 110 110">
          {/* Trilho de fundo */}
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="7"
            strokeDasharray={`${totalArc} ${circumference}`}
            strokeLinecap="round"
          />
          {/* Arco Ativo Âmbar */}
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            stroke="url(#tftAmberGrad)"
            strokeWidth="7"
            strokeDasharray={`${totalArc} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-100 ease-out"
          />
          <defs>
            <linearGradient id="tftAmberGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#d97706" />
              <stop offset="60%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#fbbf24" />
            </linearGradient>
          </defs>
        </svg>

        {/* Valor Central */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span className="text-2xl sm:text-3xl font-black tracking-tight text-white leading-none tabular-nums">
            {Math.round(speedKmh)}
          </span>
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-widest text-amber-400 mt-0.5">
            km/h
          </span>
          <span className="text-[8px] font-bold text-zinc-500 mt-0.5 tabular-nums">
            MÁX {Math.round(maxSpeedKmh)}
          </span>
        </div>
      </div>

      {/* Cartão Compacto de Inclinação + Força G */}
      <div className="cockpit-card rounded-2xl flex-1 h-24 sm:h-28 p-2 sm:p-2.5 flex flex-col justify-between min-w-0">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-zinc-400">
            Incline
          </span>
          <span className="text-[9px] font-mono font-bold text-zinc-400 tabular-nums">
            {gLongitudinal >= 0 ? `+${gLongitudinal.toFixed(2)}` : gLongitudinal.toFixed(2)}G
          </span>
        </div>

        {/* Horizonte Artificial & Silhueta */}
        <div className="relative my-0.5 flex h-9 sm:h-10 items-center justify-center overflow-hidden rounded-lg bg-[#080a0e] border border-white/5">
          {/* Linha de Horizonte */}
          <div
            className="h-[1px] w-24 bg-white/15 transition-transform duration-100"
            style={{ transform: `rotate(${-leanDeg}deg)` }}
          />
          {/* Marcas de referência ±30° */}
          <div className="absolute inset-x-3 flex justify-between text-[8px] font-mono text-zinc-600 pointer-events-none">
            <span>30°</span>
            <span>30°</span>
          </div>
          {/* Indicador Central da Moto */}
          <div
            className="absolute flex flex-col items-center transition-transform duration-100"
            style={{ transform: `rotate(${leanDeg}deg)` }}
          >
            <div className="h-3.5 w-1 rounded-full bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.9)]" />
            <div className="mt-0.5 h-1.5 w-4 rounded-sm bg-zinc-200" />
          </div>
        </div>

        {/* Ângulo Atual e Máximos Esq/Dir */}
        <div className="flex items-baseline justify-between gap-1">
          <span className="text-xs sm:text-sm font-black text-amber-400 tabular-nums">
            {absLean}°{sideLabel}
          </span>
          <span className="text-[10px] font-extrabold text-zinc-300 tabular-nums">
            ▲ {Math.round(maxLeftDeg)}°/{Math.round(maxRightDeg)}°
          </span>
        </div>
      </div>
    </div>
  );
};
