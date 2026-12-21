# Checklist de deploy — Guardião 360 + dashboard + Mensalidade + Chips

Branch: `feat/guardiao-dashboard` (nada commitado até a data deste arquivo, 2026-12-21).
**Nada sobe sem a confirmação do Lucas na hora.** Este arquivo é só o roteiro.

## 1. Antes de commitar
- Rodar na raiz: `npm run typecheck`; em `packages/web` `npx vitest run`; em `packages/backend` `npm test` com `DATABASE_URL` exportada (86 testes); em `functions` `node --test billingHelpers.test.js brData.test.js`.
- **Ficam de fora** dos commits (arquivos do Lucas): `.github/workflows/deploy.yml` e `docs/plano-firestore-para-postgres.md`. Decidir à parte.
- A landing nova (`feat/lp-seo-hero`) vem de outra sessão; conferir o merge antes de commitar.
- Sugestão de commits, na ordem:
  1. **marca**: `packages/web/public/**`, `components/ui/monitora-logo*`, `index.html`, `public/sw.js`, Topbar, Login, `pages/Landing/*`, `docs/brand/`, seção "Marca" do `CLAUDE.md`, worker.
  2. **guardião**: `shared/src/guardian.ts` (+ export), `backend/src/migrations/003_guardian.sql`, `repositories/guardianRepository*`, `routes/guardian.ts`, `server.ts`, `pages/guardian/**`, `utils/guardian*`, `services/guardianApi.ts`, `utils/permissions.ts`, `PermissionsModule.tsx`, `layout/menu.ts`, `App.tsx`.
  3. **dashboard estilo Lock**: `pages/Dashboard.tsx`, `pages/dashboard/**`, `securityRepository.ts` (`theftSummary`), `routes/security.ts`, `services/securityApi.ts`, `securitySummary.test.ts`.
  4. **mensalidade**: `functions/asaas.js`, `functions/index.js`, `functions/billingHelpers*`, `pages/Billing.tsx`, `utils/billing*`.
  5. **chips**: `pages/chips/**`.
  6. **segurança + menu + modal**: `pages/security/StatsTab.tsx`, `components/Layout.tsx`, `layout/Sidebar*`, `layout/ClientShell.tsx`, `components/TrackingModal.tsx`.
  7. **seed local**: `scripts/seed-emulators.mjs`.

## 2. Banco (VPS) — a migration NÃO roda sozinha
O `deploy.yml` não tem passo de migration. Antes de subir o backend novo:
1. Backup do Postgres.
2. `cd packages/backend && npx tsx --env-file=<env de produção> src/cli/migrate.ts` (aplica a `003_guardian.sql`; só cria tabelas novas, não altera as existentes).
3. Conferir em `schema_migrations` que 001, 002 e 003 estão aplicadas.

## 3. Ordem do deploy
1. **Functions primeiro** (`getMyInvoicePix`, `sendMyInvoiceEmail`): sem elas o painel de Pix da Mensalidade mostra "indisponível". Usa o secret `ASAAS_API_KEY` já existente.
2. **VPS** (backend + web).
3. Firestore rules: sem mudança neste lote.

## 4. Permissões
- `admin` e `moderator` já recebem `ROUTE_GUARDIAN` e `ACTION_GUARDIAN_MANAGE` por padrão.
- **Cargos customizados** precisam de concessão explícita (Preferências → Permissões). Sem isso: 403 no Guardião.

## 5. Mudanças de comportamento para avisar
- "Envios" já era opcional por empresa (módulo `shipments`, desligado em empresa nova). O botão "Rastreamento" do menu agora só aparece para quem tem Envios habilitado. O link invisível do rodapé (`index.html`) fica, por ser exigência da API do SiteRastreio.
- A lista "Sem comunicação (Top 5)" do dashboard passou de 12 h para 36 h, igual ao Guardião.
- A aba "Por empresa" do Guardião foi removida (cada empresa tem a sua central).

## 6. Depois de subir (fumaça)
- `/#/guardian` abre; KPIs com números; abrir uma ficha e salvar.
- `/#/dashboard`: blocos "Precisa de atenção agora" e "Roubos e furtos" carregam.
- `/#/billing` com um tenant que tem assinatura: Pix aparece; "Enviar cobrança por e-mail" retorna sucesso.
- `/#/assets?tab=costs` mostra os custos e a projeção.

## 7. Pendências conhecidas
- Rastrosystem: análise não feita (precisa do login do Lucas).
- E-mail da cobrança: o Asaas envia ao e-mail do cliente no Asaas, que pode diferir de `billing.payerEmail`.
- Passado dos chips é estimado pelas datas de cadastro (não há fatura da operadora no sistema).
- `og:image`: domínio assumido `monitora360.online`.
- Rollback: reverter a imagem do backend/web; a migration 003 só adiciona tabelas e pode ficar.
