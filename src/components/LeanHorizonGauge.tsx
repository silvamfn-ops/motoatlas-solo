import React from 'react';

interface LeanHorizonGaugeProps {
  speed: number;
  leanAngle: number;
  maxLeanLeft?: number;
  maxLeanRight?: number;
  maxSpeed?: number;
}

export const LeanHorizonGauge: React.FC<LeanHorizonGaugeProps> = ({
  speed = 0,
  leanAngle = 0,
  maxLeanLeft = 0,
  maxLeanRight = 0,
  maxSpeed = 200,
}) => {
  // Cálculo do arco do velocímetro (240 graus de abertura, de -210° a +30°)
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const totalArc = circumference * arcFraction;
  const clampedSpeed = Math.min(Math.max(speed, 0), maxSpeed);
  const progress = clampedSpeed / maxSpeed;
  const strokeDashoffset = totalArc - progress * totalArc;

  const absLean = Math.abs(Math.round(leanAngle));
  const leanDirection = leanAngle < -1 ? 'E' : leanAngle > 1 ? 'D' : '';

  return (
    <div className="flex items-center gap-3">
      {/* Mostrador Circular de Velocidade (Estilo TFT) */}
      <div className="relative flex h-28 w-28 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#0d1015]/95 shadow-inner">
        <svg className="h-full w-full -rotate-[210deg]" viewBox="0 0 110 110">
          {/* Arco de Fundo */}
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
          {/* Arco de Progresso Âmbar */}
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            stroke="url(#amberGaugeGrad)"
            strokeWidth="7"
            strokeDasharray={`${totalArc} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-150 ease-out"
          />
          <defs>
            <linearGradient id="amberGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#d97706" />
              <stop offset="65%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#fbbf24" />
            </linearGradient>
          </defs>
        </svg>

        {/* Leitura Digital Central */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span className="text-3xl font-extrabold tracking-tight text-white tabular-nums">
            {Math.round(speed)}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-amber-400/90">
            km/h
          </span>
        </div>
      </div>

      {/* Cartão Compacto de Inclinação (Lean Angle) */}
      <div className="cockpit-card flex h-28 min-w-[108px] flex-col justify-between p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Incline
          </span>
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b]" />
        </div>

        {/* Horizonte Artificial + Silhueta Dinâmica */}
        <div className="relative my-1 flex h-10 items-center justify-center overflow-hidden rounded-md bg-black/40">
          {/* Linha de Horizonte */}
          <div
            className="h-[1px] w-20 bg-white/15 transition-transform duration-150"
            style={{ transform: `rotate(${-leanAngle}deg)` }}
          />
          {/* Indicador Central da Moto */}
          <div
            className="absolute flex flex-col items-center transition-transform duration-150"
            style={{ transform: `rotate(${leanAngle}deg)` }}
          >
            <div className="h-4 w-1 rounded-full bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.8)]" />
            <div className="mt-0.5 h-1.5 w-4 rounded-sm bg-zinc-300" />
          </div>
        </div>

        {/* Ângulo Atual e Máximos */}
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-bold text-amber-400 tabular-nums">
            {absLean}°{leanDirection}
          </span>
          <span className="text-[10px] font-medium text-zinc-400 tabular-nums">
            {Math.round(maxLeanLeft)}°/{Math.round(maxLeanRight)}°
          </span>
        </div>
      </div>
    </div>
  );
};
