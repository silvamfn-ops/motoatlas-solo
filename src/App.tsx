import React, { useState, useEffect, useMemo } from 'react';
import {
  Navigation,
  Settings,
  LocateFixed,
  Search,
  X,
  Plus,
  MapPin,
  Upload,
  Volume2,
  VolumeX,
  ArrowLeft,
  Compass,
  Power,
} from 'lucide-react';
import { FreeRideView } from './components/FreeRideView';
import { AiRouteSelector, ModoNavegacao } from './components/AiRouteSelector';
import {
  calcularRotasAlternativas,
  LocalPonto,
  pesquisarLocal,
  RotaCompleta,
} from './services/routingService';
import { avaliarRotasComIA, DecisaoRotaIA } from './services/aiRouteService';

const LOCAIS_INICIAIS: LocalPonto[] = [
  {
    nome: 'Avenida do Parque',
    subtitulo: 'Avenida do Parque, Rinchoa',
    lat: 38.7845,
    lng: -9.3358,
  },
  {
    nome: 'Largo do Carmo',
    subtitulo: 'Largo do Carmo, Sacavém',
    lat: 38.7912,
    lng: -9.1065,
  },
];

export default function App() {
  // Configurações guardadas no localStorage
  const [geminiKey, setGeminiKey] = useState<string>(
    () =>
      localStorage.getItem('gemini_api_key') ||
      import.meta.env.VITE_GEMINI_API_KEY ||
      ''
  );
  const [toleranciaDesvioMin, setToleranciaDesvioMin] = useState<number>(() =>
    Number(localStorage.getItem('ia_tolerancia_min') || 20)
  );
  const [excessoVelocidade, setExcessoVelocidade] = useState<number>(() =>
    Number(localStorage.getItem('excesso_velocidade_kmh') || 10)
  );
  const [iaAtiva, setIaAtiva] = useState<boolean>(true);
  const [vozAtiva, setVozAtiva] = useState<boolean>(true);

  // Locais Predefinidos
  const [locaisSalvos, setLocaisSalvos] = useState<LocalPonto[]>(() => {
    try {
      const saved = localStorage.getItem('motoatlas_locais_salvos');
      return saved ? JSON.parse(saved) : LOCAIS_INICIAIS;
    } catch {
      return LOCAIS_INICIAIS;
    }
  });
  const [novoLocalQuery, setNovoLocalQuery] = useState('');
  const [adicionandoLocal, setAdicionandoLocal] = useState(false);

  // Navegação e Vistas ('home' | 'pesquisa_ab' | 'mapa_rota' | 'definicoes')
  const [ecraAtivo, setEcraAtivo] = useState<'home' | 'pesquisa_ab' | 'mapa_rota' | 'definicoes'>('home');
  const [origem, setOrigem] = useState<LocalPonto | null>({
    nome: 'Avenida do Parque, Rinchoa',
    lat: 38.7845,
    lng: -9.3358,
  });
  const [destino, setDestino] = useState<LocalPonto | null>(null);

  // Pesquisa de Morada / Local
  const [queryPesquisa, setQueryPesquisa] = useState('');
  const [sugestoesPesquisa, setSugestoesPesquisa] = useState<LocalPonto[]>([]);
  const [aPesquisar, setAPesquisar] = useState(false);
  const [marcarNoMapaAtivo, setMarcarNoMapaAtivo] = useState(false);

  // Rotas e Decisão IA
  const [rotas, setRotas] = useState<RotaCompleta[]>([]);
  const [modoAtivo, setModoAtivo] = useState<ModoNavegacao>('ia');
  const [rotaManualId, setRotaManualId] = useState<string | null>(null);
  const [decisaoIA, setDecisaoIA] = useState<DecisaoRotaIA | null>(null);
  const [carregandoRotas, setCarregandoRotas] = useState(false);
  const [carregandoIA, setCarregandoIA] = useState(false);
  const [emNavegacao, setEmNavegacao] = useState(false);

  // Guardar locais predefinidos sempre que mudam
  useEffect(() => {
    localStorage.setItem('motoatlas_locais_salvos', JSON.stringify(locaisSalvos));
  }, [locaisSalvos]);

  // Tentar obter GPS atual ao iniciar
  const atualizarGPS = (silencioso = false) => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOrigem({
          nome: 'Posição GPS Atual',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        if (!silencioso) {
          alert('Não foi possível obter o sinal GPS. Verifica as permissões do navegador.');
        }
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  useEffect(() => {
    atualizarGPS(true);
  }, []);

  // Executar pesquisa de morada (botão Procurar ou Enter)
  const handleExecutarPesquisa = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!queryPesquisa.trim()) return;
    setAPesquisar(true);
    const res = await pesquisarLocal(queryPesquisa);
    setSugestoesPesquisa(res);
    setAPesquisar(false);
  };

  // Adicionar novo local predefinido
  const handleAdicionarLocalPredefinido = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoLocalQuery.trim()) return;
    setAdicionandoLocal(true);
    const res = await pesquisarLocal(novoLocalQuery);
    setAdicionandoLocal(false);
    if (res.length > 0) {
      setLocaisSalvos((prev) => [res[0], ...prev]);
      setNovoLocalQuery('');
    } else {
      alert('Local não encontrado. Tenta incluir a localidade (ex: Sintra, Lisboa).');
    }
  };

  // Iniciar cálculo de rotas A -> B para um destino escolhido
  const iniciarTrajetoParaDestino = (dest: LocalPonto) => {
    setDestino(dest);
    setMarcarNoMapaAtivo(false);
    setEcraAtivo('mapa_rota');
  };

  // Calcular rotas + análise IA sempre que destino muda
  useEffect(() => {
    if (!origem || !destino) return;

    let cancelado = false;
    setCarregandoRotas(true);
    setCarregandoIA(true);
    setRotaManualId(null);
    setEmNavegacao(false);
    setModoAtivo(iaAtiva ? 'ia' : 'rapida');

    calcularRotasAlternativas(origem, destino)
      .then(async (rotasCalculadas) => {
        if (cancelado) return;
        setRotas(rotasCalculadas);
        setCarregandoRotas(false);

        if (rotasCalculadas.length > 0) {
          const decisao = await avaliarRotasComIA(geminiKey, rotasCalculadas, {
            veiculo: 'mota',
            toleranciaDesvioMinutos: toleranciaDesvioMin,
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
  }, [origem, destino, geminiKey, toleranciaDesvioMin, iaAtiva]);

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

  const abrirNoGoogleMaps = () => {
    if (!origem || !destino) return;
    const avoidParam = rotaSelecionada && !rotaSelecionada.temPortagens ? '&avoid=tolls' : '';
    const url = `https://www.google.com/maps/dir/?api=1&origin=${origem.lat},${origem.lng}&destination=${destino.lat},${destino.lng}&travelmode=driving${avoidParam}`;
    window.open(url, '_blank');
  };

  // ============================================================================
  // ECRÃ 1: PAINEL PRINCIPAL MOTOATLAS SOLO (OTIMIZADO PARA LANDSCAPE & LUVAS)
  // ============================================================================
  if (ecraAtivo === 'home') {
    return (
      <div className="min-h-screen w-screen bg-slate-950 text-white p-3 sm:p-4 flex flex-col justify-between overflow-y-auto">
        {/* Cabeçalho Superior */}
        <header className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center">
              <Compass className="w-6 h-6 text-sky-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                  MotoAtlas Solo
                </h1>
                <span className="text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 rounded-full">
                  ● Online
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">
                GPS Individual • GPX • Radares & Copiloto IA
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setEcraAtivo('definicoes')}
              className="h-12 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold text-sm flex items-center gap-1.5"
              title="Definições IA"
            >
              <Settings className="w-5 h-5 text-amber-400" />
              <span className="hidden sm:inline">Config IA</span>
            </button>
            <span className="text-xs font-bold text-slate-400 px-1">v1.2.1</span>
            <button
              onClick={() => window.location.reload()}
              className="h-12 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center gap-1.5 shadow-lg"
            >
              <Power className="w-4 h-4" />
              <span>Encerrar</span>
            </button>
          </div>
        </header>

        {/* Grelha Principal (2 Colunas em Landscape para aproveitar largura do ecrã na mota) */}
        <main className="grid grid-cols-1 md:grid-cols-12 gap-4 my-auto py-2">
          {/* Coluna Esquerda (7 cols): Ir de Ponto A -> B + Locais Predefinidos */}
          <div className="md:col-span-7 space-y-4">
            {/* Cartão Grande A -> B */}
            <div className="bg-gradient-to-r from-sky-700 to-blue-600 rounded-2xl p-4 shadow-xl border border-sky-400/40 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2">
                  <Navigation className="w-6 h-6 text-amber-300 shrink-0" />
                  <span>Ir de Ponto A → B</span>
                </div>
                <div className="text-xs sm:text-sm text-sky-100 font-medium mt-0.5 truncate">
                  IA Inteligente, Autoestrada, Sem Portagens ou Nacionais
                </div>
              </div>

              <button
                onClick={() => {
                  setSugestoesPesquisa([]);
                  setQueryPesquisa('');
                  setEcraAtivo('pesquisa_ab');
                }}
                className="bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-base px-5 py-3.5 rounded-xl shadow-lg shrink-0 min-h-[54px] active:scale-95 transition-transform"
              >
                Traçar Rota
              </button>
            </div>

            {/* Locais Predefinidos (com input escuro de alto contraste!) */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-3">
              <form onSubmit={handleAdicionarLocalPredefinido} className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400 shrink-0">
                  ★ Locais
                </span>
                <input
                  type="text"
                  value={novoLocalQuery}
                  onChange={(e) => setNovoLocalQuery(e.target.value)}
                  placeholder="Adicionar morada rápida..."
                  className="flex-1 rounded-xl px-3.5 py-2.5 text-base"
                />
                <button
                  type="submit"
                  disabled={adicionandoLocal}
                  className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm px-4 py-3 rounded-xl flex items-center gap-1 shrink-0 min-h-[50px]"
                >
                  <Plus className="w-5 h-5" />
                  <span>{adicionandoLocal ? '...' : 'Adicionar'}</span>
                </button>
              </form>

              {/* Botões grandes dos locais guardados */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {locaisSalvos.map((local, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between bg-slate-800 hover:bg-slate-700/90 border border-slate-700 rounded-xl overflow-hidden"
                  >
                    <button
                      onClick={() => iniciarTrajetoParaDestino(local)}
                      className="flex-1 text-left px-3.5 py-3 min-h-[54px] min-w-0"
                    >
                      <div className="text-sm font-extrabold text-white truncate flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>{local.nome}</span>
                      </div>
                      {local.subtitulo && (
                        <div className="text-xs text-slate-300 truncate pl-5">
                          {local.subtitulo}
                        </div>
                      )}
                    </button>
                    <button
                      onClick={() =>
                        setLocaisSalvos((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remover local"
                      className="px-3.5 py-4 text-slate-400 hover:text-rose-400 hover:bg-slate-900/50 border-l border-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Coluna Direita (5 cols): Controlos de Radar/IA/Voz & Rotas GPX */}
          <div className="md:col-span-5 space-y-4">
            {/* Painel Excesso / IA / Voz (com select escuro legível!) */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <label className="text-sm font-extrabold text-slate-200">
                  Excesso Radar:
                </label>
                <select
                  value={excessoVelocidade}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setExcessoVelocidade(val);
                    localStorage.setItem('excesso_velocidade_kmh', String(val));
                  }}
                  className="rounded-xl px-4 py-2 text-base font-extrabold min-w-[130px]"
                >
                  <option value={0}>0 km/h</option>
                  <option value={5}>+5 km/h</option>
                  <option value={10}>+10 km/h</option>
                  <option value={15}>+15 km/h</option>
                  <option value={20}>+20 km/h</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => setIaAtiva(!iaAtiva)}
                  className={`min-h-[52px] rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 border-2 transition-all ${
                    iaAtiva
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  <span>✨ IA {iaAtiva ? 'Ativa ✓' : 'Off'}</span>
                </button>

                <button
                  onClick={() => setVozAtiva(!vozAtiva)}
                  className={`min-h-[52px] rounded-xl font-extrabold text-sm flex items-center justify-center gap-2 border-2 transition-all ${
                    vozAtiva
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                >
                  {vozAtiva ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                  <span>Voz {vozAtiva ? 'On' : 'Off'}</span>
                </button>
              </div>
            </div>

            {/* Painel Rotas GPX */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold uppercase text-slate-200">
                  Rotas GPX (0)
                </span>
                <label className="bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm px-4 py-3 rounded-xl cursor-pointer flex items-center gap-2 min-h-[48px]">
                  <Upload className="w-4 h-4" />
                  <span>Carregar .GPX</span>
                  <input type="file" accept=".gpx" className="hidden" />
                </label>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Carrega um ficheiro <strong className="text-slate-200">.gpx</strong> para navegar
                Turn-by-Turn com aviso de radares e meteorologia.
              </p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // ECRÃ 2: PESQUISAR MORADA / LOCAL (ALTO CONTRASTE E TAMANHO PARA LUVAS)
  // ============================================================================
  if (ecraAtivo === 'pesquisa_ab') {
    return (
      <div className="min-h-screen w-screen bg-slate-950 text-white p-3 sm:p-5 flex flex-col gap-3 overflow-y-auto">
        {/* Barra de topo com botões grandes */}
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => setEcraAtivo('home')}
            className="h-12 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-extrabold text-sm flex items-center gap-2"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Voltar</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setMarcarNoMapaAtivo(true);
                setEcraAtivo('mapa_rota');
              }}
              className="h-12 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border-2 border-amber-500/60 text-amber-300 font-extrabold text-sm flex items-center gap-2"
            >
              <MapPin className="w-5 h-5" />
              <span>Marcar no Mapa</span>
            </button>
          </div>
        </div>

        {/* Formulário de Pesquisa com Input Escuro de Alto Contraste */}
        <form onSubmit={handleExecutarPesquisa} className="flex gap-2.5">
          <div className="relative flex-1">
            <input
              type="text"
              autoFocus
              value={queryPesquisa}
              onChange={(e) => setQueryPesquisa(e.target.value)}
              placeholder="Escreve a morada, café, serra ou localidade..."
              className="w-full h-14 rounded-2xl pl-4 pr-11 text-lg font-bold"
            />
            {queryPesquisa && (
              <button
                type="button"
                onClick={() => {
                  setQueryPesquisa('');
                  setSugestoesPesquisa([]);
                }}
                className="absolute right-3 top-3.5 text-slate-400 hover:text-white p-1"
              >
                <X className="w-6 h-6" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={aPesquisar}
            className="h-14 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-base flex items-center gap-2 shadow-lg shrink-0"
          >
            <Search className="w-5 h-5" />
            <span>{aPesquisar ? 'A procurar...' : 'Procurar'}</span>
          </button>
        </form>

        {/* Resultados da pesquisa em cartões grandes fáceis de tocar com luvas */}
        {sugestoesPesquisa.length > 0 ? (
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Resultados encontrados (toca para calcular rota IA):
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {sugestoesPesquisa.map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => iniciarTrajetoParaDestino(item)}
                  className="text-left bg-slate-900 hover:bg-slate-800 border-2 border-slate-700 hover:border-amber-500 rounded-2xl p-4 transition-all min-h-[64px]"
                >
                  <div className="text-base font-extrabold text-white flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-amber-400 shrink-0" />
                    <span className="truncate">{item.nome}</span>
                  </div>
                  {item.subtitulo && (
                    <div className="text-xs font-medium text-slate-300 mt-1 pl-7 truncate">
                      {item.subtitulo}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Atalhos rápidos para os Locais Predefinidos */
          <div className="space-y-2 pt-1">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Ou escolhe um local guardado:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {locaisSalvos.map((local, idx) => (
                <button
                  key={idx}
                  onClick={() => iniciarTrajetoParaDestino(local)}
                  className="text-left bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-2xl p-3.5 min-h-[58px]"
                >
                  <div className="text-sm font-extrabold text-amber-300">★ {local.nome}</div>
                  {local.subtitulo && (
                    <div className="text-xs text-slate-300 truncate">{local.subtitulo}</div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // ECRÃ 3: DEFINIÇÕES DO COPILOTO IA
  // ============================================================================
  if (ecraAtivo === 'definicoes') {
    return (
      <div className="min-h-screen w-screen bg-slate-950 text-white p-4 flex items-center justify-center">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.setItem('gemini_api_key', geminiKey.trim());
            localStorage.setItem('ia_tolerancia_min', String(toleranciaDesvioMin));
            setEcraAtivo('home');
          }}
          className="bg-slate-900 border-2 border-slate-700 rounded-3xl p-5 w-full max-w-lg space-y-4 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-white">✨ Configuração do Copiloto IA</h2>
            <button
              type="button"
              onClick={() => setEcraAtivo('home')}
              className="p-2 rounded-xl bg-slate-800 text-slate-300"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-bold text-slate-200">
              Google Gemini API Key (opcional)
            </label>
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full rounded-xl px-4 py-3 text-base"
            />
            <p className="text-xs text-slate-400">
              Guardada apenas localmente no dispositivo. Sem chave, a app usa a análise
              meteorológica automática via Open-Meteo.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-bold text-slate-200">
              Desvio máximo aceitável para evitar chuva/vento: {toleranciaDesvioMin} min
            </label>
            <input
              type="range"
              min={5}
              max={45}
              step={5}
              value={toleranciaDesvioMin}
              onChange={(e) => setToleranciaDesvioMin(Number(e.target.value))}
              className="w-full accent-amber-500 h-8"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEcraAtivo('home')}
              className="px-5 py-3 rounded-xl text-sm font-bold bg-slate-800 text-slate-200 min-h-[48px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-6 py-3 rounded-xl text-sm font-extrabold bg-amber-500 text-slate-950 min-h-[48px]"
            >
              Guardar
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ============================================================================
  // ECRÃ 4: MAPA DE ROTA A -> B COM SELETOR IA E METEOROLOGIA
  // ============================================================================
  return (
    <div className="relative w-screen h-screen flex flex-col bg-slate-950 overflow-hidden select-none">
      {/* Barra Flutuante Superior Compacta para Landscape */}
      <div className="absolute top-3 left-3 right-3 z-[1000] flex items-center justify-between gap-2 pointer-events-none">
        <button
          onClick={() => setEcraAtivo('home')}
          className="pointer-events-auto h-12 px-4 rounded-2xl bg-slate-900/95 border-2 border-slate-700 text-white font-extrabold text-sm flex items-center gap-2 shadow-xl"
        >
          <ArrowLeft className="w-5 h-5 text-amber-400" />
          <span>Início</span>
        </button>

        <div className="pointer-events-auto flex-1 max-w-xl bg-slate-900/95 border-2 border-slate-700 rounded-2xl px-4 py-2.5 shadow-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase text-amber-400">
              {marcarNoMapaAtivo && !destino
                ? 'Toca no mapa para definir o destino'
                : `Destino: ${destino?.nome || 'Selecionar'}`}
            </div>
            <div className="text-xs text-slate-300 truncate">
              Partida: {origem?.nome || 'GPS'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => atualizarGPS(false)}
              title="Atualizar GPS"
              className="p-2.5 rounded-xl bg-slate-800 text-emerald-400 border border-slate-600"
            >
              <LocateFixed className="w-5 h-5" />
            </button>
            <button
              onClick={() => setEcraAtivo('pesquisa_ab')}
              className="px-3 py-2 rounded-xl bg-slate-800 text-white font-bold text-xs border border-slate-600"
            >
              Alterar
            </button>
          </div>
        </div>
      </div>

      {/* Mapa Interativo */}
      <div className="flex-1 w-full h-full">
        <FreeRideView
          origem={origem}
          destino={destino}
          rotas={rotas}
          rotaAtivaId={rotaSelecionada?.id}
          onSelectRota={(id) => setRotaManualId(id)}
          onMapClick={(lat, lng) => {
            if (marcarNoMapaAtivo || !destino) {
              iniciarTrajetoParaDestino({
                nome: `Ponto no Mapa (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
                lat,
                lng,
              });
            }
          }}
        />
      </div>

      {carregandoRotas && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-[1000] bg-slate-900 border-2 border-amber-500/60 px-5 py-3 rounded-2xl text-sm font-bold text-amber-300 shadow-2xl animate-pulse">
          A calcular rotas e meteorologia no percurso...
        </div>
      )}

      {/* Banner de Navegação Ativa */}
      {emNavegacao && rotaSelecionada && (
        <div className="bg-emerald-950 border-t-2 border-emerald-400 p-4 z-[1000] flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-extrabold text-emerald-400 uppercase tracking-wider">
              Em curso • {modoAtivo === 'ia' ? 'Rota IA Recomendada' : 'Rota Ativa'}
            </div>
            <div className="text-lg font-extrabold text-white">
              {rotaSelecionada.tempoEstimadoMin} min ({rotaSelecionada.distanciaKm} km)
            </div>
          </div>
          <div className="flex gap-2.5">
            <button
              onClick={abrirNoGoogleMaps}
              className="bg-emerald-400 text-slate-950 font-extrabold text-sm px-5 py-3.5 rounded-2xl min-h-[52px]"
            >
              Guiar no Maps ↗
            </button>
            <button
              onClick={() => setEmNavegacao(false)}
              className="bg-slate-800 text-white font-bold text-sm px-4 py-3.5 rounded-2xl border border-slate-600 min-h-[52px]"
            >
              Terminar
            </button>
          </div>
        </div>
      )}

      {/* Painel Inferior com Escolha IA + Meteorologia */}
      {!emNavegacao && rotas.length > 0 && (
        <AiRouteSelector
          modoAtivo={modoAtivo}
          onChangeModo={(m) => {
            setRotaManualId(null);
            setModoAtivo(m);
          }}
          decisaoIA={decisaoIA}
          carregandoIA={carregandoIA}
          rotaSelecionada={rotaSelecionada}
          onIniciarNavegacao={() => setEmNavegacao(true)}
          onAbrirGoogleMaps={abrirNoGoogleMaps}
        />
      )}
    </div>
  );
}
