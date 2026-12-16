import { describe, expect, it } from 'vitest';
import { DEFAULT_AGENDA_DEADLINES } from '@ktag/shared';
import type { Schedule } from '../../../types';
import {
  DAY_MS, DEFAULT_QUEUE_FILTERS, canClaimSchedule, deadlineFor, describeClaimError, displayWindowStart, fichaMissing, filterQueueBase,
  filterQueueStage, isInDisplayWindow, isMine, isRequestedBy, queueStage, queueTabCounts, responsibleKey, responsibleOf, shiftOf, sortQueue,
  type QueueContext, type QueueFilters,
} from './scheduleQueue';
import { effectiveStatus, getStatusStyle, statusPillLabel } from './scheduleStatusUtils';

const NOW = new Date(2026, 10, 24, 10, 0).getTime();
const ctx: QueueContext = { now: NOW, deadlines: DEFAULT_AGENDA_DEADLINES };

const base = (over: Partial<Schedule> = {}): Schedule => ({
  id: 'a', requesterId: 'u', requesterName: 'Ana', vehiclePlate: 'AAA0A00', vehicleModel: 'Carro', fipeValue: '0',
  deviceType: 'Rastreador', serviceType: 'Instalação', preferredDate: '2026-11-24', preferredTime: '09:00',
  locationAddress: 'Rua', locationLat: 0, locationLng: 0, status: 'Solicitada', history: [], createdAt: NOW - 3_600_000,
  clientName: 'Cliente', clientPhone: '84988880001', ...over,
});
const filters = (over: Partial<QueueFilters> = {}): QueueFilters => ({ ...DEFAULT_QUEUE_FILTERS, ...over });
const fctx = { userId: 'me', now: NOW, windowStart: displayWindowStart(NOW, 0) };

describe('status da Central', () => {
  it('segue o motor canônico, com "Autorizada" ainda como solicitação', () => {
    expect(effectiveStatus(base({ status: 'Solicitada' }))).toBe('AGUARDANDO_CONFIRMACAO_OPERACIONAL');
    expect(effectiveStatus(base({ status: 'Confirmada' }))).toBe('AGENDADO');
    expect(effectiveStatus(base({ status: 'Autorizada' }))).toBe('EM_ORCAMENTO');
  });
  it('pílula em caixa-alta e cor de estado', () => {
    expect(statusPillLabel('Solicitada')).toBe('AGUARDANDO CONFIRMAÇÃO OPERACIONAL');
    expect(statusPillLabel('Confirmada')).toBe('AGENDADO');
    expect(statusPillLabel('Reagendada')).toBe('REAGENDADO');
    expect(statusPillLabel('Concluída')).toBe('CONCLUÍDO');
    expect(getStatusStyle('Solicitada').badge).toContain('yellow');
    expect(getStatusStyle('Solicitada').badge).not.toContain('amber');
    expect(getStatusStyle('Cancelada').color).toBe('#ef4444');
  });
});

describe('abas', () => {
  it('Pendentes, Agendados e Histórico', () => {
    expect(['Solicitada', 'Em análise', 'Em orçamento', 'Autorizada'].map(status => queueStage({ status } as Schedule))).toEqual(['pendentes', 'pendentes', 'pendentes', 'pendentes']);
    expect(['Confirmada', 'Reagendada', 'Técnico no local', 'Em andamento', 'Aguardando Vínculo'].map(status => queueStage({ status } as Schedule))).toEqual(Array(5).fill('agendados'));
    expect(['Concluída', 'Cancelada', 'Frustrada'].map(status => queueStage({ status } as Schedule))).toEqual(Array(3).fill('historico'));
  });
  it('contadores respeitam os filtros ativos', () => {
    const rows = [base({ id: '1' }), base({ id: '2', technicianId: 't1' }), base({ id: '3', status: 'Confirmada', technicianId: 't1' }), base({ id: '4', status: 'Concluída' })];
    const counts = (f: QueueFilters) => queueTabCounts(filterQueueBase(rows, f, fctx), f, fctx);
    expect(counts(filters())).toEqual({ pendentes: 2, agendados: 1, historico: 1 });
    expect(counts(filters({ tech: 't1' }))).toEqual({ pendentes: 1, agendados: 1, historico: 0 });
    expect(counts(filters({ tech: 'none' }))).toEqual({ pendentes: 1, agendados: 0, historico: 1 });
  });
});

describe('ordenação da fila', () => {
  const submitted = (id: string, hoursAgo: number, over: Partial<Schedule> = {}) => base({ id, submittedAt: NOW - hoursAgo * 3_600_000, createdAt: NOW - hoursAgo * 3_600_000, ...over });
  const rows = [
    submitted('novo', 1),
    submitted('velho', 5),
    submitted('atrasado', 2, { status: 'Confirmada', technicianId: 't1', confirmedDate: '2026-11-24', confirmedTime: '08:00' }),
  ];
  it('prioridade e chegada: atrasos primeiro, depois chegada', () => {
    expect(sortQueue(rows, 'priority', ctx).map(r => r.id)).toEqual(['atrasado', 'velho', 'novo']);
  });
  it('ordem de chegada usa o envio da solicitação', () => {
    expect(sortQueue(rows, 'arrival', ctx).map(r => r.id)).toEqual(['velho', 'atrasado', 'novo']);
  });
  it('prazo vencendo: vencidos, depois perto de vencer, depois sem prazo', () => {
    // prazo de assumir 30 min: 'velho' (5h) e 'atrasado'(2h, já confirmado -> sem prazo de assumir? tem claim ausente) vencem
    const items = [
      submitted('sem-prazo', 1, { submittedAt: undefined, requestFlow: 'quick', createdAt: NOW }),
      submitted('perto', 0.4),
      submitted('vencido', 6),
    ];
    const ordered = sortQueue(items, 'deadline', ctx).map(r => r.id);
    expect(ordered[0]).toBe('vencido');
    expect(ordered[ordered.length - 1]).toBe('sem-prazo');
  });
  it('não altera a lista original', () => {
    const copy = [...rows];
    sortQueue(rows, 'arrival', ctx);
    expect(rows).toEqual(copy);
  });
  it('prazo "agendar em" sai do motor (registro antigo sem submittedAt não tem prazo)', () => {
    expect(deadlineFor(base({ submittedAt: NOW - 3_600_000 }), ctx)).toMatchObject({ kind: 'assumir', state: 'overdue' });
    expect(deadlineFor(base({ submittedAt: undefined, requestFlow: 'quick' }), ctx)).toBeNull();
    const claimed = deadlineFor(base({ submittedAt: NOW - 3_600_000, claimedAt: NOW - 3_000_000 }), ctx);
    expect(claimed).toMatchObject({ kind: 'agendar', state: 'ok' });
    expect(claimed!.minutesRemaining).toBe(180);
  });
});

describe('"minhas OS" por ID', () => {
  it('compara solicitante, responsável e quem assumiu pelo id, nunca pelo nome', () => {
    expect(isMine(base({ requesterId: 'me' }), 'me')).toBe(true);
    expect(isMine(base({ responsibleAdmin: 'me' }), 'me')).toBe(true);
    expect(isMine(base({ claimedById: 'me' }), 'me')).toBe(true);
    expect(isMine(base({ requesterName: 'Eu', history: [{ actionBy: 'Eu', action: 'Assumiu', timestamp: 1 }] }), 'me')).toBe(false);
    expect(isMine(base({ requesterId: 'me' }), undefined)).toBe(false);
  });
  it('filtro "somente minhas OS" e "minhas solicitações" usam o id do usuário', () => {
    const rows = [base({ id: '1', requesterId: 'me' }), base({ id: '2', responsibleAdmin: 'me' }), base({ id: '3', requesterName: 'me', requesterId: 'x' })];
    expect(filterQueueBase(rows, filters({ onlyMine: true }), fctx).map(r => r.id)).toEqual(['1', '2']);
    expect(rows.filter(r => isRequestedBy(r, 'me')).map(r => r.id)).toEqual(['1']);
  });
});

describe('responsável', () => {
  it('usa os campos novos e cai no histórico (Assumiu/Verificando) nos registros antigos', () => {
    expect(responsibleOf(base())).toBeNull();
    expect(responsibleOf(base({ responsibleAdmin: 'u1', responsibleName: 'Bia' }))).toEqual({ id: 'u1', name: 'Bia' });
    expect(responsibleOf(base({ claimedById: 'u2', claimedByName: 'Caio' }))).toEqual({ id: 'u2', name: 'Caio' });
    const legacy = base({ history: [{ actionBy: 'Dani', action: 'Verificando', timestamp: 1 }, { actionBy: 'Edu', action: 'Assumiu', timestamp: 2 }] });
    expect(responsibleOf(legacy)).toEqual({ id: undefined, name: 'Edu' });
    expect(responsibleKey(legacy)).toBe('name:Edu');
    expect(responsibleKey(base({ responsibleAdmin: 'u1' }))).toBe('u1');
  });
  it('"sem responsável" ignora quem já assumiu e as OS encerradas', () => {
    const rows = [base({ id: '1' }), base({ id: '2', responsibleAdmin: 'u1' }), base({ id: '3', history: [{ actionBy: 'X', action: 'Assumiu', timestamp: 1 }] }), base({ id: '4', status: 'Concluída' })];
    expect(filterQueueBase(rows, filters({ unclaimed: true }), fctx).map(r => r.id)).toEqual(['1']);
    expect(canClaimSchedule(rows[0])).toBe(true);
    expect(canClaimSchedule(rows[1])).toBe(false);
    expect(canClaimSchedule(rows[3])).toBe(false);
  });
});

describe('filtros da fila', () => {
  it('turno, cliente ativo, serviço, dispositivo, status e busca', () => {
    expect(shiftOf({ preferredTime: '08:00' })).toBe('Manhã');
    expect(shiftOf({ confirmedTime: '12:00', preferredTime: '08:00' })).toBe('Tarde');
    expect(shiftOf({ preferredTime: '18:30' })).toBe('Noite');
    expect(shiftOf({})).toBeNull();
    const rows = [
      base({ id: '1', preferredTime: '08:00', clientStatus: 'ATIVO' }),
      base({ id: '2', preferredTime: '14:00', clientStatus: 'inativo', serviceType: 'Manutenção', deviceType: 'Tag' }),
      base({ id: '3', preferredTime: undefined, vehiclePlate: 'ZZZ9Z99' }),
    ];
    expect(filterQueueBase(rows, filters({ shift: 'Manhã' }), fctx).map(r => r.id)).toEqual(['1']);
    expect(filterQueueBase(rows, filters({ shift: 'Tarde' }), fctx).map(r => r.id)).toEqual(['2']);
    expect(filterQueueBase(rows, filters({ activeClient: true }), fctx).map(r => r.id)).toEqual(['1']);
    expect(filterQueueBase(rows, filters({ service: 'Manutenção' }), fctx).map(r => r.id)).toEqual(['2']);
    expect(filterQueueBase(rows, filters({ device: 'Tag' }), fctx).map(r => r.id)).toEqual(['2']);
    expect(filterQueueBase(rows, filters({ status: 'Solicitada' }), fctx)).toHaveLength(3);
    expect(filterQueueBase(rows, filters({ search: 'zzz9' }), fctx).map(r => r.id)).toEqual(['3']);
  });
  it('atrasados ignora a aba e ordena do maior atraso para o menor', () => {
    const rows = [
      base({ id: 'pequeno', status: 'Confirmada', technicianId: 't', confirmedDate: '2026-11-24', confirmedTime: '09:30' }),
      base({ id: 'grande', status: 'Confirmada', technicianId: 't', confirmedDate: '2026-11-24', confirmedTime: '07:00' }),
      base({ id: 'no-prazo', status: 'Confirmada', technicianId: 't', confirmedDate: '2026-11-24', confirmedTime: '15:00' }),
    ];
    expect(filterQueueStage(rows, 'pendentes', filters({ overdue: true }), fctx).map(r => r.id)).toEqual(['grande', 'pequeno']);
  });
  it('intervalo De/Até usa a data de cada aba', () => {
    const rows = [base({ id: '1', preferredDate: '2026-11-10' }), base({ id: '2', preferredDate: '2026-11-24' })];
    expect(filterQueueStage(rows, 'pendentes', filters({ startDate: '2026-11-20' }), fctx).map(r => r.id)).toEqual(['2']);
    expect(filterQueueStage(rows, 'pendentes', filters({ endDate: '2026-11-15' }), fctx).map(r => r.id)).toEqual(['1']);
    expect(filterQueueStage(rows, 'pendentes', filters({ startDate: '2026-11-11', endDate: '2026-11-12' }), fctx)).toEqual([]);
  });
});

describe('janela de 120 dias', () => {
  const old = (over: Partial<Schedule> = {}) => base({ createdAt: NOW - 200 * DAY_MS, ...over });
  it('mostra OS em aberto sempre e as encerradas só dentro da janela', () => {
    const start = displayWindowStart(NOW, 0);
    expect(isInDisplayWindow(old({ status: 'Confirmada' }), start)).toBe(true);
    expect(isInDisplayWindow(old({ status: 'Concluída' }), start)).toBe(false);
    expect(isInDisplayWindow(base({ status: 'Concluída', createdAt: NOW - 100 * DAY_MS }), start)).toBe(true);
  });
  it('"carregar histórico" amplia 12 meses e filtro de data antigo amplia sozinho', () => {
    expect(displayWindowStart(NOW, 365)).toBe(NOW - 485 * DAY_MS);
    const withFilter = displayWindowStart(NOW, 0, '2026-01-01');
    expect(withFilter).toBeLessThan(NOW - 120 * DAY_MS);
    expect(displayWindowStart(NOW, 0, '2026-11-01')).toBe(NOW - 120 * DAY_MS);
    expect(filterQueueBase([old({ status: 'Concluída' })], filters(), { ...fctx, windowStart: displayWindowStart(NOW, 365) })).toHaveLength(1);
  });
});

describe('ficha e erros', () => {
  it('lista o que falta na ficha', () => {
    expect(fichaMissing(base())).toEqual([]);
    expect(fichaMissing(base({ clientPhone: '', vehicleModel: ' ' }))).toEqual(['modelo', 'telefone']);
  });
  it('mensagens amigáveis para assumir e transferir', () => {
    expect(describeClaimError({ status: 409, message: 'Já assumida por Bia.' })).toBe('Já assumida por Bia.');
    expect(describeClaimError({ status: 409 })).toMatch(/outro responsável/);
    expect(describeClaimError({ status: 404, message: 'Not Found' })).toMatch(/não respondeu/);
    expect(describeClaimError({ status: 0, message: 'Failed to fetch' })).toMatch(/não respondeu/);
    expect(describeClaimError(new Error('boom'))).toMatch(/não respondeu/);
    expect(describeClaimError({ status: 403 })).toMatch(/permissão/);
    expect(describeClaimError({ status: 400, message: 'Dados inválidos.' })).toBe('Dados inválidos.');
  });
});
