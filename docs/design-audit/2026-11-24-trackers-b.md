# Equipamentos rastreadores e chips, etapa B (cadastro, lote e lista de chips) - 2026-11-24

Branch `redesign/ui`. Capturas (fora do git): `.../scratchpad/design-audit/trackers-b/` (claro/escuro 1440 e claro 390).

## Rotas (mesmo módulo `trackers` e permissão `ROUTE_ASSETS`)

| Rota | Tela |
|---|---|
| `/trackers/new`, `/trackers/:id/edit` | `TrackerFormPage` (FormPage; `NotFoundState`; erros inline; `isSaving`) |
| `/trackers/batch` | `TrackerBatchPage`: abas Cadastrar/Editar; chip: sem chip, cadastrar junto (`IMEI ICCID NUMERO`) ou usar existente (`IMEI ICCID`) |
| `/assets` | `ChipsPage` (lista de chips; substitui `AssetManagement`; menu passou a "Chips") |
| `/assets/chips/new`, `/assets/chips/:id/edit`, `/assets/chips/batch` | `ChipFormPage`, `ChipBatchPage` (`ICCID NUMERO`) |

`TrackerFormModal` removido; `TrackerIntegrationModal` redesenhado (Modal, Combobox, ConfirmDialog para bloqueio, erro inline).

## Contratos de backend (`/api/trackers`)

- **Senha**: nunca sai em resposta. Fica em `tenants/{t}/tracker_secrets/{imei}` (regra Firestore `allow read, write: if false`); o documento do equipamento guarda `hasPassword`. Senhas antigas (campo `password` no documento, legível pelo navegador via Firestore) migram em `GET /`. Edição: vazio = manter; `clearPassword: true` remove. Teste: `domain/trackerView.test.ts` (+ verificação manual por API).
- `POST /batch` `{ defaults, items:[{imei, iccid?, phoneNumber?}], chip?:{ mode:'create'|'link', provider, supplierId, monthlyCost, dataMb } }` -> `{ created, errors:[{row,error}] }` (`row` = posição entre os itens enviados). Chip criado é desfeito se o equipamento falhar.
- `POST /batch-update` `{ imeis, changes:{ modelId?, supplierId?, purchaseDate?, warrantyMonths?, stockId?, batch?, brand? } }` altera só o preenchido.
- `DELETE /sim-cards/:simId/tracker` desassocia nos dois lados (`SimCard.trackerId` e `ManagedTracker.simCardId`), chip volta a `in_stock`.
- Campos novos: `ManagedTracker.brand` (marca comercial livre, combobox com criação), `ManagedTracker.hasPassword`, `SimCard.dataMb` (MBytes).

## Decisões

- CRUD de chips segue gravando direto no Firestore pelo navegador (`storage.saveSimCard`, novo `deleteSimCard`), com validação em `chipForm.ts` (ICCID 18 a 22 dígitos, número com DDD, operadora e valor obrigatórios). Associação só pela API (consistência dos dois lados).
- "Fornecedor" e "Broker" são o mesmo cadastro (`equipment_suppliers`); a opção "Criar «texto»" do Combobox cria na hora. `Combobox` ganhou `allowCreate`.
- Unidade de odômetro/horímetro omitidas: não existem no modelo de dados.
- Lote: pré-visualização por linha (válida/erro com mensagem); após salvar, resultado por linha e só as falhas permanecem no campo. Duplicados e já cadastrados são apontados antes do envio. Chip "só cadastrar chips" fica na página de lote de chips.
- Lista de chips: mesma anatomia da lista de equipamentos (cartões-filtro neutros, filtros em rascunho, colunas em `localStorage`, exportação, remoção em lote que pula chips associados).
- `LiveMap` entende `?vehicleId=` (seleciona por tag ou rastreador depois que os veículos carregam).
- `StickyFormFooter` ganhou `cancelLabel` ("Voltar" no lote).

## Pendências

- A auditoria de ociosidade e o custo mensal do antigo `/assets` não foram migrados (serviço `assetAudit` continua no código, sem tela).
- Status de chip legado `in_use` é exibido como "Instalado" (normalizado na leitura, não migrado).
- Sem Traccar real: sincronização/bloqueio do modal só verificados até o erro amigável.
- Teste de rota Express com Firestore real não existe no backend; a garantia de senha é por apresentador puro + verificação manual contra o emulador.

## Verificação

tsc limpo (web e backend); vitest 237/237; backend `node --test` dos arquivos novos; ESLint sem erros nos arquivos novos. No DOM (claro/escuro 1440 e 390): 0 nós com peso >= 800, 0 caixa-alta/tracking, 0 rolagem horizontal; alvos < 40 px só o skip-link e o link "Rastreamento" do shell, além do `<button>` interno de 20 px do Checkbox (dentro de label clicável).
