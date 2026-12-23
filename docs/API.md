# API do Monitora 360 (K-Tag Manager) — guia de integração

> Documento para quem precisa **integrar outro sistema** com a plataforma: como autenticar, o que a API REST
> expõe, como receber posições em tempo real e o que **não** está na API.
>
> Fonte: código em `packages/backend/src` (rotas montadas em `server.ts`). Quando o código e este
> documento divergirem, vale o código. Os campos de corpo só aparecem aqui onde foram lidos no código;
> o resto aponta para o arquivo da rota.
>
> Este guia descreve o código do **working tree** no momento da escrita (inclui alterações ainda não
> commitadas em `server.ts`, `routes/blocking.ts` e `routes/trackers.ts`).

## Sumário

1. [Visão geral e como as peças se encaixam](#1-visão-geral)
2. [Autenticação (passo a passo)](#2-autenticação)
3. [URL base e resolução de tenant](#3-url-base-e-tenant)
4. [A borda de produção (Cloudflare)](#4-a-borda-de-produção)
5. [Convenções de resposta](#5-convenções-de-resposta)
6. [Limites de taxa](#6-limites-de-taxa)
7. [Licença de módulos e permissões](#7-licença-de-módulos-e-permissões)
8. [Tempo real (WebSocket)](#8-tempo-real-websocket)
9. [O que **não** está na API REST](#9-o-que-não-está-na-api-rest)
10. [Receitas de integração](#10-receitas-de-integração)
11. [Referência de endpoints](#11-referência-de-endpoints)
12. [Problemas conhecidos e armadilhas](#12-problemas-conhecidos-e-armadilhas)

---

## 1. Visão geral

```
 Rastreador (GT06 :5023 / EasyTrack :5056)         K-TAG (API do fornecedor)
            │ TCP/UDP                                        │ polling (worker)
            ▼                                                ▼
        Traccar  ──── REST + WebSocket ───▶  Backend Express (packages/backend)  ◀── worker.ts
                                                │        │            │
                                   Firestore (dados)   Postgres*   WebSocket /ws/tracking
                                                │
                                      Cliente HTTP (seu sistema, ou o SPA React)
```

\* O Postgres é opcional e só é usado se `AUTHZ_STORE` / `TAG_HISTORY_STORE` estiverem configurados
(`.env.example`). Por padrão tudo vive no Firestore.

Pontos que moldam qualquer integração:

- **Multi-tenant.** Cada empresa é um *tenant* isolado. Toda chamada autenticada é feita "dentro" de um tenant.
- **Não existe chave de API nem credencial de máquina.** A autenticação é por *Firebase ID token* de um
  usuário real (veja a seção 2).
- **Não existem webhooks de saída.** Para saber de uma posição nova você usa o WebSocket (seção 8) ou
  faz polling.
- **Duas fontes de posição:** equipamentos Traccar (XADTAG, H-TAG, rastreadores veiculares) e K-TAG
  (API do fornecedor, lida por um worker). A API unifica as duas em `/vehicles/:id/position` e
  `/vehicles/:id/history`.

---

## 2. Autenticação

Todo endpoint `/api/*` (exceto os listados como públicos) exige:

```
Authorization: Bearer <Firebase ID token>
```

O backend valida o token com o Firebase Admin e, em seguida, lê o documento
`tenants/{tenantId}/users/{uid}` (ou a tabela `tenant_users`, se `AUTHZ_STORE=postgres`):

| Situação | Resposta |
|---|---|
| Sem header `Bearer` | `401 {"ok":false,"error":"Autenticação necessária."}` |
| Token inválido/expirado | `401 {"ok":false,"error":"Sessão inválida ou expirada."}` |
| Usuário não é membro **aprovado** (`status: "approved"`) do tenant | `403 "Usuário não pertence a esta empresa."` |
| Papel `client` sem `clientId` | `403 "Conta de cliente sem vínculo válido."` |
| Backend sem credencial Firebase Admin / Postgres de autorização fora | `503` |

### 2.1 Crie um usuário técnico para a integração

Não use a conta de uma pessoa. Crie um usuário dedicado no tenant (pela tela **Usuários**, ou pela callable
`createTenantUser` — veja a seção 9) e dê a ele:

- um `role` interno (`admin`, `admin_tecnico`, `moderator`, `user` ou `technician`); a maioria das rotas
  exige um desses (`requireInternalUser`);
- idealmente um **cargo customizado** (`customRoleId`) com somente as permissões que a integração usa.
  Atenção: com cargo customizado, a lista `permissions` **substitui por completo** os padrões do `role`
  (veja a seção 7). O `role` base continua sendo checado nas rotas que usam `requireInternalUser`.

O papel `client` serve para integrações **do ponto de vista do cliente final** (só enxerga os próprios
veículos): ver `/api/client/fleet` e as restrições por `clientId`.

### 2.2 Obter o token (REST do Firebase Auth)

Você precisa da **Web API Key** do projeto Firebase (a mesma usada pelo SPA, variável
`VITE_FIREBASE_API_KEY`). Ela identifica o projeto e não é um segredo de autorização, mas peça-a ao
responsável pela plataforma.

> **Confirme na documentação do Firebase Auth REST API** antes de ir para produção: os endpoints abaixo são
> os documentados publicamente pelo Google, não são código deste repositório.

```bash
# Login (e-mail + senha do usuário técnico)
curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$FIREBASE_WEB_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"email":"integracao@suaempresa.com","password":"<senha>","returnSecureToken":true}'
# → { "idToken": "...", "refreshToken": "...", "expiresIn": "3600", "localId": "<uid>" }
```

O `idToken` vale cerca de **1 hora**. Renove com o `refreshToken`, sem pedir a senha de novo:

```bash
curl -s "https://securetoken.googleapis.com/v1/token?key=$FIREBASE_WEB_API_KEY" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d "grant_type=refresh_token&refresh_token=$REFRESH_TOKEN"
# → { "id_token": "...", "refresh_token": "...", "expires_in": "3600" }
```

Guarde o `refreshToken` como segredo e renove o `idToken` pouco antes de expirar (ou ao receber `401`).

Se a identidade foi alterada (papel, tenant), o token novo carrega as *claims* atualizadas; o backend
**não confia só na claim** — sempre confere o documento do usuário no tenant.

### 2.3 Primeira chamada

```bash
curl -s https://<tenant>.monitora360.online/api/tenant/modules \
  -H "Authorization: Bearer $ID_TOKEN"
# → { "modules": ["trackers","scheduling"] }
```

---

## 3. URL base e tenant

O tenant vem do **hostname** da requisição (`resolveTenant` em `server.ts`):

| Host | Tenant resolvido |
|---|---|
| `<tenant>.monitora360.online` ou `<tenant>.ktagfinder.app` | `<tenant>` |
| `api.…` ou `api-vps.…` | header `X-Tenant-Id` **ou** query `?tenant=`; sem nenhum dos dois, vira apex (sem tenant) |
| `localhost`, `127.0.0.1`, `*.localhost` | `X-Tenant-Id` / `?tenant=` / `DEFAULT_DEV_TENANT` (padrão `dev-tenant`) |
| domínio apex (sem subdomínio) | apex: landing/placeholder, sem API de tenant |

- Subdomínios reservados retornam `403 {"error":"Subdomínio reservado: …"}`:
  `api`, `api-vps`, `www`, `mail`, `ftp`, `static`, `cdn`, `auth`, `app`, `system`, `root`, `localhost`, `lock`
  (os dois primeiros só funcionam como *gateway* quando você informa `X-Tenant-Id`).
- `admin` é o **painel da plataforma** (super-admin), não um tenant de empresa. As rotas de empresa respondem
  `400 "Empresa inválida."` nele.
- O domínio legado `ktagfinder.app` continua aceito junto com `monitora360.online`.

Recomendação: use sempre `https://<tenant>.monitora360.online/api/...`. É o único formato que não depende
de header extra.

---

## 4. A borda de produção

Em produção (`NODE_ENV=production`) o backend **rejeita com `403 {"error":"forbidden"}`** toda requisição que
não traga o header `X-Origin-Secret` correto. Quem injeta esse header é a regra de transformação da
Cloudflare. Consequências para quem integra:

- Chame sempre o **hostname público** (que passa pela Cloudflare). Nunca o IP da VPS nem a porta `4000`.
- Se `CF_ORIGIN_SECRET` não estiver configurado, o backend responde `503 "origin not configured"` a tudo.
- **CORS só afeta navegadores.** Requisições sem header `Origin` (curl, servidor para servidor) passam. Um
  navegador só é aceito de `https://*.monitora360.online` ou `https://*.ktagfinder.app`.
- O backend usa `trust proxy = 2` (Cloudflare + proxy). O IP usado nos limites de taxa é o do cliente real.
- Corpo JSON limitado a **100 kB**.

---

## 5. Convenções de resposta

O envelope mais comum é:

```jsonc
// sucesso
{ "ok": true, "data": { ... } }
// erro
{ "ok": false, "error": "Mensagem em português", "errorCode": "OPCIONAL" }   // alguns usam "code"
```

**Mas não é uniforme.** Trate cada endpoint conforme a seção 11. Exemplos de formatos diferentes:

| Endpoint | Formato real |
|---|---|
| `GET /api/health` | `{ "status": "ok", "tenantId", "realtime", "tagHistoryStore" }` (ou `503 {"status":"unavailable"}`) |
| `GET /api/tenant/modules` | `{ "modules": [...] }` (sem `ok`) |
| `POST /api/geocode` | corpo cru do geocodificador (sem `ok`) |
| `POST /api/reverse-geocode` | `{ "result": {address,lat,lng}, "provider_used" }` (sem `ok`) |
| `/api/integrations/*` | `{ "ok": true, "providers": [...] }` / `{ "ok": true, "integration": {...} }` |
| `GET /api/sga/vehicle-lookup` | `{ "ok": true, "found": bool, "vehicle": {...} }` |
| `/api/security/*` | campos soltos (`incident`, `incidents`, `trackingToken`, `links`…) ao lado de `ok` |
| `/api/audit`, `/api/telemetry/firestore` | `201 {"ok":true}` / `204` sem corpo |

Outras convenções:

- **Datas:** timestamps de posição/histórico em **milissegundos desde a época** (`number`); parâmetros
  `from`/`to` em **ISO 8601**. Campos `fixTime`/`deviceTime`/`serverTime` vindos do Traccar são strings ISO.
- **Cache:** endpoints de posição, histórico, bloqueio e âncora respondem `Cache-Control: no-store`.
- **`X-Request-Id`:** em `GET /vehicles/:id/history` você pode enviar `X-Request-Id` (`[A-Za-z0-9._-]{1,100}`);
  ele volta no header, no corpo (`requestId`) e nos logs. Sem ele, o servidor gera um UUID.
- **ETag:** `GET /vehicles/list` devolve `ETag`; reenvie em `If-None-Match` para receber `304`. Use
  `?fresh=1` para ignorar o cache de servidor logo depois de uma escrita.
- **Paginação:** cursor **opaco** (`nextCursor`/`cursor`). Nunca tente decodificá-lo; ele vale para os mesmos
  filtros que o geraram (`400 "Cursor não corresponde aos filtros atuais."`).
- **Idioma:** mensagens de erro em português. Para lógica, prefira o status HTTP e o `errorCode`/`code`.

Status usados: `400` entrada inválida · `401` sem sessão · `403` sem permissão/módulo/origem · `404` não
encontrado · `409` conflito de estado · `410` link público expirado · `422` tag de tipo incompatível ·
`429` limite de taxa · `502` provedor externo (Traccar/K-TAG/SGA) · `503` serviço dependente indisponível.

---

## 6. Limites de taxa

Aplicados com `express-rate-limit` (janela de 1 minuto, cabeçalhos `RateLimit-*` no padrão *draft-7*):

| Escopo | Limite | Chave |
|---|---|---|
| Qualquer `/api/*` | 120 / min | IP |
| `POST /api/proxy` | 20 / min (além do global) | IP |
| `GET /vehicles/:id/history` | 20 / min (`HISTORY_RATE_LIMIT_PER_MINUTE`) | usuário + veículo |
| `POST /blocking/vehicles/:id/commands` | 5 / min | tenant + usuário + veículo |
| `POST/DELETE /blocking/vehicles/:id/schedule` | 5 / min | tenant + usuário + veículo |
| `POST /trackers/:id/command` | 5 / min | tenant + usuário + equipamento |
| `PUT/DELETE /anchors/vehicles/:id` | 10 / min | tenant + usuário + veículo |
| Escrita em `/integrations/:provider` | 20 / min | IP |
| `GET /sga/vehicle-lookup` | 30 / min | IP |
| `POST /security/vehicle-lookup` | 20 / min | IP |
| `GET /public/tracking/:token` | 120 / min | IP |

`429` do histórico devolve `{ ok:false, requestId, errorCode:"RATE_LIMITED", error }`. Os demais devolvem
`{ error }` ou `{ ok:false, error }`.

---

## 7. Licença de módulos e permissões

Uma rota só responde se três camadas permitirem, nesta ordem:

1. **Licença do tenant.** O tenant precisa estar ativo e ter o módulo em `settings.features`
   (`scheduling`, `trackers`, `shipments`). **Lista ausente = negado.** O plano comercial não concede acesso
   sozinho. Sem o módulo: `403 "Módulo não contratado/liberado para esta empresa."`. Super-admin da
   plataforma passa por cima.
   Consulte o que está liberado em `GET /api/tenant/modules`.
2. **Bloqueio remoto** exige, além do módulo `trackers`, `settings.blockingEnabled === true` no tenant
   (`403 "Bloqueio não liberado para esta empresa."`).
3. **Papel / permissão do usuário.**
   - Cargo **de sistema** (sem `customRoleId`): vale a lista de papéis padrão da rota. Papéis conhecidos:
     `admin`, `admin_tecnico`, `moderator`, `user`, `technician`, `client`.
   - Cargo **customizado**: o usuário recebe só o que está em `permissions` do cargo
     (`tenants/{tid}/custom_roles/{id}`). A lista **substitui** os padrões do `role`; não se soma a eles.
   - Super-admin da plataforma (`globalAdmin`) passa nas checagens de permissão e licença.

Permissões que aparecem nas rotas:

| Permissão | Padrão (papéis) | Usada em |
|---|---|---|
| `ROUTE_VEHICLES` | admin, moderator, user, client (lista) · admin, moderator, user (resumo) | `GET /vehicles`, `/vehicles/summary` |
| `ACTION_VEHICLES_MANAGE` | admin, moderator | criar/editar/excluir veículo, vincular tag |
| `ROUTE_TAGS` | admin, moderator | `GET /xadtags` (lista) |
| `ACTION_TAGS_MANAGE` | admin, moderator | criar/editar/importar tags e XADTAG/H-TAG |
| `ROUTE_ASSETS` | admin, moderator | todo `/api/trackers` |
| `ACTION_TRACKER_BLOCK` | admin, moderator | comandos e habilitação de bloqueio |
| `ROUTE_SECURITY` / `ACTION_SECURITY_MANAGE` / `ACTION_SECURITY_DELETE` | admin, moderator / admin, moderator / admin | `/api/security` |
| `ROUTE_GUARDIAN` / `ACTION_GUARDIAN_MANAGE` | admin, moderator | `/api/guardian` |
| `ROUTE_SCHEDULES`, `ROUTE_SCHEDULE_NEW`, `ROUTE_CALENDAR` | por papel (veja `routes/scheduling.ts`) | `/api/scheduling` |
| `ACTION_INTEGRATIONS_MANAGE` | admin | `/api/integrations` |
| `ROUTE_SHIPMENTS` | admin, admin_tecnico, moderator, user, technician | `/api/melhorenvio` |

Observações:
- O papel `client` enxerga **só os veículos do próprio `clientId`** nas rotas de veículo, posição, histórico
  e mapa. Ele pode comandar bloqueio **apenas** se o tenant, o cliente (`hasAccess`) e o veículo
  (`clientBlockingAllowed`) autorizarem.
- Para ver as permissões `ROUTE_*` / `ACTION_*` cadastradas num cargo, use a tela de **Configurações →
  Permissões**.

---

## 8. Tempo real (WebSocket)

```
wss://<tenant>.monitora360.online/ws/tracking?tenant=<tenantId>
Sec-WebSocket-Protocol: firebase.<ID_TOKEN>
Origin: https://<tenant>.monitora360.online
```

- O token Firebase vai **no subprotocolo** `firebase.<token>` (não em header `Authorization`).
- `tenant` na query é obrigatório. O usuário precisa ser membro **aprovado** do tenant.
- **Em produção o `Origin` é validado** contra `https://*.monitora360.online|ktagfinder.app`. Um cliente de
  servidor (Node, Python…) precisa enviar esse header manualmente.
- Papel `client`: recebe só mensagens dos veículos do próprio `clientId` (o filtro usa `data.linkedEntityId`).
  A lista de veículos é lida **na conexão**; reconecte se o vínculo mudar.
- Falha de autenticação fecha a conexão com código `1008 "unauthorized"`.
- O token expira em ~1 h, mas a conexão aberta não é derrubada por isso; para uma sessão longa, reconecte
  periodicamente com um token novo.

Mensagens (JSON, sentido servidor → cliente; o servidor não espera mensagens do cliente):

| `type` | Quando | Corpo |
|---|---|---|
| `connected` | logo após autenticar | `{ "type": "connected" }` |
| `position` | posição nova de um equipamento do tenant | `{ "type":"position", "data": <posição> }` |
| `event` | evento do Traccar (ex.: ignição, geocerca) | `{ "type":"event", "data": <evento Traccar> }` |
| `remove` | marcador removido do mapa | `{ "type":"remove", "id": "<markerId>" }` |

O `data` de `position` é um `TraccarPosition` (`deviceId`, `latitude`, `longitude`, `speed`, `course`,
`altitude`, `address?`, `fixTime`, `deviceTime`, `serverTime`, `valid`, `attributes`) **ou** um ativo do mapa
(`LiveMapTrackedAsset`, com `linkedEntityId` = id do veículo, `status`, `equipmentType`…). Os tipos estão em
`packages/shared/src/index.ts`.

> **Não há webhooks de saída.** Sem WebSocket, a alternativa é polling em `GET /api/livemap` (cache de 15 s no
> servidor) ou `GET /api/vehicles/:id/position`.

---

## 9. O que **não** está na API REST

Uma parte grande do sistema **não passa por este backend Express**. Se o que você precisa não está na
seção 11, é provável que esteja aqui:

- **Clientes, agendamentos (ordens de serviço), técnicos, envios, financeiro de técnicos, relatórios,
  configurações, cargos/permissões, anúncios, feedback** são lidos e gravados **direto no Firestore**,
  em `tenants/{tenantId}/...`, protegidos pelas Firestore Rules (`firestore.rules`). O front usa o SDK
  do Firebase com a sessão do usuário. Uma integração pode fazer o mesmo (SDK ou REST do Firestore) com o
  token do usuário técnico, respeitando as regras. Os índices estão em `firestore.indexes.json`.
  *(A exceção em agenda é a disponibilidade e a reserva de horário, que têm rotas — seção 11.9.)*
- **Operações de tenant, usuário e cobrança** são **Cloud Functions callables** (`functions/index.js`):
  `createTenant`, `createTenantUser`, `resetTenantUserPassword`, `deleteTenantUser`,
  `createTenantSubscription`, `listMyTenantInvoices`, etc. A lista completa está em
  [`KTAG.md` §5.4](../KTAG.md). O webhook de cobrança do **Asaas** (`asaasWebhook`) também é uma Cloud
  Function.
- **Telas e rotas do front** (`/map`, `/vehicles`…) estão em `KTAG.md` §5.1.
- A seção 5.3 do `KTAG.md` lista só as rotas antigas do `server.ts`; **este documento é a referência atual**
  da API Express.

> Existe um `trackingRouter` em `routes/tracking.ts` (`/devices`, `/devices/:id/command`…) que **não é montado**
> em `server.ts`. Não é uma API disponível; não integre com ele.

---

## 10. Receitas de integração

Nos exemplos: `BASE=https://acme.monitora360.online` e `AUTH="Authorization: Bearer $ID_TOKEN"`.

### 10.1 Cadastrar um veículo e vincular uma tag

```bash
# 1) Criar o veículo (placa, modelo e clientId obrigatórios)
curl -s -X POST "$BASE/api/vehicles" -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"plate":"ABC1D23","model":"Gol 1.6","clientId":"<clientId>"}'
# → 201 { "ok": true, "data": { "id": "...", "plate": "ABC1D23", ... } }

# 2) Vincular a tag (única operação de vínculo; transacional)
curl -s -X PUT "$BASE/api/vehicles/<vehicleId>/tag" -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"tagId":"<tagId>"}'
# → 200 { "ok": true, "data": { "vehicleId": "...", "tagId": "..." } }
# 409 se a tag já está em outro veículo.
```

Desvincular exige motivo: `DELETE /api/vehicles/:id/tag` com `{"reason":"..."}` (corpo obrigatório).
A placa e o chassi são **criptografados** no banco e devolvidos já decifrados pela API.
`POST /api/xadtags/:id/link` e `/unlink` respondem `410`: use as rotas acima.

### 10.2 Posição atual de um veículo

```bash
curl -s "$BASE/api/vehicles/<vehicleId>/position" -H "$AUTH"
# → { "ok": true, "data": { "id","vehicleId","tagId","provider":"traccar"|"ktag",
#       "timestamp": <ms>, "lat","lon","address","speed","course","altitude","battery",
#       "degraded": false, ... } }
```

- `degraded: true` significa que o provedor não respondeu e você recebeu a **última posição conhecida**
  (`status: "no_response" | "error"` ou `errorCode: "TRACCAR_UNAVAILABLE"`). Trate como dado possivelmente velho
  e confira `timestamp`.
- `404` com `errorCode: "POSITION_NOT_FOUND"`: o equipamento nunca reportou posição válida.
- `409`: veículo sem equipamento. `422`: a tag vinculada não é XADTAG/H-TAG.
- Para **toda a frota de uma vez** use `GET /api/livemap` (seção 11.5), que é bem mais barato que um
  `GET` por veículo.

### 10.3 Histórico paginado

```bash
curl -s "$BASE/api/vehicles/<vehicleId>/history?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&limit=500" \
  -H "$AUTH" -H 'X-Request-Id: meu-id-123'
```

Parâmetros:

| Param | Regra |
|---|---|
| `from`, `to` | **Obrigatórios**, ISO 8601; `from < to`; intervalo máximo **30 dias** (`HISTORY_MAX_RANGE_DAYS`) |
| `limit` | inteiro de 1 a **1500** (`HISTORY_POINT_LIMIT_MAX`); padrão `HISTORY_PAGE_SIZE_DEFAULT` (500) |
| `cursor` | o `nextCursor` da página anterior |

Resposta (`data`): `requestId`, `subjectType`, `subjectId`, `from`, `to`, `points[]`, `nextCursor`
(`null` na última página), `truncated`, `partial`, `warnings[]`. Cada ponto:

```jsonc
{ "id": "traccar:123", "tagId": "...", "vehicleId": "...", "provider": "traccar" | "ktag",
  "timestamp": 1764979200000, "latitude": -23.5, "longitude": -46.6, "address": null,
  "speed": 0, "course": 0, "altitude": 0, "accuracy": 0, "battery": { "level": 60, "label": "Médio" },
  "heartbeat": false }
```

- A ordem é **do mais recente para o mais antigo**; pontos são deduplicados e podem vir de mais de um
  equipamento se o veículo trocou de tag no período (por isso `provider` e `tagId` em cada ponto).
- `partial: true` + `warnings[]` = um dos provedores falhou; os pontos devolvidos são só do outro.
- Erros: `errorCode` ∈ `INVALID_RANGE`, `INVALID_CURSOR`, `TAG_NOT_FOUND`, `RATE_LIMITED`,
  `PROVIDER_UNAVAILABLE`. Veja `HistoryErrorCode` em `services/trackingHistoryService.ts`.
- Para varrer um período longo, repita a chamada com `cursor=<nextCursor>` até `nextCursor` ser `null`.
- A retenção do histórico K-TAG é de `KTAG_HISTORY_RETENTION_DAYS` (padrão 30). O fornecedor K-TAG só entrega
  o ponto mais recente: **não há recuperação retroativa** de pontos perdidos entre os ciclos do worker.

### 10.4 Registrar um XADTAG / H-TAG

```bash
curl -s -X POST "$BASE/api/integrations/traccar/xadtags" -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"model":"H_TAG","name":"H-TAG 001","imei":"<15 dígitos válidos>"}'
```

- `model`: `"XADTAG"` ou `"H_TAG"`. `name`, `traqcareId`, `powerType` (`battery`|`12v`),
  `batteryWarrantyYears`, `batteryStartedAt` são opcionais.
- Identificador (`identifierOriginal` ou `imei`): **H-TAG aceita só IMEI de 15 dígitos com dígito de Luhn.**
  XADTAG tem regras próprias (serial/MAC; perfil legado de 10 dígitos que recebe zeros à esquerda — veja
  `TRACKING_ARCHITECTURE.md` e `domain/xadtag.ts`).
- Resposta: `201` criado, `200` já existia, **`202`** se o Traccar estava indisponível (a tag fica
  `pending`; repita com `POST /api/xadtags/:id/retry`).
- **A criação não prova comunicação.** O equipamento só é considerado validado quando chega a primeira posição
  real (`communicationValidatedAt`). Use `POST /api/xadtags/:id/check` para checar.
- O aparelho precisa apontar para o servidor Traccar: **GT06 na porta 5023**, **EasyTrack (H-TAG E3+) na
  5056**. O endereço público de recebimento configurado para o tenant sai em
  `GET /api/trackers/server-config` (`{ tcp?: {host,port}, udp?: {host,port} }`; vazio = não configurado).
- Para **rastreadores veiculares** (Suntech, Teltonika, Queclink, Concox…), o cadastro é outro:
  `POST /api/trackers` (IMEI de 15 dígitos + Luhn, `modelId` de `GET /api/trackers/models`, `stockId`
  obrigatório). Lote: `POST /api/trackers/batch` (1–500 itens).
- Para K-TAG (fornecedor Feibao): `POST /api/tags` com `name` e `accessoryId` (serial) obrigatórios; `imei`
  opcional liga a tag ao Traccar. Tipos XADTAG/H-TAG **não** passam por aqui (`400`).

### 10.5 Bloquear / desbloquear um veículo

Pré-requisitos (todos): módulo `trackers`; `settings.blockingEnabled` do tenant; veículo com rastreador
vinculado; modelo **homologado** (perfil de bloqueio); equipamento com bloqueio habilitado
(`blockingDisabled !== true`); usuário com `ACTION_TRACKER_BLOCK` (admin/moderator por padrão) **ou** cliente
autorizado.

```bash
# Estado atual (online? último comando? agendamento? velocidade?)
curl -s "$BASE/api/blocking/vehicles/<vehicleId>" -H "$AUTH"
# → { "ok": true, "data": { "enabled": true, "online": true, "lastCommand": {...},
#       "scheduled": null, "speedKmh": 0, "moving": false } }

# Enviar AGORA (só com o equipamento online)
curl -s -X POST "$BASE/api/blocking/vehicles/<vehicleId>/commands" -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"action":"block","confirmed":true}'          # ou "unblock"
# → { "ok": true, "data": { "operationId": "...", "status": "sent", "message": "..." } }

# Se estiver OFFLINE: agendar para quando voltar
curl -s -X POST "$BASE/api/blocking/vehicles/<vehicleId>/schedule" -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"action":"block","confirmed":true}'
curl -s -X DELETE "$BASE/api/blocking/vehicles/<vehicleId>/schedule" -H "$AUTH"   # cancelar
```

- `confirmed: true` é **obrigatório** (`400 "Confirmação necessária."`). `action` ∈ `block` | `unblock`.
- Comando imediato com equipamento offline → `409 "Rastreador offline…"`. Agendamento com equipamento online →
  `409 "O equipamento está online. Envie o comando agora."`.
- **`status: "sent"` não é confirmação física.** Depende do protocolo do aparelho. O servidor envia o bloqueio
  mesmo com o veículo em movimento; use `speedKmh`/`moving` para decidir no seu lado.
- Agendamentos expiram em **24 h** (`SCHEDULE_TTL_MS`; a resposta traz `ttlHours`).
- Limite: 5 por minuto por veículo/usuário.

### 10.6 Link público de rastreamento (sem login)

Para o cliente final acompanhar um veículo/ocorrência sem conta. O link nasce de uma **ocorrência de
segurança** (`POST /api/security/incidents`, que já devolve `trackingToken` e `trackingLink` por 24 h) ou de
`POST /api/security/incidents/:id/links` (`{"hours": N}`).

```bash
curl -s "https://<qualquer-host>/api/public/tracking/<token>"        # sem Authorization
curl -s "https://<qualquer-host>/api/public/tracking/<token>?refresh=1"
```

- O token é global (16–160 caracteres `A-Za-z0-9_-`) e **resolve o tenant sozinho**; não depende do subdomínio.
- Resposta: `{ ok, kind, plate, model, incidentType, status, location:{lat,lon,address,at}|null, expiresAt, checkedAt, live }`.
  Só campos da lista permitida; sempre `Cache-Control: private, no-store`.
- `?refresh=1` força a atualização da tag, com **cooldown de 30 s por veículo**.
- `404` token inválido/inexistente · **`410`** link expirado, revogado, ocorrência cancelada/perdida ou
  tenant inativo.
- A URL de página para o usuário é `/#/track/<token>` (rota do front, `PublicTracking`).

---

## 11. Referência de endpoints

Legenda de acesso: **Auth** = qualquer membro aprovado · **Interno** = papéis `admin`, `admin_tecnico`,
`moderator`, `user`, `technician` · **Mód.** = módulo licenciado · **GA** = admin global da plataforma.
Onde a coluna "Corpo/Query" diz *ver arquivo*, os campos não foram detalhados neste guia.

### 11.1 Sistema e utilidades

| Método e caminho | Acesso | Resumo |
|---|---|---|
| `GET /api/health` | público (passa pela borda) | `{status,tenantId,realtime,tagHistoryStore}`; `503` se o banco configurado cair |
| `GET /api/tenant/modules` | Auth | módulos licenciados do tenant |
| `POST /api/audit` | Auth | grava evento de auditoria. Corpo: `action` ∈ `CREATE,UPDATE,DELETE,LOGIN,LOGOUT,EXPORT,VIEW`, `entity` (≤80), `details` (≤4000), `entityId?`, `userName?`, `userEmail?` |
| `POST /api/telemetry/firestore` | Auth | métricas de leitura do front (`metrics[]`, 1–100). Uso interno do SPA |
| `POST /api/geocode` | Auth | `{address, geocoderPreferences?}` → geocodificação direta multi-provedor |
| `POST /api/reverse-geocode` | Auth | `{lat, lng}` → `{result:{address,lat,lng}, provider_used}`; `(0,0)` é rejeitado |
| `POST /api/proxy` | Interno | proxy HTTP com proteção SSRF (hosts privados bloqueados; `PROXY_ALLOWED_HOSTS`; sem redirects; 15 s; resposta ≤5 MB) |
| `POST /api/track` | Interno | rastreio de encomenda (`{code, apiKey}`) via Wonca |

### 11.2 Veículos — `/api/vehicles` (também montado em `/api/livemap/vehicles`)

| Método e caminho | Permissão | Corpo/Query | Resumo |
|---|---|---|---|
| `GET /` | `ROUTE_VEHICLES` | `limit` (1–100, padrão 50), `cursor`, `direction=previous`, `search`, `status`, `companyId`, `ownershipStatus`, `installationType`, `tag` | lista paginada. `data:{items,nextCursor,previousCursor,hasNextPage,hasPreviousPage,pageSize}`. `fallback:true` quando o índice de busca está montando; `503 errorCode:"SEARCH_INDEX_BUILDING"` |
| `GET /summary` | `ROUTE_VEHICLES` | — | `data:{total,withTag,withoutTag}` |
| `GET /list` | Auth (cliente vê só os seus) | `fresh=1` | lista **completa** e decifrada (até 20 000), com `ETag`/`304` |
| `POST /` | `ACTION_VEHICLES_MANAGE` | `plate`, `model`, `clientId` obrigatórios; `id?`, `chassis?` e demais campos livres | `201`; `409` se o `id` já existe |
| `PUT /:vehicleId` | `ACTION_VEHICLES_MANAGE` | campos a alterar | `tagId`, `trackerId`, `lastPosition`, `createdAt`, `clientBlockingAllowed` etc. são **protegidos** e ignorados |
| `DELETE /:vehicleId` | `ACTION_VEHICLES_MANAGE` | — | `409` se ainda tem rastreador; libera a tag |
| `POST /reindex-client/:clientId` | `ACTION_VEHICLES_MANAGE` | — | reconstrói o índice de busca dos veículos do cliente |
| `PUT /:vehicleId/tag` | `ACTION_VEHICLES_MANAGE` | `{tagId}` | vínculo transacional; `409` se a tag está em uso |
| `DELETE /:vehicleId/tag` | `ACTION_VEHICLES_MANAGE` | `{reason}` obrigatório | desvínculo transacional |
| `GET /:vehicleId/position` | Auth (cliente: só o seu) | — | posição atual (receita 10.2) |
| `GET /:vehicleId/history` | Auth (cliente: só o seu) | `from`,`to`,`limit`,`cursor` | histórico (receita 10.3) |

### 11.3 Tags — `/api/tags` (K-TAG) e `/api/xadtags` (XADTAG / H-TAG)

`/api/xadtags` e `/api/integrations/traccar/xadtags` são **o mesmo router** (alias).

| Método e caminho | Permissão | Resumo |
|---|---|---|
| `POST /api/tags` | `ACTION_TAGS_MANAGE` | cria K-TAG: `name`, `accessoryId` (serial) obrigatórios; `imei?`, `powerType?`, `batteryWarrantyYears?`, `batteryStartedAt?`, `hashedAdvKey?`, `privateKey?` (as chaves são cifradas). `409` serial/IMEI duplicado ou limite `limiteTags` do tenant |
| `PUT /api/tags/:id` | `ACTION_TAGS_MANAGE` | edita K-TAG (XADTAG/H-TAG → `400`) |
| `DELETE /api/tags/:id` | `ACTION_TAGS_MANAGE` | remove K-TAG — ver `routes/tags.ts` |
| `POST /api/xadtags` | `ACTION_TAGS_MANAGE` | registra XADTAG/H-TAG (receita 10.4) |
| `GET /api/xadtags` | `ROUTE_TAGS` | lista as tags Traccar do tenant (clientes: `403`) |
| `GET /api/xadtags/:id` | Auth (cliente: só tag de veículo seu) | detalhe |
| `PUT /api/xadtags/:id` | `ACTION_TAGS_MANAGE` | edita/reconcilia (`name`, `identifierOriginal`, `traqcareId`, `powerType`, …) |
| `POST /api/xadtags/:id/retry` | `ACTION_TAGS_MANAGE` | refaz o cadastro idempotente no Traccar |
| `POST /api/xadtags/:id/check` | Auth | consulta posição e valida comunicação |
| `GET /api/xadtags/:id/history` | Auth | histórico bruto da tag (`from`/`to`; padrão: últimas 24 h) — ver arquivo |
| `POST /api/xadtags/import/preview` · `/import/commit` | `ACTION_TAGS_MANAGE` | importação em lote (`{model, rows[]}`, até 1000 linhas; 5 em paralelo) |
| `POST /api/xadtags/:id/link` · `/unlink` | — | **`410`**, use `PUT/DELETE /api/vehicles/:id/tag` |

### 11.4 Rastreadores veiculares — `/api/trackers`

Exige módulo **`trackers`** + `ROUTE_ASSETS` (admin, moderator por padrão) + papel interno.

| Método e caminho | Permissão extra | Resumo |
|---|---|---|
| `GET /models` | — | catálogo de modelos (Suntech, Teltonika, Queclink, Concox, TrackerKing, Meitrack…) mais os cadastrados |
| `GET /` | — | lista os equipamentos do tenant (senha nunca é devolvida; só `hasPassword`) |
| `GET /by-vehicle/:vehicleId` | — | equipamento do veículo + chip (ICCID/linha); `data:null` se não houver |
| `GET /status` | — | status de comunicação da frota; `?refresh=1` ignora o cache |
| `GET /server-config` | — | endereço público TCP/UDP para configurar o aparelho |
| `GET /available-sim-cards` | — | chips livres (`in_stock`/`returned`) |
| `POST /` | — | cadastra: `imei` (15 dígitos + Luhn), `modelId`, `stockId` obrigatórios; `serialNumber`, `simCardId`, `password`, `invertedLockOutput`, `minBatteryVoltage`, `maxBatteryVoltage`, `brand`, `supplierId`, `purchaseDate`, `purchaseValue`, `warrantyMonths`, `batch`, `notes` opcionais. `409` IMEI duplicado |
| `POST /batch` | — | `{items[], defaults?, chip?}` (1–500) → `{created, errors[{row,error}]}`; ICCID com `chip.mode` `create`\|`link` |
| `POST /batch-update` | — | `{imeis[], changes}` (1–500); `changes` ∈ `supplierId,purchaseDate,warrantyMonths,stockId,batch,brand,modelId` |
| `PATCH /:id` | — | edita (precisa de `modelId` válido; com bloqueio ativo não troca o modelo) |
| `DELETE /:id` | — | exclui; `409` se vinculado, em uso ou com bloqueio ativo |
| `PATCH /:id/active` | — | `{active: boolean}`; não desativa se vinculado ou com bloqueio |
| `POST /:id/sync` | — | força a sincronização com o Traccar |
| `PUT /:id/vehicle` | — | `{vehicleId}` vincula; `409` se um dos lados já está ocupado |
| `DELETE /:id/vehicle` | — | desvincula |
| `DELETE /sim-cards/:simId/tracker` | — | desassocia o chip do equipamento |
| `GET /:id/commands` | — | comandos disponíveis (com `disabledReason`) e recentes |
| `POST /:id/command` | `ACTION_TRACKER_BLOCK` | `{command, confirmed:true}`; `command` ∈ `block`, `unblock`, `position_single`, `reboot`. Bloqueio exige online e homologação |
| `GET /:id/log` | — | linha do tempo do equipamento (`limit` ≤50, `before`) |
| `PATCH /:id/blocking` | `ACTION_TRACKER_BLOCK` | `{enabled: boolean}` liga/desliga o bloqueio no equipamento |

### 11.5 Mapa ao vivo — `/api/livemap`

| Método e caminho | Acesso | Resumo |
|---|---|---|
| `GET /api/livemap` | Auth (cliente filtrado) | **todos os ativos com posição**, de K-TAG, XADTAG/H-TAG e rastreadores veiculares num só formato (`LiveMapTrackedAsset`): `id`, `equipmentType` (`K_TAG`/`XADTAG`/`H_TAG`/`TRACKER`), `source`, `linkedEntityId` (= `vehicleId`), `latitude`, `longitude`, `speed`, `course`, `fixTime`, `status` (`online`/`delayed`/`offline`/`unknown`; para K-TAG e rastreadores veiculares, `online` = fix de até 5 min, senão `delayed`; para XADTAG/H-TAG vem do status de comunicação do Traccar), `address`. Só entram ativos **vinculados** a veículo e com posição posterior ao vínculo. Cache servidor 15 s |
| `POST /api/livemap/refresh` | Interno | dispara a atualização da frota (`202`, assíncrona) |
| `GET /api/livemap/refresh/latest` | Interno | estado da última atualização (`busy`, `completedAt`, `error`…) |
| `POST /api/livemap/tags/:id/refresh` | Auth (cliente: só tag de veículo seu) | atualiza uma tag |
| `GET /api/livemap/tags/:id/history` | Interno | histórico por tag (mesmos parâmetros de 10.3) |

### 11.6 Bloqueio e âncora

Bloqueio remoto: receita 10.5. Rotas em `/api/blocking`:

| Método e caminho | Acesso | Resumo |
|---|---|---|
| `GET /vehicles/:vehicleId` | gerente ou cliente autorizado | estado do bloqueio |
| `POST /vehicles/:vehicleId/commands` | idem | enviar agora |
| `POST` / `DELETE /vehicles/:vehicleId/schedule` | idem | agendar/cancelar |
| `PATCH /clients/:clientId/vehicles/:vehicleId` | gerente (`admin`/`moderator` + `ACTION_TRACKER_BLOCK`) | `{allowed: boolean}` libera/retira o bloqueio para o cliente final |

**Âncora** (cerca circular em torno da última posição do aparelho, avaliada pelo worker), em `/api/anchors`:

| Método e caminho | Acesso | Resumo |
|---|---|---|
| `GET /vehicles/:vehicleId` | gerente ou cliente com acesso | `{anchor, supported}` |
| `PUT /vehicles/:vehicleId` | idem | `{action: "notify"\|"notify_block", radiusM, centerLabel?}`. **O servidor define o centro** (última posição válida do aparelho); coordenadas enviadas não são usadas. `notify_block` exige a mesma autorização do bloqueio. `409` sem posição válida |
| `DELETE /vehicles/:vehicleId` | idem | remove |

### 11.7 Cliente final — `/api/client`

| Método e caminho | Acesso | Resumo |
|---|---|---|
| `GET /api/client/fleet` | somente papel `client` | `data:{vehicles[], tags[], categories[]}` dos veículos do `clientId` da sessão |

### 11.8 Centro de segurança e Guardião 360

Ambos: papel interno + permissões da seção 7. Corpos completos: `routes/security.ts` e `routes/guardian.ts`.

| Método e caminho | Permissão | Resumo |
|---|---|---|
| `GET /api/security/incidents` | `ROUTE_SECURITY` | lista ocorrências (filtros via query) |
| `GET /api/security/summary/thefts` | `ROUTE_SECURITY` | resumo de furtos/roubos |
| `GET /api/security/incidents/:id` | `ROUTE_SECURITY` | detalhe |
| `POST /api/security/incidents` | `ACTION_SECURITY_MANAGE` | cria ocorrência. `type` ∈ `theft`/`robbery` obrigatório; `vehicleId` **ou** `vehiclePlate` (7 caracteres); `location:{lat,lon,address?…}` se o veículo não tiver última posição; `timestamp?`, `policeReport?`, `notes?`, `stolenValue?`, `clientName?`. Devolve `201 {incident, trackingToken, trackingLink}` (link de 24 h). `409 OPEN_INCIDENT_ALREADY_EXISTS` se já há ocorrência aberta para a placa. Marca o veículo como roubado |
| `PATCH /api/security/incidents/:id` | `ACTION_SECURITY_MANAGE` | edita (cancelada → `409`) |
| `POST /api/security/incidents/:id/status` | `ACTION_SECURITY_MANAGE` | muda a situação — ver arquivo |
| `DELETE /api/security/incidents/:id` | `ACTION_SECURITY_DELETE` | exclui |
| `POST` / `GET /api/security/incidents/:id/links` | `ACTION_SECURITY_MANAGE` / `ROUTE_SECURITY` | emite (`{hours}`) / lista links públicos |
| `DELETE /api/security/incidents/:id/links/:linkId` | `ACTION_SECURITY_MANAGE` | revoga o link |
| `GET /api/security/incidents/:id/intelligence` | `ROUTE_SECURITY` | locais, pontos de interesse e eventos |
| `POST /api/security/incidents/:id/analyze` | `ACTION_SECURITY_MANAGE` | analisa a rota recente (até 8 páginas de histórico) |
| `GET /api/security/heatmap` | `ROUTE_SECURITY` | mapa de calor agregado |
| `POST /api/security/vehicle-lookup` | `ROUTE_SECURITY` | consulta K-TAG + SGA por placa |
| `GET` / `PUT /api/guardian/settings` | `ROUTE_GUARDIAN` / `ACTION_GUARDIAN_MANAGE` | configuração do Guardião |
| `GET /api/guardian/treatments`, `/treatments/:id`, `/vehicles/:vehicleId/treatment` | `ROUTE_GUARDIAN` | tratativas de perda de comunicação |
| `POST /api/guardian/treatments` | `ACTION_GUARDIAN_MANAGE` | abre tratativa (`409 OPEN_TREATMENT_ALREADY_EXISTS`) |
| `PATCH /api/guardian/treatments/:id` | `ACTION_GUARDIAN_MANAGE` | campos aceitos: `status`, `cause`, `actions{smsSent,maintenanceDone,contact}`, `contactPhone`, `notes` |
| `POST /api/guardian/treatments/:id/notes` · `/reconnected` · `/confirm-review` | `ACTION_GUARDIAN_MANAGE` | anotação, reconexão, confirmação de revisão |

### 11.9 Agenda — `/api/scheduling` (módulo `scheduling`)

Só disponibilidade e reserva. **O CRUD das ordens de serviço em si é Firestore** (seção 9).

| Método e caminho | Permissão | Resumo |
|---|---|---|
| `GET /availability` | consulta da agenda | query `date`, `scope`, `managerId?`, `durationMinutes?` |
| `GET /availability-range` | consulta da agenda | `from`, `to` (máx. 31 dias), mesmos filtros |
| `POST /sales-availability` | consulta da agenda | `date?`, `days?`, `durationMinutes?`, `lat`+`lng` juntas |
| `POST /schedules/:id/commit` | `ROUTE_SCHEDULES` | reserva horário: `date`, `time` (`HH:mm`), `technicianId` **ou** `managedTechnicianId`, `durationMinutes?`, `override:{reason}` (≥5 caracteres, só quem pode sobrescrever conflito), `confirmConditional?` |
| `POST /schedules/:id/claim` | `ROUTE_SCHEDULES` | assume a OS |
| `POST /schedules/:id/assignment` | `ROUTE_SCHEDULES` | `{responsibleAdmin}` define o responsável |
| `GET /next-os-number` | `ROUTE_SCHEDULES`/`ROUTE_SCHEDULE_NEW` | próximo número de OS (`companyId?`) |

Valores de `scope`, `duration` e formatos de data: `services/scheduling/schedulingRules.ts`.

### 11.10 Integrações do tenant e SGA

| Método e caminho | Acesso | Resumo |
|---|---|---|
| `GET /api/integrations` | `ACTION_INTEGRATIONS_MANAGE` | lista provedores e estado (segredos **mascarados**) |
| `GET` / `PUT` / `DELETE /api/integrations/:provider` | idem | lê/grava/remove. Hoje o único provedor é **`sga`** (campos `baseUrl`, `token`*, `user`, `password`*; *=segredo). `PUT {enabled?, values?}`: segredo vazio ou mascarado mantém o valor atual |
| `POST /api/integrations/:provider/test` | idem | testa a conexão |
| `GET /api/sga/vehicle-lookup?plate=…` | Interno | consulta ao vivo no SGA/Hinova por placa ou chassi (≥7 caracteres; `refresh=1`) → `{ok,found,vehicle}` |

Os segredos ficam num cofre AES-256-GCM no servidor (`INTEGRATIONS_MASTER_KEY`) e **nunca** são devolvidos
em claro. Não há fallback para variáveis globais: cada tenant usa as próprias credenciais.

### 11.11 Administração da plataforma (GA)

Só super-admin da plataforma (`requireGlobalAdmin`), chamado no host `admin.…`:

| Método e caminho | Resumo |
|---|---|
| `PATCH /api/admin/tenants/:slug/limits` | `limiteTags`, `limiteVeiculos`, `maxUsers` (inteiros ≥0), `features[]` (`scheduling`,`trackers`,`shipments`) e `blockingEnabled` (boolean) |
| `GET /api/admin/integrations/traccar/status` · `POST /test` · `/test-websocket` · `/test-write` | diagnóstico da integração Traccar (`test-write` só com `TRACCAR_WRITE_TEST_ENABLED=true`) |
| `GET /api/admin/integrations/traccar/blocking-profiles` e `/models`, `/commands` | perfis de bloqueio homologados por modelo |
| `PUT` / `DELETE /api/admin/integrations/traccar/blocking-profiles/:modelId` | cria/atualiza/remove perfil de bloqueio |

### 11.12 Logística (Melhor Envio) — módulo `shipments`

Em `/api/melhorenvio/*`, exigem `ROUTE_SHIPMENTS` e papel interno. As credenciais vêm **do tenant** (o servidor
descarta qualquer token enviado pelo navegador e injeta `token`, `refreshToken`, `clientId`, `clientSecret`,
`environment` do `settings/config` da empresa). `oauth/exchange` e `oauth/refresh` exigem papel `admin`.

`POST` em: `/oauth/exchange`, `/oauth/refresh`, `/calculate`, `/companies`, `/cart`, `/checkout`, `/generate`,
`/print`, `/tracking`, `/cancel`, `/sync-tracking`. Os corpos repassam o contrato da API do Melhor Envio
(`from`, `to`, `products`, `volumes`, `orders`…) — ver `server.ts` e a documentação do fornecedor.
`POST /api/melhorenvio/webhook` é público e valida assinatura HMAC (ver seção 12).

### 11.13 Webhooks **recebidos** pela plataforma

| Endpoint | Quem chama | Proteção |
|---|---|---|
| `POST /api/internal/traccar/position` · `/event` | o Traccar (`forward.url`) | header `X-Internal-Secret` = `INTERNAL_SECRET` (`403`; `503` se o segredo não está configurado). Ignora devices sem mapeamento de tenant (`204`) |
| `POST /api/melhorenvio/webhook` | Melhor Envio | HMAC SHA-256 do corpo bruto no header `X-ME-Signature` (hex) com `MELHOR_ENVIO_WEBHOOK_SECRET` |
| `asaasWebhook` (Cloud Function) | Asaas | fora deste backend |

---

## 12. Problemas conhecidos e armadilhas

1. **Webhook do Melhor Envio possivelmente quebrado.** `server.ts` aplica `express.json({limit:'100kb'})`
   globalmente *antes* da rota `/api/melhorenvio/webhook`, que depende de `express.raw`. Com
   `Content-Type: application/json`, o `body-parser` já consumiu e tratou o corpo, então `req.body` não é um
   `Buffer`, o corpo bruto fica vazio e o HMAC não confere (`401 invalid signature`). **Valide com um evento
   real antes de depender dele.** Além disso, o handler só **verifica a assinatura**; o processamento do
   evento é um *no-op* (apenas log).
2. **Respostas sem envelope padrão** (seção 5): não assuma `ok`/`data` em todo lugar.
3. **Aliases:** `/api/livemap/vehicles/*` ≡ `/api/vehicles/*` e `/api/integrations/traccar/xadtags` ≡
   `/api/xadtags`. Escolha um e fique com ele.
4. **O token do WebSocket não renova.** Reconecte com um token novo em sessões longas.
5. **Cache do mapa:** `GET /api/livemap` pode estar até 15 s atrasado (mais 5 s de cache privado no header).
   Para latência menor, use o WebSocket.
6. **Posição `degraded`:** sempre confira `timestamp`; a API prefere devolver a última posição conhecida a
   devolver erro quando o provedor falha.
7. **Placa e chassi são cifrados por tenant** no Firestore. Quem lê o banco diretamente (SDK/REST do
   Firestore) verá o valor cifrado; a API devolve decifrado.
8. **`/api/proxy` e `/api/track`** existem para o SPA contornar CORS de terceiros. Para uma integração nova,
   chame o terceiro direto do seu servidor.
9. **K-TAG não tem histórico retroativo** (o fornecedor entrega só o ponto mais recente por consulta).

---

*Veja também:* [`KTAG.md`](../KTAG.md) (visão geral, Cloud Functions, deploy) ·
[`TRACKING_ARCHITECTURE.md`](../TRACKING_ARCHITECTURE.md) (identificadores, vínculo e histórico) ·
[`UNIFIED_IDENTITY.md`](../UNIFIED_IDENTITY.md) (identidade e claims) ·
[`deploy/vps/README.md`](../deploy/vps/README.md) (portas e infraestrutura) ·
`packages/shared/src/index.ts` (tipos de resposta).
