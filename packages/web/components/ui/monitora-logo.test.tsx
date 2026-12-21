import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MonitoraLogo, MIN_LOGO_WIDTH, clampLogoWidth, monitoraLogoSrc } from './monitora-logo';

const publicDir = resolve(__dirname, '../../public');
const variants = ['horizontal', 'slogan', 'vertical', 'name', 'symbol'] as const;

describe('MonitoraLogo', () => {
  it('escolhe o arquivo do kit pela variante e pelo fundo', () => {
    expect(monitoraLogoSrc('horizontal', 'on-light')).toBe('/brand/logo-horizontal.svg');
    expect(monitoraLogoSrc('horizontal', 'on-dark')).toBe('/brand/logo-horizontal-escuro.svg');
    expect(monitoraLogoSrc('slogan', 'on-light')).toBe('/brand/logo-com-slogan.svg');
    expect(monitoraLogoSrc('symbol', 'on-dark')).toBe('/brand/simbolo-escuro.svg');
    expect(monitoraLogoSrc('name', 'on-light', 'branco')).toBe('/brand/nome-mono-branco.svg');
  });

  it('todos os arquivos que o componente pode pedir existem em public/brand', () => {
    for (const variant of variants) {
      for (const tone of ['on-light', 'on-dark'] as const) {
        expect(existsSync(resolve(publicDir, `.${monitoraLogoSrc(variant, tone)}`)), monitoraLogoSrc(variant, tone)).toBe(true);
      }
      for (const mono of ['preto', 'branco'] as const) {
        expect(existsSync(resolve(publicDir, `.${monitoraLogoSrc(variant, 'on-light', mono)}`))).toBe(true);
      }
    }
  });

  it('respeita os tamanhos mínimos do guia', () => {
    expect(MIN_LOGO_WIDTH.horizontal).toBe(120);
    expect(MIN_LOGO_WIDTH.slogan).toBe(180);
    expect(MIN_LOGO_WIDTH.symbol).toBe(24);
    expect(clampLogoWidth('horizontal', 80)).toBe(120);
    expect(clampLogoWidth('symbol', 16)).toBe(24);
    expect(clampLogoWidth('slogan', 300)).toBe(300);
  });

  it('no modo automático renderiza as duas versões, cada uma visível em um tema', () => {
    const html = renderToStaticMarkup(<MonitoraLogo variant="horizontal" />);
    expect(html).toContain('/brand/logo-horizontal.svg');
    expect(html).toContain('/brand/logo-horizontal-escuro.svg');
    expect(html).toContain('dark:hidden');
    expect(html).toContain('dark:block');
    expect(html).toContain('alt="Monitora 360"');
  });

  it('com fundo fixo renderiza uma imagem só e permite marcar como decorativa', () => {
    const html = renderToStaticMarkup(<MonitoraLogo variant="symbol" tone="on-dark" decorative width={10} />);
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html).toContain('/brand/simbolo-escuro.svg');
    expect(html).toContain('alt=""');
    expect(html).toContain('width="24"');
  });
});

describe('arquivos do guia de marca no site', () => {
  it('index.html e o manifesto apontam para arquivos que existem', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    const manifest = JSON.parse(readFileSync(resolve(publicDir, 'site.webmanifest'), 'utf8')) as { icons: Array<{ src: string }> };
    const refs = [
      ...[...html.matchAll(/(?:href|content)="(\/[^"#?]+\.(?:svg|png|ico|webmanifest))(?:\?[^"#]*)?"/g)].map(m => m[1]),
      ...manifest.icons.map(i => i.src),
    ];
    expect(refs.length).toBeGreaterThanOrEqual(6);
    for (const ref of refs) expect(existsSync(resolve(publicDir, `.${ref}`)), ref).toBe(true);
  });
});
