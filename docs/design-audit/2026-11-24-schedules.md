# Agendamentos e Calendário: paridade com o ktagmangrlock (2026-11-24)

Referência: `ktagmangrlock/pages/schedules/**`, `pages/Calendar.tsx`, `pages/ScheduleRequest.tsx` e os componentes de agenda. O Lock usa um modelo de dados bem maior (status canônicos, regiões, janelas operacionais, ficha rápida com prazo e taxa de frustrada). "Igual" aqui é estrutura, fluxo e funcionalidades que o nosso modelo (`Schedule`/`Technician` em `types.ts`) suporta. O estilo é o nosso (tokens, primitivos, marca por empresa).

## Central de agenda (`/schedules`)

| Recurso do Lock | Decisão | Onde |
|---|---|---|
| Cabeçalho com subtítulo que resume a fila, "Minhas solicitações", "Nova solicitação" | feito | `SchedulesPage` (`PageHeader`) |
| Visões Central, Calendário e Kanban | feito (Fila, Quadro, Calendário, Indicadores) | `SegmentedControl` + `ScheduleKanban` + `Calendar embedded` |
| KPIs que são filtros (`aria-pressed`) | feito | `FilterKpi` (Pendentes, Agendados, Histórico, Atrasados) |
| Painel de veículos em atraso | feito (só aparece com atraso) | `OverduePanel`, `utils/scheduleDomain.getDelayState` |
| Aviso de técnicos indisponíveis | feito | `TechnicianAvailabilityAlert` (usa a lista já carregada) |
| Busca, filtros por técnico, serviço, dispositivo e status, filtro de data | feito | `ScheduleSearchBar`, `ScheduleDropdownFilters` |
| Ordenação da fila (prioridade, chegada, prazo) | feito (prioridade, chegada, data do serviço) | `sortQueue` |
| "Mostrar mais" em vez de renderizar tudo | feito | página (12 por vez) |
| Cartão administrativo e cartão do solicitante com progresso | feito | `AdminScheduleCard`, `UserScheduleCard`, `ScheduleProgress` |
| Temporizador do cartão (aguardando, faltam, atrasado) | feito | `ScheduleTimer`, `useNow` |
| Aviso de conclusão (ficha completa ou pendente) | feito no modelo nosso (equipamento vinculado e assinatura da OS) | `ScheduleCompletionNotice`, `completionMissing` |
| Quadro: arrastar ou "Mover para" com regras de transição | feito | `scheduleKanban.ts` (testado) |
| Painel de dados com indicadores e valores | feito | aba Indicadores + `StatBlocks` |
| Estados carregando, erro com "Tentar de novo", vazio por causa | feito | `Skeleton`, `Alert`, `EmptyState` |
| Planejador de rota do dia com mapa, otimização | fora: exige API de rotas e `scheduledStart/End` que não existem |  |
| Painel de planejamento operacional (vagas por região e janela) | fora: sem `regionId`, janelas operacionais nem capacidade por técnico |  |
| Histórico paginado no servidor (janela de 12 meses) | fora: `subscribeToSchedules` lê a coleção inteira |  |
| Status canônicos, claim ("assumir"), prazos de agenda configuráveis | fora: modelo de status e `claimedBy*` não existem |  |
| Validar OS, consultor, filtros "só meus/sem responsável" | fora: depende de `responsibleAdmin`/`claimedBy*` |  |

## Calendário (`/calendar`)

| Recurso do Lock | Decisão | Onde |
|---|---|---|
| Mês, semana e dia; dia abre ao clicar no dia | feito | `Calendar.tsx` |
| Lista por dia no mês em 390 px | feito | `renderMonth` |
| Aviso de serviços em menos de 1 h | feito | `Calendar` (Alert) |
| Grade semanal de técnicos (dia por técnico) | feito como visão Equipe: técnico x dia com serviços e indisponibilidade | `technicianWeek.ts` (testado) |
| Filtro por técnico, botão Hoje, legenda | feito | `Calendar.tsx` |
| Escopo Domicílio/Ponto fixo, gestora e membros, zoom de 10 a 60 min, bloqueio externo de horário | fora: `providerType`, `managedTechnicians` e bloqueios por horário não existem |  |
| Grade de vagas por janela (`TechnicianWeeklyGrid`), capacidade e viabilidade | fora: sem janelas operacionais (`unavailableDates` por dia é o que existe) |  |

## Nova solicitação (`/schedule/new`)

| Recurso do Lock | Decisão | Onde |
|---|---|---|
| Quatro passos: veículo e cliente, serviço, data e local, revisão com "Editar" por seção | feito | `ScheduleRequest.tsx` (`FormPage` + stepper acessível) |
| Erro por passo e resumo no topo | feito (inline por `Field`, resumo em `Alert`) | `utils/scheduleRequestForm.ts` (testado) |
| Busca no SGA e dados do veículo cadastrado | feito | `hinovaService`, `vehicleDb` |
| Solicitante escolhido por admin | feito (`Combobox`) |  |
| Ponto fixo confirma na hora com o técnico | feito (mantido) |  |
| Ficha rápida com prazo e taxa de frustrada, categorias de veículo, regras de moto, pendências abertas, CPF/e-mail do cliente | fora: campos e regras comerciais ausentes no nosso modelo |  |
| Disponibilidade por região e janela ao escolher data | fora: sem regiões nem janelas |  |

## Bugs do baseline corrigidos
- `localeCompare` de `undefined` em `/schedule/new` (nomes ausentes ao ordenar solicitantes) e aviso de campo controlado/não controlado.
- "Invalid Date" e datas deslocadas por UTC (`toISOString`): `utils/scheduleDates.ts` (datas sempre locais; inválido vira "Sem data" ou "—").
- "R$ 0.00" em formato americano: `formatBrl`.
- Agendamentos "Em andamento" não apareciam em nenhuma aba da Central.
- A assinatura compartilhada de agendamentos (`subscribeToSchedules`) não entregava o último estado a quem entrava depois, deixando a Central vazia; agora entrega e também reporta erro (`onError`).
- Campos sem rótulo, alvos menores que 40 px, foco sem anel e erros silenciosos (`addNotification` sem campo marcado) em `/schedule/new` e `/schedules`.
