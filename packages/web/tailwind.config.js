
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./pages/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./contexts/**/*.{js,ts,jsx,tsx}",
    "./services/**/*.{js,ts,jsx,tsx}",
    "./App.tsx",
    "./index.tsx"
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // "Carbon" Palette based on Zinc/Neutral.
        // zinc-800/900/950 do Tailwind já são #27272a/#18181b/#09090b — não precisam de override.
        // zinc-750 era duplicata exata de 800 (removido). Mantemos só o 850 customizado.
        zinc: {
          850: '#1f1f22', // Deep Card (entre o 800 e o 900 padrão)
        },
        // Accent Color: C6 Yellow Style
        primary: {
          50: '#fffbeb',
          100: '#fef3c7',
          200: '#fde68a',
          300: '#fcd34d', 
          400: '#fbbf24',
          500: '#f59e0b', // Standard C6 Yellow/Orange
          600: '#d97706',
          700: '#b45309',
          800: '#92400e',
          900: '#78350f',
          950: '#451a03',
          // Bright Yellow for Dark Mode highlights
          yellow: '#FFC800' 
        },
        // Tokens semânticos Monitora 360 (preenchimentos sólidos).
        // Respeitam o whitelabel: --accent herda --theme-primary quando o tenant define.
        // Obs.: modificadores de opacidade (bg-accent/10) NÃO funcionam com var() —
        // para tints sutis continue usando primary-*/amber-* (interceptados pelo whitelabel).
        accent: 'var(--accent)',
        'accent-hover': 'var(--accent-hover)',
        'accent-soft': 'var(--accent-soft)',
        'accent-ring': 'var(--accent-ring)',
        success: 'var(--success)',
        danger: 'var(--danger)',
        info: 'var(--info)',
        warning: 'var(--warning)',
        // Tints de estado prontos (sem depender de modificador de opacidade).
        'success-soft': 'var(--success-soft)',
        'danger-soft': 'var(--danger-soft)',
        'info-soft': 'var(--info-soft)',
        'warning-soft': 'var(--warning-soft)',
        'fg-1': 'var(--fg-1)',
        'fg-2': 'var(--fg-2)',
        'fg-3': 'var(--fg-3)',
        'surface': 'var(--bg-surface)',
        'surface-2': 'var(--bg-surface-2)',
        'app': 'var(--bg-app)',
        'elevated': 'var(--bg-elevated)',
        'scrim': 'var(--scrim)',
        'fg-on-accent': 'var(--fg-on-accent)',
        'fg-inverse': 'var(--fg-inverse)',
        // Bordas semânticas (--border-1 / --border-2).
        'line': 'var(--border-1)',
        'line-2': 'var(--border-2)',
        'line-strong': 'var(--border-strong)',
      },
      borderRadius: {
        // Escala estilo Apple: md 8 (botões/inputs) · xl 12 (nav, tile, toast) · 2xl 16 (cards, seções, modais)
        // · card 20 (quick cards) · card-lg 24 (KPI) · pill. (lg 8/sm 4 = padrão do Tailwind.)
        md: '8px',
        xl: '12px',
        '2xl': '16px',
        card: '20px',
        'card-lg': '24px',
        pill: '9999px',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Manrope', 'Inter', 'ui-sans-serif', 'sans-serif'],
        // Placas, IDs e horários.
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      fontSize: {
        // Estilo Lock (decisão 2026-11-24): micro-labels densos em caixa-alta (uppercase vem de quem usa).
        '2xs': ['10px', { lineHeight: '1' }],
        'label-xs': ['10px', { lineHeight: '1', letterSpacing: '0.3em', fontWeight: '900' }],
        'label-sm': ['11px', { lineHeight: '1', letterSpacing: '0.16em', fontWeight: '800' }],
        'label': ['12px', { lineHeight: '1', letterSpacing: '0.12em', fontWeight: '700' }],
        'caption': ['12px', { lineHeight: '1.4' }],
      },
      boxShadow: {
        // Sombras nomeadas e sutis; nenhuma colorida. sm = repouso; md/lg = elevação; float = flutuantes (modal, menu, toast).
        sm: 'var(--shadow-sm)',
        DEFAULT: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        xl: 'var(--shadow-lg)',
        '2xl': 'var(--shadow-float)',
        float: 'var(--shadow-float)',
      },
      transitionDuration: {
        quick: 'var(--duration-quick)',
        fast: 'var(--duration-fast)',
      },
      transitionTimingFunction: {
        'smooth-out': 'var(--ease-smooth-out)',
      },
      keyframes: {
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        // Entradas de feedback (tooltip, toast): só em resposta a uma ação; reduced-motion zera via CSS global.
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        // Ícone da aba que acaba de ficar ativa: sobe, passa um pouco do ponto e assenta.
        'nav-pop': {
          '0%': { transform: 'translateY(2px) scale(0.85)' },
          '55%': { transform: 'translateY(-4px) scale(1.18)' },
          '100%': { transform: 'translateY(-2px) scale(1.08)' },
        },
        'toast-in': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.6s infinite',
        'fade-in': 'fade-in var(--duration-quick) var(--ease-smooth-out) both',
        'toast-in': 'toast-in var(--duration-fast) var(--ease-smooth-out) both',
        'nav-pop': 'nav-pop 420ms var(--ease-smooth-out) both',
      },
      // Escala de z-index semântica (UI-005). Substitui os ~30 valores arbitrários.
      // Regra: overlays/modais ficam ACIMA do chrome (header/drawer); toasts globais no topo.
      zIndex: {
        dropdown: '1000',
        sticky: '1100',
        header: '2000',
        drawer: '3000',   // sidebar
        overlay: '4000',  // backdrop de modal
        modal: '4100',
        popover: '4300',  // selects/menus precisam vencer o modal em que estão
        confirm: '4500',  // diálogos de confirmação abrem POR CIMA de modais
        toast: '9000',
        critical: '9900', // banners críticos / anúncios globais
      },
    },
  },
  plugins: [],
};
