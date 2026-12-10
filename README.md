# MotoAtlas Solo (v1.0.0)

Aplicação PWA standalone de navegação individual para motociclismo, derivada do **MotoAtlas Road**, 100% independente de servidor ou conta na cloud.

## Funcionalidades Principais
- **Navegação Ponto A → B**: Pesquisa de moradas/coordenadas ou marcação direta no mapa, com escolha de perfil de percurso:
  - *Autoestrada / Rápido*
  - *Evitar Portagens*
  - *Estradas Nacionais*
- **Locais Predefinidos (Casa, Trabalho, etc.)**: Atalhos rápidos no ecrã principal para iniciar marcha num toque.
- **Importação e Arquivo de Rotas GPX**: Carregamento de ficheiros `.gpx` (Google Maps, MyMaps, Kurviger), arquivo persistente no aparelho e pré-descarga de mapas + radares para uso offline.
- **Aviso de Radares Fixos & Limite de Velocidade**: Deteção antecipada com alerta visual e voz PT-PT.
- **Copiloto IA (Clima & Estado da Via)**: Monitorização meteorológica (Open-Meteo), obras/pavimento irregular (OpenStreetMap) e síntese inteligente via Google Gemini (opcional).

## Instalação e Deploy (GitHub Pages)
Este pacote já inclui `.gitignore` e `.github/workflows/deploy.yml` configurados para deploy automático no GitHub Pages.

1. Cria um repositório vazio no GitHub (`motoatlas-solo`).
2. Na pasta raiz extraída, executa:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "chore: initial release MotoAtlas Solo v1.0.0"
   git remote add origin https://github.com/O_TEU_UTILIZADOR/motoatlas-solo.git
   git push -u origin main
   ```
3. No GitHub, abre **Settings > Pages > Source** e seleciona **GitHub Actions**.
