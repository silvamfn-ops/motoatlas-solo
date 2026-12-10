# MotoAtlas Solo • Copiloto IA (v1.2.1)

Aplicação de navegação GPS individual para motociclistas, otimizada para utilização em modo paisagem (*landscape*) e manuseamento com luvas.

## Melhorias incluídas nesta versão

- **Build 100% compatível com GitHub Actions / GitHub Pages:** Inclui `leaflet` nas dependências e `types: ["vite/client"]` no `tsconfig.json`.
- **Contraste Total em Campos de Escrita:** Todos os `input` e `select` usam fundo escuro sólido (`#0f172a`) com texto branco de alto contraste (`#f8fafc`), eliminando texto invisível.
- **Ergonomia "Modo Mota":** Botões e campos com altura mínima de `50px–54px` e fonte ampliada (`16px+`) para toque seguro com luvas.
- **Copiloto IA na Navegação A → B:** Cruza rotas alternativas (OSRM) com previsão meteorológica horária ponto-a-ponto (Open-Meteo) e decisão assistida por Google Gemini.
