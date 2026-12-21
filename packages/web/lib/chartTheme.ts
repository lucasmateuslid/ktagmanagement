/**
 * Tema único para Recharts/Leaflet/SVG embeds.
 *
 * Lê os tokens semânticos (`--accent`, `--bg-elevated`, `--fg-*`, `--border-*`,
 * `--success|warning|danger|info`) em runtime — então respeita tema e whitelabel sem
 * precisar prop-drilling. Use em qualquer chart no lugar de hex hardcoded.
 *
 * Os fallbacks são para SSR / build time onde `document` não existe.
 */

const FALLBACK = {
  brand: '#f59e0b',
  brand400: '#fbbf24',
  surface: '#18181b',
  surfaceMuted: '#27272a',
  border: '#3f3f46',
  content: '#fafafa',
  contentMuted: '#a1a1aa',
  success: '#10b981',
  warning: '#f59e0b',
  danger: '#ef4444',
  info: '#3b82f6',
};

/** Lê um token CSS (`--name`) já resolvido (hex/rgb) ou devolve o fallback. */
function readVar(name: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallback;
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return raw || fallback;
  } catch {
    return fallback;
  }
}

/** Snapshot do tema — chame em cada render que dependa de chart (troca de tema muda os valores). */
export function getChartTheme() {
  return {
    brand:        readVar('--accent', FALLBACK.brand),
    brand400:     readVar('--accent-hover', FALLBACK.brand400),
    surface:      readVar('--bg-elevated', FALLBACK.surface),
    surfaceMuted: readVar('--bg-surface-2', FALLBACK.surfaceMuted),
    border:       readVar('--border-strong', FALLBACK.border),
    content:      readVar('--fg-1', FALLBACK.content),
    contentMuted: readVar('--fg-2', FALLBACK.contentMuted),
    success:      readVar('--success', FALLBACK.success),
    warning:      readVar('--warning', FALLBACK.warning),
    danger:       readVar('--danger', FALLBACK.danger),
    info:         readVar('--info', FALLBACK.info),
  };
}

/**
 * Paleta categórica monocromática (brand + neutros), usada em pie/bar
 * com muitas séries onde cores semânticas não fazem sentido.
 */
export function getChartPalette(): string[] {
  const t = getChartTheme();
  return [
    t.brand,
    readVar('--m360-zinc-600', '#52525b'),
    readVar('--m360-zinc-500', '#71717a'),
    readVar('--m360-zinc-400', '#a1a1aa'),
    readVar('--m360-zinc-300', '#d4d4d8'),
    t.brand400,
  ];
}

/** Estilo padrão para `<Tooltip contentStyle={...}>` do Recharts. */
export function getTooltipStyle(): React.CSSProperties {
  const t = getChartTheme();
  return {
    backgroundColor: t.surface,
    border: `1px solid ${t.border}`,
    borderRadius: 12,
    fontSize: 12,
    color: t.content,
    padding: '8px 12px',
    boxShadow: 'var(--shadow-float)',
  };
}

export function getTooltipItemStyle(): React.CSSProperties {
  return { color: getChartTheme().contentMuted };
}
