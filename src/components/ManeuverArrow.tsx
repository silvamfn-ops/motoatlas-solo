import React from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  ArrowUpLeft,
  ArrowUpRight,
  RotateCcw,
  Flag,
} from 'lucide-react';
import { FaixaVia, isManobraRotunda } from '../services/routingService';

interface ManeuverArrowProps {
  tipoManobra?: string;
  modificador?: string;
  saidaRotunda?: number;
  className?: string;
  strokeWidth?: number;
  corDestaqueRotunda?: string;
}

export const ManeuverArrow: React.FC<ManeuverArrowProps> = ({
  tipoManobra,
  modificador,
  saidaRotunda,
  className = 'w-7 h-7 text-sky-300',
  strokeWidth = 2.5,
  corDestaqueRotunda = '#fbbf24',
}) => {
  if (tipoManobra === 'arrive') {
    return <Flag className={className} strokeWidth={strokeWidth} />;
  }

  if (isManobraRotunda(tipoManobra, modificador)) {
    const exitNum = typeof saidaRotunda === 'number' && saidaRotunda > 0 ? saidaRotunda : 2;
    let rotationDeg = 0;
    if (exitNum === 1) rotationDeg = 90;
    else if (exitNum === 2) rotationDeg = 0;
    else if (exitNum === 3) rotationDeg = -90;
    else if (exitNum >= 4) rotationDeg = 180;

    const isBold = strokeWidth >= 3.2;

    return (
      <div className="relative flex items-center justify-center w-full h-full">
        <svg
          viewBox="0 0 64 64"
          className={`${className} overflow-visible`}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M32 61 V47"
            stroke="currentColor"
            strokeWidth={isBold ? 7.5 : 5.5}
            strokeLinecap="round"
          />
          <circle
            cx="32"
            cy="32"
            r="14.5"
            stroke="currentColor"
            strokeWidth={isBold ? 7 : 5}
            strokeOpacity={isBold ? '1' : '0.85'}
          />
          <g transform={`rotate(${rotationDeg} 32 32)`}>
            <path
              d="M32 17.5 V4"
              stroke={corDestaqueRotunda}
              strokeWidth={isBold ? 8 : 6}
              strokeLinecap="round"
            />
            <path
              d="M23.5 12 L32 3.5 L40.5 12"
              stroke={corDestaqueRotunda}
              strokeWidth={isBold ? 7.5 : 5.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>

        <span className="absolute inset-0 flex items-center justify-center text-base sm:text-xl font-black text-white drop-shadow-[0_2px_4px_rgba(0,0,0,1)] pointer-events-none">
          {typeof saidaRotunda === 'number' && saidaRotunda > 0 ? saidaRotunda : 'O'}
        </span>
      </div>
    );
  }

  if (modificador?.includes('uturn')) {
    return <RotateCcw className={className} strokeWidth={strokeWidth} />;
  }
  if (modificador?.includes('slight left')) {
    return <ArrowUpLeft className={className} strokeWidth={strokeWidth} />;
  }
  if (modificador?.includes('slight right')) {
    return <ArrowUpRight className={className} strokeWidth={strokeWidth} />;
  }
  if (modificador?.includes('left')) {
    return <CornerUpLeft className={className} strokeWidth={strokeWidth} />;
  }
  if (modificador?.includes('right')) {
    return <CornerUpRight className={className} strokeWidth={strokeWidth} />;
  }
  return <ArrowUp className={className} strokeWidth={strokeWidth} />;
};

interface LaneGuidanceBarProps {
  faixas?: FaixaVia[];
  grande?: boolean;
  corAtivaHex?: string;
}

export const LaneGuidanceBar: React.FC<LaneGuidanceBarProps> = ({
  faixas,
  grande = false,
  corAtivaHex,
}) => {
  if (!faixas || faixas.length <= 1) return null;

  const renderIconeFaixa = (dir: FaixaVia['direcao'], ativa: boolean) => {
    const cls = `${grande ? 'w-8 h-8' : 'w-4 h-4'} ${
      ativa ? 'stroke-[3.5]' : 'text-slate-600 stroke-[2]'
    }`;
    const style = ativa && corAtivaHex ? { color: corAtivaHex } : undefined;

    switch (dir) {
      case 'left':
        return <CornerUpLeft className={cls} style={style} />;
      case 'slight left':
        return <ArrowUpLeft className={cls} style={style} />;
      case 'right':
        return <CornerUpRight className={cls} style={style} />;
      case 'slight right':
        return <ArrowUpRight className={cls} style={style} />;
      case 'uturn':
        return <RotateCcw className={cls} style={style} />;
      default:
        return <ArrowUp className={cls} style={style} />;
    }
  };

  return (
    <div
      className={`inline-flex items-center divide-x divide-zinc-700 bg-zinc-950 border-2 border-zinc-700 rounded-xl overflow-hidden ${
        grande ? 'px-2.5 py-1.5' : 'px-1 py-0.5'
      }`}
      title="Antevisão de Faixas (Lane Guidance)"
    >
      {faixas.map((f, idx) => (
        <div
          key={idx}
          className={`flex items-center justify-center ${
            grande ? 'px-3.5 py-1' : 'px-2 py-0.5'
          } ${f.ativa ? 'bg-white/10' : ''}`}
        >
          {renderIconeFaixa(f.direcao, f.ativa)}
        </div>
      ))}
    </div>
  );
};
