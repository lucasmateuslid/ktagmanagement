import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import type { Transaction } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { traccarClient, TraccarHttpError } from './traccarClient.js';

/**
 * Envio de bloqueio/desbloqueio ao aparelho, comum a quem comanda: o botão da tela, o agendamento e a âncora.
 *
 * Não há trava por velocidade nem por posição antiga: o comando vai ao aparelho e o corte (na hora ou só
 * abaixo de certa velocidade) fica com a configuração do próprio rastreador. A tela avisa o cliente quando
 * o veículo está em movimento, antes de ele confirmar.
 */
export type BlockingAction = 'block' | 'unblock';
export const problem = (status: number, message: string) => Object.assign(new Error(message), { status });
export const operationRefOf = (tenantId: string, vehicleId: string) => adminDb.doc(`tenants/${tenantId}/blocking_operations/${vehicleId}`);

export interface BlockingCommandSpec { type: string; attributes?: Record<string, unknown> }

/** Confere (sem enviar nada) se o protocolo atual aceita o comando. */
export async function assertCommandSupported(deviceId: number, command: BlockingCommandSpec): Promise<void> {
  const available = await traccarClient.getCommandTypes(deviceId);
  if (!available.includes(command.type)) throw Object.assign(problem(409, 'Comando não suportado pelo protocolo atual.'), { permanent: true });
}

export interface ClaimInput {
  tenantId: string; vehicleId: string; trackerId: string; deviceId: number; action: BlockingAction;
  userId: string; role: string; scheduled?: boolean; source?: string;
  /** Roda dentro da transação, antes de gravar: relê a autorização e lança se ela mudou. */
  recheck?: (tx: Transaction) => Promise<void>;
  /** Escritas extras na mesma transação (ex.: marcar o agendamento como "enviando"); devolva false para desistir. */
  alsoIn?: (tx: Transaction) => Promise<boolean>;
}

/** Reserva a vez do comando: um por veículo, com o mesmo bloqueio contra repetição que a tela já tinha. Devolve null se `alsoIn` desistiu. */
export async function claimOperation(input: ClaimInput): Promise<{ operationId: string; ref: FirebaseFirestore.DocumentReference } | null> {
  const ref = operationRefOf(input.tenantId, input.vehicleId);
  const operationId = randomUUID();
  const claimed = await adminDb.runTransaction(async tx => {
    const current = await tx.get(ref);
    if (input.recheck) await input.recheck(tx);
    if (input.alsoIn && !(await input.alsoIn(tx))) return false;
    if (Number(current.get('pendingUntil') || 0) > Date.now()) throw problem(409, 'Outro comando ainda está em andamento.');
    if (current.get('action') === input.action && current.get('status') === 'sent' && Date.now() - Number(current.get('sentAt') || 0) < 60_000) throw problem(409, 'Este comando já foi enviado recentemente. Aguarde antes de repetir.');
    if (current.get('action') === input.action && current.get('status') === 'unknown' && Date.now() - Number(current.get('failedAt') || 0) < 300_000) throw problem(409, 'Resultado anterior incerto. Aguarde antes de repetir o comando.');
    tx.set(ref, { operationId, action: input.action, status: 'sending', pendingUntil: Date.now() + 30_000, requestedAt: Date.now(), requestedBy: input.userId, role: input.role,
      trackerId: input.trackerId, deviceId: input.deviceId, ...(input.scheduled ? { scheduled: true } : {}), ...(input.source ? { source: input.source } : {}) });
    return true;
  });
  return claimed ? { operationId, ref } : null;
}

export interface SendInput {
  tenantId: string; vehicleId: string; trackerId: string; deviceId: number; action: BlockingAction;
  command: BlockingCommandSpec; operationId: string; ref: FirebaseFirestore.DocumentReference; userId: string;
  /** Confere o protocolo depois da reserva (o agendamento faz assim); a tela confere antes, com assertCommandSupported. */
  checkSupport?: boolean; auditExtra?: Record<string, unknown>;
}

/** Envia ao Traccar e fecha a operação (enviado, recusado ou incerto). Em qualquer falha registra e lança o erro original. */
export async function sendClaimed(input: SendInput): Promise<void> {
  try {
    if (input.checkSupport) await assertCommandSupported(input.deviceId, input.command);
    await traccarClient.sendCommand(input.deviceId, input.command.type, input.command.attributes || {});
    await input.ref.update({ status: 'sent', pendingUntil: 0, sentAt: Date.now() });
    await adminDb.collection(`tenants/${input.tenantId}/audit_logs`).add({ userId: input.userId, event: `tracker.${input.action}.sent`, entityId: input.vehicleId, trackerId: input.trackerId, operationId: input.operationId, ...input.auditExtra, timestamp: FieldValue.serverTimestamp() });
  } catch (error: any) {
    const unknown = !(error instanceof TraccarHttpError) && !error?.permanent;
    await input.ref.update({ status: unknown ? 'unknown' : 'failed', pendingUntil: 0, failedAt: Date.now(), error: unknown ? 'Resultado do envio incerto.' : 'Não foi possível enviar o comando.' }).catch(() => undefined);
    await adminDb.collection(`tenants/${input.tenantId}/audit_logs`).add({ userId: input.userId, event: unknown ? 'tracker.command.unknown' : 'tracker.command.failed', entityId: input.vehicleId, operationId: input.operationId, ...input.auditExtra, timestamp: FieldValue.serverTimestamp() }).catch(() => undefined);
    throw Object.assign(error, { unknownResult: unknown });
  }
}
