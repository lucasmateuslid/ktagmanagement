# Confiança nos dados: plano de implementação

**Goal:** a tela do Monitora 360 só mostra "vazio" quando está vazio, e uma gravação só altera o que o usuário mudou.
**Architecture:** registro de saúde das leituras em `lib/readHealth.ts`, alimentado por `services/storage.ts` e exibido por `components/ReadStatusAlert.tsx`. Gravações parciais com `updateDoc`. Telas usam os primitivos de `components/ui`.
**Tech Stack:** React 18, Vite, Tailwind, Vitest, Firestore Web SDK, Express 5, `node --test`.
**Spec:** `docs/superpowers/specs/2026-12-23-confianca-dados-design.md`

Caminhos do web são relativos a `packages/web`; os do servidor, a `packages/backend/src`.

## Global Constraints
- Só `packages/web` e `packages/backend`. A raiz `pages/`, `components/`, `App.tsx` é espelho legado: não editar.
- UI: seguir `CLAUDE.md`. Só tokens semânticos e primitivos de `components/ui`; sem `zinc-*`, `amber-*`, hex, `text-[Npx]`, `rounded-[Npx]`, `z-[N]`, emoji, `alert()`. Alvos de toque de 40 px ou mais. Tema claro e escuro.
- Textos em PT-BR direto, com acento, dizendo o que houve e o que fazer.
- Nenhuma chamada de rede real, produção, `.env`, deploy, push ou dependência nova.
- Não editar (outra sessão): `Layout.tsx`, `ClientShell.tsx`, `VehicleBlockingControls*`, `Settings.tsx`, `ClientContact*`, `Notifications.tsx`, `ClientVehicleSafety*`, `ClientVehicleCard.tsx`, `clientPanel*`, `clientVehiclePrefs*`, `clientVehicleStatus.ts`, `routes/blocking.ts`, `routes/trackers.ts`, `blockingSchedule*`, `traccarRealtimeService*`, `worker.ts`. Em `server.ts`, só a rota `/api/audit`.
- Teste primeiro onde há comportamento. Commit por caminho (`git add -- <arquivos>` e `git commit -- <arquivos>`), nunca `git add -A`.

## Review Focus
- Leitura falha e depois volta: o aviso some sozinho após "Tentar novamente" (Tarefa 1).
- Papel sem permissão em uma coleção: não vê aviso de falha (Tarefa 1).
- Campo limpo pelo usuário (`undefined`): é apagado no documento, não ignorado (Tarefa 1).
- Dashboard com falha: nunca diz "A operação está em dia" nem mostra 0 como dado real (Tarefa 6).
- Ficha de veículo com erro de rede: não diz "não encontrado" (Tarefa 5).

### Tarefa 1: camada de dados (web)
**Files:** criar `lib/readHealth.ts`, `lib/readHealth.test.ts`, `components/ReadStatusAlert.tsx` e teste, `lib/firestorePatch.ts` e teste; alterar `services/storage.ts`.
**Produces:**
```ts
// lib/readHealth.ts
export type ReadState = 'ok' | 'stale' | 'failed' | 'denied';
export type ReadSource = string; // nome da coleção: 'tags', 'vehicles', 'clients', 'users', 'audit_logs'...
export function reportRead(source: ReadSource, state: ReadState): void;
export function getReadState(source: ReadSource): ReadState | undefined;
export function resetReadHealth(): void;
export function classifySnapshot(s: { empty: boolean; fromCache: boolean }): 'ok' | 'stale' | 'failed';
export function useReadHealth(sources: readonly ReadSource[]): { failed: ReadSource[]; stale: ReadSource[]; ok: boolean };
// components/ReadStatusAlert.tsx: nada quando tudo ok; danger se houver failed; warning se só stale
export function ReadStatusAlert(p: { sources: readonly ReadSource[]; onRetry: () => unknown | Promise<unknown>; className?: string }): JSX.Element | null;
// lib/firestorePatch.ts: undefined vira o sentinela de exclusão; null é mantido
export function toFirestorePatch(patch: Record<string, unknown>, deleteSentinel: unknown): Record<string, unknown>;
// services/storage.ts
updateVehicleFields(id: string, patch: Partial<Pick<Vehicle, 'requiresTagReview' | 'tagReviewUrgentUntil'>>): Promise<void>;
updateTagFields(id: string, patch: Partial<Pick<Tag, 'type' | 'isActivated' | 'traqcareId' | 'status' | 'shipmentId'>>): Promise<void>;
getVehicleById(id: string): Promise<Vehicle | null>;   // null = não existe; erro de leitura lança
getClientById(id: string): Promise<Client | null>;
getTagById(id: string): Promise<Tag | null>;
getSchedulesForVehicle(v: Pick<Vehicle, 'id' | 'plate'>): Promise<Schedule[]>; // vehicleId e vehiclePlate, sem duplicar
```
Textos do aviso. `failed`: título "Não foi possível carregar os dados", corpo "Sem resposta para: {nomes}. O que aparece aqui pode estar incompleto." `stale`: título "Dados podem estar desatualizados", corpo "Mostrando a última cópia de: {nomes}." Botão "Tentar novamente", com estado de carregando. Nomes em português por coleção.
- [ ] Testes: `classifySnapshot` (4 combinações); `reportRead` avisa assinantes e `failed` seguido de `ok` limpa; `denied` não entra em `failed` nem `stale`; `ReadStatusAlert` some quando ok, mostra os textos e chama `onRetry`; `toFirestorePatch({a:1,b:undefined,c:null}, D)` é `{a:1,b:D,c:null}`.
- [ ] `fetchResilient`: a falha ou resposta offline não entra em `cachedFirestoreRead`; continua devolvendo lista. `getAuditLogs` registra do mesmo modo. `getVehicles` registra `vehicles` como `ok` quando a API responde.
- [ ] Gravações parciais: `updateDoc`, marcam `vehiclesList` como velha, invalidam o cache da coleção e registram auditoria sem dado sensível.
- [ ] `updateUserProfile`: `customRoleId`, `technicianId`, `cpf`, `phone` e `pixKey` presentes como `undefined` são apagados. As demais chaves mantêm o comportamento atual.
- [ ] Typecheck e testes web verdes. Commit.

### Tarefa 2: servidor
**Files:** criar `services/vehicleListCache.ts` (se preciso para compartilhar `invalidateVehicleCache` sem ciclo), `domain/installationType.ts` e teste, `routes/audit.ts` e teste; alterar `routes/tags.ts`, `routes/vehicles.ts`, `server.ts` (só `/api/audit`).
**Produces:** `installationTypeAfterTagRemoval(trackerId: unknown): 'tracker_only' | 'tag_only'`, usada nos dois lugares; `buildAuditEntry(body, uid, member): entrada | null`.
- [ ] Excluir tag atualiza `installationType` do veículo e limpa o cache da lista.
- [ ] `/api/audit`: `userName` e `userEmail` vêm de `tenants/{t}/users/{uid}` (nome decifrado com `decryptTenantValue`); valores do corpo são ignorados. Administrador global sem cadastro na empresa aparece como "Administrador da plataforma". Ações, limites e códigos HTTP atuais não mudam.
- [ ] Testes: nome forjado no corpo é ignorado; ação inválida devolve `null`; tipo de instalação com e sem rastreador. Suíte e typecheck verdes. Commit.

### Tarefa 3: aviso nas telas
**Files:** `pages/Tags.tsx`, `pages/Clients.tsx`, `pages/clients/hooks/useClients.ts`, `pages/vehicles/VehiclesPage.tsx`, `pages/AuditLogs.tsx`, `pages/Technicians.tsx`, `pages/TechnicianFinancials.tsx`, `pages/LiveMap.tsx`, `pages/livemap/hooks/useFleetData.ts`, `pages/admin/AdminTenants.tsx`, `hooks/useShipments.ts`.
- [ ] `<ReadStatusAlert>` acima do conteúdo, com as coleções que a tela lê e a função de recarga dela. Com `failed`, o estado vazio não diz que não há cadastro.
- [ ] `Tags.tsx` e `useShipments.ts`: `saveTag({...tag, x})` vira `updateTagFields(tag.id, { x })`.
- [ ] `useFleetData`: ramo do cliente trata erro e devolve `loadError` e `reload`; recarregar não duplica a escuta.
- [ ] `AdminTenants`: mostra o `error` do `useTenants` em `<Alert tone="danger">`; os dois `alert()` viram aviso em tela.
- [ ] Typecheck e testes verdes. Commit.

### Tarefa 4: Usuários
**Files:** `pages/Users.tsx`; criar `pages/users/UserFormPage.tsx`, `pages/users/utils/userForm.ts` e teste, `pages/users/components/CredentialsDialog.tsx`, `PendingUsersPanel.tsx` e teste; `App.tsx` (rotas `/settings/users`, `/settings/users/new`, `/settings/users/:id/edit`, com `SETTINGS_MODULE_USERS`).
- [ ] Excluir e Recusar abrem `ConfirmDialog` em todas as larguras. Recusar diz: "O cadastro de {nome} será excluído. Para entrar, a pessoa terá de se cadastrar de novo." Gerar nova senha também confirma no celular.
- [ ] "Database Sync" vira "Atualizar". `Skeleton` no carregamento, `EmptyState` na lista vazia, `ReadStatusAlert` na falha. Situação em português: Ativo, Pendente, Bloqueado.
- [ ] Formulário com `FormPage`, erro por campo, `isSaving` e `NotFoundState`. Validação em `validateUserForm`. Trocar cargo personalizado por cargo do sistema envia `customRoleId: undefined`.
- [ ] A senha gerada aparece uma vez, em `Modal`, e nunca vai para log ou armazenamento. O envio por WhatsApp que já existe continua, só por clique.
- [ ] Testes: recusar não exclui antes da confirmação; validação de nome, e-mail e técnico. Commit.

### Tarefa 5: ficha do veículo
**Files:** `pages/VehicleDetails.tsx`; criar `pages/vehicles/hooks/useVehicleRecord.ts`, `pages/vehicles/components/VehicleStatusStrip.tsx`, `pages/vehicles/utils/vehicleStatus.ts` e testes.
- [ ] `useVehicleRecord(id)` lê veículo, depois cliente, tag e agendamentos dele, categorias e empresas. Estados `loading | ready | not_found | error`; falha do veículo é `error` com "Tentar novamente"; falha de item secundário só afeta o cartão dele.
- [ ] Faixa com quatro itens: Comunicação (usa a janela de `@ktag/shared`), Bateria, Último comando de bloqueio, Próximo serviço. Sem dado, diz "Sem informação". O bloqueio só é consultado com rastreador vinculado; 403 e 409 mostram o motivo devolvido.
- [ ] Última posição com endereço e hora. "Abrir no mapa" e "Histórico" no cabeçalho; "Editar veículo" continua. Data de cadastro inválida mostra "Não informado".
- [ ] Testes: `nextService` ignora concluído, cancelado e passado; textos do último comando para `sent`, `failed`, `unknown` e agendado; erro de rede não mostra "não encontrado". Commit.

### Tarefa 6: Dashboard
**Files:** `pages/Dashboard.tsx`, `pages/dashboard/hooks/useDashboardData.ts`, `pages/dashboard/components/OverviewSections.tsx`; criar `pages/dashboard/components/AnalyticsSection.tsx`, `UntaggedVehiclesSection.tsx`, `pages/dashboard/utils/overviewReadiness.ts` e teste.
- [ ] Ordem: cabeçalho, aviso de leitura, próximos serviços, atenção, agenda e sinal, KPIs com `KpiCard`, veículos sem tag, atalhos compactos, "Análises" recolhida.
- [ ] "Análises" é um botão com `aria-expanded`; os gráficos só montam ao abrir e releem as cores quando o tema muda. Sem hex.
- [ ] Com falha, o painel de atenção diz "Não foi possível verificar tudo" e o KPI afetado mostra "—".
- [ ] "Alertar responsável" usa `updateVehicleFields(v.id, { requiresTagReview: true })`.
- [ ] Testes: KPI com fonte `failed` é "—"; atenção com falha não diz "em dia". Commit.

### Tarefa 7: verificação
- [ ] Revisão do diff inteiro, typecheck, testes, lint sem erro novo, build.
- [ ] Telas no navegador com dados simulados: claro e escuro, 1440 e 390 px.
