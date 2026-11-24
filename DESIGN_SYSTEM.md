# Monitora 360 Design System

Este documento é a referência de produto e implementação da interface do Monitora 360. O sistema foi extraído dos padrões recorrentes da aplicação e deve orientar telas novas e refatorações.

## Princípios visuais

- **Claro, calmo e legível (estilo Apple):** clareza, deferência ao conteúdo e profundidade sutil. Hierarquia só por tamanho e peso; **sem eyebrow** (micro-label em caixa alta com tracking) e **sem enfeites** na plataforma (decisão 2026-11-24; enfeite só na Landing).
- **Carbono + âmbar:** superfícies neutras em zinc e o âmbar como acento único de ação e marca.
- **Geometria:** controles com raio de 8 px, seções e modais com 12–16 px, quick cards 20 px e KPI cards 24 px.
- **Semântica antes da paleta:** prefira tokens como `--accent`, `--fg-1` e `--bg-surface` a cores cruas.
- **Mobile first:** componentes devem funcionar a partir de 320 px, com ações reorganizadas e navegação inferior quando aplicável.
- **Whitelabel seguro:** a cor de marca pode mudar por tenant; estados de sucesso, alerta e erro não mudam.

## Fontes de verdade

| Camada | Local | Responsabilidade |
| --- | --- | --- |
| Tokens e padrões CSS | `index.css` | Cor, tema, espaço, raio, sombra, tipografia e classes `.m-*` |
| Integração Tailwind | `tailwind.config.js` | Nomes semânticos, fontes, animações e escala de z-index |
| Componentes React | `components/ui/` | Primitivos acessíveis e composições reutilizáveis |
| Tema | `contexts/ThemeContext.tsx` | Alternância light/dark via classe no elemento raiz |
| Whitelabel | `components/WhitelabelStyles.tsx` | Sobrescrita validada da identidade do tenant |

O app publicado vive em `packages/web/`; os arquivos equivalentes na raiz são mantidos como espelho legado. Mudanças de UI devem ser aplicadas aos dois locais enquanto essa duplicação existir.

## Cores

### Acento de marca

A escala primária vai de `--m360-primary-50` a `--m360-primary-950`. O acento padrão é `#f59e0b` (`primary-500`). No produto, use:

| Token | Uso |
| --- | --- |
| `--accent` / `bg-accent` | CTA, seleção e destaque de marca |
| `--accent-hover` / `bg-accent-hover` | Hover de elementos de ação |
| `--accent-soft` | Fundo sutil de destaque |
| `--accent-ring` | Ring de campo em foco (`ring-primary-500/30` equivale) |
| `--focus-ring` (+ `-width`, `-offset`) | Anel de foco global de teclado: acento, 2 px, respiro de 2 px (aplicado a todo elemento interativo por `:focus-visible` em `index.css`) |
| `--fg-on-accent` | Conteúdo sobre o acento |

Não use âmbar para representar atenção quando a mesma tela também o usa como ação de marca sem um segundo indicador textual ou icônico.

### Superfícies e conteúdo

| Token | Uso |
| --- | --- |
| `--bg-app` | Fundo geral da aplicação |
| `--bg-surface` | Cards, painéis e formulários |
| `--bg-surface-2` | Área rebaixada ou agrupamento secundário |
| `--bg-elevated` | Modal, popover e conteúdo elevado |
| `--fg-1` | Título e conteúdo principal |
| `--fg-2` | Texto secundário, rótulos e legendas (AA nos dois temas) |
| `--fg-3` | Placeholder e dica (≥ 4,5:1 sobre `surface`) |
| `--fg-inverse` | Texto sobre preenchimento de estado/escuro |
| `--border-1` | Divisor e borda padrão |
| `--border-2` | Separação de baixo contraste |
| `--border-strong` / `border-line-strong` | Bordas de controle (checkbox, outline) |
| `--scrim` / `bg-scrim` | Película atrás de modais e sheets |

Classes Tailwind: `bg-app`, `bg-surface`, `bg-surface-2`, `bg-elevated`, `text-fg-1|2|3`, `text-fg-inverse`, `text-fg-on-accent`, `border-line`, `border-line-2`, `border-line-strong`, `bg-accent-soft`, `ring-accent-ring`.

### Estados

| Estado | Token | Cor base |
| --- | --- | --- |
| Sucesso | `--success` / `text-success` | Emerald 700 (claro) · 500 (escuro) |
| Atenção | `--warning` / `text-warning` | Amber 700 (claro) · 500 (escuro) |
| Erro | `--danger` / `text-danger` | Red 600 (claro) · 500 (escuro) |
| Informação | `--info` / `text-info` | Blue 600 (claro) · 500 (escuro) |

Os valores mudam por tema para manter contraste AA do texto. Tints prontos: `bg-success-soft`, `bg-danger-soft`, `bg-warning-soft`, `bg-info-soft`. Sempre combine cor com texto, ícone ou forma. Cor sozinha não deve carregar significado.

## Tipografia

- **Display (títulos e KPI):** Manrope 600/700, `font-display font-semibold tracking-tight`.
- **Interface:** Inter 400/500/600/700 (só estes pesos são carregados; `font-black`/`extrabold` caem em 700 e são proibidos).
- **Dados técnicos (placa, ID, hora):** `font-mono` (stack monoespaçada do sistema).

| Token | Tamanho | Uso |
| --- | ---: | --- |
| `text-2xs` | 11 px / 500 | Chip compacto e rótulo de navegação inferior (mínimo absoluto) |
| `text-caption` | 12 px | Legenda, rótulo de KPI e de campo secundário (`text-fg-2`) |
| `text-sm` | 14 px | Controles, tabelas, texto de apoio |
| `text-base` | 16 px | Corpo |
| `text-lg`…`text-3xl` | 18–30 px | Títulos de seção e de página (`font-display font-semibold`) |

`text-label-xs/sm` e `text-label` são aliases obsoletos (11–12 px, peso 500, sem tracking nem caixa alta) mantidos só para as telas ainda não migradas. Classes `.m-*`: `m-display-xl|lg|md`, `m-h1|h2|h3` (peso 600, sentence case), `m-tag`. `.m-eyebrow`, `<Eyebrow>` e a prop `eyebrow` (`FormPage`, `RecordHeader`, `ModuleHeader`) estão **obsoletos**: renderizam uma legenda simples (ou nada) e serão removidos das telas na onda 2. Use sentence case sempre; números de dados com `tabular-nums`.

## Espaçamento, raio, sombra e movimento

A escala de espaçamento usa base de 4 px: `--space-1` (4), `--space-2` (8), `--space-3` (12), `--space-4` (16), `--space-5` (20), `--space-6` (24), `--space-8` (32), `--space-10` (40) e `--space-12` (48).

| Classe | Valor | Uso principal |
| --- | ---: | --- |
| `rounded-md` (`--radius-sm`) | 8 px | Botões, inputs, chips |
| `rounded-xl` (`--radius-md`) | 12 px | Navegação, tiles, toasts, menus |
| `rounded-2xl` (`--radius-lg`) | 16 px | Cards, seções de formulário, modais |
| `rounded-card` (`--radius-xl`) | 20 px | Quick cards |
| `rounded-card-lg` (`--radius-2xl`) | 24 px | KPI cards |
| `rounded-pill` | 9999 px | Badges e status |

| Sombra | Uso |
| --- | --- |
| `shadow-sm` | Repouso (cards) |
| `shadow-md` / `shadow-lg` | Elevação intermediária (raro) |
| `shadow-float` (`shadow-xl`/`2xl` são aliases) | Flutuantes: modal, menu, toast, tooltip |

Nenhuma sombra é colorida (`shadow-glow-*` foi removida). No máximo dois níveis de elevação por tela (`bg-app` → `bg-surface` → `bg-surface-2`).

| Movimento | Token | Valor |
| --- | --- | --- |
| Hover, fechar, tooltip | `duration-quick` / `--duration-quick` | 150 ms |
| Abrir modal/menu, trocar aba, barra de progresso | `duration-fast` / `--duration-fast` | 250 ms |
| Easing | `ease-smooth-out` / `--ease-smooth-out` | `cubic-bezier(0.22, 1, 0.36, 1)` (sem mola) |

Fechar é mais rápido que abrir. Pressed: `scale(.98)`. `prefers-reduced-motion` zera animações e transições globalmente (`index.css`); a troca de tema anima cores por 250 ms via `.theme-switching`.

## Componentes

Importe componentes novos pelo ponto único:

```tsx
import { Button, Field, Input, KpiCard, PageContainer } from '@/components/ui';
```

> O alias `@` depende da configuração do consumidor. Sem alias, use o caminho relativo para `components/ui`.

### Fundação

- `Button`: ações default, danger, outline, secondary, ghost e link; tamanhos sm, default, lg e icon (todos ≥ 40 px). Prop `loading` (spinner + `aria-busy`, sem layout shift). Foco pelo anel global.
- `IconButton`: botão só com ícone, `aria-label` obrigatório (tipado), 40 × 40 px. Envolva em `Tooltip` para dica visual.
- `Input`, `Select`, `Combobox`, `Checkbox`, `Switch`, `CurrencyInput`, `BrazilianDocumentInput`, `BrazilianPhoneInput`, `Textarea` e `Field`: entrada e composição de formulário. Foco de campo: borda de acento + ring de 2 px.
- `Switch` (`role="switch"`): liga/desliga com efeito imediato. `Checkbox`: opção marcada de formulário.
- `Badge`, `ProgressBar` (`role="progressbar"`), `UsageBadge`, `Skeleton`, `Spinner`: feedback, estado e carregamento.
- `Alert` / `InlineNotice` (tons info/success/warning/danger com ícone e `role`): avisos em linha; substitui blocos feitos à mão.
- `Toaster` / `ToastProvider` / `useToast`: notificações transitórias (região `aria-live`, `z-toast`, auto-dismiss com pausa em hover/foco). Ainda **não** montado no `Layout` (onda 1).
- `Tooltip`: dica acessível sem libs (hover com atraso, foco, Esc, `aria-describedby`, `role="tooltip"`).
- `SectionHeader` (título simples), `IconTile`, `KpiCard` (`label`/`value`/`hint`/`icon`, ou filhos livres), `StatusDot`, `Detail`: padrões de página.

### Estrutura e navegação

- `PageContainer`, `PageHeader`, `StatsGrid`: esqueleto responsivo de página.
- `Tabs` (`tablist`/`tab`/`tabpanel`, setas, Home/End), `BottomNav`: navegação local e mobile.
- `Modal` (Radix; `layer="confirm"` para abrir sobre outros modais, `alert` para `alertdialog`), `ResponsiveModal` (portal próprio, para conteúdo com Select/Combobox), `BottomSheet`: conteúdo elevado.
- `ConfirmDialog` (confirmação curta, foco inicial em "Cancelar", async com erro inline), `ConfirmStrongModal` (digitar para confirmar). O `components/ConfirmModal` legado é só uma casca sobre `ConfirmDialog` (API de props preservada).
- `DataTable` (`basic-data-table`), `ResponsiveTable`: dados tabulares com adaptação de viewport.
- `DropdownMenu`: ações contextuais.

## Padrões de composição

### Página interna

```tsx
<PageContainer>
  <PageHeader title="Rastreadores" subtitle="Gestão da frota" actions={<Button>Novo</Button>} />
  <StatsGrid>
    <KpiCard>{/* métrica */}</KpiCard>
  </StatsGrid>
</PageContainer>
```

### Formulário

```tsx
<Field label="Nome" required>
  <Input name="name" autoComplete="name" />
</Field>
```

- Labels ficam associados ao controle.
- Erros aparecem junto ao campo e também são anunciáveis por tecnologia assistiva.
- A ação principal fica à direita em desktop e ocupa largura útil em mobile quando necessário.
- Confirmação forte é reservada a operações irreversíveis ou de alto impacto.

## Tema e whitelabel

Light é o tema inicial quando não há preferência salva; dark é aplicado com `.dark` no elemento `html`. Componentes devem usar tokens semânticos ou pares `light/dark`, nunca assumir fundo preto.

`WhitelabelStyles` define `--theme-primary`, que alimenta `--accent`. Ao adicionar um componente:

1. Use `bg-accent`, `text-accent` ou `var(--accent)` para identidade.
2. Preserve `success`, `warning`, `danger` e `info` para estados funcionais.
3. Garanta contraste do texto sobre a cor configurável.
4. Não injete valores de configuração diretamente em CSS sem validação.

## Acessibilidade e movimento

- Todo controle interativo precisa de nome acessível e foco visível.
- Alvos de toque ≥ 40 px (44 px sempre que possível). Botão só com ícone = `IconButton` (exige `aria-label`).
- Foco de teclado: anel global (`--focus-ring`); campos usam borda de acento + ring. Nunca `outline-none` sem esse substituto.
- Texto normal deve buscar contraste WCAG AA (4.5:1); texto grande, 3:1.
- Modais prendem o foco, fecham com Escape quando seguro e devolvem o foco ao gatilho.
- Respeite `prefers-reduced-motion`; animação não pode ser necessária para compreender estado.
- Use a escala semântica de z-index do Tailwind (`dropdown`, `sticky`, `header`, `drawer`, `overlay`, `modal`, `popover`, `confirm`, `toast`, `critical`).

## Checklist de contribuição

- Reutilizei um componente de `components/ui` antes de criar outro?
- Usei tokens semânticos e testei light, dark e cor whitelabel?
- Verifiquei 320 px, tablet e desktop?
- Estados loading, vazio, erro, disabled, hover e focus estão cobertos?
- O fluxo funciona por teclado e não depende apenas de cor?
- Evitei valores arbitrários quando já existe token equivalente?

