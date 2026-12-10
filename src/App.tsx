import React, { useState, useEffect, useMemo } from 'react';
import { Navigation, Settings, LocateFixed, Search, X, ShieldAlert } from 'lucide-react';
import { MapView } from './components/MapView';
import { AiRouteSelector, ModoNavegacao } from './components/AiRouteSelector';
import {
  calcularRotasAlternativas,
  LocalPonto,
  pesquisarLocal,
  RotaCompleta,
} from './services/routingService';
import { avaliarRotasComIA, DecisaoRotaIA } from './services/aiRouteService';

export default function App() {
  // Chave Gemini guardada localmente no browser (sem necessidade de backend/Supabase)
  const [geminiKey, setGeminiKey] = useState<string>(
    () =>
      localStorage.getItem('gemini_api_key') ||
      import.meta.env.VITE_GEMINI_API_KEY ||
      ''
  );
  const [toleranciaMin, setToleranciaMin] = useState<number>(() =>
    Number(localStorage.getItem('ia_tolerancia_min') || 20)
  );
  const [mostrarDefinicoes, setMostrarDefinicoes] = useState(false);

  // Pontos A e B
  const [origem, setOrigem] = useState<LocalPonto | null>({
    nome: 'Lisboa (Centro)',
    lat: 38.7223,
    lng: -9.1393,
  });
  const [destino, setDestino] = useState<LocalPonto | null>(null);

  // Pesquisa
  const [queryOrigem, setQueryOrigem] = useState('Lisboa (Centro)');
  const [queryDestino, setQueryDestino] = useState('');
  const [sugestoes, setSugestoes] = useState<LocalPonto[]>([]);
  const [campoAtivo, setCampoAtivo] = useState<'origem' | 'destino' | null>(null);

  // Rotas e IA
  const [rotas, setRotas] = useState<RotaCompleta[]>([]);
  const [modoAtivo, setModoAtivo] = useState<ModoNavegacao>('ia');
  const [rotaManualId, setRotaManualId] = useState<string | null>(null);
  const [decisaoIA, setDecisaoIA] = useState<DecisaoRotaIA | null>(null);
  const [carregandoRotas, setCarregandoRotas] = useState(false);
  const [carregandoIA, setCarregandoIA] = useState(false);
  const [emNavegacao, setEmNavegacao] = useState(false);

  // Obter localização GPS atual do utilizador
  const usarLocalizacaoAtual = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const ponto: LocalPonto = {
          nome: 'A minha localização GPS',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setOrigem(ponto);
        setQueryOrigem(ponto.nome);
      },
      () => {
        alert('Não foi possível obter a localização GPS. Verifica as permissões do browser.');
      },
      { enableHighAccuracy: true }
    );
  };

  // Autocomplete de pesquisa
  useEffect(() => {
    const q = campoAtivo === 'origem' ? queryOrigem : queryDestino;
    if (!campoAtivo || q.length < 3 || q === 'A minha localização GPS') {
      setSugestoes([]);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await pesquisarLocal(q);
      setSugestoes(res);
    }, 350);
    return () => clearTimeout(timer);
  }, [queryOrigem, queryDestino, campoAtivo]);

  // Recalcular rotas + avaliação IA sempre que A ou B mudam
  useEffect(() => {
    if (!origem || !destino) return;

    let cancelado = false;
    setCarregandoRotas(true);
    setCarregandoIA(true);
    setRotaManualId(null);
    setEmNavegacao(false);

    calcularRotasAlternativas(origem, destino)
      .then(async (rotasCalculadas) => {
        if (cancelado) return;
        setRotas(rotasCalculadas);
        setCarregandoRotas(false);

        if (rotasCalculadas.length > 0) {
          const decisao = await avaliarRotasComIA(geminiKey, rotasCalculadas, {
            veiculo: 'mota',
            toleranciaDesvioMinutos: toleranciaMin,
          });
          if (!cancelado) {
            setDecisaoIA(decisao);
          }
        }
      })
      .finally(() => {
        if (!cancelado) {
          setCarregandoRotas(false);
          setCarregandoIA(false);
        }
      });

    return () => {
      cancelado = true;
    };
  }, [origem, destino, geminiKey, toleranciaMin]);

  // Determinar qual rota está ativa conforme o modo selecionado
  const rotaSelecionada = useMemo(() => {
    if (rotas.length === 0) return undefined;
    if (rotaManualId) {
      return rotas.find((r) => r.id === rotaManualId) || rotas[0];
    }
    if (modoAtivo === 'ia' && decisaoIA) {
      return rotas.find((r) => r.id === decisaoIA.rota_escolhida_id) || rotas[0];
    }
    if (modoAtivo === 'sem_portagens') {
      return rotas.find((r) => !r.temPortagens) || rotas[0];
    }
    if (modoAtivo === 'nacionais' && rotas.length > 1) {
      return rotas[1];
    }
    return [...rotas].sort((a, b) => a.tempoEstimadoMin - b.tempoEstimadoMin)[0];
  }, [rotas, modoAtivo, decisaoIA, rotaManualId]);

  const handleChangeModo = (novoModo: ModoNavegacao) => {
    setRotaManualId(null);
    setModoAtivo(novoModo);
  };

  const handleGuardarDefinicoes = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('gemini_api_key', geminiKey.trim());
    localStorage.setItem('ia_tolerancia_min', String(toleranciaMin));
    setMostrarDefinicoes(false);
  };

  const abrirNoGoogleMaps = () => {
    if (!origem || !destino) return;
    const avoidParam = rotaSelecionada && !rotaSelecionada.temPortagens ? '&avoid=tolls' : '';
    const url = `https://www.google.com/maps/dir/?api=1&origin=${origem.lat},${origem.lng}&destination=${destino.lat},${destino.lng}&travelmode=driving${avoidParam}`;
    window.open(url, '_blank');
  };

  return (
    <div className="relative w-screen h-screen flex flex-col bg-slate-950 overflow-hidden select-none">
      {/* Barra Superior de Navegação A -> B */}
      <div className="absolute top-3 left-3 right-3 z-[1000] space-y-2">
        <div className="bg-slate-900/95 backdrop-blur-md border border-slate-700/80 rounded-2xl p-3 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Navigation className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold tracking-wider uppercase text-slate-300">
                Navegação Solo • Copiloto IA
              </span>
            </div>
            <button
              onClick={() => setMostrarDefinicoes(true)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
              title="Definições da IA"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          {/* Campo Origem (A) */}
          <div className="relative flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
            <input
              type="text"
              value={queryOrigem}
              onFocus={() => setCampoAtivo('origem')}
              onChange={(e) => setQueryOrigem(e.target.value)}
              placeholder="Ponto de partida (A)..."
              className="w-full bg-slate-800/90 text-xs text-white placeholder-slate-400 rounded-xl px-3 py-2 border border-slate-700 focus:outline-none focus:border-amber-500"
            />
            <button
              onClick={usarLocalizacaoAtual}
              title="Usar GPS atual"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700 shrink-0"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          {/* Campo Destino (B) */}
          <div className="relative flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
            <div className="relative w-full">
              <input
                type="text"
                value={queryDestino}
                onFocus={() => setCampoAtivo('destino')}
                onChange={(e) => setQueryDestino(e.target.value)}
                placeholder="Para onde vais? (Destino B)..."
                className="w-full bg-slate-800/90 text-xs text-white placeholder-slate-400 rounded-xl pl-3 pr-8 py-2 border border-slate-700 focus:outline-none focus:border-amber-500"
              />
              {queryDestino ? (
                <button
                  onClick={() => {
                    setQueryDestino('');
                    setDestino(null);
                    setRotas([]);
                    setDecisaoIA(null);
                  }}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-2 pointer-events-none" />
              )}
            </div>
          </div>

          {/* Lista de Sugestões de Pesquisa */}
          {sugestoes.length > 0 && campoAtivo && (
            <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden divide-y divide-slate-700/70 shadow-2xl">
              {sugestoes.map((s, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    if (campoAtivo === 'origem') {
                      setOrigem(s);
                      setQueryOrigem(s.nome);
                    } else {
                      setDestino(s);
                      setQueryDestino(s.nome);
                    }
                    setSugestoes([]);
                    setCampoAtivo(null);
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-700 transition-colors truncate"
                >
                  📍 {s.nome}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mapa Interativo */}
      <div className="flex-1 w-full h-full">
        <MapView
          origem={origem}
          destino={destino}
          rotas={rotas}
          rotaAtivaId={rotaSelecionada?.id}
          onSelectRota={(id) => setRotaManualId(id)}
        />
      </div>

      {/* Indicador de carregamento de rotas */}
      {carregandoRotas && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[1000] bg-slate-900/95 border border-slate-700 px-4 py-2 rounded-full text-xs text-amber-400 shadow-xl animate-pulse">
          A calcular alternativas de percurso...
        </div>
      )}

      {/* Banner de Navegação Ativa */}
      {emNavegacao && rotaSelecionada && (
        <div className="bg-emerald-950/95 border-t border-emerald-500/40 p-4 z-[1000] flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
              Em curso • {modoAtivo === 'ia' ? 'Rota IA' : 'Rota Selecionada'}
            </div>
            <div className="text-sm font-bold text-white">
              {rotaSelecionada.tempoEstimadoMin} min restantes ({rotaSelecionada.distanciaKm} km)
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={abrirNoGoogleMaps}
              className="bg-emerald-500 text-slate-950 font-bold text-xs px-3.5 py-2 rounded-xl"
            >
              Guiar no Maps ↗
            </button>
            <button
              onClick={() => setEmNavegacao(false)}
              className="bg-slate-800 text-slate-200 font-semibold text-xs px-3 py-2 rounded-xl"
            >
              Terminar
            </button>
          </div>
        </div>
      )}

      {/* Painel Inferior com Seletor IA + Meteorologia */}
      {!emNavegacao && rotas.length > 0 && (
        <AiRouteSelector
          modoAtivo={modoAtivo}
          onChangeModo={handleChangeModo}
          decisaoIA={decisaoIA}
          carregandoIA={carregandoIA}
          rotaSelecionada={rotaSelecionada}
          onIniciarNavegacao={() => setEmNavegacao(true)}
          onAbrirGoogleMaps={abrirNoGoogleMaps}
        />
      )}

      {/* Modal de Definições (Chave Gemini & Preferências) */}
      {mostrarDefinicoes && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[2000] flex items-center justify-center p-4">
          <form
            onSubmit={handleGuardarDefinicoes}
            className="bg-slate-900 border border-slate-700 rounded-2xl p-5 w-full max-w-md space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                Configuração do Copiloto IA
              </h2>
              <button
                type="button"
                onClick={() => setMostrarDefinicoes(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Google Gemini API Key (opcional)
              </label>
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <p className="text-[11px] text-slate-400">
                Guardada apenas localmente no teu dispositivo (`localStorage`). Sem chave, a app usa
                análise meteorológica local automática via Open-Meteo.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Tolerância máxima de desvio para evitar mau tempo: {toleranciaMin} min
              </label>
              <input
                type="range"
                min={5}
                max={45}
                step={5}
                value={toleranciaMin}
                onChange={(e) => setToleranciaMin(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMostrarDefinicoes(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 text-slate-950"
              >
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
