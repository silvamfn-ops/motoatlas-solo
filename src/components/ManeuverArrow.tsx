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
}

export const ManeuverArrow: React.FC<ManeuverArrowProps> = ({
  tipoManobra,
  modificador,
  saidaRotunda,
  className = 'w-7 h-7 text-sky-300',
}) => {
  if (tipoManobra === 'arrive') {
    return <Flag className={className} />;
  }

  if (isManobraRotunda(tipoManobra, modificador)) {
    // Calcular ângulo visual da seta de saída conforme o número da saída (sentido anti-horário em Portugal)
    const exitNum = typeof saidaRotunda === 'number' && saidaRotunda > 0 ? saidaRotunda : 2;
    let rotationDeg = 0; // 2.ª saída = em frente (0 deg)
    if (exitNum === 1) rotationDeg = 90; // 1.ª saída = direita
    else if (exitNum === 2) rotationDeg = 0; // 2.ª saída = frente
    else if (exitNum === 3) rotationDeg = -90; // 3.ª saída = esquerda
    else if (exitNum >= 4) rotationDeg = 180; // 4.ª+ saída = inversão

    return (
      <div className="relative flex items-center justify-center w-full h-full">
        <svg
          viewBox="0 0 64 64"
          className={`${className} overflow-visible`}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Haste de entrada inferior */}
          <path
            d="M32 60 V46"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
          />
          {/* Anel circular da rotunda */}
          <circle
            cx="32"
            cy="32"
            r="14"
            stroke="currentColor"
            strokeWidth="4.5"
            strokeOpacity="0.85"
          />
          {/* Seta direcional de saída */}
          <g transform={`rotate(${rotationDeg} 32 32)`}>
            <path
              d="M32 18 V5"
              stroke="#fbbf24"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <path
              d="M25 11 L32 4 L39 11"
              stroke="#fbbf24"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>

        {/* Número da saída no centro da rotunda */}
        <span className="absolute inset-0 flex items-center justify-center text-[13px] sm:text-base font-black text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] pointer-events-none">
          {typeof saidaRotunda === 'number' && saidaRotunda > 0 ? saidaRotunda : 'O'}
        </span>
      </div>
    );
  }

  if (modificador?.includes('uturn')) {
    return <RotateCcw className={className} />;
  }
  if (modificador?.includes('slight left')) {
    return <ArrowUpLeft className={className} />;
  }
  if (modificador?.includes('slight right')) {
    return <ArrowUpRight className={className} />;
  }
  if (modificador?.includes('left')) {
    return <CornerUpLeft className={className} />;
  }
  if (modificador?.includes('right')) {
    return <CornerUpRight className={className} />;
  }
  return <ArrowUp className={className} />;
};

interface LaneGuidanceBarProps {
  faixas?: FaixaVia[];
  grande?: boolean;
}

export const LaneGuidanceBar: React.FC<LaneGuidanceBarProps> = ({
  faixas,
  grande = false,
}) => {
  if (!faixas || faixas.length <= 1) return null;

  const renderIconeFaixa = (dir: FaixaVia['direcao'], ativa: boolean) => {
    const cls = `${grande ? 'w-7 h-7' : 'w-4 h-4'} ${
      ativa
        ? 'text-white stroke-[3] drop-shadow-[0_0_6px_rgba(255,255,255,0.85)]'
        : 'text-slate-500/70 stroke-[2]'
    }`;

    switch (dir) {
      case 'left':
        return <CornerUpLeft className={cls} />;
      case 'slight left':
        return <ArrowUpLeft className={cls} />;
      case 'right':
        return <CornerUpRight className={cls} />;
      case 'slight right':
        return <ArrowUpRight className={cls} />;
      case 'uturn':
        return <RotateCcw className={cls} />;
      default:
        return <ArrowUp className={cls} />;
    }
  };

  return (
    <div
      className={`inline-flex items-center divide-x divide-slate-700/80 bg-black/75 border border-slate-600/80 rounded-xl overflow-hidden ${
        grande ? 'px-2 py-1.5' : 'px-1 py-0.5'
      }`}
      title="Antevisão de Faixas (Lane Guidance)"
    >
      {faixas.map((f, idx) => (
        <div
          key={idx}
          className={`flex items-center justify-center ${
            grande ? 'px-3 py-1' : 'px-2 py-0.5'
          } ${f.ativa ? 'bg-sky-500/25' : ''}`}
        >
          {renderIconeFaixa(f.direcao, f.ativa)}
        </div>
      ))}
    </div>
  );
};
