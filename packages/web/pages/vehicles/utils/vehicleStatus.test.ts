import { describe, expect, it } from 'vitest';
import type { Schedule, Tag } from '../../../types';
import {
  batteryStatus, buildStripItems, communicationStatus, createdAtLabel, formatPositionTime, lastCommandStatus, nextService,
  parseBlockingResponse, plausibleTimestamp, positionLine,
} from './vehicleStatus';

// 2026-12-23 15:00 em Brasília (UTC-3).
const NOW = Date.UTC(2026, 11, 23, 18, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;

type S = Parameters<typeof nextService>[0][number];
const schedule = (patch: Partial<Schedule> & { id: string }): S => ({
  status: 'Confirmada', serviceType: 'Instalação', confirmedDate: '', confirmedTime: '', preferredDate: '', preferredTime: '', ...patch,
}) as S;

describe('plausibleTimestamp', () => {
  it('aceita milissegundos recentes', () => {
    expect(plausibleTimestamp(NOW - 5 * MIN, NOW)).toBe(NOW - 5 * MIN);
  });
  it('recusa segundos, zero, texto, objeto e data muito no futuro', () => {
    expect(plausibleTimestamp(1_766_000_000, NOW)).toBeNull();
    expect(plausibleTimestamp(0, NOW)).toBeNull();
    expect(plausibleTimestamp('1766000000000', NOW)).toBeNull();
    expect(plausibleTimestamp({ _seconds: 1_766_000_000 }, NOW)).toBeNull();
    expect(plausibleTimestamp(NaN, NOW)).toBeNull();
    expect(plausibleTimestamp(NOW + 24 * HOUR, NOW)).toBeNull();
  });
  it('tolera pequena diferença de relógio', () => {
    expect(plausibleTimestamp(NOW + 2 * MIN, NOW)).toBe(NOW + 2 * MIN);
  });
});

describe('communicationStatus', () => {
  it('prefere communicatedAt a timestamp', () => {
    const result = communicationStatus({ timestamp: NOW - 3 * HOUR, communicatedAt: NOW - 2 * MIN }, NOW);
    expect(result.value).toBe('Online há 2 min');
    expect(result.tone).toBe('success');
    expect(result.at).toBe(NOW - 2 * MIN);
  });
  it('usa timestamp quando não há communicatedAt', () => {
    const result = communicationStatus({ timestamp: NOW - 3 * HOUR }, NOW);
    expect(result.value).toBe('Offline há 3 h');
    expect(result.tone).toBe('warning');
  });
  it('mais de 36 h é perigo', () => {
    const result = communicationStatus({ timestamp: NOW - 40 * HOUR }, NOW);
    expect(result.value).toBe('Offline há 1 d');
    expect(result.tone).toBe('danger');
  });
  it('communicatedAt inválido cai para timestamp', () => {
    expect(communicationStatus({ timestamp: NOW - 30_000, communicatedAt: 12 }, NOW).value).toBe('Online agora');
  });
  it('sem posição, com segundos ou no futuro: Sem informação', () => {
    for (const position of [undefined, null, {}, { timestamp: 1_766_000_000 }, { timestamp: NOW + 5 * HOUR }]) {
      const result = communicationStatus(position as never, NOW);
      expect(result.value).toBe('Sem informação');
      expect(result.tone).toBe('neutral');
      expect(result.at).toBeNull();
    }
  });
});

describe('positionLine', () => {
  it('endereço e horário do dia; posição de hoje não é antiga', () => {
    const line = positionLine({ timestamp: NOW - 28 * MIN, address: 'Rua das Flores, 14' }, NOW);
    expect(line.address).toBe('Rua das Flores, 14');
    expect(line.timeLabel).toBe('14:32');
    expect(line.ageLabel).toBe('há 28 min');
    expect(line.old).toBe(false);
  });
  it('posição de dias atrás tem data e é marcada como antiga', () => {
    const line = positionLine({ timestamp: NOW - 3 * 24 * HOUR - HOUR }, NOW);
    expect(line.address).toBeNull();
    expect(line.timeLabel).toBe('20/12 14:00');
    expect(line.old).toBe(true);
  });
  it('sem horário plausível não afirma nada', () => {
    const line = positionLine({ timestamp: 1_766_000_000, address: 'Rua X' }, NOW);
    expect(line.at).toBeNull();
    expect(line.timeLabel).toBe('Sem informação');
    expect(line.ageLabel).toBeNull();
  });
});

describe('formatPositionTime', () => {
  it('usa o fuso de Brasília e inclui o ano quando é outro', () => {
    expect(formatPositionTime(Date.UTC(2026, 11, 23, 2, 30), NOW)).toBe('22/12 23:30');
    expect(formatPositionTime(Date.UTC(2025, 5, 1, 15, 0), NOW)).toBe('01/06/2025 12:00');
  });
});

describe('batteryStatus', () => {
  const tag = (patch: Partial<Tag>) => ({ type: 'K_TAG', ...patch }) as Tag;

  it('traccar: percentual real da posição', () => {
    const result = batteryStatus({ timestamp: NOW - 2 * MIN, provider: 'traccar', battery: { level: 87, label: '87%', color: '#fff' } }, null, NOW);
    expect(result.value).toBe('87%');
    expect(result.tone).toBe('success');
  });
  it('percentual baixo vira alerta', () => {
    expect(batteryStatus({ timestamp: NOW, provider: 'traccar', battery: { level: 12, label: '12%', color: '' } }, null, NOW).tone).toBe('danger');
    expect(batteryStatus({ timestamp: NOW, provider: 'traccar', battery: { level: 30, label: '30%', color: '' } }, null, NOW).tone).toBe('warning');
  });
  it('K-TAG: só o texto do nível, nunca um percentual inventado', () => {
    const result = batteryStatus({ timestamp: NOW, provider: 'ktag', battery: { level: 60, label: 'Médio', color: '#eab308' } }, null, NOW);
    expect(result.value).toBe('Médio');
    expect(result.value).not.toContain('%');
  });
  it('rótulos sem leitura real não viram dado', () => {
    for (const label of ['Desconhecido', 'N/A', 'Histórico', 'Não informado']) {
      expect(batteryStatus({ timestamp: NOW, provider: 'ktag', battery: { level: 0, label, color: '' } }, null, NOW).value).toBe('Sem informação');
    }
  });
  it('sem bateria na posição, usa a tag: K-TAG em texto, XADTAG em percentual', () => {
    expect(batteryStatus(undefined, tag({ lastBattery: 30 }), NOW).value).toBe('Baixo');
    expect(batteryStatus(undefined, tag({ lastBattery: 10 }), NOW)).toMatchObject({ value: 'Muito baixo', tone: 'danger' });
    expect(batteryStatus(undefined, tag({ type: 'XADTAG', lastBattery: 64 }), NOW).value).toBe('64%');
  });
  it('K-TAG com valor fora dos níveis conhecidos: Sem informação', () => {
    expect(batteryStatus(undefined, tag({ lastBattery: 45 }), NOW).value).toBe('Sem informação');
  });
  it('sem nenhuma fonte: Sem informação', () => {
    expect(batteryStatus(undefined, null, NOW)).toMatchObject({ value: 'Sem informação', tone: 'neutral' });
  });
});

describe('parseBlockingResponse', () => {
  it('200 devolve o corpo de data', () => {
    const result = parseBlockingResponse(200, { ok: true, data: { online: true, lastCommand: { action: 'block', status: 'sent', sentAt: 1 }, scheduled: null } });
    expect(result).toEqual({ kind: 'ok', lastCommand: { action: 'block', status: 'sent', sentAt: 1 }, scheduled: null });
  });
  it('403 e 409 devolvem o motivo do servidor', () => {
    expect(parseBlockingResponse(403, { error: 'Seu perfil não pode consultar o bloqueio.' })).toEqual({ kind: 'reason', reason: 'Seu perfil não pode consultar o bloqueio.' });
    expect(parseBlockingResponse(409, { error: 'Modelo sem perfil de bloqueio.' })).toEqual({ kind: 'reason', reason: 'Modelo sem perfil de bloqueio.' });
  });
  it('403 sem texto usa um motivo padrão', () => {
    expect(parseBlockingResponse(403, null)).toEqual({ kind: 'reason', reason: 'O bloqueio não está habilitado para este veículo.' });
  });
  it('500 e corpo inválido são falha de consulta', () => {
    expect(parseBlockingResponse(500, { error: 'boom' })).toEqual({ kind: 'unavailable' });
    expect(parseBlockingResponse(200, { ok: true })).toEqual({ kind: 'unavailable' });
    expect(parseBlockingResponse(200, 'x')).toEqual({ kind: 'unavailable' });
  });
});

describe('lastCommandStatus', () => {
  const ok = (lastCommand: unknown, scheduled: unknown = null) => ({ kind: 'ok' as const, lastCommand: lastCommand as never, scheduled: scheduled as never });

  it('sem rastreador', () => {
    expect(lastCommandStatus({ hasTracker: false, result: null }, NOW)).toMatchObject({ value: 'Sem rastreador', tone: 'neutral' });
  });
  it('enviado: é o último comando, não uma afirmação de bloqueio', () => {
    const result = lastCommandStatus({ hasTracker: true, result: ok({ action: 'block', status: 'sent', requestedAt: NOW - 2 * HOUR - MIN, sentAt: NOW - 2 * HOUR }) }, NOW);
    expect(result.value).toBe('Bloqueio enviado há 2 h');
    expect(result.hint).toMatch(/não confirma/i);
    expect(result.value).not.toMatch(/bloqueado/i);
  });
  it('desbloqueio enviado', () => {
    expect(lastCommandStatus({ hasTracker: true, result: ok({ action: 'unblock', status: 'sent', sentAt: NOW - 30 * MIN }) }, NOW).value).toBe('Desbloqueio enviado há 30 min');
  });
  it('falhou', () => {
    const result = lastCommandStatus({ hasTracker: true, result: ok({ action: 'block', status: 'failed', failedAt: NOW - HOUR }) }, NOW);
    expect(result.value).toBe('Bloqueio falhou');
    expect(result.tone).toBe('danger');
  });
  it('resultado incerto', () => {
    const result = lastCommandStatus({ hasTracker: true, result: ok({ action: 'block', status: 'unknown', failedAt: NOW - HOUR }) }, NOW);
    expect(result.value).toBe('Bloqueio sem confirmação');
    expect(result.tone).toBe('warning');
  });
  it('status desconhecido do servidor cai em sem confirmação', () => {
    expect(lastCommandStatus({ hasTracker: true, result: ok({ action: 'unblock', status: 'weird' }) }, NOW).value).toBe('Desbloqueio sem confirmação');
  });
  it('enviando; envio preso além do prazo vira sem confirmação', () => {
    expect(lastCommandStatus({ hasTracker: true, result: ok({ action: 'block', status: 'sending', requestedAt: NOW - 5_000, pendingUntil: NOW + 20_000 }) }, NOW).value).toBe('Enviando bloqueio');
    expect(lastCommandStatus({ hasTracker: true, result: ok({ action: 'block', status: 'sending', requestedAt: NOW - HOUR, pendingUntil: NOW - HOUR + 30_000 }) }, NOW).value).toBe('Bloqueio sem confirmação');
  });
  it('agendado vale mais que o último comando', () => {
    const result = lastCommandStatus({ hasTracker: true, result: ok({ action: 'unblock', status: 'sent', sentAt: NOW - HOUR }, { action: 'block', requestedAt: NOW - MIN, expiresAt: NOW + HOUR }) }, NOW);
    expect(result.value).toBe('Bloqueio agendado');
    expect(result.hint).toMatch(/equipamento voltar/);
  });
  it('nenhum comando', () => {
    expect(lastCommandStatus({ hasTracker: true, result: ok(null) }, NOW).value).toBe('Nenhum comando enviado');
  });
  it('hora que não é número não quebra', () => {
    expect(lastCommandStatus({ hasTracker: true, result: ok({ action: 'block', status: 'sent', sentAt: { _seconds: 1 } }) }, NOW).value).toBe('Bloqueio enviado');
  });
  it('motivo do servidor aparece como veio', () => {
    const result = lastCommandStatus({ hasTracker: true, result: { kind: 'reason', reason: 'Modelo sem perfil de bloqueio.' } }, NOW);
    expect(result.value).toBe('Bloqueio indisponível');
    expect(result.hint).toBe('Modelo sem perfil de bloqueio.');
  });
  it('falha de rede', () => {
    expect(lastCommandStatus({ hasTracker: true, result: { kind: 'unavailable' } }, NOW)).toMatchObject({ value: 'Não foi possível consultar', tone: 'warning' });
  });
});

describe('nextService', () => {
  it('ignora concluído, cancelado, frustrado e passado', () => {
    const result = nextService([
      schedule({ id: 'a', status: 'Concluída', confirmedDate: '2026-12-24', confirmedTime: '08:00' }),
      schedule({ id: 'b', status: 'Cancelada', confirmedDate: '2026-12-24', confirmedTime: '09:00' }),
      schedule({ id: 'c', status: 'Frustrada', confirmedDate: '2026-12-24', confirmedTime: '10:00' }),
      schedule({ id: 'd', confirmedDate: '2026-12-20', confirmedTime: '10:00' }),
      schedule({ id: 'e', confirmedDate: '2026-12-26', confirmedTime: '11:00' }),
    ], NOW);
    expect(result?.schedule.id).toBe('e');
    expect(result?.label).toBe('26/12, 11:00');
  });
  it('escolhe o mais próximo, com data confirmada vencendo a preferida', () => {
    const result = nextService([
      schedule({ id: 'a', preferredDate: '2026-12-30', preferredTime: '08:00' }),
      schedule({ id: 'b', status: 'Solicitada', preferredDate: '2026-12-25', preferredTime: '08:00', confirmedDate: '2026-12-28', confirmedTime: '08:00' }),
      schedule({ id: 'c', preferredDate: '2026-12-24', preferredTime: '17:30' }),
    ], NOW);
    expect(result?.schedule.id).toBe('c');
    expect(result?.label).toBe('Amanhã, 17:30');
    expect(result?.detail).toMatch(/Instalação/);
    expect(result?.detail).toMatch(/data solicitada/i);
  });
  it('serviço de hoje com hora já passada continua aparecendo, marcado como atrasado', () => {
    const result = nextService([
      schedule({ id: 'a', confirmedDate: '2026-12-23', confirmedTime: '09:00' }),
      schedule({ id: 'b', confirmedDate: '2026-12-24', confirmedTime: '09:00' }),
    ], NOW);
    expect(result?.schedule.id).toBe('a');
    expect(result?.late).toBe(true);
    expect(result?.label).toBe('Hoje, 09:00');
    expect(result?.detail).toMatch(/horário já passou/i);
  });
  it('serviço de hoje ainda por vir não é atrasado', () => {
    const result = nextService([schedule({ id: 'a', confirmedDate: '2026-12-23', confirmedTime: '16:30' })], NOW);
    expect(result).toMatchObject({ late: false, label: 'Hoje, 16:30' });
  });
  it('usa o dia do fuso da empresa, não o do navegador', () => {
    // 02:30 UTC de 24/12 ainda é 23:30 de 23/12 em Brasília.
    const night = Date.UTC(2026, 11, 24, 2, 30);
    expect(nextService([schedule({ id: 'a', confirmedDate: '2026-12-23', confirmedTime: '08:00' })], night)?.label).toBe('Hoje, 08:00');
  });
  it('sem hora, hoje continua valendo', () => {
    expect(nextService([schedule({ id: 'a', confirmedDate: '2026-12-23' })], NOW)).toMatchObject({ label: 'Hoje', late: false });
  });
  it('data inválida é ignorada; lista vazia devolve null', () => {
    expect(nextService([schedule({ id: 'a', confirmedDate: 'amanhã' })], NOW)).toBeNull();
    expect(nextService([], NOW)).toBeNull();
  });
});

describe('createdAtLabel', () => {
  it('formata data válida', () => {
    expect(createdAtLabel(Date.UTC(2026, 5, 10, 15, 0), NOW)).toBe('10/06/2026');
  });
  it('data inválida mostra Não informado', () => {
    for (const value of [undefined, null, 0, NaN, 'abc', -5, 123]) expect(createdAtLabel(value, NOW)).toBe('Não informado');
  });
});

describe('buildStripItems', () => {
  const ready = <T,>(data: T) => ({ state: 'ready' as const, data });
  const base = {
    vehicle: { lastPosition: { timestamp: NOW - 2 * MIN, communicatedAt: NOW - 2 * MIN, battery: { level: 87, label: '87%', color: '' }, provider: 'traccar' as const }, trackerId: 'tr1' },
    tag: ready(null), schedules: ready([] as S[]), blocking: ready({ kind: 'ok' as const, lastCommand: null, scheduled: null }),
  };

  it('quatro itens, na ordem da faixa', () => {
    const items = buildStripItems(base as never, NOW);
    expect(items.map(item => item.label)).toEqual(['Comunicação', 'Bateria', 'Último comando de bloqueio', 'Próximo serviço']);
    expect(items[0].reading?.value).toBe('Online há 2 min');
    expect(items[1].reading?.value).toBe('87%');
    expect(items[2].reading?.value).toBe('Nenhum comando enviado');
    expect(items[3].reading?.value).toBe('Nenhum serviço agendado');
  });
  it('sem dado nenhum, cada item diz Sem informação ou explica', () => {
    const items = buildStripItems({ vehicle: { lastPosition: undefined, trackerId: undefined }, tag: ready(null), schedules: { state: 'denied' }, blocking: { state: 'skipped' } } as never, NOW);
    expect(items[0].reading?.value).toBe('Sem informação');
    expect(items[1].reading?.value).toBe('Sem informação');
    expect(items[2].reading?.value).toBe('Sem rastreador');
    expect(items[3].reading?.value).toBe('Sem informação');
  });
  it('leituras em andamento mostram esqueleto; falhas oferecem tentar de novo só naquele item', () => {
    const items = buildStripItems({ ...base, schedules: { state: 'loading' }, blocking: { state: 'error' } } as never, NOW);
    expect(items[3].loading).toBe(true);
    expect(items[2]).toMatchObject({ retryPart: 'blocking', reading: { value: 'Não foi possível consultar' } });
    const failed = buildStripItems({ ...base, schedules: { state: 'error' } } as never, NOW);
    expect(failed[3]).toMatchObject({ retryPart: 'schedules', reading: { value: 'Não foi possível consultar' } });
  });
  it('consulta de bloqueio que falhou por rede oferece tentar de novo', () => {
    const items = buildStripItems({ ...base, blocking: ready({ kind: 'unavailable' as const }) } as never, NOW);
    expect(items[2]).toMatchObject({ retryPart: 'blocking', reading: { value: 'Não foi possível consultar' } });
    const reason = buildStripItems({ ...base, blocking: ready({ kind: 'reason' as const, reason: 'Sem perfil.' }) } as never, NOW);
    expect(reason[2].retryPart).toBeUndefined();
  });
  it('bateria espera a tag só quando a posição não trouxe leitura', () => {
    const noBattery = { ...base, vehicle: { ...base.vehicle, lastPosition: { timestamp: NOW - MIN } }, tag: { state: 'loading' } };
    expect(buildStripItems(noBattery as never, NOW)[1].loading).toBe(true);
    expect(buildStripItems({ ...noBattery, tag: { state: 'error' } } as never, NOW)[1].reading?.value).toBe('Sem informação');
  });
  it('próximo serviço atrasado fica em alerta', () => {
    const items = buildStripItems({ ...base, schedules: ready([schedule({ id: 'a', confirmedDate: '2026-12-23', confirmedTime: '09:00' })]) } as never, NOW);
    expect(items[3].reading).toMatchObject({ value: 'Hoje, 09:00', tone: 'warning' });
  });
});
