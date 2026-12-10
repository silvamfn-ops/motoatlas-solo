import React from 'react';
import { DecisaoRotaIA } from '../services/aiRouteService';
import { RotaCompleta } from '../services/routingService';

export type ModoNavegacao = 'ia' | 'rapida' | 'sem_portagens' | 'nacionais';

interface AiRouteSelectorProps {
  modoAtivo: ModoNavegacao;
  onChangeModo: (modo: ModoNavegacao) => void;
  decisaoIA: DecisaoRotaIA | null;
  carregandoIA: boolean;
  rotaSelecionada?: RotaCompleta;
  onIniciarNavegacao: () => void;
  onAbrirGoogleMaps: () => void;
}

export const AiRouteSelector: React.FC<AiRouteSelectorProps> = ({
  modoAtivo,
  onChangeModo,
  decisaoIA,
  carregandoIA,
  rotaSelecionada,
  onIniciarNavegacao,
  onAbrirGoogleMaps,
}) => {
  const modos: Array<{ id: ModoNavegacao; label: string; icon: string }> = [
    { id: 'ia', label: 'IA Recomendada', icon: '✨' },
    { id: 'rapida', label: 'Mais Rápida', icon: '⚡' },
    { id: 'sem_portagens', label: 'Sem Portagens', icon: '💶' },
    { id: 'nacionais', label: 'Alternativa', icon: '🛣️' },
  ];

  return (
    <div className="bg-slate-900 text-white p-3.5 flex flex-col justify-between h-full overflow-y-auto space-y-3">
      {/* Chips em grelha 2x2 no split-screen landscape para caberem sem scroll horizontal */}
      <div className="grid grid-cols-2 gap-2">
        {modos.map((m) => {
          const ativo = modoAtivo === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onChangeModo(m.id)}
              className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all min-h-[46px] ${
                ativo
                  ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/25'
                  : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700'
              }`}
            >
              <span>{m.icon}</span>
              <span className="truncate">{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Cartão de explicação da IA + Meteorologia */}
      {modoAtivo === 'ia' && (
        <div className="bg-slate-800 border-2 border-amber-500/50 rounded-2xl p-3 space-y-2">
          {carregandoIA ? (
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-300 animate-pulse py-1">
              <span>✨</span>
              <span>A analisar trânsito e meteorologia...</span>
            </div>
          ) : decisaoIA ? (
            <>
              <div className="text-xs sm:text-sm font-extrabold text-amber-400">
                ✨ {decisaoIA.etiqueta_curta}
              </div>

              <p className="text-xs sm:text-sm text-slate-100 leading-snug font-medium">
                {decisaoIA.justificacao}
              </p>

              {decisaoIA.clima_rota_escolhida && decisaoIA.clima_rota_escolhida.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {decisaoIA.clima_rota_escolhida.map((c, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-950/90 rounded-lg p-1.5 text-center border border-slate-700"
                    >
                      <div className="text-[10px] font-bold text-slate-400 truncate">{c.ponto}</div>
                      <div className="text-[11px] font-extrabold text-white">{c.hora}</div>
                      <div className="text-xs font-extrabold text-amber-400">{c.temperaturaC}°C</div>
                      <div className="text-[10px] font-semibold text-slate-200 truncate">
                        {c.chuvaMm > 0 ? `🌧️${c.chuvaMm}mm` : `💨${c.ventoKmh}km/h`}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {decisaoIA.alertas_ativos?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {decisaoIA.alertas_ativos.map((alerta, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] font-bold bg-amber-500/20 text-amber-200 px-2 py-0.5 rounded-md border border-amber-500/40"
                    >
                      ⚠️ {alerta}
                    </span>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* Resumo da rota + Botões grandes de ação */}
      {rotaSelecionada && (
        <div className="space-y-2.5 pt-1 mt-auto">
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
            <div className="text-lg sm:text-xl font-extrabold text-white flex items-baseline gap-2">
              <span>{rotaSelecionada.tempoEstimadoMin} min</span>
              <span className="text-sm font-semibold text-slate-300">
                ({rotaSelecionada.distanciaKm} km)
              </span>
            </div>
            <div className="text-xs font-medium text-slate-300 truncate">
              {rotaSelecionada.resumo}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onAbrirGoogleMaps}
              className="bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm px-3 py-3 rounded-xl border-2 border-slate-600 transition-all min-h-[50px]"
            >
              Maps ↗
            </button>
            <button
              onClick={onIniciarNavegacao}
              className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-base px-4 py-3 rounded-xl shadow-lg shadow-emerald-500/25 transition-all active:scale-95 min-h-[50px]"
            >
              Iniciar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
