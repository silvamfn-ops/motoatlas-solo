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
    <div className="bg-slate-900/98 backdrop-blur-md text-white rounded-t-3xl p-4 shadow-2xl border-t-2 border-slate-700 space-y-3 z-[1000]">
      {/* Chips grandes para toque fácil com luvas */}
      <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
        {modos.map((m) => {
          const ativo = modoAtivo === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onChangeModo(m.id)}
              className={`flex items-center gap-2 px-4 py-3 rounded-2xl text-sm font-bold whitespace-nowrap transition-all min-h-[48px] ${
                ativo
                  ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/25'
                  : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700'
              }`}
            >
              <span className="text-base">{m.icon}</span>
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Cartão de explicação da IA + Meteorologia */}
      {modoAtivo === 'ia' && (
        <div className="bg-slate-800 border-2 border-amber-500/50 rounded-2xl p-3.5 space-y-2.5">
          {carregandoIA ? (
            <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-300 animate-pulse py-1">
              <span className="text-lg">✨</span>
              <span>A analisar trânsito, piso e meteorologia no percurso...</span>
            </div>
          ) : decisaoIA ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-amber-400 flex items-center gap-1.5">
                  ✨ {decisaoIA.etiqueta_curta}
                </span>
                {rotaSelecionada && (
                  <span className="text-xs font-bold text-slate-300 bg-slate-900 px-2.5 py-1 rounded-lg">
                    {rotaSelecionada.tempoEstimadoMin} min • {rotaSelecionada.distanciaKm} km
                  </span>
                )}
              </div>

              <p className="text-sm text-slate-100 leading-snug font-medium">
                {decisaoIA.justificacao}
              </p>

              {decisaoIA.clima_rota_escolhida && decisaoIA.clima_rota_escolhida.length > 0 && (
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {decisaoIA.clima_rota_escolhida.map((c, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-950/90 rounded-xl p-2 text-center border border-slate-700"
                    >
                      <div className="text-xs font-semibold text-slate-400 truncate">{c.ponto}</div>
                      <div className="text-xs font-extrabold text-white">{c.hora}</div>
                      <div className="text-sm font-extrabold text-amber-400">{c.temperaturaC}°C</div>
                      <div className="text-[11px] font-semibold text-slate-200 truncate">
                        {c.chuvaMm > 0 ? `🌧️ ${c.chuvaMm}mm` : `💨 ${c.ventoKmh}km/h`}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {decisaoIA.alertas_ativos?.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {decisaoIA.alertas_ativos.map((alerta, idx) => (
                    <span
                      key={idx}
                      className="text-xs font-bold bg-amber-500/20 text-amber-200 px-2.5 py-1 rounded-lg border border-amber-500/40"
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
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="min-w-0 flex-1">
            <div className="text-xl font-extrabold text-white flex items-baseline gap-2">
              <span>{rotaSelecionada.tempoEstimadoMin} min</span>
              <span className="text-sm font-semibold text-slate-300">
                ({rotaSelecionada.distanciaKm} km)
              </span>
            </div>
            <div className="text-sm font-medium text-slate-300 truncate">
              {rotaSelecionada.resumo}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onAbrirGoogleMaps}
              className="bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm px-4 py-3.5 rounded-2xl border-2 border-slate-600 transition-all min-h-[54px]"
            >
              Maps ↗
            </button>
            <button
              onClick={onIniciarNavegacao}
              className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-base px-6 py-3.5 rounded-2xl shadow-lg shadow-emerald-500/25 transition-all active:scale-95 min-h-[54px]"
            >
              Iniciar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
