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
    <div className="bg-slate-900/95 backdrop-blur-md text-white rounded-t-3xl p-4 shadow-2xl border-t border-slate-700/80 space-y-3 z-[1000]">
      {/* Chips de seleção rápida */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {modos.map((m) => {
          const ativo = modoAtivo === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onChangeModo(m.id)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                ativo
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <span>{m.icon}</span>
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Cartão de explicação da IA + Meteorologia ponto a ponto */}
      {modoAtivo === 'ia' && (
        <div className="bg-slate-800/90 border border-amber-500/40 rounded-2xl p-3 space-y-2">
          {carregandoIA ? (
            <div className="flex items-center gap-2 text-xs text-amber-300 animate-pulse py-1">
              <span>✨</span>
              <span>A cruzar trânsito, piso e meteorologia ao longo do percurso...</span>
            </div>
          ) : decisaoIA ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-400 flex items-center gap-1">
                  ✨ {decisaoIA.etiqueta_curta}
                </span>
                {rotaSelecionada && (
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    {rotaSelecionada.tempoEstimadoMin} min • {rotaSelecionada.distanciaKm} km
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-200 leading-relaxed">
                {decisaoIA.justificacao}
              </p>

              {/* Mini-timeline meteorológica do percurso */}
              {decisaoIA.clima_rota_escolhida && decisaoIA.clima_rota_escolhida.length > 0 && (
                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {decisaoIA.clima_rota_escolhida.map((c, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-900/90 rounded-lg p-1.5 text-center border border-slate-700/70"
                    >
                      <div className="text-[10px] text-slate-400 truncate">{c.ponto}</div>
                      <div className="text-[11px] font-bold text-white">{c.hora}</div>
                      <div className="text-[11px] text-amber-300">{c.temperaturaC}°C</div>
                      <div className="text-[9px] text-slate-300 truncate">
                        {c.chuvaMm > 0 ? `🌧️ ${c.chuvaMm}mm` : `💨 ${c.ventoKmh}km/h`}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {decisaoIA.alertas_ativos?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {decisaoIA.alertas_ativos.map((alerta, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] bg-amber-500/15 text-amber-200 px-2 py-0.5 rounded-md border border-amber-500/30"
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

      {/* Resumo da rota + Ações */}
      {rotaSelecionada && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="min-w-0 flex-1">
            <div className="text-lg font-bold text-white flex items-baseline gap-1.5">
              <span>{rotaSelecionada.tempoEstimadoMin} min</span>
              <span className="text-xs font-normal text-slate-400">
                ({rotaSelecionada.distanciaKm} km)
              </span>
            </div>
            <div className="text-xs text-slate-400 truncate">{rotaSelecionada.resumo}</div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onAbrirGoogleMaps}
              title="Abrir no Google Maps"
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs px-3 py-2.5 rounded-xl border border-slate-700 transition-all"
            >
              Maps ↗
            </button>
            <button
              onClick={onIniciarNavegacao}
              className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm px-5 py-2.5 rounded-xl shadow-lg shadow-emerald-500/20 transition-all active:scale-95"
            >
              Iniciar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
