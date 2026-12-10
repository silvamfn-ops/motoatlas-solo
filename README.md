# MotoAtlas Solo Premium (v1.5.0)

Sistema completo de navegação GPS individual para motociclistas com:
- **Curvy Roads (Estradas Sinuosas):** Cálculo de trajeto secundário sem autoestradas/portagens com índice percentual de sinuosidade.
- **Heading-Up & Seta Direcional:** Rotação automática do mapa no sentido da marcha (`Compass`) e marcador vetorial orientado por GPS.
- **Radares Dinâmicos PT/ES + Pessoais:** Combinação da rede SINCRO Portugal, consulta dinâmica Overpass OSM (`highway=speed_camera`) para Portugal/Espanha e botão rápido `+Radar` no cockpit.
- **Diário de Bordo & Exportação `.GPX`:** Gravação automática de telemetria (distância, velocidade média/máxima, altitude) com exportação direta para `.gpx`.
- **Intercom Bluetooth Pre-Roll:** Pulso de ativação de `320 ms` antes da voz TTS para evitar cortes da primeira sílaba em intercomunicadores Cardo/Sena.
- **Gestão de Autonomia e Corrente:** Odómetro parcial de depósito (`Atestar`) e contador de lubrificação da corrente (`600 km`).
- **PWA Offline (`public/sw.js`):** Service Worker com cache de mosaicos OpenStreetMap para zonas de serra sem cobertura móvel.
- **Pasta Editável `public/logos/`:** Todos os emblemas da aplicação e das marcas de mota disponíveis em PNG `512x512`.
