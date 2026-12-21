import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { TraccarRealtimeService } from './traccarRealtimeService.js';

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

// Só as fronteiras (Firestore e WebSocket) são trocadas; o fluxo start → mapeamento → conexão é o código real.
function build(t: TestContext, mappingOutcomes: Array<'fail' | 'ok'>) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'warn', () => undefined);
  t.mock.method(console, 'info', () => undefined);
  const service = new TraccarRealtimeService();
  let mappingCalls = 0; let connectCalls = 0;
  t.mock.method(service, 'refreshMapping', async () => {
    const outcome = mappingOutcomes[Math.min(mappingCalls++, mappingOutcomes.length - 1)];
    if (outcome === 'fail') throw new Error('9 FAILED_PRECONDITION: The query requires a COLLECTION_GROUP_ASC index');
  });
  t.mock.method(service as any, 'connect', async () => { connectCalls++; });
  t.after(() => service.stop());
  return { service, calls: () => ({ mappingCalls, connectCalls }) };
}

test('se o mapeamento falha na partida, start() não lança nem conecta, mas fica tentando de novo', async t => {
  const { service, calls } = build(t, ['fail', 'fail', 'ok']);
  await service.start();
  assert.deepEqual(calls(), { mappingCalls: 1, connectCalls: 0 });

  t.mock.timers.tick(15_000); await flush();
  assert.deepEqual(calls(), { mappingCalls: 2, connectCalls: 0 });

  t.mock.timers.tick(30_000); await flush();
  assert.deepEqual(calls(), { mappingCalls: 3, connectCalls: 1 });
});

test('depois que o mapeamento funciona, não agenda novas tentativas', async t => {
  const { service, calls } = build(t, ['fail', 'ok']);
  await service.start();
  t.mock.timers.tick(15_000); await flush();
  t.mock.timers.tick(10 * 60_000); await flush();
  assert.deepEqual(calls(), { mappingCalls: 2, connectCalls: 1 });
});

test('stop() cancela a nova tentativa pendente', async t => {
  const { service, calls } = build(t, ['fail']);
  await service.start();
  service.stop();
  t.mock.timers.tick(60 * 60_000); await flush();
  assert.deepEqual(calls(), { mappingCalls: 1, connectCalls: 0 });
});

test('start() pode ser chamado de novo depois de parar', async t => {
  const { service, calls } = build(t, ['ok']);
  await service.start(); service.stop();
  await service.start();
  assert.deepEqual(calls(), { mappingCalls: 2, connectCalls: 2 });
});
