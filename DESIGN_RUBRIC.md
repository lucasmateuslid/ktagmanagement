# Régua de Design — Monitora 360

Padrão de nota para o redesign da plataforma. Identidade mantida (carbono + um único acento âmbar, whitelabel por `--theme-primary`), refinada ao estilo Apple: **clareza, deferência ao conteúdo e profundidade sutil**. Referência de organização de telas: `ktagmangrlock`. Regras de tokens e primitivos: `CLAUDE.md` e `DESIGN_SYSTEM.md`.

**Decisão do produto (2026-11-24):** a plataforma inteira adota o **estilo do Lock** (eyebrow em caixa-alta, títulos `font-black`, cartões densos). Isso substitui a decisão anterior de "sem eyebrow"; notas de auditorias feitas sob a regra antiga devem ser reavaliadas.

## Como pontuar

Cada **tela** (rota) recebe uma nota de 0 a 10 em cada critério, com evidência (captura e/ou arquivo:linha). Notas são dadas por quem **não** implementou a tela.

**Aprovada** = média **> 8,0** *e* nenhum critério **< 7**. Qualquer falha de acessibilidade bloqueante (texto ilegível, alvo inatingível, foco invisível) limita a nota do critério a 5.

Capturas obrigatórias por tela: tema claro e escuro × 1440×900 e 390×844. Telas com dados reais ou de exemplo, nunca vazias.

## Critérios

| # | Critério | 10 significa | Penaliza |
|---|---|---|---|
| 1 | **Hierarquia visual** | Uma ação/informação principal por área; título → seção → dado em 3 níveis claros, só por tamanho e peso; o olho sabe onde começar | Tudo com o mesmo peso; vários CTAs primários; micro-rótulos em caixa-alta acima de títulos (eyebrow) |
| 2 | **Tipografia** | Escala fixa (`text-2xs`, `text-label-*`, `text-caption`…`text-3xl`), micro-labels em caixa-alta (10px/900/0.3em), Inter para UI, Manrope em título/KPI, mono só em placa/ID/hora; line-height confortável; numerais tabulares em dados | `text-[Npx]`, mistura de famílias, rótulo sem o padrão Lock, corpo abaixo de 12 px fora de micro-label |
| 3 | **Espaçamento e ritmo** | Grade de 4/8 px; mesmos gutters entre telas (16/24/32); agrupamento por proximidade; margens externas iguais | Valores arbitrários (`p-[13px]`), densidade irregular, cartões colados ou soltos demais |
| 4 | **Forma e profundidade** | Raios do sistema (`md`/`xl`/`2xl`/`card`/`card-lg`/`pill`); bordas 1 px `border-line`; sombra só para flutuantes; no máximo 2 níveis de elevação | Raio arbitrário, borda grossa, sombra pesada, vidro/blur sem função |
| 5 | **Cor e contraste** | Só tokens semânticos; acento âmbar escasso e com intenção; contraste ≥ 4,5:1 (texto) e ≥ 3:1 (UI) nos dois temas; estado por cor **e** ícone/texto | `amber-*`, `zinc-*`, hex cru; tema escuro-fixo; cor como única pista |
| 6 | **Consistência com o sistema** | 100% primitivos de `components/ui`; padrões de página (`PageHeader`, `FormPage`, `RecordHeader`, `KpiCard`…) respeitados | HTML cru onde há primitivo; modal para cadastro; estilos ad-hoc repetidos |
| 7 | **Densidade e clareza** | Console legível e denso como o Lock: informação útil por tela sem poluição; truncamento com `title`; tabelas escaneáveis; PT-BR direto | Cards vazios, rótulos longos, jargão, glow/gradiente decorativo fora da Landing |
| 8 | **Estados** | Vazio, carregando (`Skeleton`), erro com ação, sucesso, `hover`, `focus-visible`, `active` (scale .96), `disabled` desenhados | "Carregando…" solto, erro silencioso, sem estado de foco |
| 9 | **Acessibilidade e toque** | Alvos ≥ 40 px (≥ 44 px em toque), `aria-label` em ícones, `<label>`/`Field`, ordem de foco lógica, `prefers-reduced-motion` | `outline-none` sem anel, `div` clicável, `autoFocus`, alvos 32 px |
| 10 | **Movimento e responsividade** | Movimento só responde a uma ação (abrir, expandir, confirmar), 150–250 ms com easing suave, sem layout shift; reflow limpo em 390/768/1440; sem rolagem horizontal da página | Animação decorativa ou de entrada, mola em listas, quebra em 390, tabela estourando |

## Princípios Apple aplicados

- **Clareza:** texto legível em qualquer tamanho, ícones nítidos (só Lucide), funcionalidade óbvia.
- **Deferência:** a interface serve o dado (mapa, tabela, KPI); sem ornamento competindo.
- **Profundidade:** camadas (`bg-app` → `bg-surface` → `bg-surface-2`), sombra e movimento comunicam hierarquia.
- Alvos generosos, feedback imediato ao toque, animações que respondem ao gesto e respeitam movimento reduzido.
- Escala tipográfica e espaçamento previsíveis; cantos contínuos; bordas finas; poucos pesos de fonte.

## Verificação automática (piso, não substitui a nota)

Antes de pontuar, a tela deve passar:
- `npm run typecheck` e `npm run lint` sem novos avisos de UI (`text-[Npx]`, `rounded-[Npx]`, `amber-*`, `z-[N]`, `zinc-*` crus, `outline-none`).
- Contagem de violações por arquivo zerada ou justificada.
- Teste visual nos dois temas e em 390/1440.

## Registro

Cada rodada grava `docs/design-audit/<AAAA-MM-DD>-<escopo>.md` com a tabela de notas por tela e critério e as pendências. As capturas ficam **fora do git** (pasta de trabalho local) e o relatório as referencia pelo caminho. Tela só é dada como concluída com nota aprovada **depois** da última alteração.
