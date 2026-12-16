# Auditoria estática do frontend (baseline, 2026-11-24)

Escopo: `packages/web`, 260 arquivos `.ts/.tsx` (49.527 linhas), HEAD `5964883`. A raiz do repo (espelho legado) não entra. Medição por `rg`/script; "V" = soma das violações por arquivo (ver heurísticas ao final). Reprodutível em `packages/web`:

```
RG="rg -P -g '*.tsx' -g '*.ts' -g '!*.test.*' -g '!node_modules'"
$RG -o --no-filename 'text-\[\d+px\]' . | wc -l                  # 1004
$RG -o --no-filename '(bg|text|border|ring)-amber-' . | wc -l    # 649
$RG -o --no-filename '(bg|text|border)-(zinc|slate|gray)-' . | wc -l   # 4797
$RG -o --no-filename 'outline-none' . | wc -l                    # 229
```

## Conclusão

vehicles, clients, security, landing e os formulários de tags já estão quase limpos (V = 27 / 17). O débito se concentra em Tags, TrackingModal, SystemApisModule, Dashboard, Technicians, Layout, painel admin e Envios, e é majoritariamente `zinc-*` (4.825) e `text-[Npx]` (1.004).

## Achados que afetam tudo (resolver na onda 0)

1. **Foco global quebrado:** `index.css:353` usa `var(--ds-focus)`, não definido em lugar nenhum. O anel de foco global provavelmente não aparece. Limita o critério 9 da régua a 5 para qualquer tela até ser corrigido.
2. **Tokens duplicados:** o bloco "MONITORA 360 — TOKENS SEMÂNTICOS" aparece duas vezes (linhas 82–210 e 211–339) e há um terceiro conjunto legado (`--brand-*`, `--surface`, `--content`, `--ds-gray-*`, linhas 16–75).
3. **`.admin-light`:** 147 seletores de override (linha 631+) fazem o painel admin funcionar só em tema claro. Só pode ser removido no fim, depois de migrar as telas admin para tokens.
4. **Tailwind sem tokens que o CSS já define:** `bg-elevated`, `accent-soft`, `accent-ring`, `fg-inverse`, `text-3xs` (há 226 `text-[9px]` e 25 `text-[8px]`), escala de espaço e sombras nomeadas. Não há `font-mono` definido.
5. **Adoção dos primitivos baixa:** só 54 de 126 arquivos fora de `ui/` importam `components/ui`; há 491 `<button`, 208 `<input`, 44 `<select`, 12 `<textarea` e 27 `<table` crus.

## Totais por padrão

| Padrão | Ocorrências | Arquivos |
|---|---|---|
| zinc/slate/gray | 4.825 | 102 |
| `white`/`black` crus | 1.317 | 105 |
| linhas `dark:` + cor crua | 1.297 | 62 |
| `text-[Npx]` (`[10px]` 668, `[9px]` 226, `[11px]` 66, `[8px]` 25) | 1.004 | 87 |
| `amber-*` | 649 | 68 |
| `<button` cru | 491 | 93 |
| `outline-none` (87 sem substituto de foco) | 229 | 66 |
| `<input` cru | 208 | 58 |
| `focus:` em vez de `focus-visible:` | 172 | 45 |
| hex em className/style | 140 | 28 |
| botão só-ícone sem `aria-label` | 128 | 43 |
| `rounded-[Npx]` (`[32px]` 62, `[24px]` 23, `[40px]` 13) | 126 | 40 |
| `z-[N]` | 44 | 20 |
| `<select` cru / `!` / botão pequeno / `fixed inset-0` / `<table` cru | 44 / 34 / 32 / 29 / 27 | — |
| "Carregando" solto / `autoFocus` / `alert()` `confirm()` nativos | 14 / 4 / 12 | — |

## Top 15 arquivos (V)

TrackingModal 545 · Tags 439 · SystemApisModule 347 · Dashboard 294 · Technicians 246 · Layout 239 · TechnicianFinancialDetailsModal 214 · ScheduleRequest 204 · AdminTenants 193 · Users 186 · Reports 172 · Billing 157 · ShipmentForm 156 · AuditLogs 149 · TrackersPage 140.

## Cadastro/edição ainda em modal (contra a regra de página dedicada)

Technicians, Users, TrackersPage (+ lote), Tags (importação e modais ad-hoc), AdminTenants (criar/editar limites), AdminUsers, AdminAccess, ContasPanel, TenantBillingDetail, TechnicianFinancialDetailsModal, MelhorEnvioFlowModal, UpdateTagsModal. `ConfirmModal` legado (`fixed inset-0`) é usado em 15 arquivos; `ConfirmStrongModal` em 3.

## Lacunas dos primitivos

Tabela padrão tokenizada (DataTable/ResponsiveTable têm zinc e quase não são usadas) · Tabs tokenizado com `role=tablist` · Toast reutilizável (hoje dentro do `Layout`; o admin usa `alert()`) · Tooltip (164 `title=`) · Popover · Switch · Alert/Callout (65 blocos à mão) · Spinner e `loading` no Button · DatePicker · ConfirmDialog unificado · Drawer lateral · Card/Surface genérico · IconButton que exija `aria-label` · Button `sm` é `h-9` (< 40 px). Eyebrow quase não é usado fora de vehicles, clients, security e tags/form.

## Ondas de trabalho (pacotes de arquivos disjuntos)

**Onda 0 — fundação (um dono, sequencial):** `index.css`, `tailwind.config.js`, `components/ui/**` (31 arquivos), `WhitelabelStyles.tsx`, `ThemeContext.tsx`, `useAdminTheme.ts`, `lib/chartTheme.ts`. Corrigir foco global, remover tokens duplicados/legados, expor tokens faltantes, tokenizar `basic-data-table`, `responsive-table`, `responsive-modal`, Tabs, progress-bar, dropdown-menu, bottom-nav, badge, unificar overlays/confirmações, exportar os inputs BR.

**Onda 1 — shell (após a 0, em paralelo):**
- S1 shell do tenant: `Layout.tsx` (712 linhas num componente: quebrar em Sidebar, Topbar, MobileNav, NotificationsPanel, Toast), `App.tsx`, `Login.tsx`, `ChangelogModal`, `AvatarSelector`, `ConfirmModal`, `AiAssistant`, `ai-assistant/**`, `TenantSwitcher`, contexts de notificação/conexão.
- S2 shell admin: `AdminApp`, `AdminLayout`, `AdminLogin`.

**Onda 2 — módulos (paralelo; V = violações):**

| Pacote | Conteúdo | V |
|---|---|---|
| P1 | Tags, tags/**, trackers/**, AssetManagement | 688 |
| P2 | components/TrackingModal.tsx (props estáveis: usado por Calendar, TechnicianDashboard, SchedulesPage) | 545 |
| P3 | schedules/**, Schedules, ScheduleRequest, Calendar, TechnicianAvailabilityAlert | 751 |
| P4 | Technicians, TechnicianFinancials, TechnicianRegistration, TechnicianDashboard, TechnicianFinancialDetailsModal | 595 |
| P5 | Shipments/**, MelhorEnvioFlowModal, ShipmentTrackingModal, SearchableSelect | 647 |
| P6 | Dashboard, dashboard/**, UpdateTagsModal | 340 |
| P7 | LiveMap, livemap/**, MapComponent, LocationPicker (API estável: usado por Envios, Segurança, ScheduleRequest), VehicleBlockingControls | 535 |
| P8 | Reports | 172 |
| P9 | Settings, components/settings/** (SystemApisModule 347) | 818 |
| P10 | Users, AuditLogs, Billing, Feedback | 541 |
| P11 | AdminDashboard, AdminTenants, TenantBillingDetail | 402 |
| P12 | AdminBilling, AdminInvoices, AdminFinanceiro, AdminAsaasConfig, AdminPlansConfig, admin/billing/**, admin/finance/** | 312 |
| P13 | AdminUsers, AdminAccess, AdminSystemAdmins, AdminAudit, AdminPlatformIntegrations, AdminTraccarIntegration, AdminAccount | 278 |
| P14 | vehicles/**, clients/** (verificação; resíduos) | 27 |
| P15 | Security, security/**, Landing/** (verificação) | 17 |

Ordem sugerida por impacto: P1, P2, P3, P5, P9, P4, P10, P7, P6, P11, depois o resto. A remoção do `.admin-light` e dos tokens legados fica para o fim, pelo dono da onda 0.

## Heurísticas de V

Soma de `text-[Npx]`, `rounded-[Npx]`, `amber-*`, `z-[N]`, zinc/slate/gray, hex, `outline-none` sem substituto, `focus:`, `autoFocus`, `fixed inset-0`, `!`, "Carregando", botão só-ícone sem `aria-label`, botão pequeno e `<input/select/textarea` crus. As heurísticas de botão são conservadoras (o real tende a ser maior). zinc dentro de pares `dark:` legítimos também conta, pois o ESLint os proíbe.
