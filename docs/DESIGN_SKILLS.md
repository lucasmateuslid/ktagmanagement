# Skills e referências de design do projeto

Origem: artigo "Skills de design para Claude Code" (punkmetrics.com, 15/07/2026). O artigo lista 11 ferramentas **sem comandos de instalação**; cada fonte foi lida e o conteúdo inspecionado antes de entrar. Nada aqui executa código de terceiros: as skills são só markdown/CSS (nenhum hook, script ou executável) e o instalador `getdesign` **não foi executado** (os templates foram lidos do pacote npm baixado).

## Ordem de precedência (importante)

1. `CLAUDE.md` e `DESIGN_SYSTEM.md`: identidade e tokens do Monitora 360 (carbono + acento único, primitivos de `components/ui`).
2. `DESIGN_RUBRIC.md`: a régua de nota (aprovação: média > 8, nenhum critério < 7).
3. Skills e referências abaixo: **inspiração e técnica**, nunca substituem 1 e 2.

Conflito resolvido em 2026-11-24: o `frontend-design` manda evitar eyebrows e rótulos em caixa-alta, e o produto decidiu o mesmo. **A plataforma não usa eyebrow nem firulas** (registrado em `CLAUDE.md`); enfeites ficam só na Landing. As skills de motion/efeitos (`gsap-*`, `design-taste-frontend`, `frontend-design`) valem para a Landing; na plataforma, só o que responde a uma ação.

## Instaladas em `.claude/skills/` (escopo do projeto)

| Skill | Fonte e versão | Licença | Quando usar no Monitora |
|---|---|---|---|
| `frontend-design` | github.com/anthropics/skills @ e4bb5d9 (2026-11-16) | Apache-2.0 (`LICENSE.txt` na pasta) | Landing e telas novas; roteiro de plano → revisão → critique. No console, só como checklist de autocrítica. |
| `motion` | npm `motion-ai@14.2.0` (Matt Perry) | MIT | Boas práticas de animação (React/Radix, CSS springs). **Somente a skill**: sem MCP. Busca de docs e auditoria MotionScore dependem do MCP hospedado do Motion (e do Motion+, pago) e não estão configurados. |
| `transitions-dev` | github.com/Jakubantalik/transitions.dev @ 2051929 (2026-11-23) | Transitions.dev License (uso livre em projetos pessoais e comerciais, proibido redistribuir a biblioteca como produto) em `docs/licenses/transitions-dev-LICENSE.txt` | 36 transições CSS: dropdown, modal, abas deslizantes, skeleton, toast, troca de número. |
| `transitions-polish` | idem | idem | Revisar e alinhar timings/easings de motion existente a uma escala única. |
| `gsap-core`, `gsap-timeline`, `gsap-scrolltrigger`, `gsap-react`, `gsap-plugins`, `gsap-performance`, `gsap-utils`, `gsap-frameworks` | github.com/greensock/gsap-skills @ aed9cfd (2026-04-21) | MIT (`docs/licenses/gsap-skills-MIT.txt`) | Apenas Landing/showcase. O app usa `framer-motion` (40 arquivos); `gsap` está no `package.json` mas **não é importado em lugar nenhum**: se a Landing não for usá-lo, remover a dependência em vez de adotar GSAP. |

Também instalada em **escopo de usuário** (`~/.claude/skills/design-taste-frontend`, Leonxlnx/taste-skill 2.5.1): serve **apenas para a Landing**. Tem um hook de Stop que só atua depois de armado por `start.mjs`.

## Referências em `docs/design-references/`

| Arquivo | Origem | Observação |
|---|---|---|
| `apple.DESIGN.md` | getdesign.md (pacote npm `getdesign@0.6.26`, MIT), template `apple` | "Análise independente, não afiliada nem endossada pela Apple". Descreve o **site institucional** (fotografia, SF Pro, canvas claro/escuro). Aproveitar a escala tipográfica, a escala de raios (5/8/11/18/pill), a de espaçamento (4/8/12/17/24/32/48) e a postura de contenção; **não** copiar a linguagem de marketing (heróis de foto). |
| `linear.DESIGN.md` | idem, template `linear.app` | Referência de produto denso (listas, filtros, estados), mais próxima do console. |

Não ficam na raiz como `DESIGN.md` de propósito: agentes tratariam o arquivo como *o* design system e ele competiria com o `CLAUDE.md`.

## Itens do artigo que NÃO foram adicionados

| Item | Motivo |
|---|---|
| shadcn/ui (skills) | A skill só age com um `components.json`; criá-lo (`shadcn init`) reescreve tokens e CSS e conflita com os primitivos próprios (já baseados em Radix + cva). Reavaliar só se houver decisão de migrar de primitivos. |
| Mobbin MCP | Conta e MCP externo; sem necessidade imediata (referência visual vem do Lock e dos DESIGN.md). |
| Figma MCP / skills do Figma | Já disponíveis nesta instalação do Claude Code (plugin do Figma). Sem duplicar. |
| Higgsfield | Serviço pago de imagem/vídeo/voz; não é design de interface. |
| Material 3 e Expo | Android e React Native; a plataforma é web (React + Vite). |
| `motion-ai` com MCP e Motion+ | Conecta serviços hospedados de terceiros e exige conta para auditorias (Motion+, pago). Decisão do usuário, se quiser. |
| `transitions-ui-generation`, skills Pro, MCP do transitions.dev | Para telas de geração por IA; as Pro e o MCP exigem plano pago. |

## Como os agentes do redesign usam isso

- **Onda 0 (tokens e primitivos):** `DESIGN_RUBRIC.md` + `apple.DESIGN.md` (escalas) + `transitions-polish` (tabela única de duração/easing).
- **Ondas por módulo:** `transitions-dev` para estados e microinterações; `motion` para boas práticas com `framer-motion`.
- **Landing:** `design-taste-frontend`, `frontend-design` e, se for adotado, `gsap-*`.
- **Reauditoria:** `DESIGN_RUBRIC.md`; `transitions-polish` para revisar motion.
- Não migrar `framer-motion` para `motion` nem instalar MCPs sem pedido explícito.
