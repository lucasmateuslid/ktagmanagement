import { describe, expect, it } from 'vitest';
import { DEFAULT_OPERATIONAL_CONFIG, DEFAULT_OPERATIONAL_WINDOWS, type OperationalConfig, type OperationalRegion } from '@ktag/shared';
import {
  isValidTimeZone, moveItem, newRegionId, newWindow, patchWindow, polygonIsDegenerate, sanitizeConfig,
  validateOperationalConfig, validateRegion, validateWindows,
} from './schedulingConfigForm';

const config = (patch: Partial<OperationalConfig> = {}): OperationalConfig => ({ ...DEFAULT_OPERATIONAL_CONFIG, ...patch });
const region = (patch: Partial<OperationalRegion> = {}): OperationalRegion => ({
  id: 'r1', name: 'Centro', priority: 1, enabled: true,
  polygon: [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 1, lng: 0 }], ...patch,
});

describe('configuração da agenda', () => {
  it('a configuração padrão é válida', () => expect(validateOperationalConfig(config())).toEqual({}));

  it('valida o fuso horário IANA', () => {
    expect(isValidTimeZone('America/Manaus')).toBe(true);
    expect(isValidTimeZone('Marte/Olimpo')).toBe(false);
    expect(validateOperationalConfig(config({ timezone: 'xx' })).timezone).toBeDefined();
  });

  it('tamanho da vaga: 15 a 240, múltiplo de 5', () => {
    expect(validateOperationalConfig(config({ slotMinutes: 14 })).slotMinutes).toBeDefined();
    expect(validateOperationalConfig(config({ slotMinutes: 250 })).slotMinutes).toBeDefined();
    expect(validateOperationalConfig(config({ slotMinutes: 62 })).slotMinutes).toBeDefined();
    expect(validateOperationalConfig(config({ slotMinutes: 45 })).slotMinutes).toBeUndefined();
  });

  it('prazos de 1 a 10080 minutos e expediente coerente', () => {
    const e = validateOperationalConfig(config({ claimDeadlineMinutes: 0, preReservationTtlMinutes: 10081, defaultWorkdayStart: '18:00', defaultWorkdayEnd: '08:00' }));
    expect(Object.keys(e).sort()).toEqual(['claimDeadlineMinutes', 'defaultWorkdayEnd', 'preReservationTtlMinutes']);
    expect(validateOperationalConfig(config({ confirmationDeadlineMinutes: 10080 })).confirmationDeadlineMinutes).toBeUndefined();
  });

  it('centro do mapa precisa de coordenadas válidas', () => {
    expect(validateOperationalConfig(config({ mapCenter: { lat: -5.8, lng: -35.2 } }))).toEqual({});
    expect(validateOperationalConfig(config({ mapCenter: { lat: 91, lng: -35.2 } }))['mapCenter.lat']).toBeDefined();
    expect(validateOperationalConfig(config({ mapCenter: { lat: 0, lng: 181 } }))['mapCenter.lng']).toBeDefined();
  });
});

describe('janelas de vagas', () => {
  const base = () => DEFAULT_OPERATIONAL_WINDOWS.map(window => ({ ...window }));

  it('o padrão é válido (intervalos podem tocar as janelas)', () => expect(validateWindows(base())).toEqual({}));

  it('exige código único, nome e fim depois do início', () => {
    const windows = base();
    windows[1] = { ...windows[1], code: 'M1' };
    windows[2] = { ...windows[2], name: ' ', endTime: '10:00' };
    const e = validateWindows(windows);
    expect(e['windows.1.code']).toMatch(/repetido/);
    expect(e['windows.2.name']).toBeDefined();
    expect(e['windows.2.endTime']).toBeDefined();
  });

  it('bloqueia sobreposição entre janelas que aceitam agendamento', () => {
    const windows = base();
    windows[1] = { ...windows[1], startTime: '08:30', endTime: '09:30' };
    expect(validateWindows(windows)['windows.1.startTime']).toMatch(/Sobrepõe/);
  });

  it('janela desativada ou intervalo pode sobrepor', () => {
    const windows = base();
    windows[1] = { ...windows[1], startTime: '08:30', endTime: '09:30', enabled: false };
    expect(validateWindows(windows)['windows.1.startTime']).toBeUndefined();
  });

  it('exige ao menos uma janela ativa que aceite agendamentos', () => {
    expect(validateWindows(base().map(window => ({ ...window, enabled: false }))).windows).toBeDefined();
    expect(validateWindows([]).windows).toBeDefined();
  });

  it('intervalo não aceita agendamento e a duração acompanha os horários', () => {
    const [first] = base();
    const asBreak = patchWindow(first, { isBreak: true });
    expect(asBreak).toMatchObject({ acceptsAppointments: false, period: 'INTERVAL' });
    expect(patchWindow(first, { endTime: '09:30' }).durationMinutes).toBe(90);
    expect(validateWindows([{ ...first, isBreak: true }])['windows.0.acceptsAppointments']).toBeDefined();
  });

  it('nova janela entra depois da última com código livre', () => {
    const windows = base();
    const next = newWindow(windows, 60);
    expect(next.startTime).toBe('20:40');
    expect(windows.some(window => window.code === next.code)).toBe(false);
    expect(next.period).toBe('NIGHT');
    expect(validateWindows([...windows, next])).toEqual({});
  });

  it('reordena sem mutar e ignora limites', () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    const original = [1, 2];
    moveItem(original, 0, 1);
    expect(original).toEqual([1, 2]);
  });

  it('sanitize apara códigos e recalcula a duração', () => {
    const cleaned = sanitizeConfig(config({ windows: [{ ...DEFAULT_OPERATIONAL_WINDOWS[0], code: ' M1 ', endTime: '09:30', durationMinutes: 1 }] }));
    expect(cleaned.windows[0]).toMatchObject({ code: 'M1', durationMinutes: 90 });
  });
});

describe('regiões', () => {
  it('aceita região completa', () => expect(validateRegion(region(), [])).toEqual({}));

  it('nome obrigatório e único', () => {
    expect(validateRegion(region({ name: ' ' }), []).name).toBeDefined();
    expect(validateRegion(region({ id: 'r2' }), [region()]).name).toMatch(/Já existe/);
  });

  it('polígono: mínimo de 3 vértices e coordenadas válidas', () => {
    expect(validateRegion(region({ polygon: [{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }] }), []).polygon).toMatch(/3 vértices/);
    expect(validateRegion(region({ polygon: [{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, { lat: 95, lng: 0 }] }), []).polygon).toMatch(/inválida/);
    expect(validateRegion(region({ polygon: [] }), []).polygon).toBeDefined();
  });

  it('região de queda não precisa de polígono, mas só pode haver uma', () => {
    expect(validateRegion(region({ fallback: true, polygon: [] }), [])).toEqual({});
    expect(validateRegion(region({ id: 'r2', name: 'Outras', fallback: true, polygon: [] }), [region({ fallback: true })]).fallback).toBeDefined();
  });

  it('cor e prioridade', () => {
    expect(validateRegion(region({ color: 'azul' }), []).color).toBeDefined();
    expect(validateRegion(region({ priority: 1.5 }), []).priority).toBeDefined();
  });

  it('gera ids sem colisão e sem acento', () => {
    expect(newRegionId('Zona Sul', [])).toBe('zona-sul');
    expect(newRegionId('Zona Sul', ['zona-sul'])).toBe('zona-sul-2');
    expect(newRegionId('Região Ímpar!', [])).toBe('regiao-impar');
  });

  it('detecta polígono degenerado', () => {
    expect(polygonIsDegenerate([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, { lat: 2, lng: 2 }])).toBe(true);
    expect(polygonIsDegenerate(region().polygon!)).toBe(false);
  });
});
