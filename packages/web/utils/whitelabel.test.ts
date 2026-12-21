import { describe, expect, it } from 'vitest';
import { accentTextOn, brandTokens, contrastRatio, hoverOf, luminance, mixHex, normalizeHex, readableOn } from './whitelabel';

describe('whitelabel', () => {
  it('normaliza cores e rejeita valores perigosos', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('2563EB')).toBe('#2563eb');
    expect(normalizeHex('#2563ebcc')).toBe('#2563eb');
    for (const bad of ['red; } body { display:none } /*', 'rgb(1,2,3)', '', 12, null, '#12']) expect(normalizeHex(bad)).toBeUndefined();
  });

  it('calcula contraste WCAG', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#f59e0b', '#ffffff')).toBeLessThan(3);
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
  });

  it('escolhe texto legível sobre a cor de marca', () => {
    expect(readableOn('#f59e0b')).toBe('#000000');        // âmbar: preto
    expect(readableOn('#2563eb')).toBe('#ffffff');        // azul: branco
    expect(readableOn('#facc15', '#ffffff')).toBe('#000000'); // escolha da empresa sem contraste é corrigida
    expect(readableOn('#2563eb', '#ffffff')).toBe('#ffffff'); // escolha boa é respeitada
    expect(readableOn('#facc15', '#111111')).toBe('#111111');
  });

  it('garante contraste mínimo da cor de marca usada como texto em cada tema', () => {
    for (const brand of ['#f59e0b', '#facc15', '#2563eb', '#0b1d51', '#16a34a', '#e11d48']) {
      expect(contrastRatio(accentTextOn(brand, '#ffffff'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accentTextOn(brand, '#18181b'), '#18181b')).toBeGreaterThanOrEqual(4.5);
    }
    expect(accentTextOn('#2563eb', '#ffffff')).toBe('#2563eb'); // já passa: mantém a cor
  });

  it('o hover é visivelmente diferente, inclusive para cores muito escuras', () => {
    expect(hoverOf('#f59e0b')).not.toBe('#f59e0b');
    expect(luminance(hoverOf('#0b1d51'))).toBeGreaterThan(luminance('#0b1d51'));
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  });

  it('monta os tokens com padrão âmbar e usa a superfície escolhida pela empresa', () => {
    expect(brandTokens({})).toMatchObject({ primary: '#f59e0b', onAccent: '#000000' });
    const blue = brandTokens({ primary: '#2563eb', buttonText: 'inválido' });
    expect(blue.onAccent).toBe('#ffffff');
    const onYellowCard = brandTokens({ primary: '#2563eb', cardLight: '#facc15' });
    expect(contrastRatio(onYellowCard.textLight, '#facc15')).toBeGreaterThanOrEqual(4.5);
  });
});
