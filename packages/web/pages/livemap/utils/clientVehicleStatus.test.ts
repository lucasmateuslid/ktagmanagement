import { describe, expect, it } from 'vitest';
import type { LocationHistory } from '../../../types';
import {
  ageInMinutes, describeClientStatus, formatAge, locationSpeedKph, mapsDirectionsUrl, normalizeSearchText, searchClientVehicles, showClientSearch,
} from './clientVehicleStatus';

const NOW = Date.UTC(2026, 11, 22, 14, 0, 0);
const minutesAgo = (minutes: number) => NOW - minutes * 60_000;
const loc = (minutes: number, extra: Partial<LocationHistory> = {}) => ({ id: 'l', tagId: 't', lat: -5.8, lon: -35.2, conf: 100, status: 1, timestamp: minutesAgo(minutes), isodatetime: '', ...extra }) as LocationHistory;

describe('idade', () => {
  it('formata em palavras', () => {
    expect(formatAge(0)).toBe('agora');
    expect(formatAge(7)).toBe('há 7 min');
    expect(formatAge(125)).toBe('há 2 h');
    expect(formatAge(1440)).toBe('há 1 dia');
    expect(formatAge(3 * 1440 + 10)).toBe('há 3 dias');
  });
  it('relógio adiantado não vira idade negativa e timestamp inválido vira nulo', () => {
    expect(ageInMinutes(NOW + 60_000, NOW)).toBe(0);
    expect(ageInMinutes(0, NOW)).toBeNull();
    expect(ageInMinutes(undefined, NOW)).toBeNull();
  });
});

describe('velocidade', () => {
  it('converte nós do Traccar e ignora fonte sem velocidade confiável', () => {
    expect(locationSpeedKph({ speed: 10, provider: 'traccar' })).toBe(19);
    expect(locationSpeedKph({ speed: 10, provider: 'ktag' })).toBeNull();
    expect(locationSpeedKph({ speed: -1, provider: 'traccar' })).toBeNull();
    expect(locationSpeedKph(undefined)).toBeNull();
  });
});

describe('status em palavras', () => {
  it('sem posição', () => {
    expect(describeClientStatus(undefined, NOW)).toMatchObject({ label: 'Sem posição', tone: 'idle' });
  });
  it('online parado e em movimento (acima de 3 km/h)', () => {
    expect(describeClientStatus(loc(1, { provider: 'traccar', speed: 0 }), NOW)).toMatchObject({ label: 'Parado', tone: 'ok', moving: false });
    expect(describeClientStatus(loc(1, { provider: 'traccar', speed: 1 }), NOW)).toMatchObject({ label: 'Parado' });
    expect(describeClientStatus(loc(1, { provider: 'traccar', speed: 20 }), NOW)).toMatchObject({ label: 'Em movimento · 37 km/h', moving: true });
  });
  it('atrasado e sem sinal trazem orientação', () => {
    const delayed = describeClientStatus(loc(120), NOW);
    expect(delayed).toMatchObject({ label: 'Sem atualização há 2 h', tone: 'warn' });
    expect(delayed.help).toBeTruthy();
    const offline = describeClientStatus(loc(3 * 1440), NOW);
    expect(offline).toMatchObject({ label: 'Sem sinal há 3 dias', tone: 'bad' });
    expect(offline.help).toBeTruthy();
  });
  it('limites: 5 min é online, 6 min já é atraso; 12 h ainda é atraso', () => {
    expect(describeClientStatus(loc(5), NOW).tone).toBe('ok');
    expect(describeClientStatus(loc(6), NOW).tone).toBe('warn');
    expect(describeClientStatus(loc(720), NOW).tone).toBe('warn');
    expect(describeClientStatus(loc(721), NOW).tone).toBe('bad');
  });
});

describe('busca única do cliente', () => {
  const vehicles = [
    { plate: 'RQF6A40', model: 'HAOJUE DR160', color: 'Preta', year: '2024' },
    { plate: 'ABC-1234', model: 'Fiat Strada', color: 'Branca', year: '2020' },
    { plate: 'XYZ9K88', model: 'Honda CG 160', color: 'Vermelha', year: '2022' },
  ];
  it('ignora hífen, espaço, caixa e acento', () => {
    expect(normalizeSearchText('abc 12-34')).toBe('ABC1234');
    expect(searchClientVehicles(vehicles, 'abc1234')).toHaveLength(1);
    expect(searchClientVehicles(vehicles, 'ABC 1234')).toHaveLength(1);
    expect(searchClientVehicles(vehicles, 'rqf6a')[0].plate).toBe('RQF6A40');
  });
  it('acha por modelo e por cor; vazio devolve tudo', () => {
    expect(searchClientVehicles(vehicles, 'honda')[0].plate).toBe('XYZ9K88');
    expect(searchClientVehicles(vehicles, 'vermelha')).toHaveLength(1);
    expect(searchClientVehicles(vehicles, '  ')).toHaveLength(3);
    expect(searchClientVehicles(vehicles, 'zzzz')).toHaveLength(0);
  });
  it('a busca só aparece com 4 veículos ou mais', () => {
    expect(showClientSearch(1)).toBe(false);
    expect(showClientSearch(3)).toBe(false);
    expect(showClientSearch(4)).toBe(true);
  });
});

describe('links de mapa', () => {
  it('monta o destino com latitude e longitude', () => {
    expect(mapsDirectionsUrl(-5.8, -35.2)).toBe('https://www.google.com/maps/dir/?api=1&destination=-5.8,-35.2');
  });
});
