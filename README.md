# MotoAtlas Replay • Studio v3.4

Leitor e estúdio de telemetria GPX 100% privado e otimizado para motociclismo.

## Novidades da Versão 3.0
- **Interpolação Sub-segundo (60 fps):** Movimento sedoso da mota entre pontos GPS consecutivos, mesmo a `1x` e `2x`.
- **Filtro Anti-Ruído GPS + Exportação GPX Limpo:** Suavização espacial e de velocidade que elimina picos falsos e deriva parado, permitindo descarregar um ficheiro `_limpo.gpx`.
- **Análise de Condução & Ritmo:** Separação entre **Tempo em Movimento** e **Tempo Parado**, cálculo de **Velocidade Média Real**, distribuição de ângulos de inclinação e faixas de velocidade.
- **Deteção Automática de Paragens:** Marcação na timeline e na barra lateral para saltar diretamente paragens superiores a 1 minuto.
- **Gravação de Clipe de Vídeo (`.webm`) & Atalhos NVR:** Captura direta da reprodução no navegador e controlo rápido pelo teclado (`Espaço`, `←/→`, `1..5`, `D`, `H`).
- **Câmara 3D Perseguição Estabilizada & Marcador HUD Vetorial:** Inclinação física da mota em tempo real e aura reativa de travagem/aceleração.

## Como executar localmente
```bash
npm install
npm run dev
```

- **Edifícios 3D Volumétricos:** Extrusão arquitetónica real em todos os estilos de mapa (Noite, Mapa e Satélite) via OpenFreeMap sem API key.

- **Telemetria Ambiental & Tráfego (v3.4):** Leitura automática de temperatura, vento, humidade, estado do tempo e nível de tráfego gravados pelo MotoAtlas Solo v2.8.0.

- **Identidade Visual Unificada (v3.4):** Novo ícone oficial `MotoAtlas Replay` (bordô escuro e dourado) integrado na barra superior, favicon e ecrã inicial PWA (`apple-touch-icon.png` e `logo.png`).

- **Interface Móvel Responsiva (v3.4):** Gaveta sobreposta para o Arquivo de Logs no telemóvel (dando 100% da largura ao mapa), cabeçalho sem sobreposições, controlos flutuantes deslizáveis, legenda colapsável e cartões de telemetria adaptados a ecrãs estreitos.
