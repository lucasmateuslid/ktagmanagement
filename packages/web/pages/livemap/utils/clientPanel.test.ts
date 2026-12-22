import { describe, expect, it } from 'vitest';
import type { LocationHistory } from '../../../types';
import { buildPanelSlots, buildPanelTiles, contactLinks, extrasFromLocation, normalizeSiteUrl, streetViewUrl, telemetryFromTraccar } from './clientPanel';

const loc = (extra: Partial<LocationHistory> = {}) => ({ id: 'l', tagId: 't', lat: -5.8, lon: -35.2, conf: 1, status: 1, timestamp: 1, isodatetime: '', ...extra }) as LocationHistory;

describe('painel da ficha', () => {
  it('sem nenhum dado, nenhum quadro (não desenha espaço vazio)', () => {
    expect(buildPanelTiles(loc())).toEqual([]);
    expect(buildPanelTiles(undefined)).toEqual([]);
  });
  it('mostra só o que existe', () => {
    const tiles = buildPanelTiles(loc({ provider: 'traccar', speed: 10, battery: { level: 80, label: 'Boa', color: '#0f0' } as any }), { ignition: false, voltageV: 13.6 });
    expect(tiles.map(t => [t.id, t.value])).toEqual([['speed', '19 km/h'], ['ignition', 'Desligada'], ['voltage', '13,6 V'], ['battery', '80%']]);
  });
  it('quando o backend passar odômetro e máxima, os quadros aparecem', () => {
    const tiles = buildPanelTiles(loc(), { odometerKm: 12345, maxSpeedTodayKph: 87 });
    expect(tiles.map(t => t.id)).toEqual(['maxSpeed', 'odometer']);
    expect(tiles[1].value).toBe('12.345 km');
  });
  it('ignição ligada e velocidade zero continuam aparecendo', () => {
    expect(buildPanelTiles(loc({ provider: 'traccar', speed: 0 }), { ignition: true }).map(t => t.value)).toEqual(['0 km/h', 'Ligada']);
  });
});

describe('painel completo', () => {
  it('sem dado nenhum, os cinco quadros continuam e cada um diz o motivo', () => {
    const slots = buildPanelSlots(undefined, {}, 'tag');
    expect(slots.map(slot => slot.id)).toEqual(['speed', 'ignition', 'maxSpeed', 'odometer', 'voltage']);
    expect(slots.every(slot => slot.value === null && slot.missing.length > 0)).toBe(true);
    expect(slots.find(slot => slot.id === 'ignition')?.missing).toMatch(/K-TAG/);
    expect(buildPanelSlots(undefined, {}, 'tracker').find(slot => slot.id === 'ignition')?.missing).toMatch(/rastreador/);
  });
  it('preenche o que veio e mantém o resto vazio', () => {
    const slots = buildPanelSlots(loc({ speed: 20.5, provider: 'traccar' }), { ignition: true, odometerKm: 58210, voltageV: 13.9 }, 'tracker');
    const byId = Object.fromEntries(slots.map(slot => [slot.id, slot.value]));
    expect(byId).toMatchObject({ speed: '38 km/h', ignition: 'Ligada', odometer: '58.210 km', voltage: '13,9 V', maxSpeed: null });
  });
  it('na K-TAG, a bateria do aparelho ocupa o lugar da voltagem', () => {
    const slots = buildPanelSlots(loc({ battery: { level: 80, label: '80%', color: '#0f0' } }), {}, 'tag');
    expect(slots[slots.length - 1]).toMatchObject({ id: 'battery', value: '80%' });
  });
});

describe('telemetria do Traccar', () => {
  it('lê comunicação, ignição, hodômetro (m→km) e tensão; ignora o inválido', () => {
    expect(telemetryFromTraccar('2026-12-22T15:00:00.000Z', { ignition: true, totalDistance: 40581234, power: 13.64 }))
      .toEqual({ communicatedAt: Date.parse('2026-12-22T15:00:00.000Z'), ignition: true, odometerKm: 40581.2, voltageV: 13.6 });
    expect(telemetryFromTraccar(undefined, { ignition: 'on', totalDistance: -1, power: 0 })).toEqual({});
  });
  it('extrasFromLocation só repassa o que existe', () => {
    expect(extrasFromLocation(loc({ ignition: false, voltageV: 12.7 }))).toEqual({ ignition: false, voltageV: 12.7 });
    expect(extrasFromLocation(undefined)).toEqual({});
  });
});

describe('contato da empresa', () => {
  it('monta telefone, WhatsApp, e-mail e site', () => {
    const links = contactLinks({ phone: '(84) 3000-1234', whatsapp: '84 99999-0000', email: 'suporte@empresa.com.br', site: 'empresa.com.br' });
    expect(links.map(l => [l.kind, l.href])).toEqual([
      ['phone', 'tel:+558430001234'],
      ['whatsapp', 'https://wa.me/5584999990000'],
      ['email', 'mailto:suporte@empresa.com.br'],
      ['site', 'https://empresa.com.br/'],
    ]);
    expect(links[0].value).toBe('(84) 3000-1234');
    expect(links[1].value).toBe('(84) 99999-0000');
  });
  it('comercial e emergência são dois telefones separados', () => {
    const links = contactLinks({ phone: '(84) 3000-1234', emergencyPhone: '84 99888-7766' });
    expect(links.map(l => [l.kind, l.label, l.href])).toEqual([
      ['phone', 'Ligar comercial', 'tel:+558430001234'],
      ['emergency', 'Ligar emergência', 'tel:+5584998887766'],
    ]);
  });
  it('não duplica o 55 e ignora o que é inválido', () => {
    expect(contactLinks({ whatsapp: '+55 (84) 99999-0000' })[0].href).toBe('https://wa.me/5584999990000');
    expect(contactLinks({ phone: '123', email: 'sem-arroba', site: 'javascript:alert(1)' })).toEqual([]);
    expect(contactLinks(undefined)).toEqual([]);
  });
  it('site só aceita http e https', () => {
    expect(normalizeSiteUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeSiteUrl('ftp://x.com')).toBeNull();
    expect(normalizeSiteUrl('http://x.com')).toBe('http://x.com/');
    expect(normalizeSiteUrl('')).toBeNull();
  });
});

describe('Street View', () => {
  it('abre no ponto sem precisar de chave', () => {
    expect(streetViewUrl(-5.8, -35.2)).toBe('https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=-5.8,-35.2');
  });
});
