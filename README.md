# MotoAtlas Replay • Arquivo & Telemetria NVR

Aplicação complementar da **MotoAtlas Solo** para leitura, arquivo e reprodução rápida de gravações `.GPX` com velocidade, altitude e ângulo de inclinação da mota (`<motoatlas:lean_deg>`).

## Funcionalidades Principais
- **Leitura direta de logs `.GPX` da MotoAtlas Solo:** Suporte para múltiplos ficheiros em simultâneo (arrastar e largar ou seleção múltipla a partir da pasta do Google Drive / app Ficheiros).
- **Ligação opcional direta ao Google Drive:** Lista automaticamente os ficheiros `.gpx` da pasta `MotoAtlas_Logs` e permite arquivar novos logs diretamente no Drive.
- **Consola estilo Videovigilância (NVR):** Reprodução contínua com multiplicador de velocidade (**1x, 2x, 5x, 10x, 20x**), linha temporal arrastável e salto direto para os picos de **Velocidade Máxima** e **Inclinação Máxima**.
- **Mapa colorido por telemetria:** Traçado dinâmico colorido por ângulo de inclinação (`<15°`, `15–27°`, `28–39°`, `≥40°`) ou por velocidade, com vista **Noite**, **Mapa** e **Satélite**.

## Publicação no GitHub Pages
1. Cria um repositório novo no GitHub (por exemplo, `motoatlas-replay`).
2. Carrega todos os ficheiros deste pacote para a branch `main`.
3. Em **Settings > Pages > Source**, seleciona **GitHub Actions**.
