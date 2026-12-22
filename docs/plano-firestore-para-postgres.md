# Plano: reduzir custo do Firestore e migrar para PostgreSQL

Status: rascunho (2026-12-09). Nada aqui foi executado em produção.

## 1. Ponto de partida

O Postgres já existe no projeto: runner de migrations (`packages/backend/src/migrations`,
`001_foundation.sql`, `002_security.sql`), `services/postgres.ts`, Centro de Segurança e
`tag_history` com modo `firestore | postgres | dual` (`tagHistoryMode()`). A migração
reaproveita esse padrão `dual`; não começa do zero.

Coleções por tenant mais referenciadas no backend (nº de ocorrências em `packages/backend/src`):
vehicles 29, tags 22, audit_logs 21, trackers 13, clients 9, tracking_assignments 6,
users 5, tracker_assignments 4, sim_cards 4, integrations 4, tag_history 3, settings 3,
job_reports 3, fleet_refresh_reports 3.

## 2. Onde o custo provavelmente nasce (hipóteses a confirmar na medição)

Firestore cobra por documento lido, escrito e entregue a um listener.

| # | Suspeito | Evidência no código | Por que custa |
|---|---|---|---|
| 1 | Live Map escuta a coleção `vehicles` inteira | `web/services/storage.ts:446` (`subscribeVehicles`), usado em `pages/livemap/hooks/useFleetData.ts:39` | Ao abrir: 1 leitura por veículo (695+). Depois: 1 leitura a cada `lastPosition` gravado, por aba aberta |
| 2 | Quatro leituras completas a cada abertura da tela Veículos | `pages/vehicles/hooks/useVehiclesData.ts` (`getTags`, `getCategories`, `getCompanies`, `getClients`) e `reload()` | Coleções inteiras de tags e clientes lidas a cada visita e a cada reload |
| 3 | Listeners de `tags` e `trackers` inteiros | `storage.ts:556`, `:1187`; usados em `hooks/useShipments.ts:61-64` | Mesmo padrão do item 1 |
| 4 | `lastPosition` gravado nos docs de veículo e rastreador | `routes/vehicles.ts:369-371`, `repositories/xadtagRepository.ts:140`, worker de refresh | Cada escrita é cobrada e ainda dispara os listeners dos itens 1 e 3 |
| 5 | `audit_logs` com muita escrita | 21 referências no backend | Escrita por ação, sem teto de retenção claro |
| 6 | Busca de reserva e limpeza | `fallbackVehicleSearch` (até 5000 docs), `cleanup()` no `worker.ts` | Varreduras completas; a de busca some depois do backfill de `searchNgrams` |
| 7 | Listeners de admin em `tenants` | `AdminDashboard.tsx:93`, `AdminInvoices.tsx:77` | Coleção inteira de tenants por aba admin aberta |

Já mitigado: `subscribeVehiclesNeedingReview` filtra por `requiresTagReview` (comentário no código
explica o custo de `lastPosition`).

## 3. Fase 0 — medir (antes de mudar qualquer coisa)

1. Console Firebase > Firestore > Usage: leituras, escritas e deletes por dia, últimos 30 dias.
2. Cloud Monitoring: métrica `firestore.googleapis.com/document/read_count` agrupada por
   `resource.type`/`method` e, se disponível, por `database_id`. Comparar com o horário de uso
   do Live Map e com o ciclo do worker (`KTAG_POLL_INTERVAL_MS`, padrão 60 min).
3. Contar abas simultâneas do Live Map no horário de pico (cada uma multiplica os itens 1 e 4).
4. Registrar o resultado aqui e priorizar pelo que pesa de verdade.

Critério de saída: lista ordenada dos 3 maiores consumidores com número (leituras/dia).

## 4. Fase 1 — ganhos rápidos, ainda no Firestore

- Live Map: trocar `subscribeVehicles` por carga via API (`/api/vehicles`, paginada) mais
  atualização de posição por canal já existente no backend (`positionBroadcast.ts` /
  `traccarRealtimeService.ts`), sem listener de coleção.
- Tela Veículos: cachear tags/clientes/categorias/empresas (TTL curto, como `queryCacheRef`) e
  só recarregar o necessário em `reload()`.
- Shipments: carregar tags/trackers sob demanda, filtrados, em vez de listener da coleção.
- Parar de gravar `lastPosition` no documento do veículo quando a posição não mudou
  (comparar `fixTime`; o código em `xadtagRepository.ts:128-140` já compara) e avaliar
  mover a última posição para fora de `vehicles`.
- Rodar o backfill de `searchNgrams` para eliminar a busca de reserva.
- Definir retenção de `audit_logs`.

Critério de saída: queda mensurável das leituras/dia frente à Fase 0.

## 5. Fase 2 — migrar por coleção, em modo dual

Para cada coleção: (a) migration SQL; (b) repositório com a mesma interface; (c) escrita dual;
(d) leitura do Postgres atrás de flag por tenant; (e) comparação de contagens e amostras;
(f) corte da leitura; (g) fim da escrita no Firestore.

- **A — alto volume, poucas relações:** `tag_history` (já tem modo), `audit_logs`,
  posições/`lastPosition`, `job_reports`, `fleet_refresh_reports`.
- **B — núcleo da frota:** `vehicles`, `tags`, `trackers`, `clients`, `tracking_assignments`,
  `tracker_assignments`, `sim_cards`. Resolve a busca de vez (`pg_trgm`/`ILIKE` no lugar de
  `searchNgrams`) e dá transações reais para o vínculo veículo-tag.
- **C — configuração:** `companies`, `categories`, `settings`, `integrations`, `custom_roles`,
  `users` (perfil; o login continua no Firebase Auth).

## 6. Decisões em aberto

1. **Onde roda o Postgres de produção — DECIDIDO (2026-12-09): Hostinger.** O usuário
   quer concentrar frontend, backend e dados na Hostinger. A conta tem uma VPS KVM 2
   (2 vCPU, 8 GB RAM, 100 GB de disco, Ubuntu 24.04 com Docker). A Hostinger não oferece
   Postgres gerenciado (os bancos da hospedagem web são MySQL), então o Postgres roda como
   container na própria VPS, no serviço `postgres` que já existe em `deploy/vps/docker-compose.yml`
   (`postgres:16-alpine`, rede interna `ktag-db`, sem porta publicada).
   Consequências que o plano precisa cobrir, já que não há PITR gerenciado:
   - Backup: `pg_dump` noturno com retenção, copiado para fora da VPS (armazenamento de
     objetos ou outro host), mais o backup semanal da própria VPS na Hostinger. Testar a
     restauração antes de cortar a primeira coleção.
   - Arquivamento de WAL (pgBackRest ou wal-g) se quisermos restauração pontual.
   - Monitorar disco, memória (limites do compose) e conexões; considerar PgBouncer.
   - Ponto único de falha: backend, worker, Traccar e banco na mesma máquina.
   Uma decisão anterior neste documento previa Postgres gerenciado (Cloud SQL, Neon etc.);
   foi substituída por esta.
2. **Multi-tenant:** coluna `tenant_id` + RLS, ou schema por tenant. Recomendação inicial:
   coluna `tenant_id` + RLS (menos migrations por tenant novo).
3. **Cifra de campos:** placa, chassi, nome e IMEI hoje são cifrados por tenant
   (`decryptTenantValue`). Manter a cifra na aplicação (busca por índice cego/hash) ou passar
   a cifra de coluna. Isso muda como a busca por placa funciona.
4. **Frontend:** `AuthContext`, `TenantContext`, `Layout`, `useTenants`, páginas admin e
   `storage.ts` ainda leem o Firestore direto; precisam passar pela API antes do corte.
5. **Cloud Run:** esclarecer se o serviço será desligado e quando (afeta o plano de rollback).

## 7. Riscos

- Divergência entre Firestore e Postgres durante o dual: manter job de reconciliação.
- Regras de segurança do Firestore hoje protegem leituras diretas do cliente; ao migrar, a
  autorização passa inteira para o backend.
- Dados de produção: nenhuma migration ou script roda contra produção sem pedido explícito.
