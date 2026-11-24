import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_OPERATIONAL_CONFIG, DEFAULT_OPERATIONAL_WINDOWS, agendaDeadlineState, calculateOperationalAvailability, canonicalStatus,
  compareByDeadline, compareByPriorityAndArrival, deadlineLabel, detectDayConflicts, managedResourceId, markPastSlotsUnavailable,
  pointInPolygon, resolveOperationalConfig, resolveOperationalRegion, subtractIntervals, validateManagedAssignment, zonedNow, zonedTimeToMs,
  type OperationalRegion, type ScheduleBlock, type SchedulingSchedule, type SchedulingTechnician, type TechnicianAvailabilityRule,
} from './index';

const DATE = '2026-11-24'; // terça-feira
const tech = (id: string, extra: Partial<SchedulingTechnician> = {}): SchedulingTechnician => ({ id, name: `Técnico ${id}`, active: true, ...extra });
const job = (id: string, time: string, extra: Partial<SchedulingSchedule> = {}): SchedulingSchedule =>
  ({ id, status: 'Confirmada', confirmedDate: DATE, confirmedTime: time, technicianId: 'a', ...extra });
const windowOf = (result: ReturnType<typeof calculateOperationalAvailability>, code: string) => result.windows.find(w => w.code === code)!;

test('um técnico sem escala usa o expediente padrão e oferece uma vaga por janela (sem almoço)', () => {
  const result = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [] });
  assert.equal(result.capacity.available, 8, 'M1–M4 e T1–T4, sem EN (extra) nem almoço');
  assert.equal(windowOf(result, 'M1').available, 1);
  assert.equal(windowOf(result, 'EN1').available, 0);
  assert.equal(result.periods.MORNING.available, 4);
  assert.equal(result.periods.AFTERNOON.available, 4);
});

test('serviço agendado ocupa a janela e libera o resto; cancelado não ocupa', () => {
  const busy = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [job('1', '09:00')] });
  assert.equal(windowOf(busy, 'M2').occupied, 1);
  assert.equal(windowOf(busy, 'M2').available, 0);
  assert.equal(busy.capacity.occupied, 1);
  const cancelled = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [job('1', '09:00', { status: 'Cancelada' })] });
  assert.equal(windowOf(cancelled, 'M2').available, 1);
  assert.equal(cancelled.capacity.occupied, 0);
});

test('bloqueio MORNING remove as janelas da manhã pelo período da janela (não por código)', () => {
  const blocks: ScheduleBlock[] = [{ id: 'b', technicianId: 'a', date: DATE, period: 'MORNING', reason: 'Consulta' }];
  const result = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [], blocks });
  assert.equal(result.periods.MORNING.available, 0);
  assert.equal(result.periods.AFTERNOON.available, 4);
});

test('empresa com janelas próprias (códigos e horários diferentes) é respeitada', () => {
  const config = resolveOperationalConfig({
    windows: [
      { code: 'A', name: 'Manhã', startTime: '07:00', endTime: '11:00', durationMinutes: 240, acceptsAppointments: true, isBreak: false, isExtra: false, enabled: true, period: 'MORNING' },
      { code: 'B', name: 'Tarde', startTime: '13:00', endTime: '17:00', durationMinutes: 240, acceptsAppointments: true, isBreak: false, isExtra: false, enabled: true, period: 'AFTERNOON' },
    ],
    slotMinutes: 120, defaultWorkdayStart: '07:00',
  });
  const result = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [], config });
  assert.deepEqual(result.windows.map(w => w.code), ['A', 'B']);
  assert.equal(result.capacity.available, 2);
  assert.equal(result.technicians[0].availableIntervals[0].start, '07:00');
  assert.equal(result.technicians[0].availableIntervals[0].end, '09:00');
});

test('bloqueio de dia inteiro (inclusive o legado unavailableDates) tira o técnico e informa o motivo', () => {
  const legacy = calculateOperationalAvailability({ date: DATE, technicians: [tech('a', { unavailableDates: [DATE] })], schedules: [] });
  assert.equal(legacy.capacity.available, 0);
  assert.equal(legacy.technicians[0].working, false);
  const blocks: ScheduleBlock[] = [{ id: 'b', technicianId: 'a', date: DATE, period: 'FULL_DAY', reason: 'Férias' }];
  const stored = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [], blocks });
  assert.deepEqual(stored.technicians[0].conflicts, ['Férias']);
});

test('bloqueio CUSTOM vira intervalo ocupado; só a janela atingida perde a vaga', () => {
  const blocks: ScheduleBlock[] = [{ id: 'b', technicianId: 'a', date: DATE, period: 'CUSTOM', startTime: '08:00', endTime: '09:00', reason: 'Dentista' }];
  const result = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [], blocks });
  assert.equal(windowOf(result, 'M1').available, 0);
  assert.equal(windowOf(result, 'M2').available, 1);
});

test('escala semanal cadastrada só vale nos dias habilitados e limita as janelas liberadas', () => {
  const rules: TechnicianAvailabilityRule[] = [{
    id: 'r', technicianId: 'a', scope: 'WEEKLY', dayOfWeek: 2, startTime: '08:00', endTime: '17:00', enabled: true, breaks: [], allowedWindows: ['M1', 'T1'],
  }];
  const tuesday = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [], availabilityRules: rules });
  assert.equal(tuesday.capacity.available, 2);
  const wednesday = calculateOperationalAvailability({ date: '2026-11-25', technicians: [tech('a')], schedules: [], availabilityRules: rules });
  assert.equal(wednesday.technicians[0].working, false, 'quarta não está na escala');
});

test('teto diário (dailyCapacity) limita as vagas e descontam os serviços do dia', () => {
  const result = calculateOperationalAvailability({ date: DATE, technicians: [tech('a', { dailyCapacity: 3 })], schedules: [job('1', '08:00')] });
  assert.equal(result.technicians[0].remainingCapacity, 2);
});

test('pré-reserva expirada de solicitação sem técnico não segura vaga; a válida segura', () => {
  const now = Date.UTC(2026, 10, 24, 12);
  const live = job('p1', '10:00', { status: 'PRE_RESERVA', technicianId: undefined, preReservationExpiresAt: now + 60_000 });
  const dead = job('p2', '10:00', { status: 'PRE_RESERVA', technicianId: undefined, preReservationExpiresAt: now - 60_000 });
  const withLive = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [live], now });
  assert.equal(windowOf(withLive, 'M3').held, 1);
  assert.equal(windowOf(withLive, 'M3').available, 0);
  const withDead = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [dead], now });
  assert.equal(windowOf(withDead, 'M3').held, 0);
  assert.equal(windowOf(withDead, 'M3').available, 1);
});

test('gestora: um recurso por membro, herda escala e serviço sem membro abate o orçamento da equipe', () => {
  const manager = tech('g', {
    providerType: 'MANAGEMENT_COMPANY', companyName: 'Gestora Alfa',
    managedTechnicians: [{ id: 'm1', name: 'Membro 1' }, { id: 'm2', name: 'Membro 2' }],
  });
  const result = calculateOperationalAvailability({ date: DATE, technicians: [manager], schedules: [] });
  assert.equal(result.managedTechnicians.length, 2);
  assert.equal(result.managedTechnicians[0].technicianId, managedResourceId('g', 'm1'));
  assert.equal(windowOf(result, 'M1').available, 2, 'dois membros, uma vaga cada');
  const pending = calculateOperationalAvailability({ date: DATE, technicians: [manager], schedules: [job('x', '08:00', { technicianId: 'g' })] });
  assert.equal(windowOf(pending, 'M1').available, 1, 'o serviço sem membro abate uma vaga da equipe');
  assert.equal(windowOf(pending, 'M1').occupied, 1);
  assert.throws(() => validateManagedAssignment({ technicianId: 'g', managedTechnicianId: 'zzz' }, manager), /MANAGED_TECHNICIAN_NOT_ELIGIBLE/);
  assert.doesNotThrow(() => validateManagedAssignment({ technicianId: 'g', managedTechnicianId: 'm1' }, manager));
});

test('regiões do mesmo grupo viram um cartão só e somam técnicos de qualquer região do grupo (bug do Lock)', () => {
  const regions: OperationalRegion[] = [
    { id: 'sul', name: 'Zona Sul', groupName: 'Sul / Metro', priority: 1, enabled: true },
    { id: 'metro', name: 'Metro', groupName: 'Sul / Metro', priority: 2, enabled: true },
    { id: 'centro', name: 'Centro', priority: 3, enabled: true },
    { id: 'outras', name: 'Outras regiões', priority: -1, enabled: true, fallback: true },
  ];
  const technicians = [tech('a', { allowedRegionIds: ['sul'] }), tech('b', { allowedRegionIds: ['metro'] }), tech('c', { allowedRegionIds: ['centro'] })];
  const result = calculateOperationalAvailability({ date: DATE, technicians, schedules: [], regions });
  assert.deepEqual(result.regionCapacity.map(r => r.regionName), ['Sul / Metro', 'Centro', 'Outras regiões']);
  const group = result.regionCapacity[0];
  assert.deepEqual(group.regionIds, ['sul', 'metro']);
  assert.equal(group.windows.find(w => w.code === 'M1')!.available, 2, 'a e b atendem o grupo');
  assert.equal(result.regionCapacity[1].windows.find(w => w.code === 'M1')!.available, 1);
  assert.equal(group.windows.find(w => w.code === 'EN1')!.status, 'FULL');
});

test('plano de região CONDITIONAL marca a janela como condicional e conta em "em risco"', () => {
  const regions: OperationalRegion[] = [{ id: 'centro', name: 'Centro', priority: 1, enabled: true }];
  const result = calculateOperationalAvailability({
    date: DATE, technicians: [tech('a')], schedules: [], regions,
    regionPlans: [{ technicianId: 'a', date: DATE, windowCode: 'M1', regionId: 'centro', status: 'CONDITIONAL' }],
  });
  assert.equal(windowOf(result, 'M1').conditional, 1);
  assert.equal(result.capacity.atRisk, 1);
  assert.equal(result.regionCapacity[0].windows.find(w => w.code === 'M1')!.status, 'CONDITIONAL');
});

test('vagas que já passaram viram PAST e saem da capacidade', () => {
  const base = calculateOperationalAvailability({ date: DATE, technicians: [tech('a')], schedules: [] });
  const past = markPastSlotsUnavailable(base, 10 * 60 + 30); // 10:30: M1, M2 e M3 (10:00) já começaram
  assert.equal(past.capacity.available, 5);
  assert.equal(past.technicians[0].slots!.find(s => s.windowCode === 'M1')!.status, 'PAST');
  assert.equal(past.technicians[0].slots!.find(s => s.windowCode === 'M4')!.status, 'FREE');
  assert.equal(markPastSlotsUnavailable(base, 0), base, 'sem vaga passada devolve o mesmo resultado');
});

test('conflito: sobreposição vira UNFEASIBLE no serviço seguinte; deslocamento apertado vira ATENÇÃO', () => {
  const list = [job('1', '08:00'), job('2', '08:30'), job('3', '11:00')];
  const conflicts = detectDayConflicts(list);
  assert.equal(conflicts.get('2')?.risk, 'UNFEASIBLE');
  assert.equal(conflicts.get('2')?.reasons[0], 'Conflito com outro serviço no mesmo horário');
  assert.equal(conflicts.has('1'), false);
  assert.equal(conflicts.has('3'), false);
  const tight = detectDayConflicts([job('1', '08:00'), job('2', '09:20')], { travelMinutes: () => 10 });
  assert.equal(tight.get('2')?.risk, 'ATTENTION'); // folga 20 - 10 = 10 < 15
  const longTravel = detectDayConflicts([job('1', '08:00'), job('2', '09:10')], { travelMinutes: () => 30 });
  assert.equal(longTravel.get('2')?.risk, 'UNFEASIBLE');
  const other = detectDayConflicts([job('1', '08:00'), job('2', '08:30', { technicianId: 'b' })]);
  assert.equal(other.size, 0, 'técnicos diferentes não conflitam');
  const long = detectDayConflicts([job('1', '08:00', { estimatedServiceDurationMinutes: 240 }), job('2', '09:00'), job('3', '10:00')]);
  assert.equal(long.get('3')?.risk, 'UNFEASIBLE', 'o serviço longo ainda cobre o terceiro');
});

test('região por ponto: maior prioridade vence e fora dos polígonos cai na região de queda', () => {
  const square = (lat: number, lng: number, size: number) => [
    { lat, lng }, { lat, lng: lng + size }, { lat: lat + size, lng: lng + size }, { lat: lat + size, lng },
  ];
  const regions: OperationalRegion[] = [
    { id: 'grande', name: 'Grande', priority: 1, enabled: true, polygon: square(0, 0, 10) },
    { id: 'pequena', name: 'Pequena', priority: 5, enabled: true, polygon: square(2, 2, 2) },
    { id: 'outras', name: 'Outras', priority: -1, enabled: true, fallback: true },
  ];
  assert.equal(pointInPolygon(3, 3, regions[1].polygon), true);
  assert.equal(resolveOperationalRegion(3, 3, regions)?.id, 'pequena');
  assert.equal(resolveOperationalRegion(8, 8, regions)?.id, 'grande');
  assert.equal(resolveOperationalRegion(50, 50, regions)?.id, 'outras');
});

test('fuso da empresa: conversões não dependem do fuso do servidor', () => {
  assert.equal(zonedTimeToMs('2026-11-24', '09:00', 'America/Sao_Paulo'), Date.UTC(2026, 10, 24, 12, 0));
  assert.equal(zonedTimeToMs('2026-11-24', '09:00', 'America/Recife'), Date.UTC(2026, 10, 24, 12, 0));
  assert.equal(zonedTimeToMs('2026-06-15', '09:00', 'Europe/Lisbon'), Date.UTC(2026, 5, 15, 8, 0), 'horário de verão');
  assert.deepEqual(zonedNow(Date.UTC(2026, 10, 24, 2, 30), 'America/Sao_Paulo'), { date: '2026-11-23', minute: 23 * 60 + 30 });
});

test('prazos da fila: assumir → agendar → concluir, com aviso e vencido, e rótulo', () => {
  const t0 = Date.UTC(2026, 10, 24, 12, 0);
  const fresh: SchedulingSchedule = { id: 's', status: 'Solicitada', submittedAt: t0 };
  const config = { claimDeadlineMinutes: 30, confirmationDeadlineMinutes: 240, deadlineWarningMinutes: 15 };
  const ok = agendaDeadlineState(fresh, t0 + 5 * 60_000, config)!;
  assert.deepEqual([ok.kind, ok.state, ok.minutesRemaining], ['assumir', 'ok', 25]);
  assert.equal(deadlineLabel(ok), 'Assumir em 25 min');
  assert.equal(agendaDeadlineState(fresh, t0 + 20 * 60_000, config)!.state, 'warning');
  const late = agendaDeadlineState(fresh, t0 + 95 * 60_000, config)!;
  assert.equal(late.state, 'overdue');
  assert.equal(deadlineLabel(late), 'Assumir vencido há 1h05');
  const claimed = { ...fresh, claimedAt: t0 + 60_000 };
  const next = agendaDeadlineState(claimed, t0 + 60 * 60_000, config)!;
  assert.deepEqual([next.kind, deadlineLabel(next)], ['agendar', 'Agendar em 3h00']);
  const confirmed: SchedulingSchedule = { ...claimed, firstConfirmedAt: t0 + 120_000, status: 'Confirmada', confirmedDate: '2026-11-24', confirmedTime: '14:00' };
  const conclude = agendaDeadlineState(confirmed, t0, config, 'America/Sao_Paulo')!;
  assert.equal(conclude.kind, 'concluir');
  assert.equal(conclude.dueAt, Date.UTC(2026, 10, 24, 18, 0), '14:00 de São Paulo + 60 min = 18:00 UTC');
  assert.equal(agendaDeadlineState({ ...fresh, status: 'Concluída' }, t0, config), null);
  assert.equal(agendaDeadlineState({ id: 'old', status: 'Solicitada' }, t0, config), null, 'sem evento confiável não gera prazo retroativo');
});

test('ordenação por prazo e por prioridade e chegada', () => {
  const t0 = Date.UTC(2026, 10, 24, 12, 0);
  const config = { claimDeadlineMinutes: 30, confirmationDeadlineMinutes: 240, deadlineWarningMinutes: 15 };
  const a: SchedulingSchedule = { id: 'a', status: 'Solicitada', submittedAt: t0 - 10 * 60_000 };
  const b: SchedulingSchedule = { id: 'b', status: 'Solicitada', submittedAt: t0 - 120 * 60_000 };
  const c: SchedulingSchedule = { id: 'c', status: 'Concluída' };
  const sorted = [c, a, b].sort((x, y) => compareByDeadline(x, y, t0, config)).map(item => item.id);
  assert.deepEqual(sorted, ['b', 'a', 'c']);
  const queue = [a, b].sort((x, y) => compareByPriorityAndArrival(x, y, s => s.id === 'a')).map(item => item.id);
  assert.deepEqual(queue, ['a', 'b'], 'atrasado primeiro mesmo chegando depois');
});

test('status: rótulos do app e do Lock viram canônicos; intervalos são subtraídos corretamente', () => {
  assert.equal(canonicalStatus('Confirmada'), 'AGENDADO');
  assert.equal(canonicalStatus('Frustrada'), 'NAO_REALIZADO');
  assert.equal(canonicalStatus('EM EXECUÇÃO'), 'EM_ATENDIMENTO');
  assert.equal(canonicalStatus('AGENDADO'), 'AGENDADO');
  assert.equal(canonicalStatus(undefined), 'AGUARDANDO_CONFIRMACAO_OPERACIONAL');
  assert.deepEqual(subtractIntervals([{ start: 0, end: 100 }], [{ start: 20, end: 30 }, { start: 90, end: 120 }]), [{ start: 0, end: 20 }, { start: 30, end: 90 }]);
  assert.equal(DEFAULT_OPERATIONAL_WINDOWS.length, 12);
  assert.equal(DEFAULT_OPERATIONAL_CONFIG.windows, DEFAULT_OPERATIONAL_WINDOWS);
});
