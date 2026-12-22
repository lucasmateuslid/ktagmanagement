# Plano: Postgres dedicado ao ktag-platform + deploy completo (opção A)

Status: **aguardando aprovação do Lucas. Nada foi executado.** Escrito em 2026-12-21 a partir de leitura da VPS (SSH, só leitura) e do código da branch `feat/guardiao-dashboard` (commit `b8b4e2b`, já no GitHub).

Os tempos abaixo são estimativas por etapa, de execução sem imprevistos. Não somam um prazo prometido.

## 1. O que a leitura da VPS confirmou (2026-12-21)

- Produção do ktag-platform: backend e worker na imagem `9ecedfa` (11 dias no ar, saudáveis). Backend usa ~100 MB de 768 MB; worker ~96 MB de 512 MB.
- **Não há Postgres do ktag-platform:** sem `DATABASE_URL` em `.env.vps` e `.env.ktag`, sem container `ktag-platform-postgres-1`, sem volume `ktag_postgres_data`, sem `secrets/postgres-password`. Os outros Postgres da máquina (candidate, evolution, traccar) são de outros serviços e **não** são usados.
- O compose da VPS já tem o serviço `postgres` (perfil `postgres`, desligado) e a rede interna `ktag-platform_ktag-db` já existe.
- Máquina: 7,9 GB de RAM (~3,7 GB livres), 62 GB de disco livres, 2 CPUs. Um Postgres limitado a 1 GB cabe.
- Nginx escuta 80/443; `monitora360.online` e `ktagfinder.app` respondem 200. O traefik em loop não participa (o Lucas confirmou que não é usado).
- **Não existe nenhuma rotina de backup** (cron sem pg_dump).
- Nada mudou em `deploy/vps/*` nem no `Dockerfile` entre `9ecedfa` e a branch: o Nginx não precisa de ajuste.

## 2. O que o código novo exige em produção

| Exigência | Por quê | Onde se resolve |
|---|---|---|
| `DATABASE_URL` + Postgres | Guardião 360 e Centro de Segurança (novos em produção) usam Postgres; sem ele as rotas dão erro 500 | Etapas 2 a 4 |
| **`INTEGRATIONS_MASTER_KEY`** (base64 de 32 bytes) | **O backend se recusa a subir em produção sem ela** (`assertVaultConfiguredForProduction`, `server.ts`). Sem esta variável a imagem nova não fica saudável | Etapa 1 |
| Regras do Firestore (+46 linhas) | Integrações por tenant, agenda, técnicos e regiões | Etapa 6 |
| Funções `getMyInvoicePix` e `sendMyInvoiceEmail` | Mensalidade com Pix e e-mail | Etapa 7 |
| `SGA_ALLOWED_HOSTS` | Opcional; o padrão já aceita `hinova.com.br` | Só se houver SGA em outro domínio |

Observações:
- Definir `DATABASE_URL` **não** move o histórico de tags para o Postgres: isso só muda com `TAG_HISTORY_STORE`, que continua `firestore` (padrão).
- A chave mestra cifra as credenciais de integração. **Perder a chave = não conseguir decifrar o que foi gravado com ela.** Guardar uma cópia fora da VPS (gerenciador de senhas).
- O SGA continua funcionando após o deploy: o código ainda lê as credenciais antigas (texto puro em `settings/config`) enquanto o tenant não migrou. A migração para o cofre é opcional e fica depois (etapa 9).

## 3. Decisões do Lucas antes de começar

1. **Janela**: dia e horário. Recomendo fora do horário de pico e com ele acompanhando.
2. **Backup fora da VPS**: para onde copiar o dump diário (outro servidor, bucket, máquina dele)? Sem isso o backup fica no mesmo disco do banco.
3. **Onde guardar a chave mestra** (`INTEGRATIONS_MASTER_KEY`).
4. Quem executa os comandos na VPS: ele ou esta sessão por SSH (só com o OK dele na hora, etapa a etapa).

## 4. Etapas

Convenções: `cd /opt/ktagmanagement/deploy/vps`. Nenhum comando abaixo imprime segredo. Cada etapa só começa se a anterior foi verificada.

### Etapa 0. Pré-voo e pontos de rollback (~10 min)
```bash
cd /opt/ktagmanagement/deploy/vps
cp -p .env.vps ".env.vps.bak-$(date +%F-%H%M)" && chmod 600 .env.vps.bak-*
docker inspect --format '{{.Config.Image}}' ktag-platform-backend-1 | tee ~/imagem-antes-$(date +%F).txt
free -m | sed -n 1,2p; df -h / | tail -1
curl -s -H "X-Origin-Secret: $(grep '^CF_ORIGIN_SECRET=' .env.vps | cut -d= -f2-)" http://127.0.0.1:4000/api/health; echo
```
- Verificar: health `ok`, RAM disponível > 2 GB, disco < 80%.
- Rollback: nada foi alterado.

### Etapa 1. Segredos novos: senha do banco e chave mestra (~10 min)
```bash
cd /opt/ktagmanagement/deploy/vps
umask 077
openssl rand -hex 24 > secrets/postgres-password            # hex: sem caracteres especiais na URL
printf 'INTEGRATIONS_MASTER_KEY=%s\nINTEGRATIONS_MASTER_KEY_ID=1\n' "$(openssl rand -base64 32)" >> .env.vps
chmod 600 secrets/postgres-password .env.vps
grep -c '^INTEGRATIONS_MASTER_KEY=' .env.vps                 # deve dar 1
```
- **Copiar a chave para fora da VPS agora** (o Lucas lê a linha dele no próprio terminal; esta sessão não precisa vê-la): `grep '^INTEGRATIONS_MASTER_KEY=' .env.vps`.
- Rollback: apagar `secrets/postgres-password` e as duas linhas novas do `.env.vps` (ou restaurar `.env.vps.bak-*`).

### Etapa 2. Subir o Postgres dedicado (~10 min)
```bash
cd /opt/ktagmanagement/deploy/vps
docker compose --env-file .env.vps --profile postgres up -d postgres
docker inspect --format '{{.State.Health.Status}}' ktag-platform-postgres-1     # repetir até "healthy"
docker exec ktag-platform-postgres-1 pg_isready -U ktag -d ktag
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' ktag-platform-postgres-1
```
- Verificar: `healthy`, memória estável, backend e worker antigos ainda saudáveis (`docker ps`).
- Rollback (banco ainda vazio, sem perda): `docker compose --env-file .env.vps --profile postgres rm -sf postgres && docker volume rm ktag-platform_ktag_postgres_data`.

### Etapa 3. `DATABASE_URL` no `.env.vps` (~5 min)
```bash
cd /opt/ktagmanagement/deploy/vps
printf 'DATABASE_URL=postgresql://ktag:%s@postgres:5432/ktag\n' "$(cat secrets/postgres-password)" >> .env.vps
grep -c '^DATABASE_URL=' .env.vps                             # deve dar 1
```
- Os containers atuais **não** são reiniciados agora; a variável só vale quando o backend subir na etapa 8. É inofensiva para a imagem antiga.
- Rollback: remover a linha `DATABASE_URL=` ou restaurar `.env.vps.bak-*`.

### Etapa 4. Migrations 001, 002 e 003 (~10 min)
O servidor não roda migration sozinho. Aplicamos antes do deploy, uma transação por arquivo, registrando a versão como o runner faz.
```bash
git -C /opt/ktagmanagement fetch origin feat/guardiao-dashboard
docker exec ktag-platform-postgres-1 psql -U ktag -d ktag -v ON_ERROR_STOP=1 \
  -c "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
for v in 001_foundation 002_security 003_guardian; do
  { git -C /opt/ktagmanagement show origin/feat/guardiao-dashboard:packages/backend/src/migrations/$v.sql
    echo "INSERT INTO schema_migrations (version) VALUES ('$v') ON CONFLICT DO NOTHING;"; } \
  | docker exec -i ktag-platform-postgres-1 psql -U ktag -d ktag -v ON_ERROR_STOP=1 --single-transaction || { echo "FALHOU em $v"; break; }
done
docker exec ktag-platform-postgres-1 psql -U ktag -d ktag -c "select version from schema_migrations order by 1" -c "\dt"
```
- Verificar: as três versões listadas; tabelas de segurança e `guardian_*` criadas.
- Rollback (banco ainda sem dados de uso): apagar e recriar o volume, como na etapa 2, e repetir.

### Etapa 5. Backup automático e teste de restauração (~25 min)
Antes de ir ao ar, para o banco nunca ficar sem cópia.
```bash
install -d -m 700 /var/backups/ktag
cat > /usr/local/bin/ktag-pgdump.sh <<'EOF'
#!/usr/bin/env bash
set -Eeuo pipefail
out=/var/backups/ktag/ktag-$(date +%F-%H%M).dump
docker exec ktag-platform-postgres-1 pg_dump -U ktag -d ktag -Fc > "$out"
test -s "$out"
find /var/backups/ktag -name 'ktag-*.dump' -mtime +14 -delete
EOF
chmod 750 /usr/local/bin/ktag-pgdump.sh
/usr/local/bin/ktag-pgdump.sh && ls -lh /var/backups/ktag
echo '15 3 * * * root /usr/local/bin/ktag-pgdump.sh' > /etc/cron.d/ktag-pgdump
# teste de restauração num banco descartável
docker exec ktag-platform-postgres-1 createdb -U ktag ktag_restore_test
docker exec -i ktag-platform-postgres-1 pg_restore -U ktag -d ktag_restore_test < "$(ls -t /var/backups/ktag/*.dump | head -1)"
docker exec ktag-platform-postgres-1 psql -U ktag -d ktag_restore_test -c "select count(*) from schema_migrations"
docker exec ktag-platform-postgres-1 dropdb -U ktag ktag_restore_test
```
- Cópia **fora da VPS**: depende da decisão 2 (rsync/rclone num cron).
- Rollback: `rm /etc/cron.d/ktag-pgdump /usr/local/bin/ktag-pgdump.sh`.

### Etapa 6. Publicar as regras do Firestore (~10 min)
Pelo GitHub, na branch, alvo isolado (o alvo `all` exige a variável do Cloud Run e não serve aqui):
```bash
gh workflow run deploy.yml --ref feat/guardiao-dashboard -f target=firestore -f environment=production
gh run watch
```
- As regras novas são blocos adicionais (`match` novos), então o risco para o que já existe é baixo.
- Verificar: execução verde; login e leitura de dados normais no app atual.
- Rollback: `-f target=firestore --ref master` (volta às regras da `master`).

### Etapa 7. Publicar as funções (~15 min)
```bash
gh workflow run deploy.yml --ref feat/guardiao-dashboard -f target=functions -f environment=production
gh run watch
```
- O alvo publica **todas** as funções do `functions/index.js`, não só as duas novas.
- Verificar: execução verde; Mensalidade ainda abre.
- Rollback: o mesmo comando com `--ref master`.

### Etapa 8. Publicar web e backend (~15 min mais a observação)
```bash
gh workflow run deploy.yml --ref feat/guardiao-dashboard -f target=vps -f environment=production
gh run watch
```
- O `deploy-image.sh` guarda a imagem anterior em `.previous-image`, sobe backend e worker e espera até 60 s o backend ficar saudável.
- Depois, na VPS:
```bash
curl -s -H "X-Origin-Secret: $(grep '^CF_ORIGIN_SECRET=' .env.vps | cut -d= -f2-)" http://127.0.0.1:4000/api/health; echo
docker logs --tail=100 ktag-platform-backend-1
docker compose --env-file .env.vps logs --tail=100 worker
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' ktag-platform-backend-1 ktag-platform-worker-1 ktag-platform-postgres-1
```
- Se o backend não ficar saudável: `cd /opt/ktagmanagement/deploy/vps && ./rollback.sh` (menos de 1 min). Causas prováveis: `INTEGRATIONS_MASTER_KEY` ausente (etapa 1) ou `DATABASE_URL` errada (etapa 3).
- O Postgres, as migrations e as regras ficam como estão: são aditivos e não atrapalham a imagem antiga.

### Etapa 9. Verificação e acabamento (~20 min, mais observação)
- No navegador, como admin: `/` carrega; `/#/guardian` abre com KPIs e uma ficha salva; `/#/security` abre; `/#/dashboard` mostra os blocos novos; `/#/billing` mostra o Pix; `/#/assets?tab=costs` mostra custos e projeção; landing e login com a marca nova.
- **Permissões do Guardião** em cargos personalizados (Preferências, Permissões): `ROUTE_GUARDIAN` e `ACTION_GUARDIAN_MANAGE`. Admin e moderador já recebem por padrão.
- Observar logs e memória por um tempo; conferir que o primeiro backup automático rodou no dia seguinte (`ls -lh /var/backups/ktag`).
- Opcional, depois: migrar credenciais do SGA para o cofre, primeiro em simulação (`tsx packages/backend/src/cli/migrateSgaCredentials.ts`, sem `--apply`).

## 5. Rollback geral
| Se falhar em | Faça |
|---|---|
| Etapas 1 a 5 | Desfazer o que a etapa criou (itens acima); produção segue na imagem antiga, intocada |
| Etapa 6 ou 7 | Repetir o alvo com `--ref master` |
| Etapa 8 | `./rollback.sh` na VPS |
| Dados do Postgres corrompidos | `pg_restore` do último dump de `/var/backups/ktag` |

## 6. Riscos conhecidos
- Esquecer a `INTEGRATIONS_MASTER_KEY` derruba a subida do backend novo (o rollback resolve em ~1 min).
- Perder a chave mestra torna ilegíveis as credenciais de integração gravadas depois.
- 85 commits entram juntos em produção: o monitoramento logo após a etapa 8 é obrigatório.
- A VPS não tem backup hoje: a etapa 5 não deve ser pulada.
- Memória livre ~3,7 GB: acompanhar o consumo depois que o Postgres sobe.
