# Navegação Solo & Copiloto IA (A → B)

Aplicação web *mobile-first* de navegação ponto-a-ponto (A → B) otimizada para motociclistas, com seleção inteligente de itinerário assistida por Inteligência Artificial e meteorologia dinâmica ao longo do percurso.

Funciona **100% no browser (sem necessidade de backend ou Supabase)** e está pronta para publicar diretamente no **GitHub Pages**.

## Funcionalidades Incluídas

- **Cálculo de Rotas Alternativas (OSRM):** Calcula automaticamente a rota mais rápida, alternativas e percursos sem portagens/nacionais.
- **Meteorologia Ponto-a-Ponto (Open-Meteo):** Consulta a previsão horária (temperatura, chuva em mm/h e vento em km/h) para a **hora exata de passagem** na partida, 1/3, 2/3 e chegada.
- **Copiloto IA (Google Gemini + Fallback Local):** Avalia todas as rotas candidatas, escolhe a mais segura e fluida dentro da tolerância de desvio definida e explica o motivo em Português.
- **Privacidade da Chave API:** A `GEMINI_API_KEY` pode ser introduzida diretamente no ícone de **Definições (⚙️)** da app, ficando guardada apenas no `localStorage` do dispositivo.
- **Integração Direta com Google Maps:** Botão rápido para abrir o percurso escolhido na app nativa do Google Maps.

## Como Executar Localmente

```bash
npm install
npm run dev
```

## Como Publicar no GitHub Pages

1. Faz *push* destes ficheiros para o teu repositório GitHub.
2. Executa o build (`npm run build`) ou configura uma GitHub Action para publicar a pasta `dist/`.
