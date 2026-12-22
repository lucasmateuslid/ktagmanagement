# Plano: migrar todo o Firestore para o PostgreSQL da VPS

Status: rascunho para decisão (2026-12-21). **Nada aqui foi executado.** Este plano complementa
`docs/plano-firestore-para-postgres.md` (custo e ordem geral, do Lucas) e `docs/plano-postgres-producao.md`
(Postgres dedicado na VPS, já em produção desde hoje).

Decisão do Lucas (2026-12-21): **mudar tudo do Firestore para o Postgres**, com o backend da VPS resolvendo
tudo e o front sem ler dados direto.

## 1. Onde estamos

Já existe e pode ser reaproveitado:

| Peça | Estado |
|---|---|
| Postgres 16 dedicado na VPS (`ktag-platform-postgres-1`), backup diário 03:15 com 14 dias, restauração testada | em produção |
| Migrations `001_foundation`, `002_security`, `003_guardian` (15 tabelas) | aplicadas |
| `firestore_import` (cópia fiel de documentos em JSONB) + `cli/importFirestore.ts` (`--apply`/`--verify`, `--tenant=`, seco por padrão) | pronto, nunca usado em produção |
| `AUTHZ_STORE=postgres` (tenants, tenant_users, custom_roles, system_admins no `requireAuth`) | código pronto, desligado |
| `TAG_HISTORY_STORE=firestore\|postgres\|dual` | código pronto, em `firestore` |
| `GET /api/vehicles/list` + `storage.getVehicles()` pela API (Fase A, só no notebook até o momento) | o **ponto de costura**: trocar a origem sem mexer no front |
| WebSocket `/ws/tracking` (`positionBroadcast.ts`) | existe; base para tempo real |

Dado que o front lê o Firestore direto em **18 arquivos** e há **17 listeners `onSnapshot` em 8 arquivos**, o
front é o maior bloco de trabalho, mais do que o banco em si.

## 2. Inventário das coleções

Referências no código (backend / Functions / web) medidas por varredura do repositório em 2026-12-21.
**Volumes medidos em produção em 2026-12-21** (somente leitura, contagens e tamanhos; ver 2.3).

### 2.1 Por tenant (`tenants/{id}/...`)

| Coleção | Refs (be/fn/web) | Destino | Onda |
|---|---|---|---|
| `tag_history` | 5/0/0 | já tem tabela e modo `dual` | 0 |
| `audit_logs` | 30/2/2 | `audit_logs` (append-only, particionável por mês) | 1 |
| `job_reports`, `job_leases`, `fleet_refresh_reports` (+ `parts`) | 3/0/0, 2/0/0, 3/0/0 | `job_reports`, `job_leases`, `fleet_refresh_reports` | 1 |
| `vehicles` (+ subcoleção `history`) | 49/3/78 | `vehicles` (+ `vehicle_history`) | 2 |
| `tags`, `tag_identifier_keys` | 31/3/43, 1/0/0 | `tags`, `tag_identifier_keys` | 2 |
| `trackers`, `tracker_secrets` | 26/0/74, 3/0/0 | `trackers`, `tracker_secrets` | 2 |
| `clients` | 10/0/41 | `clients` | 2 |
| `sim_cards` | 10/0/7 | `sim_cards` | 2 |
| `tracking_assignments`, `tracker_assignments` | 7/0/0, 5/0/0 | tabelas com FK lógica | 2 |
| `blocking_operations` | 3/0/0 | `blocking_operations` | 2 |
| `companies`, `categories` | 5/0/11, 1/0/10 | `companies`, `categories` | 3 |
| `settings`, `public_settings` | 20/1/34, 1/3/11 | `tenant_settings` (chave + JSONB) | 3 |
| `custom_roles` | 3/0/4 | já existe (`custom_roles`) | 3 |
| `users` | 11/25/18 | já existe (`tenant_users`) | 3 |
| `integrations` | 19/0/26 | `integrations` (cofre cifrado, já com chave mestra) | 3 |
| `schedules`, `technicians`, `technician_availability`, `technician_payments` | 10/14/32, 2/0/25, 2/0/1, 0/0/4 | tabelas de agenda | 4 |
| `schedule_config`, `schedule_regions`, `region_plans`, `schedule_blocks`, `schedule_day_locks`, `schedule_counters` | 1-2 cada | tabelas de agenda; locks e contador viram transação/sequence | 4 |
| `shipments`, `shipping_addresses` | 1/0/15, 0/0/5 | `shipments`, `shipping_addresses` | 4 |
| `stolen_records` | 0/0/11 | `stolen_records` (cuidado: hoje também há `security_incidents` no Postgres) | 4 |
| `equipment_suppliers`, `equipment_purchases`, `inventory_movements` | 0/0/3 cada | tabelas de estoque | 4 |
| `feedbacks`, `system_updates` | 0/1/3, 0/0/5 | `feedbacks`, `system_updates` | 4 |
| `invoices` | 1/14/2 | `invoices` (Functions escrevem hoje) | 5 |

### 2.2 Globais (raiz)

`identities/{uid}/memberships` (derivada do `users`), `system_admins`, `system_audit_logs`,
`system_billing_events`, `system_finance`, `push_subscriptions`, `tracker_models`,
`tracker_blocking_profiles`, `ktag_trackers`, `ktag_settings_v*`, `xadtag_identifiers`,
`traccar_ktag_identifiers`, `traccar_tracker_identifiers`, `tenants/{id}` (cadastro e billing).
Vão na onda 5, exceto o que o Auth precisa antes (`identities`, `system_admins`, ver 7).

### 2.3 Volumes medidos (produção, 2026-12-21, somente leitura)

Há **4 tenants**: `previna`, `inovar`, `teste` e `myteste`. O conjunto de dados é **pequeno**, exceto `audit_logs`.

| Coleção | previna | inovar | teste | Total | Tamanho médio do doc |
|---|---:|---:|---:|---:|---:|
| `audit_logs` | 2.715.125 | 593.612 | 15.402 | **3.324.140** | 374 B |
| `tag_history` | 54.465 | 4.948 | 0 | 59.413 | 635 B |
| `tags` | 849 | 301 | 2 | 1.152 | 1.295 B |
| `vehicles` | 753 | 165 | 2 | 920 | **8.109 B** |
| `clients` | 695 | 157 | 1 | 853 | 376 B |
| `tracking_assignments` | 601 | 114 | 0 | 715 | — |
| `tag_identifier_keys` | 125 | 237 | 0 | 362 | — |
| `users` | 12 | 4 | 3 | 19 | — |
| `invoices` | 8 | 9 | 0 | 17 | — |
| `custom_roles` | 7 | 7 | 0 | 14 | — |
| `categories` | 5 | 5 | 3 | 13 | — |
| demais (`job_leases`, `public_settings`, `job_reports`, `settings`, `companies`, `stolen_records`) | ≤3 cada | ≤3 | ≤3 | 24 | — |

Não existem (0 documentos) em nenhum tenant: `trackers`, `sim_cards`, `schedules`, `technicians`, `shipments`,
`equipment_*`, `inventory_movements`, `feedbacks`, `system_updates`, `blocking_operations`, `fleet_refresh_reports`.
Ou seja, **hoje o núcleo da frota é só veículos, tags, clientes e vínculos**; as ondas de agenda, envios e
estoque migram **estrutura** (tabelas e código), não dados.

Raiz: `identities` 17, `push_subscriptions` 36, `system_audit_logs` 34, `system_admins` 3,
`xadtag_identifiers` 380, `system_config` 2, `ktag_settings_v3` 1, `system_job_leases` 1.

Achados que mudam o plano:

1. **`audit_logs` é 99,9% de todos os documentos** (3,3 milhões, ~1,2 GB de JSON). Mas o ritmo atual é baixo:
   na Previna foram 1.704 nas últimas 24 h, 12.564 em 7 dias e 48.721 em 30 dias; o log mais antigo é de
   2026-05-20. Ou seja, quase tudo veio de cargas em massa (nos 1.500 mais recentes dominam `CREATE:Vehicle`,
   `CREATE:Client` e `LINK:VehicleTag`), não do uso diário. **Decisão necessária: retenção** (ex.: 12 meses no
   Postgres e o restante em arquivo frio).
2. **Cada veículo pesa 8,1 KB e 82% disso (6,6 KB) é `searchNgrams`**, um índice de busca que nenhuma tela usa.
   Hoje cada abertura de página baixa os 753 veículos da Previna: **≈ 6,1 MB, dos quais ≈ 5 MB de índice.**
   Este é o principal motivo da lentidão relatada. A lista pela API (Fase A) já omite o campo e cai para
   ≈ 1,1 MB; no Postgres o campo deixa de existir (índice de trigrama).
3. **Decifração: 0 valores suspeitos.** Todas as placas (920), nomes de clientes (853), CPFs (853), telefones
   (739) e chassis (299) decifram com a regra atual; os vazios são vazios de fato (621 chassis, 114 telefones). O
   risco "dado que não decifra" da seção 10 cai de provável para improvável.
   Em `users`, 12 de 19 nomes e 7 de 19 CPFs estão em **texto puro** (a cifra nunca foi aplicada de forma
   uniforme), mais um indício de que ela não é um controle real.
4. **Disco e memória não são problema.** Sem `audit_logs`, todo o resto cabe em poucos MB; com ele, algo como
   1,5 GB no Postgres. A VPS tem 62 GB livres.

## 3. Ordem e esforço

Esforço em **dias de um desenvolvedor**, incluindo testes, validação e a parte do front. Revisado com os volumes
medidos: como são 4 tenants e poucos milhares de documentos (fora `audit_logs`), caem o tempo de backfill, de
reconciliação e de afinação do banco; **não caem** o trabalho de reescrever o front, os 7 gatilhos e a
autorização. Margem de erro ±35%. Não inclui o tempo de calendário de observação.

| Onda | Conteúdo | Esforço (antes → agora) | Pré-requisito |
|---|---|---|---|
| 0 | Medição (**feita**); decidir cifra, retenção de `audit_logs` e o desenho do tempo real | 2–3 → **1** | — |
| Base | Camada de repositório com flag por coleção/tenant, migrations 004+, canal de tempo real, reconciliador | 6–8 → **5–7** | onda 0 |
| 1 | `audit_logs` (com política de retenção), relatórios e leases do worker | 3–4 → **3–5** | base |
| 2 | **Núcleo da frota**: veículos, tags, clientes, vínculos (trackers e SIMs só estrutura, sem dados); busca por placa; reescrever `storage.ts` desses dados e os consumidores | 18–25 → **15–20** | base |
| 3 | Configuração e acesso: companies, categories, settings, roles, usuários, integrações; claims do Auth mantidos pelo backend | 8–10 → **8–10** | onda 2 |
| 4 | Operação: agenda, técnicos, envios, roubos, estoque, feedbacks (sem dados em produção hoje) | 12–16 → **8–12** | onda 3 |
| 5 | Globais e cobrança: tenants, invoices/Asaas, admin, push | 8–10 → **8–10** | onda 4 |
| Fim | Desligar escrita no Firestore, remover regras e listeners, arquivar | 3–4 → **3–4** | ondas 1–5 |

Total revisado: **cerca de 50–70 dias de desenvolvimento** (antes 60–80). Recomendo entregar por onda: cada uma
sai em produção sozinha, com rollback. A onda 4 é a mais barata de adiar: não há dados nem uso real hoje.

Ordem dos tenants dentro de cada onda: `teste` (e `myteste`) → `inovar` (165 veículos) → `previna` (753 veículos).

## 4. Schema no Postgres

### 4.1 Convenção (o que já usamos no `002`/`003`)

- `tenant_id text NOT NULL` em toda tabela, chave primária `(tenant_id, id)`, `id text` (o id do documento
  do Firestore é preservado, o que torna backfill e reconciliação triviais).
- **Colunas tipadas para o que é filtrado, ordenado ou relacionado; `data jsonb` para o resto.** Evita
  perder campos novos no meio da migração e mantém a leitura igual ao documento atual.
- `created_at`/`updated_at` em `timestamptz`, derivados dos números em ms que hoje existem no documento.
- Isolamento: filtro por `tenant_id` no repositório (único caminho de acesso). RLS pode vir depois como
  defesa em profundidade; **não** na primeira entrega (custo de conexão por tenant no pool).
- Migrations numeradas (`004_fleet_core.sql`, `005_config.sql`, `006_operations.sql`, `007_billing_global.sql`),
  só aditivas, com o runner `cli/migrate.ts` (rodado à mão, como hoje: o servidor não migra sozinho).

### 4.2 Esboço da `004_fleet_core.sql` (ilustrativo, não aplicado)

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE vehicles (
  tenant_id   text NOT NULL,
  id          text NOT NULL,
  plate       text NOT NULL,              -- ver seção 5 (texto puro) e plate_norm
  plate_norm  text NOT NULL,              -- upper, sem hífen/espaço: chave de busca e unicidade
  chassis     text,
  model       text,
  status      text,                       -- active | stolen | maintenance
  client_id   text,
  company_id  text,
  tag_id      text,
  tracker_id  text,
  sim_card_id text,
  installation_type text,
  requires_tag_review boolean NOT NULL DEFAULT false,
  last_position jsonb,                    -- única escrita quente; ver 4.3
  last_position_at timestamptz,
  data        jsonb NOT NULL DEFAULT '{}',-- demais campos do documento
  created_at  timestamptz NOT NULL,
  updated_at  timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
CREATE UNIQUE INDEX vehicles_plate_uq ON vehicles (tenant_id, plate_norm);
CREATE UNIQUE INDEX vehicles_tag_uq   ON vehicles (tenant_id, tag_id)     WHERE tag_id IS NOT NULL;
CREATE UNIQUE INDEX vehicles_trk_uq   ON vehicles (tenant_id, tracker_id) WHERE tracker_id IS NOT NULL;
CREATE INDEX vehicles_client_idx ON vehicles (tenant_id, client_id);
CREATE INDEX vehicles_search_idx ON vehicles USING gin ((plate_norm || ' ' || lower(coalesce(model,''))) gin_trgm_ops);

CREATE TABLE tags (
  tenant_id text NOT NULL, id text NOT NULL,
  type text NOT NULL,                     -- K_TAG | H_TAG | XADTAG
  name text, accessory_id text,
  identifier_normalized text,
  linked_vehicle_id text,
  hashed_adv_key_enc text, private_key_enc text,   -- chaves K-TAG: ver seção 5
  traccar_device_id bigint,
  status text, last_position jsonb, last_position_at timestamptz,
  data jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
CREATE UNIQUE INDEX tags_identifier_uq ON tags (tenant_id, identifier_normalized) WHERE identifier_normalized IS NOT NULL;
-- trackers, clients, sim_cards, tracking_assignments, tracker_assignments seguem o mesmo molde.
```

Ganhos diretos sobre o Firestore: unicidade de placa, de tag e de rastreador garantida por índice (o vínculo
veículo-tag hoje depende de transação escrita à mão em `routes/vehicles.ts`), busca por trigrama no lugar de
`searchNgrams` e da varredura de reserva (até 5.000 documentos), e vínculo veículo-tag numa transação SQL.
Observação: um índice único de placa só entra depois de conferir se há placas repetidas nos dados atuais.

### 4.3 Posição quente

`lastPosition` é a escrita mais frequente (worker a cada ciclo + Traccar). Vai para colunas próprias
(`last_position`, `last_position_at`) e **não** para `data`, para o `UPDATE` não reescrever o documento todo.
Se virar gargalo, uma tabela `positions_latest (tenant_id, asset_id)` separada resolve sem mudar a API.

## 5. Cifra: como sai a do navegador

**Diagnóstico.** A cifra de hoje (`web/services/encryption.ts`, espelhada em `backend/services/ktagSecrets.ts`
e `functions/ktagCrypto.js`) deriva a chave de `tenantId` + texto fixo no código. Quem conhece o tenant (que é
o subdomínio, público) e tem o código decifra tudo. É **ofuscação**, não proteção; o que protege de verdade
hoje são as regras do Firestore. Foi também a causa da placa cifrada na tela da frota.

**Proposta (decisão a confirmar):**

1. **Placa, chassi, modelo, status, vínculos: texto puro no Postgres.** Sem regressão de segurança (já não eram
   protegidos por chave secreta), e destrava busca, unicidade e ordenação por índice.
2. **PII (CPF/CNPJ, telefone, e-mail, nome do cliente e do usuário, endereço): cifra real só no servidor.**
   AES-256-GCM com chave de 32 bytes no `.env.vps` (mesmo modelo da `INTEGRATIONS_MASTER_KEY`, com id de
   chave para rotação), mais **índice cego** (HMAC-SHA-256 com outra chave) para busca por CPF/telefone
   exata. Nome só cifrado se a busca por nome puder ser por prefixo no servidor após decifrar o lote; caso
   contrário, discutir se nome precisa ser cifrado (LGPD: dado pessoal comum, não sensível).
3. **Chaves K-TAG (`hashedAdvKey`, `privateKey`) e senha de rastreador: cifra real no servidor** (mesma chave
   do item 2, coluna `*_enc`). São credenciais.
4. **Disco da VPS cifrado** (LUKS) e os backups `pg_dump` cifrados antes de saírem do servidor.
5. **Migração do dado:** o backfill decifra com a regra antiga (`decryptTenantValue`/`decryptKtagSecret`) e
   regrava no formato novo. Valores que não decifrarem **não** são importados em silêncio: entram em uma
   lista de exceções para o Lucas decidir.

Nada de cifra no navegador depois do corte.

## 6. Estratégia sem parada

Princípio: o Firestore continua sendo a fonte de verdade até o corte de cada coleção em cada tenant; o
Postgres nunca é lido em produção antes de ser validado.

1. **Repositório com três modos por coleção e por tenant** (`firestore` | `dual` | `postgres`), a mesma
   ideia do `TAG_HISTORY_STORE`. Mapa de modos numa tabela `data_store_modes (tenant_id, collection, mode)`
   lida com cache curto, para virar um tenant sem reiniciar o backend.
2. **Backfill:** `importFirestore --apply --tenant=X` copia fiel para `firestore_import`, e um passo de
   transformação popula as tabelas tipadas. Idempotente (upsert pelo `(tenant_id, id)`).
3. **Escrita dupla (`dual`):** todo `create/update/delete` do backend grava no Firestore **e** no Postgres,
   nessa ordem; falha no Postgres é registrada e reenfileirada, sem derrubar a requisição. A leitura continua
   do Firestore. Escritas que hoje vêm direto do navegador passam antes para a API (onda por onda).
4. **Reconciliação:** job que compara contagem e hash por documento por tenant (e uma amostra de campos);
   precisa fechar com **0 divergências por 7 dias** antes do corte. Divergências viram relatório.
5. **Corte de leitura:** `postgres` para o tenant `teste`, depois `inovar`, depois `previna`; a escrita
   continua **dupla** por mais 14 dias (o Firestore fica como espelho de segurança).
6. **Rollback:** virar o modo de volta para `firestore` (segundos, sem deploy). Funciona porque o espelho foi
   mantido. Depois de 14 dias estáveis: `postgres` puro e fim da escrita no Firestore.
7. **Janela:** só para o corte final de cada onda, curta (minutos), fora do horário comercial, com o worker
   pausado para não gravar durante a virada. Não há parada longa prevista.
8. **Backup antes de cada onda** (`pg_dump` e export do Firestore), restauração testada no início de cada
   etapa.

## 7. O que fica no Firebase

| Item | Decisão proposta | Por quê |
|---|---|---|
| **Firebase Auth** (login, tokens) | **fica** | Identidade, e-mail de redefinição, tokens verificados pelo backend. Trocar é outro projeto. |
| **Custom claims** (`tn`, `superadmin`) | **fica, mantido pelo backend** | Hoje as Functions `onTenantUserCreate/Update/Delete` recalculam a partir do Firestore. Precisam virar código do backend (Admin SDK) quando `users` migrar. |
| **Cloud Functions de cobrança (Asaas)** e webhook | **ficam até a onda 5** | `getMyInvoicePix`, `sendMyInvoiceEmail`, sincronização de faturas escrevem `invoices`. As Functions **não alcançam** o Postgres (rede interna da VPS): ou chamam um endpoint HTTPS do backend, ou a cobrança inteira vai para o backend. Recomendo mover para o backend e manter só o webhook público. |
| **Triggers do Firestore** | **precisam ser reescritos** | Existem 7: `onScheduleCreate`, `onScheduleUpdate`, `onVehicleUpdate`, `onFeedbackCreate`, `onTenantUserCreate/Update/Delete`. Quando a coleção sai do Firestore, o gatilho **para de disparar em silêncio**. Cada um vira chamada explícita no repositório do backend (ou `LISTEN/NOTIFY`). |
| **Push (FCM/VAPID)** | fica | Entrega de notificações; só a leitura das inscrições muda. |
| **Firestore em si, Storage** | desligados no fim | Depois de 30+ dias sem leitura e com export arquivado. |
| **Regras do Firestore** | substituídas pela autorização do backend | Hoje protegem leituras diretas do navegador; ao migrar, a autorização (`isInternalMember`, `isTenantClient`, `hasTenantPermission`, módulo licenciado) precisa ser **replicada inteira** no backend, com testes. |

## 8. Front

- Substituir os 18 arquivos que importam `firebase/firestore` por chamadas à API, por coleção e por onda.
  `storage.ts` vira uma fina camada de cliente de API (a Fase A já fez isso para a lista de veículos).
- **Tempo real:** os 17 `onSnapshot` (frota, notificações de agenda, painéis admin) passam para o WebSocket
  `/ws/tracking` ampliado com canais por coleção, alimentado pelo próprio repositório do backend e, entre
  processos (API e worker), por `LISTEN/NOTIFY`. Num único servidor, isso é simples; precisa ser o primeiro
  desenho da onda base.
- Offline (`getDocsFromCache`) deixa de existir; decidir se a PWA precisa de cache próprio.

## 9. Medição

**Feita em 2026-12-21**, em produção, somente leitura (contagens `count()` por tenant e coleção, amostra de 150
documentos para tamanhos e verificação de decifração, sem imprimir nenhum valor de documento): resultado na
seção 2.3. Itens que **ainda faltam**:

1. Leituras, escritas e deletes por dia dos últimos 30 dias no Console do Firebase (não tenho acesso de
   leitura ao Cloud Monitoring; o Lucas pode abrir em Firestore > Uso). Serve para confirmar quanto da
   conta vem de `audit_logs`, `tag_history`, `lastPosition` e dos listeners.
2. Quantas abas do Live Map ficam abertas no pico (multiplica as leituras dos listeners).
3. Política de retenção de `audit_logs` e de `tag_history` (decisão, não medição).

## 10. Riscos

| Risco | Impacto | Mitigação |
|---|---|---|
| **Triggers que param em silêncio** (7 Functions) | Claims de acesso desatualizados, notificações de agenda e de feedback perdidas | Reescrever cada gatilho antes do corte da coleção; teste de contrato por gatilho |
| **Autorização reescrita** (regras do Firestore → backend) | Vazamento entre tenants ou acesso negado indevido | Replicar as regras como testes; revisão de segurança antes da onda 2 |
| **Tempo real** (17 listeners) | Telas que deixam de atualizar | Canal único no backend, desenhado na base; tela a tela com flag |
| **Divergência durante o dual** | Dado diferente entre as duas bases | Reconciliador contínuo; corte só com 0 divergências por 7 dias |
| **Dados que não decifram** | Perda de placa/CPF na migração | Medido: 0 suspeitos em 920 placas, 853 clientes e 299 chassis. Manter a lista de exceções no backfill e nunca importar em silêncio |
| **Ponto único de falha** (VPS com API, worker, Traccar e banco) | Queda total e perda de dados | Backup cifrado fora da VPS, restauração testada a cada onda; avaliar réplica ou VPS de reserva antes da onda 2 |
| **Disco e memória da VPS** (8 GB RAM, ~3,6 GB livres, 62 GB de disco) | Postgres competindo com Traccar e backend | Medido: ~1,5 GB estimado com `audit_logs`, o resto são poucos MB. Manter o limite de 1 GiB do compose, avaliar `shared_buffers` e PgBouncer só se as conexões crescerem |
| **Cobrança (Asaas)** | Faturas e webhooks quebrados no corte | Última coisa a migrar; teste em sandbox da Asaas |
| **Esforço subestimado** (±40%) | Prazo | Entregar por onda; cada uma sai sozinha |
| **Backup na própria VPS** | Perde tudo junto com a máquina | O dump diário fica em `/var/backups/ktag`; só dois foram copiados à mão para o notebook. Automatizar a cópia cifrada para fora da VPS antes da onda 2 |

## 11. Decisões que dependem do Lucas

1. Cifra: confirmar a proposta da seção 5 (texto puro para placa/chassi, cifra real só no servidor para PII
   e chaves, disco e backup cifrados).
2. Quais tenants entram primeiro e qual deles é o piloto (sugestão: `teste`, depois `inovar`).
3. Cobrança: mover a lógica da Asaas das Functions para o backend (recomendado) ou manter nas Functions.
4. Onde guardar o backup fora da VPS (armazenamento de objetos, outro servidor).
5. Política de retenção de `audit_logs` (3,3 milhões, quase tudo de cargas em massa) e de `tag_history`.
6. Redis: o Monitora 360 não usa nenhum (os dois da VPS são de outros projetos). Só vale criar um se, depois
   da lista de veículos pela API, o atraso de até 15 s nas posições entre backend e worker incomodar; com a
   migração, `LISTEN/NOTIFY` do próprio Postgres cobre esse aviso.
