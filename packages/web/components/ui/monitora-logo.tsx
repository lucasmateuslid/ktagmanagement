import * as React from 'react';
import { cn } from '../../lib/utils';

/**
 * Logo oficial do Monitora 360 (kit "Dupla", docs/brand/GUIA-DA-MARCA.md).
 *
 * Use este componente em vez de digitar "monitora 360" ou de apontar para um
 * SVG na mão: ele escolhe o arquivo pela variante e pelo fundo, e respeita os
 * tamanhos mínimos do guia. Marca de empresa (whitelabel) não passa por aqui:
 * quando o tenant tem logo própria, ela vence e o Monitora 360 fica de reserva.
 */

export type MonitoraLogoVariant = 'horizontal' | 'slogan' | 'vertical' | 'name' | 'symbol';

/**
 * Fundo onde a logo será colocada.
 * - `auto`: acompanha a classe `dark` do <html> (dois <img>, só um aparece).
 * - `on-light`: fundo claro (M em tinta, ponto #D97706).
 * - `on-dark`: fundo escuro (M em branco, ponto #F59E0B).
 */
export type MonitoraLogoTone = 'auto' | 'on-light' | 'on-dark';

const FILE_BASE: Record<MonitoraLogoVariant, string> = {
  horizontal: 'logo-horizontal',
  slogan: 'logo-com-slogan',
  vertical: 'logo-vertical',
  name: 'nome',
  symbol: 'simbolo',
};

/** viewBox de cada arquivo do kit: largura / altura. */
const ASPECT: Record<MonitoraLogoVariant, number> = {
  horizontal: 785.14 / 112,
  slogan: 785.14 / 142.2,
  vertical: 646.9 / 269.44,
  name: 646.9 / 86.64,
  symbol: 1,
};

/**
 * Largura mínima em px. horizontal 120, slogan 180 e símbolo 24 vêm do guia;
 * `name` e `vertical` não têm mínimo definido lá, então adotamos 100 e 96.
 */
export const MIN_LOGO_WIDTH: Record<MonitoraLogoVariant, number> = {
  horizontal: 120,
  slogan: 180,
  vertical: 96,
  name: 100,
  symbol: 24,
};

const DEFAULT_WIDTH: Record<MonitoraLogoVariant, number> = {
  horizontal: 160,
  slogan: 220,
  vertical: 140,
  name: 140,
  symbol: 32,
};

/** Diâmetro do ponto laranja ÷ altura da logo horizontal: é a área de proteção do guia. */
const CLEAR_SPACE_RATIO = 20.52 / 112;

export type MonitoraLogoMono = 'preto' | 'branco';

/** Caminho do arquivo do kit para a variante, o fundo e (opcional) a versão de uma cor só. */
export function monitoraLogoSrc(
  variant: MonitoraLogoVariant,
  tone: Exclude<MonitoraLogoTone, 'auto'>,
  mono?: MonitoraLogoMono,
): string {
  const base = FILE_BASE[variant];
  if (mono) return `/brand/${base}-mono-${mono}.svg`;
  return `/brand/${base}${tone === 'on-dark' ? '-escuro' : ''}.svg`;
}

/** Aplica o tamanho mínimo do guia. */
export function clampLogoWidth(variant: MonitoraLogoVariant, width: number): number {
  return Math.max(MIN_LOGO_WIDTH[variant], Math.round(width));
}

export interface MonitoraLogoProps {
  variant?: MonitoraLogoVariant;
  tone?: MonitoraLogoTone;
  /** Versão de uma cor só (carimbo, gravação, fundo laranja). Ignora `tone`. */
  mono?: MonitoraLogoMono;
  /** Largura em px; abaixo do mínimo do guia ela sobe para o mínimo. */
  width?: number;
  /** Reserva em volta o espaço livre exigido pelo guia (diâmetro do ponto laranja). */
  protect?: boolean;
  /** Use quando o nome já aparece ao lado, para o leitor de tela não repetir. */
  decorative?: boolean;
  className?: string;
}

export function MonitoraLogo({
  variant = 'horizontal',
  tone = 'auto',
  mono,
  width,
  protect = false,
  decorative = false,
  className,
}: MonitoraLogoProps) {
  const w = clampLogoWidth(variant, width ?? DEFAULT_WIDTH[variant]);
  const h = Math.round(w / ASPECT[variant]);
  const alt = decorative ? '' : 'Monitora 360';
  const pad = protect ? Math.round(h * CLEAR_SPACE_RATIO) : undefined;
  const common = {
    width: w,
    height: h,
    decoding: 'async' as const,
    draggable: false,
    style: pad ? { padding: pad } : undefined,
  };

  if (mono || tone !== 'auto') {
    return (
      <img
        src={monitoraLogoSrc(variant, tone === 'on-dark' ? 'on-dark' : 'on-light', mono)}
        className={cn('shrink-0 select-none object-contain', className)}
        alt={alt}
        {...common}
      />
    );
  }

  return (
    <>
      <img
        src={monitoraLogoSrc(variant, 'on-light')}
        className={cn('shrink-0 select-none object-contain dark:hidden', className)}
        alt={alt}
        {...common}
      />
      <img
        src={monitoraLogoSrc(variant, 'on-dark')}
        className={cn('hidden shrink-0 select-none object-contain dark:block', className)}
        alt={alt}
        {...common}
      />
    </>
  );
}
