import assert from 'node:assert/strict';
import test from 'node:test';
import type { ManagedTracker, TraccarDevice, TraccarPosition } from '@ktag/shared';
import { applyProtocolSupport, buildCommandOptions, deriveTrackerStatus, describeAuditEvent, paginateLog, parseServerConfig } from './trackerTelemetry.js';

const now = Date.UTC(2026, 10, 24, 12, 0, 0);
const base = { id: '860000000000001', imei: '860000000000001', modelId: 'm', modelName: 'FMB920', manufacturer: 'Teltonika', status: 'disponível', createdAt: 1, updatedAt: 1 } as ManagedTracker;
const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
const device = (lastUpdate: string, status: TraccarDevice['status'] = 'offline') => ({ id: 1, name: 'x', uniqueId: base.imei, status, disabled: false, lastUpdate }) as TraccarDevice;
const position = (attributes: Record<string, unknown>, fixMinutesAgo = 2) => ({ id: 1, deviceId: 1, latitude: 1, longitude: 2, altitude: 0, speed: 0, course: 0, deviceTime: iso(fixMinutesAgo), fixTime: iso(fixMinutesAgo), serverTime: iso(fixMinutesAgo), valid: true, attributes }) as TraccarPosition;

test('status usa o Traccar quando disponível, com ignição, bloqueio e alimentação', () => {
  const entry = deriveTrackerStatus({ tracker: base, device: device(iso(1), 'online'), position: position({ ignition: true, blocked: false, charge: true, power: 12.4 }), now });
  assert.equal(entry.source, 'traccar');
  assert.equal(entry.band, 'online');
  assert.equal(entry.ignition, true);
  assert.equal(entry.blocked, false);
  assert.equal(entry.charging, true);
  assert.equal(entry.powerVoltage, 12.4);
});

test('sem Traccar cai para o cache do documento e depois para o chip', () => {
  const cached = deriveTrackerStatus({ tracker: { ...base, lastCommunicationAt: now - 3 * 3_600_000 }, now });
  assert.equal(cached.source, 'cache'); assert.equal(cached.band, 'up_to_24h'); assert.equal(cached.ignition, null);
  const sim = deriveTrackerStatus({ tracker: base, simLastAt: now - 40 * 3_600_000, now });
  assert.equal(sim.source, 'sim'); assert.equal(sim.band, 'over_36h');
});

test('sem dado algum: never, ou unknown quando o Traccar falhou', () => {
  assert.equal(deriveTrackerStatus({ tracker: base, now }).band, 'never');
  assert.equal(deriveTrackerStatus({ tracker: base, traccarFailed: true, now }).band, 'unknown');
  assert.equal(deriveTrackerStatus({ tracker: { ...base, lastCommunicationAt: now - 60_000 }, traccarFailed: true, now }).band, 'online');
});

test('bloqueio vem do estado comandado quando o protocolo não informa', () => {
  assert.equal(deriveTrackerStatus({ tracker: { ...base, blockedState: true }, now }).blocked, true);
});

test('parseServerConfig exige host e porta válidos por protocolo', () => {
  const config = parseServerConfig({ TRACKER_SERVER_TCP_HOST: 'rastreio.exemplo.com', TRACKER_SERVER_TCP_PORT: '5023', TRACKER_SERVER_UDP_HOST: 'x', TRACKER_SERVER_UDP_PORT: '99999' });
  assert.deepEqual(config.tcp, { host: 'rastreio.exemplo.com', port: 5023 });
  assert.equal(config.udp, undefined);
  assert.deepEqual(parseServerConfig({}), { tcp: undefined, udp: undefined });
});

test('catálogo de comandos desabilita o que não pode ser enviado', () => {
  const registered = { ...base, integrationStatus: 'registered', traccarDeviceId: 7 } as ManagedTracker;
  const options = buildCommandOptions(registered, true, true);
  assert.equal(options.find(o => o.key === 'position_single')?.disabledReason, undefined);
  // Modelo homologado: o bloqueio vale para todo equipamento do modelo, sem habilitar um a um.
  assert.equal(options.find(o => o.key === 'block')?.disabledReason, undefined);
  assert.equal(buildCommandOptions({ ...registered, blockingEnabled: true }, true, true).find(o => o.key === 'block')?.disabledReason, undefined);
  // Modelo sem homologação: bloqueio indisponível, o resto segue.
  const notHomologated = buildCommandOptions(registered, true, false);
  assert.match(notHomologated.find(o => o.key === 'block')!.disabledReason!, /não homologado/);
  assert.equal(notHomologated.find(o => o.key === 'position_single')?.disabledReason, undefined);
  // Exceção por equipamento.
  assert.match(buildCommandOptions({ ...registered, blockingDisabled: true }, true, true).find(o => o.key === 'unblock')!.disabledReason!, /desativado neste equipamento/);
  assert.match(buildCommandOptions(registered, false, true).find(o => o.key === 'unblock')!.disabledReason!, /não liberado/);
  assert.ok(buildCommandOptions(base, true, true).every(o => o.disabledReason));
  assert.ok(buildCommandOptions({ ...registered, active: false }, true, true).every(o => /inativo/.test(o.disabledReason!)));
});

test('comandos que o protocolo não oferece ficam indisponíveis já na listagem', () => {
  const registered = { ...base, integrationStatus: 'registered', traccarDeviceId: 7, blockingEnabled: true } as ManagedTracker;
  const options = buildCommandOptions(registered, true, true);
  // GT06 (J16): o Traccar só oferece engineStop, engineResume e custom.
  const gt06 = applyProtocolSupport(options, ['engineStop', 'custom', 'engineResume'], { block: 'engineStop', unblock: 'engineResume' });
  assert.match(gt06.find(o => o.key === 'position_single')!.disabledReason!, /não suportado/);
  assert.match(gt06.find(o => o.key === 'reboot')!.disabledReason!, /não suportado/);
  assert.equal(gt06.find(o => o.key === 'block')?.disabledReason, undefined);
  assert.equal(gt06.find(o => o.key === 'unblock')?.disabledReason, undefined);
  // Perfil pede um tipo que o protocolo não tem: bloqueio sai da lista.
  assert.match(applyProtocolSupport(options, ['custom'], { block: 'engineStop', unblock: 'engineResume' }).find(o => o.key === 'block')!.disabledReason!, /não suportado/);
  // Motivo anterior não é sobrescrito; Traccar indisponível não muda nada.
  const inactive = buildCommandOptions({ ...registered, active: false }, true, true);
  assert.ok(applyProtocolSupport(inactive, ['custom']).every(o => /inativo/.test(o.disabledReason!)));
  assert.deepEqual(applyProtocolSupport(options, null), options);
});

test('paginateLog ordena do mais novo e devolve cursor', () => {
  const entries = [1, 2, 3, 4, 5].map(n => ({ id: String(n), at: n * 1000, kind: 'audit' as const, description: String(n) }));
  const first = paginateLog(entries, 2);
  assert.deepEqual(first.items.map(i => i.id), ['5', '4']); assert.equal(first.nextCursor, 4000);
  const second = paginateLog(entries, 2, first.nextCursor!);
  assert.deepEqual(second.items.map(i => i.id), ['3', '2']);
  assert.equal(paginateLog(entries, 2, 3000).nextCursor, null);
});

test('describeAuditEvent traduz eventos conhecidos', () => {
  assert.equal(describeAuditEvent('tracker.blocking.changed', { enabled: true }), 'Bloqueio habilitado no equipamento');
  assert.equal(describeAuditEvent('tracker.command.sent', { label: 'Solicitar posição' }), 'Comando enviado: Solicitar posição');
  assert.equal(describeAuditEvent('outro'), 'Registro do equipamento');
});

test('telemetria em cache alimenta ignição e alimentação quando o Traccar não responde', () => {
  const entry = deriveTrackerStatus({ tracker: { ...base, lastCommunicationAt: now - 600_000, lastTelemetry: { ignition: false, charging: true, powerVoltage: 12.1 } }, now });
  assert.equal(entry.ignition, false); assert.equal(entry.charging, true); assert.equal(entry.powerVoltage, 12.1);
});
