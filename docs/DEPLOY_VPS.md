# Plano: atualizar o sistema na VPS e reduzir o Firebase (só banco)

Status: plano, escrito em 2026-12-16. Nada aqui foi executado. Nenhum acesso à VPS, ao Firebase ou ao Google Cloud foi feito para escrever este arquivo; os fatos vêm do código do repositório.

## 0. Regras para amanhã à noite

- Deploy manual: o workflow `Deploy` é só `workflow_dispatch`; push não implanta. `cloudbuild.yaml` existe, então **antes de qualquer merge na master confirme no console GCP que não há trigger do Cloud Build na master**. Sem confirmação, não faça merge.
- Backup antes de tudo: dump do Postgres e export do Firestore (o export cobra leituras; faça uma vez só).
- Janela sugerida: 1) merges, 2) build da imagem, 3) deploy na VPS, 4) teste, 5) só então qualquer corte do Firebase (em outra noite).

## 1. Atualizações pendentes (ordem)

| Ordem | PR | O que traz | Observação |
|---|---|---|---|
| 1 | #7 `feat/security-center-postgres` | Centro de Segurança em PostgreSQL, SGA no servidor | Roda migrations `001`/`002` no Postgres da VPS |
| 2 | #8 `feat/integracoes-por-tenant` | Cofre de credenciais por tenant | Empilhado sobre o #7; precisa de chave de cifra nova no `.env.vps` |
| 3 | #9 `redesign/ui` | Redesign da interface | Conflita com o #8 em 4 arquivos; resolver antes |
| 4 | #10 `feat/lp-seo-hero` | Landing de vendas pré-renderizada | O backend serve `dist/landing.html` só nos hosts apex (`monitora360.online`) |

Depois de cada merge: `npm run typecheck`, `npm test` e `npm run build` em `packages/web`; testes do backend. O CI (`ci.yml`) já faz isso em PR.

## 2. Deploy na VPS (usa o que já existe em `deploy/vps/`)

Arquivos prontos: `docker-compose.yml`, `deploy.sh`, `deploy-image.sh`, `rollback.sh`, `nginx-*.conf.template`, `.env.vps.example`, `README.md`, `MIGRATION_MONITORA360.md`.

1. **DNS/SSL:** `monitora360.online` e `*.monitora360.online` apontando para a VPS (proxy Cloudflare laranja), TLS no Nginx do host, Authenticated Origin Pulls ou firewall só para IPs da Cloudflare. `lock.*` continua reservado ao sistema externo.
2. **Imagem:** build da imagem (workflow `Deploy` com alvo `vps`, ambiente `sandbox` primeiro) e publicação no GHCR.
3. **`.env.vps`** (copiar de `.env.vps.example`; nunca commitar). Grupos de variáveis:
   - Imagem e rede: `KTAG_IMAGE_TAG`, `KTAG_BACKEND_PORT`, `TRACCAR_DOCKER_NETWORK`.
   - Firebase (ainda necessário hoje): `FIREBASE_SERVICE_ACCOUNT_PATH` e as `VITE_FIREBASE_*` (entram no build do front).
   - Postgres: `KTAG_POSTGRES_PASSWORD_FILE`, `TAG_HISTORY_STORE`, `AUTHZ_STORE`.
   - Traccar: `TRACCAR_*` (URL, token, intervalos de cache e persistência).
   - API K-Tag: `KTAG_API_URL`, `KTAG_API_USER`, `KTAG_API_PASS`, `KTAG_POLL_INTERVAL_MS`, `KTAG_HISTORY_RETENTION_DAYS`.
   - Segurança e push: `INTERNAL_SECRET`, `CF_ORIGIN_SECRET`, `PROXY_ALLOWED_HOSTS`, `VAPID_*`, `MELHOR_ENVIO_WEBHOOK_SECRET`.
4. **Banco:** subir o Postgres do compose, rodar o runner de migrations do backend (`packages/backend/src/migrations`), conferir tabelas e `tag_history`.
5. **Subir:** `deploy.sh` (ou `deploy-image.sh`), checar `/api/health`, abrir `/` no apex (landing) e um subdomínio de tenant (app).
6. **Rollback:** `rollback.sh` volta a tag anterior da imagem; o Postgres só avança, então tire dump antes das migrations.

Riscos: conflito #8 × #9; chave de cifra do cofre perdida (credenciais por tenant ficam ilegíveis); migrations em banco com dados; Traccar na mesma rede Docker (não recriar os containers dele).

## 3. Firebase/Google: o que existe e o que custa

Inventário pelo código (contagem de arquivos que usam cada pacote):

| Serviço | Uso no código | Custo | Pode sair? |
|---|---|---|---|
| **Firestore** | `firebase-admin/firestore` em 15 arquivos do backend e `firebase/firestore` em 18 do web; coleções por tenant (vehicles, tags, trackers, clients, audit_logs…) | **Principal.** Cobra por leitura, escrita e entrega a listener | Sim, migrando por coleção para Postgres |
| **Cloud Functions** | `functions/index.js`: `proxyApi`, `onScheduleCreate/Update`, `onVehicleUpdate`, `onFeedbackCreate`, `syncKtagKeys`, `onTenantUser*`, `migrateIdentities` | Execuções + gatilhos do Firestore (disparam a cada escrita) | Sim, virando rotas/worker no backend |
| **Auth** | `firebase/auth` (6 usos no web), `firebase-admin/auth` (1) | Baixo (cota gratuita alta) | Por último; exige login próprio e migração de usuários |
| **Storage** | `VITE_FIREBASE_STORAGE_BUCKET` | Baixo | Mover anexos para disco/objeto na VPS se for usado |
| **Hosting** | Não usado (front servido pelo backend/Nginx) | Zero | Já fora |
| **Cloud Build / Run / Artifact Registry** | `cloudbuild.yaml`, legado do deploy anterior | Só se houver trigger ativo | Desligar triggers depois que a VPS for o destino |

Já existe um rascunho detalhado de medição e migração (`docs/plano-firestore-para-postgres.md`, hoje não versionado na branch `feat/integracoes-por-tenant`). Principais consumidores prováveis, a confirmar medindo: Live Map escutando a coleção `vehicles` inteira, quatro leituras completas na tela Veículos, listeners de `tags`/`trackers`, gravação de `lastPosition` em `vehicles`, `audit_logs`.

### Plano para ficar só com o banco

- **Fase 0, medir (sem custo extra):** Console Firebase > Firestore > Usage (30 dias) e Monitoring `document/read_count`. Escolher os 3 maiores.
- **Fase 1, ganhos rápidos no próprio Firestore:** Live Map por API paginada em vez de listener; cache nas telas de Veículos; parar de gravar `lastPosition` quando não muda; retenção de `audit_logs`.
- **Fase 2, Postgres por coleção em modo `dual`:** alto volume primeiro (`tag_history`, `audit_logs`, posições, relatórios), depois o núcleo (vehicles, tags, trackers, clients, atribuições, sim_cards), depois configurações. Para cada uma: migration, repositório com a mesma interface, escrita dupla, leitura por flag de tenant, comparação de contagens, corte.
- **Fase 3, Functions para o backend:** cada gatilho vira rota ou job (o backend já tem worker). Só então desligar a função correspondente.
- **Fase 4, Auth:** login próprio (JWT + hash) e importação de usuários; ou manter o Firebase Auth, que custa pouco.
- **Fase 5, desligar:** pausar gatilhos, congelar o Firestore em somente leitura, exportar, remover credenciais e desativar o projeto depois de uma janela de segurança.

Nada disto desliga algo de verdade sem aprovação sua.

## 4. Depende de você

1. Confirmar que não há trigger do Cloud Build na master.
2. Decidir se o Firebase Auth fica ou sai.
3. Passar acesso à VPS na hora do deploy (eu não acesso a VPS).
4. Escolher a janela e confirmar backup.
