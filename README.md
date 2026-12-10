# MotoAtlas Solo • Copiloto IA (v1.2.2)

Aplicação de navegação GPS individual para motociclistas, otimizada para utilização horizontal (*landscape*) no suporte da mota e manuseamento com luvas.

## Novidades na v1.2.2

- **Vista Lado-a-Lado (*Split-Screen*) em Landscape:** As indicações Turn-by-Turn e a escolha de rota IA ficam à esquerda (`44%`) e o mapa interativo permanece sempre visível à direita (`56%`), sem nunca desaparecer ou ser empurrado para fora do ecrã.
- **Botão "Expandir Mapa / Mostrar Indicações":** Permite alternar com um toque de luva entre mapa em ecrã total e vista dividida.
- **Botão "Ecrã Cheio" com Bloqueio Horizontal:** Evita rotações acidentais do ecrã durante a condução.
- **Recálculo Automático do Mapa (`ResizeObserver` + `invalidateSize`):** Elimina ecrãs cinzentos ao abrir o mapa da rota.
