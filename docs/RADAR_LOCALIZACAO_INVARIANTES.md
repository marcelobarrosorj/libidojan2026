# Radar — invariantes permanentes de localização

O radar é o carro-chefe. A garantia não é que o GPS do aparelho sempre
responda (isso é impossível em ambiente fechado/permissão negada); a
garantia é que incerteza nunca seja apresentada como posição atual.

1. Somente GPS com precisão <= 500 m, captura <= 90 s e ordem crescente
   pode confirmar posição atual.
2. Posição confirmada vence em 3 minutos; vencida vira provisória e as
   distâncias somem automaticamente.
3. Ponto salvo é apenas provisório rotulado. Nunca gera distância, nunca
   centraliza o mapa como atual e nunca vence GPS fresco.
4. IP só sugere cidade provisória, sem coordenada. Nunca grava, nunca
   atualiza timestamp e nunca bloqueia GPS.
5. Não existe botão "Atualizar GPS": abrir Radar, foreground, focus,
   pageshow, online, watch e retry automático disparam aquisição.
6. Radar, mapa, busca, alerta de proximidade e check-in/lugares usam a
   mesma validação (`validarLeituraGps`/`estadoSeguroRadar`).
7. Diagnóstico interno guarda só status/fonte/faixas de precisão/idade,
   sem coordenada/cidade/usuário; 3 rejeições em 10 min ou violação de
   invariante gera alerta interno (`libido:radar-alerta`).
8. CI obrigatório: `npm run test:radar` + build em push/PR.
