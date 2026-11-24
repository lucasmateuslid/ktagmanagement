# Referência visual: ktagmangrlock (análise de 2026-11-24)

Fonte: `../ktagmangrlock` (código; não há doc de design). Fontes de verdade lá: `components/ops/ui.tsx` (109 linhas, primitivos "ops"), `index.css`, `tailwind.config.js`, `components/Layout.tsx`. Os módulos Guardião, Offline, Veículos e Dashboard usam `ops/ui.tsx`; Segurança tem uma linguagem mais antiga (acento vermelho) e **não** deve ser copiada.

## O que importar

1. **Primitivos centralizados e pequenos:** um `focusRing` único, um `buttonBase`, `opsCard`, `ModuleHeader`, `SectionLabel`, `AttentionCard`, `PillTabs`, `SearchBar`, `StatusTag`.
2. **Acento único disciplinado:** só `primary-500` é marca (o whitelabel troca só ele). Estado (crítico/atenção/ok) é separado do acento. "Zero não é alerta": card neutro quando o valor é 0. Cor aparece só onde há problema.
3. **Cabeçalho que responde à pergunta da tela:** eyebrow, título, subtítulo com a constatação ("N de M desconectadas") e ações à direita.
4. **KPIs que são filtros:** `AttentionCard`/`ChipCount` com `aria-pressed`; clicar de novo limpa; número grande `tabular-nums`.
5. **Alvos de 44 px** (`min-h-11`) e foco visível em todos os controles; setas navegam no Segmented.
6. **Busca + filtros num painel só**, com divisor interno que vira linha/coluna no mobile.
7. **Tabela que vira cartões** em telas menores sem perder campos; cabeçalho opaco fixo, `colgroup`, hover por célula.
8. **Estados completos:** skeleton com a altura real do conteúdo, erro `role="alert"` + "Tentar novamente", vazios diferenciados por causa (busca sem resultado × base vazia), `aria-busy`.
9. **Modal que vira bottom sheet** no mobile, 160 ms, Esc fecha.
10. **Acessibilidade de dados:** "ver como tabela" em cada gráfico; estado nunca só por cor.
11. **Dark mode por camadas:** fundo → superfície → borda, profundidade por camada e `shadow-sm`, não por sombra forte.
12. **Topbar translúcida** (`bg-white/90 backdrop-blur-md`): único traço de material.
13. **Paleta de gráficos validada** nos dois temas (tokens `.sec-viz`).

## O que NÃO importar

- `primary-500 #f59e0b` como cor de marca do Lock (o contrato é "um token único"); o vermelho como acento no Centro de Segurança.
- `font-black uppercase tracking-widest` em tudo e em 8–11 px (Inter só carrega até 600; o 900 é sintetizado). É o oposto do estilo Apple: preferir sentence case, pesos 400–600, corpo ≥ 13 px.
- O hack `[class~="text-[10px]"]` e a raiz `clamp(16px…19px)`; raios arbitrários (`[18/24/28/32px]`); `z-[…]` de 10 a 99999; cores de seção coladas no JSX.
- `button:active { scale(.96) }` global; molas com stagger na sidebar; animações sem `prefers-reduced-motion`.
- Glows/blobs decorativos, "tumbleweed", card hero preto no meio de página clara, topbar `h-24` (preferir 52–64 px), dois componentes de paginação concorrentes.

## Tradução para "Apple com carbono + acento único"

- **Camadas:** `app → surface → surface-2` (claro: zinc-100 → branco → branco com `shadow-sm`; escuro: preto → zinc-900 → zinc-800). `backdrop-blur` na topbar e em sheets.
- **Bordas:** hairline de 1 px.
- **Raios:** 12 (controle), 16 (card), 20–24 (container grande/modal).
- **Tipografia:** títulos sem caixa-alta, 400–600, tracking apertado; eyebrow em caixa-alta só como micro-rótulo; números em `tabular-nums`.
- **Acento:** um só — seleção, foco e ação principal. Estados separados.
- **Movimento:** 150–200 ms com easing, sem mola em listas, `prefers-reduced-motion` global.
- **Manter do Lock:** estrutura de `ModuleHeader`, `AttentionCard`, `PillTabs`, `SearchBar`, tabela-ou-cartões, skeleton/vazio/erro e o `focusRing` único.
