/**
 * Cores de marca (whitelabel) por empresa. A empresa escolhe UMA cor primária; daqui saem
 * o texto legível sobre ela, o hover e a versão da cor própria para usar como texto em
 * cada tema, sempre com contraste mínimo, para qualquer cor de marca (não só o âmbar).
 */
export const DEFAULT_PRIMARY = '#f59e0b';
export const LIGHT_SURFACE = '#ffffff';
export const DARK_SURFACE = '#18181b';

const HEX = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** Aceita #RGB, #RRGGBB e #RRGGBBAA e devolve sempre #rrggbb minúsculo (descarta alfa); inválido vira undefined. */
export function normalizeHex(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = HEX.exec(value.trim());
  if (!match) return undefined;
  let hex = match[1].toLowerCase();
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  return `#${hex.slice(0, 6)}`;
}

type Rgb = [number, number, number];
const toRgb = (hex: string): Rgb => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = ([r, g, b]: Rgb): string => `#${[r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Mistura `a` com `b` (t = 0 → a, t = 1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const [ra, rb] = [toRgb(a), toRgb(b)];
  return toHex(ra.map((v, i) => v + (rb[i] - v) * t) as Rgb);
}

/** Texto sobre a cor de marca: respeita a escolha da empresa se tiver contraste AA, senão preto ou branco. */
export function readableOn(background: string, preferred?: string): string {
  const pick = normalizeHex(preferred);
  if (pick && contrastRatio(pick, background) >= 4.5) return pick;
  return contrastRatio('#000000', background) >= contrastRatio('#ffffff', background) ? '#000000' : '#ffffff';
}

/** Cor de marca usada como TEXTO ou ícone sobre uma superfície: escurece/clareia até o contraste mínimo. */
export function accentTextOn(accent: string, surface: string, minimum = 4.5): string {
  if (contrastRatio(accent, surface) >= minimum) return accent;
  const target = luminance(surface) > 0.5 ? '#000000' : '#ffffff';
  for (let step = 1; step <= 20; step += 1) {
    const candidate = mixHex(accent, target, step * 0.05);
    if (contrastRatio(candidate, surface) >= minimum) return candidate;
  }
  return target;
}

/** Hover do botão: escurece cores claras/médias e clareia cores muito escuras (senão não haveria diferença visível). */
export function hoverOf(accent: string): string {
  return luminance(accent) < 0.05 ? mixHex(accent, '#ffffff', 0.18) : mixHex(accent, '#000000', 0.1);
}

export interface BrandTokens {
  primary: string;
  hover: string;
  onAccent: string;
  textLight: string;
  textDark: string;
}

export function brandTokens(input: { primary?: unknown; buttonText?: unknown; cardLight?: unknown; cardDark?: unknown }): BrandTokens {
  const primary = normalizeHex(input.primary) ?? DEFAULT_PRIMARY;
  return {
    primary,
    hover: hoverOf(primary),
    onAccent: readableOn(primary, input.buttonText as string | undefined),
    textLight: accentTextOn(primary, normalizeHex(input.cardLight) ?? LIGHT_SURFACE),
    textDark: accentTextOn(primary, normalizeHex(input.cardDark) ?? DARK_SURFACE),
  };
}
