import React from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  ArrowUpLeft,
  ArrowUpRight,
  RotateCcw,
  Flag,
  RefreshCw,
} from 'lucide-react';
import { FaixaVia } from '../services/routingService';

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
  if (tipoManobra === 'roundabout' || tipoManobra === 'rotary' || tipoManobra === 'exit roundabout') {
    return (
      <div className="relative flex items-center justify-center">
        <RefreshCw className={className} />
        {typeof saidaRotunda === 'number' && saidaRotunda > 0 && (
          <span className="absolute text-xs font-black text-white bg-slate-950/80 px-1 rounded">
            {saidaRotunda}
          </span>
        )}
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
