/**
 * ESLint mínimo focado em padronização visual.
 *
 * Filosofia: warn-first. Não trava CI até a base estar limpa.
 * Regras estritas (errors) ficam só para anti-patterns críticos.
 */
/**
 * Regras visuais (no-restricted-syntax). Cada padrão é aplicado a string literals E a
 * template literals (className={`...`}), por isso o helper `both`.
 */
const both = (regex, message) => [
  { selector: `Literal[value=${regex}]`, message },
  { selector: `TemplateElement[value.raw=${regex}]`, message },
];

const visualRules = [
  ...both(
    '/text-\\[[0-9]+px\\]/',
    "Não use text-[Npx]. Use 'text-caption' (12px), 'text-sm' (14px), 'text-base' (16px) ou a escala Tailwind. Veja tailwind.config.js.",
  ),
  ...both(
    '/rounded-\\[[0-9]+px\\]/',
    "Não use rounded-[Npx]. Escala: rounded-md 8 · xl 12 · 2xl 16 · card 20 · card-lg 24 · pill.",
  ),
  // bg-amber-500 (deve usar bg-primary-500 / bg-accent pra respeitar whitelabel)
  ...both(
    '/\\b(bg|text|border|ring|from|to|via)-amber-[0-9]+/',
    "Use 'primary-*' (tint) ou 'accent' (sólido) em vez de 'amber-*' para respeitar whitelabel. Ex: bg-accent, bg-primary-500/10.",
  ),
  ...both(
    '/z-\\[[0-9]+\\]/',
    "Não use z-[N] hardcoded. Use 'z-dropdown', 'z-sticky', 'z-header', 'z-drawer', 'z-overlay', 'z-modal', 'z-popover', 'z-confirm', 'z-toast' (theme.zIndex).",
  ),
  // Eyebrow: micro-label em caixa-alta com tracking largo (proibido na plataforma, decisão 2026-11-24)
  ...both(
    '/^(?=.*\\buppercase\\b)(?=.*tracking-(\\[|wide|wider|widest|mega))/',
    "Eyebrow proibido na plataforma: sem 'uppercase' + tracking largo. Use texto simples (text-caption text-fg-2 ou text-sm font-medium), sentence case. Enfeite só na Landing.",
  ),
  ...both(
    '/tracking-(\\[0?\\.[0-9]+em\\]|widest|wider|mega)/',
    "Sem tracking largo na plataforma (era do eyebrow). Use o tracking padrão ou 'tracking-tight' em títulos.",
  ),
  ...both(
    '/\\bshadow-glow-/',
    "Sem brilho colorido na plataforma. Use shadow-sm (repouso) ou shadow-float (flutuantes). Glow só na Landing.",
  ),
  ...both(
    '/\\bfont-black\\b/',
    "Sem font-black (900): a escala usa 400-700. Use font-semibold em títulos e font-medium em rótulos.",
  ),
  ...both(
    '/\\bm-eyebrow(-accent)?\\b|\\btext-(label-xs|label-sm|label)\\b/',
    "Obsoleto (era do eyebrow). Use 'text-caption text-fg-2' (legenda) ou 'text-sm font-medium'. Remova ao tocar a tela.",
  ),
  {
    selector: "JSXOpeningElement[name.name='Eyebrow']",
    message: '<Eyebrow> é obsoleto (renderiza só uma legenda simples). Use texto com text-caption text-fg-2 e remova ao tocar a tela.',
  },
  {
    selector: "JSXAttribute[name.name='eyebrow']",
    message: "A prop 'eyebrow' é obsoleta e ignorada (FormPage/RecordHeader/ModuleHeader). Remova.",
  },
];

module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  env: { browser: true, es2022: true, node: true },
  settings: {
    react: { version: 'detect' },
  },
  plugins: ['@typescript-eslint', 'react', 'react-hooks', 'jsx-a11y'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
    'plugin:jsx-a11y/recommended',
  ],
  ignorePatterns: [
    'dist/**',
    'node_modules/**',
    'functions/**',
    'scripts/**',
    '*.cjs',
    '*.js',
    'public/**',
  ],
  rules: {
    /* React */
    'react/react-in-jsx-scope': 'off',
    'react/prop-types': 'off',

    /* TS — relaxado p/ não bloquear, já que a base é grande */
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    '@typescript-eslint/ban-ts-comment': 'warn',

    /* A11y — base */
    'jsx-a11y/alt-text': 'warn',
    'jsx-a11y/anchor-is-valid': 'warn',
    'jsx-a11y/click-events-have-key-events': 'warn',
    'jsx-a11y/no-static-element-interactions': 'warn',
    'jsx-a11y/label-has-associated-control': 'warn',

    /* ────────── Padronização visual ──────────
     * Regras customizadas via no-restricted-syntax: bloqueia padrões
     * Tailwind arbitrários típicos.
     *
     * Detecta uso de classes do tipo `text-[Npx]`, `rounded-[Npx]`,
     * cores hex em className e abusos de !important.
     */
    'no-restricted-syntax': ['warn', ...visualRules],
  },
  overrides: [
    {
      // Não policiar utility/glue
      files: ['vite.config.ts', 'tailwind.config.js', 'postcss.config.js', 'polyfill-fix.ts'],
      rules: { 'no-restricted-syntax': 'off' },
    },
  ],
};
