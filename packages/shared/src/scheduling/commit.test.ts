import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMMIT_REASON_CAPACITY, COMMIT_REASON_NO_SLOT, COMMIT_REASON_NO_WINDOW, DEFAULT_OPERATIONAL_CONFIG, evaluateCommit, managedResourceId,
  type CommitInput, type SchedulingSchedule, type SchedulingTechnician,
} from './index';

const DATE = '2026-11-24'; // terça-feira
const NOW = Date.UTC(2026, 10, 23, 12); // véspera: nada no passado
const tech = (id: string, extra: Partial<SchedulingTechnician> = {}): SchedulingTechnician => ({ id, name: `Técnico ${id}`, active: true, ...extra });
const job = (id: string, time: string, extra: Partial<SchedulingSchedule> = {}): SchedulingSchedule =>
  ({ id, status: 'Confirmada', confirmedDate: DATE, confirmedTime: time, technicianId: 'a', ...extra });
const target: SchedulingSchedule = { id: 'novo', status: 'Em análise', preferredDate: DATE, preferredTime: '09:00' };

const input = (extra: Partial<CommitInput> = {}): CommitInput => ({
  schedule: target, resourceId: 'a', date: DATE, time: '09:00', technicians: [tech('a')], schedules: [], rules: [], regions: [], plans: [], blocks: [],
  config: DEFAULT_OPERATIONAL_CONFIG, now: NOW, ...extra,
});

test('vaga livre dentro de janela que aceita agendamento é viável', () => {
  const decision = evaluateCommit(input());
  assert.equal(decision.risk, 'VIABLE');
  assert.equal(decision.ok, true);
  assert.deepEqual(decision.reasons, []);
  assert.equal(decision.windowCode, 'M2');
  assert.deepEqual([decision.startTime, decision.endTime], ['09:00', '10:00']);
  assert.equal(decision.needsOverride, false);
  assert.equal(decision.needsConditionalConfirm, false);
});

test('horário ocupado por outro serviço do recurso é inviável e exige sobrescrita', () => {
  const decision = evaluateCommit(input({ schedules: [job('x', '09:00')] }));
  assert.equal(decision.risk, 'UNFEASIBLE');
  assert.equal(decision.ok, false);
  assert.ok(decision.reasons.includes('Conflito com outro serviço no mesmo horário'));
  assert.equal(decision.needsOverride, true);
  const shortJob = job('x', '09:00', { estimatedServiceDurationMinutes: 30 });
  assert.equal(evaluateCommit(input({ time: '09:30', durationMinutes: 30, schedules: [shortJob] })).risk, 'VIABLE', 'o resto da janela livre aceita um serviço curto');
  assert.equal(evaluateCommit(input({ time: '09:15', durationMinutes: 30, schedules: [shortJob] })).risk, 'UNFEASIBLE');
});

test('o próprio serviço não conta na ocupação e serviços cancelados liberam a vaga', () => {
  assert.equal(evaluateCommit(input({ schedules: [job('novo', '09:00')] })).risk, 'VIABLE');
  assert.equal(evaluateCommit(input({ schedules: [job('x', '09:00', { status: 'Cancelada' })] })).risk, 'VIABLE');
  assert.equal(evaluateCommit(input({ schedules: [job('x', '09:00', { technicianId: 'b' })] })).risk, 'VIABLE', 'outro técnico não conflita');
});

test('bloqueio de horário do recurso vira atenção com o motivo', () => {
  const custom = evaluateCommit(input({ blocks: [{ id: 'b', technicianId: 'a', date: DATE, period: 'CUSTOM', startTime: '09:00', endTime: '10:00', reason: 'Dentista' }] }));
  assert.equal(custom.risk, 'ATTENTION');
  assert.equal(custom.ok, true);
  assert.ok(custom.reasons.some(reason => reason.includes('Dentista')));
  const morning = evaluateCommit(input({ blocks: [{ id: 'b', technicianId: 'a', date: DATE, period: 'MORNING', reason: 'Consulta' }] }));
  assert.equal(morning.risk, 'ATTENTION');
  assert.ok(morning.reasons.some(reason => reason.includes('Consulta')));
  const legacy = evaluateCommit(input({ technicians: [tech('a', { unavailableDates: [DATE] })] }));
  assert.equal(legacy.risk, 'ATTENTION');
  assert.ok(legacy.reasons.includes('Bloqueio de dia inteiro'));
  const fullDay = evaluateCommit(input({ blocks: [{ id: 'b', technicianId: 'a', date: DATE, period: 'FULL_DAY', reason: 'Férias' }] }));
  assert.equal(fullDay.risk, 'ATTENTION');
  assert.ok(fullDay.reasons.some(reason => reason.includes('Férias')));
});

test('recurso fora da escala ou inativo é atenção', () => {
  const rules = [{ id: 'r', technicianId: 'a', scope: 'WEEKLY' as const, dayOfWeek: 3, startTime: '08:00', endTime: '17:00', enabled: true, breaks: [], allowedWindows: ['M1'] }];
  const off = evaluateCommit(input({ rules }));
  assert.equal(off.risk, 'ATTENTION');
  assert.ok(off.reasons.includes('Recurso fora da escala neste dia'));
  const inactive = evaluateCommit(input({ technicians: [tech('a', { active: false })] }));
  assert.equal(inactive.risk, 'ATTENTION');
  assert.ok(inactive.reasons.includes('Recurso inativo'));
  const lateStart = [{ id: 'r2', technicianId: 'a', scope: 'WEEKLY' as const, dayOfWeek: 2, startTime: '08:30', endTime: '17:00', enabled: true, breaks: [], allowedWindows: ['M1', 'M2'] }];
  const afterHours = evaluateCommit(input({ time: '08:00', rules: lateStart }));
  assert.equal(afterHours.risk, 'ATTENTION');
  assert.ok(afterHours.reasons.includes('Fora do horário de trabalho do recurso'));
});

test('janela inexistente, janela de almoço e fim de janela ultrapassado são inviáveis', () => {
  const none = evaluateCommit(input({ time: '22:00' }));
  assert.equal(none.risk, 'UNFEASIBLE');
  assert.ok(none.reasons.includes(COMMIT_REASON_NO_WINDOW));
  assert.equal(none.windowCode, undefined);
  const lunch = evaluateCommit(input({ time: '12:00' }));
  assert.equal(lunch.risk, 'UNFEASIBLE');
  const tooLong = evaluateCommit(input({ time: '09:30' }));
  assert.equal(tooLong.risk, 'UNFEASIBLE');
  assert.ok(tooLong.reasons.includes(COMMIT_REASON_NO_SLOT), '09:30 + 60 min passa do fim da janela M2');
});

test('capacidade diária esgotada é inviável', () => {
  const decision = evaluateCommit(input({ technicians: [tech('a', { dailyCapacity: 1 })], schedules: [job('x', '13:00')], time: '09:00' }));
  assert.equal(decision.risk, 'UNFEASIBLE');
  assert.ok(decision.reasons.includes(COMMIT_REASON_CAPACITY));
});

test('plano de região condicional pede confirmação e região fora do plano vira atenção', () => {
  const regions = [{ id: 'centro', name: 'Centro', priority: 1, enabled: true }, { id: 'sul', name: 'Sul', priority: 2, enabled: true }];
  const plans = [{ technicianId: 'a', date: DATE, windowCode: 'M2', regionId: 'centro', status: 'CONDITIONAL' as const }];
  const conditional = evaluateCommit(input({ regions, plans }));
  assert.equal(conditional.risk, 'CONDITIONAL');
  assert.equal(conditional.ok, true);
  assert.equal(conditional.needsConditionalConfirm, true);
  const confirmedPlan = evaluateCommit(input({ regions, plans: [{ ...plans[0], status: 'CONFIRMED' }], regionId: 'sul' }));
  assert.equal(confirmedPlan.risk, 'ATTENTION');
  assert.equal(evaluateCommit(input({ regions, plans: [{ ...plans[0], status: 'CONFIRMED' }], regionId: 'centro' })).risk, 'VIABLE');
  const restricted = evaluateCommit(input({ regions, technicians: [tech('a', { allowedRegionIds: ['centro'] })], regionId: 'sul' }));
  assert.equal(restricted.risk, 'ATTENTION');
});

test('membro de gestora: ocupação é por membro e herda a escala da gestora', () => {
  const manager = tech('g', { providerType: 'MANAGEMENT_COMPANY', managedTechnicians: [{ id: 'm1', name: 'M1' }, { id: 'm2', name: 'M2' }] });
  const resourceId = managedResourceId('g', 'm1');
  const busy = job('x', '09:00', { technicianId: 'g', managedTechnicianId: 'm1' });
  assert.equal(evaluateCommit(input({ technicians: [manager], resourceId, schedules: [busy] })).risk, 'UNFEASIBLE');
  assert.equal(evaluateCommit(input({ technicians: [manager], resourceId: managedResourceId('g', 'm2'), schedules: [busy] })).risk, 'VIABLE');
  assert.equal(evaluateCommit(input({ technicians: [manager], resourceId: 'g' })).risk, 'VIABLE', 'gestora sem membro é recurso de equipe');
});

test('recurso inexistente e horário já passado', () => {
  const missing = evaluateCommit(input({ resourceId: 'zzz' }));
  assert.equal(missing.risk, 'UNFEASIBLE');
  assert.deepEqual(missing.reasons, ['Recurso não encontrado']);
  const past = evaluateCommit(input({ now: Date.UTC(2026, 10, 24, 15) }));
  assert.equal(past.risk, 'ATTENTION');
  assert.ok(past.reasons.includes('Horário já passou'));
});

test('deslocamento: folga negativa é inviável e folga curta é atenção', () => {
  const previous = job('x', '08:00');
  const longTravel = evaluateCommit(input({ schedule: { ...target, operationalValidation: { previousTravelMinutes: 30 } }, time: '09:10', durationMinutes: 40, schedules: [previous] }));
  assert.equal(longTravel.risk, 'UNFEASIBLE');
  const tight = evaluateCommit(input({ schedule: { ...target, operationalValidation: { previousTravelMinutes: 10 } }, time: '09:20', durationMinutes: 40, schedules: [previous] }));
  assert.equal(tight.risk, 'ATTENTION');
});
