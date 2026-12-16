# Equipamentos rastreadores, etapa A (lista e telemetria) - 2026-11-24

Branch `redesign/ui`. Escopo: `packages/backend` (rotas/serviços de rastreadores), `packages/shared` (faixa de comunicação e tipos), `packages/web/pages/trackers/`, `scripts/seed-trackers.mjs`. Capturas (fora do git): `.../scratchpad/design-audit/trackers-a/`.

## Endpoints (todos sob `/api/trackers`, mesmas permissões e tenant da lista: `ROUTE_ASSETS`)

| Rota | Função |
|---|---|
| `GET /status?refresh=1` | Telemetria por equipamento: faixa, última conexão/posição, ignição, bloqueio, alimentação. Cadeia: Traccar (dispositivos + posições mais recentes) -> cache no documento (`lastCommunicationAt`, `lastPosition`, `lastTelemetry`) -> posição do veículo -> `SimCard.lastCommunicationAt`. Traccar fora do ar nunca derruba: devolve `warning` e os dados em cache (`unknown` quando não há nada). Cache de 20 s por tenant (`refresh=1` respeita mínimo de 5 s). Grava o cache no documento só quando o Traccar traz algo mais de 5 min mais novo. |
| `GET /server-config` | Host/porta TCP e UDP de `TRACKER_SERVER_{TCP,UDP}_{HOST,PORT}` (ver `.env.example`). Vazio = faixa oculta na UI. |
| `GET /:id/commands` | Catálogo (allow-list) com `disabledReason` + últimos 10 comandos. |
| `POST /:id/command` | `{command, confirmed:true}`. Allow-list: `block`, `unblock` (perfil homologado, tenant e equipamento habilitados, veículo parado e posição recente), `position_single`, `reboot` (só se o protocolo listar o tipo em `getCommandTypes`). Exige `ACTION_TRACKER_BLOCK`; 5/min por tenant+usuário+equipamento; grava `tracker_commands` e `audit_logs`. Sem comando livre. |
| `GET /:id/log?limit&before` | Linha do tempo paginada por cursor: `audit_logs` (por `entityId` e `trackerId`), `tracker_assignments`, `tracker_commands`, `blocking_operations`. |
| `PATCH /:id/active` | Ativa/desativa (`active` ausente = ativo). Desativar exige sem veículo e sem bloqueio. |

`communicationBand(lastAt, now)` em `packages/shared/src/communication.ts`: online até 5 min, até 24 h, até 36 h, mais de 36 h, `never` (sem data), `unknown` (valor inválido).

## Decisões de UI

- Cartões de faixa neutros (`bg-surface`), clicáveis como filtro (`aria-pressed`, segundo clique limpa); indicador = ícone + rótulo; zero fica cinza. "Mais de 36 h ou nunca" soma `over_36h` e `never`; `unknown` não entra em nenhum cartão (linha de aviso abaixo).
- Filtros em rascunho (Filtrar/Limpar). Padrão: só ativos. Colunas configuráveis em `localStorage` (`ktag_trackers_columns_v1`, com try/catch); `Código` oculto por padrão para a tabela caber em 1440 px com a barra lateral.
- Status por ícones com Tooltip e texto `sr-only`; o mesmo texto aparece na linha expandida, nos cartões (< xl) e no painel "Status do equipamento" do modal ("Sem informação" quando falta dado).
- Modal de detalhes (somente leitura): abas Comandos/Logs, painel de status à direita. Enviar comando passa por `ConfirmDialog` (erro inline). "Enviar comando", "Ver log" e "Detalhes" abrem o mesmo modal na aba certa.
- Lógica pura e testes: `utils/trackerList.ts` (+test), `utils/trackerExport.ts` (+test); backend: `services/trackerTelemetry.ts` (+test), `shared/src/communication.test.ts`.
- Correções em primitivos achadas no caminho: `Checkbox` agora aceita `aria-label` (antes ignorava); `Select`/`DropdownMenu` em portal dentro de `Modal` não eram clicáveis nem fechavam o modal (`pointer-events-auto` + `data-ds-popover` + `onInteractOutside`).

## Pendências para a etapa B

- Substituir `TrackerFormModal`/`TrackerBatchModal`/`TrackerIntegrationModal` (extraídos sem redesenho; ainda com `font-black`, `uppercase`, `amber-*`) por páginas dedicadas (`/trackers/new`, `/trackers/:id/edit`) e o vínculo de veículo/bloqueio em ficha.
- "Ver no mapa" navega para `/map?tagId=` ou `/map?vehicleId=`; o `LiveMap` só consome `tagId` (rastreador sem tag não foca o veículo).
- A rota `GET /` ainda devolve `password` do equipamento; mover para um endpoint de detalhe.
- Sem Traccar real não foi possível exercitar envio de comando nem a gravação do cache; o fluxo de falha (502 amigável, ConfirmDialog com erro) foi verificado.
- Nomes de usuário no log vêm de `tenants/{id}/users/{uid}` (nome ou e-mail).

## Verificação

`tsc --noEmit` limpo (web e backend); vitest 170/170 (28 arquivos); backend 12 testes novos + suíte existente sem falhas; ESLint nos arquivos novos sem erros (avisos só nos modais legados extraídos). No DOM (1440 claro/escuro e 390): 0 nós com peso >= 800, 0 caixa-alta/tracking, 0 rolagem horizontal da página; alvos < 40 px apenas o skip-link do shell (36 px, fora do escopo) e o `<button>` interno do Checkbox (20 px dentro de label clicável de 40x40).
