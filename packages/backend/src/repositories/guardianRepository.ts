import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  isGuardianCause, isGuardianContactResult, isGuardianStatus, normalizeGuardianActions, normalizeGuardianThresholds,
  type GuardianActions, type GuardianCause, type GuardianEventType, type GuardianSettings, type GuardianTreatment,
  type GuardianTreatmentEvent, type GuardianTreatmentStatus,
} from '@ktag/shared';
import { postgres } from '../services/postgres.js';

/**
 * Persistência do Guardião 360. Toda consulta é filtrada por tenant_id; o tenant vem sempre do
 * servidor (req.tenantId), nunca do corpo da requisição. Responsável e autor são gravados por uid.
 */

type Row = Record<string, any>;
const ms = (value: unknown): number | null => (value === null || value === undefined ? null : new Date(value as any).getTime());
const text = (value: unknown, max: number): string | null => {
  const clean = String(value ?? '').trim().slice(0, max);
  return clean || null;
};

export class OpenTreatmentExistsError extends Error {
  constructor(readonly existingId: string) { super('Já existe uma ficha aberta para este veículo.'); }
}
export class TreatmentNotFoundError extends Error {
  constructor() { super('Ficha de tratativa não encontrada.'); }
}
export class TreatmentValidationError extends Error {}

export interface Actor { id: string; name: string | null }

export interface CreateTreatmentInput {
  vehicleId: string;
  vehiclePlate: string;
  vehicleModel?: string | null;
  tagId?: string | null;
  trackerId?: string | null;
  clientId?: string | null;
  clientName?: string | null;
  companyId?: string | null;
  companyName?: string | null;
  contactPhone?: string | null;
  outageSince?: number | null;
  /** Já assume a ficha para quem abriu. */
  claim?: boolean;
}

export interface UpdateTreatmentInput {
  status?: GuardianTreatmentStatus;
  cause?: GuardianCause | null;
  actions?: Partial<GuardianActions>;
  contactPhone?: string | null;
  notes?: string;
  /** `null` solta a ficha; um uid passa para outra pessoa. */
  assignedTo?: string | null;
  assignedToName?: string | null;
}

export function mapTreatment(row: Row): GuardianTreatment {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    vehiclePlate: row.vehicle_plate,
    vehicleModel: row.vehicle_model,
    tagId: row.tag_id,
    trackerId: row.tracker_id,
    clientId: row.client_id,
    clientName: row.client_name,
    companyId: row.company_id,
    companyName: row.company_name,
    status: row.status,
    cause: row.cause,
    actions: normalizeGuardianActions(row.actions),
    contactPhone: row.contact_phone,
    notes: row.notes || '',
    assignedTo: row.assigned_to,
    assignedToName: row.assigned_to_name,
    outageSince: ms(row.outage_since),
    openedAt: ms(row.opened_at) as number,
    resolvedAt: ms(row.resolved_at),
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    updatedAt: ms(row.updated_at) as number,
  };
}

export function mapEvent(row: Row): GuardianTreatmentEvent {
  return {
    id: row.id,
    treatmentId: row.treatment_id,
    type: row.type,
    actorId: row.actor_id,
    actorName: row.actor_name,
    data: (row.data || {}) as Record<string, unknown>,
    createdAt: ms(row.created_at) as number,
  };
}

async function addEvent(client: PoolClient, tenantId: string, treatmentId: string, type: GuardianEventType, actor: Actor | null, data: Record<string, unknown> = {}) {
  await client.query(
    `INSERT INTO guardian_treatment_events (tenant_id, id, treatment_id, type, actor_id, actor_name, data)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [tenantId, randomUUID(), treatmentId, type, actor?.id ?? null, actor?.name ?? null, JSON.stringify(data)],
  );
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await postgres().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export const guardianRepository = {
  /** Fichas abertas e as resolvidas nos últimos `resolvedWithinDays` dias. */
  async list(tenantId: string, resolvedWithinDays = 30): Promise<GuardianTreatment[]> {
    const { rows } = await postgres().query(
      `SELECT * FROM guardian_treatments
        WHERE tenant_id = $1 AND (status <> 'resolved' OR resolved_at >= now() - ($2 || ' days')::interval)
        ORDER BY updated_at DESC LIMIT 5000`,
      [tenantId, String(resolvedWithinDays)],
    );
    return rows.map(mapTreatment);
  },

  async get(tenantId: string, id: string): Promise<GuardianTreatment | null> {
    const { rows } = await postgres().query('SELECT * FROM guardian_treatments WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
    return rows[0] ? mapTreatment(rows[0]) : null;
  },

  /** Ficha aberta do veículo (a mais recente, se só houver resolvidas devolve a última resolvida). */
  async getForVehicle(tenantId: string, vehicleId: string): Promise<GuardianTreatment | null> {
    const { rows } = await postgres().query(
      `SELECT * FROM guardian_treatments WHERE tenant_id = $1 AND vehicle_id = $2
        ORDER BY (status <> 'resolved') DESC, opened_at DESC LIMIT 1`,
      [tenantId, vehicleId],
    );
    return rows[0] ? mapTreatment(rows[0]) : null;
  },

  async events(tenantId: string, treatmentId: string): Promise<GuardianTreatmentEvent[]> {
    const { rows } = await postgres().query(
      'SELECT * FROM guardian_treatment_events WHERE tenant_id = $1 AND treatment_id = $2 ORDER BY created_at DESC, id LIMIT 500',
      [tenantId, treatmentId],
    );
    return rows.map(mapEvent);
  },

  async create(tenantId: string, input: CreateTreatmentInput, actor: Actor): Promise<GuardianTreatment> {
    const plate = text(input.vehiclePlate, 12);
    if (!input.vehicleId || !plate) throw new TreatmentValidationError('Informe o veículo da ficha.');
    const id = randomUUID();
    try {
      return await inTransaction(async client => {
        const { rows } = await client.query(
          `INSERT INTO guardian_treatments
             (tenant_id, id, vehicle_id, vehicle_plate, vehicle_model, tag_id, tracker_id, client_id, client_name, company_id, company_name,
              contact_phone, outage_since, assigned_to, assigned_to_name, created_by, created_by_name, updated_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, to_timestamp($13::double precision / 1000), $14,$15,$16,$17,$16)
           RETURNING *`,
          [
            tenantId, id, input.vehicleId, plate, text(input.vehicleModel, 120), text(input.tagId, 80), text(input.trackerId, 80),
            text(input.clientId, 80), text(input.clientName, 160), text(input.companyId, 80), text(input.companyName, 160),
            text(input.contactPhone, 40), input.outageSince && input.outageSince > 0 ? input.outageSince : null,
            input.claim ? actor.id : null, input.claim ? actor.name : null, actor.id, actor.name,
          ],
        );
        await addEvent(client, tenantId, id, 'created', actor, { outageSince: input.outageSince ?? null });
        if (input.claim) await addEvent(client, tenantId, id, 'claimed', actor);
        return mapTreatment(rows[0]);
      });
    } catch (error: any) {
      if (error?.code === '23505') {
        const existing = await guardianRepository.getForVehicle(tenantId, input.vehicleId);
        if (existing && existing.status !== 'resolved') throw new OpenTreatmentExistsError(existing.id);
      }
      throw error;
    }
  },

  /** Aplica só os campos enviados e registra um evento para cada mudança real. */
  async update(tenantId: string, id: string, patch: UpdateTreatmentInput, actor: Actor): Promise<GuardianTreatment> {
    try {
      return await guardianRepository.applyUpdate(tenantId, id, patch, actor);
    } catch (error: any) {
      // Reabrir uma ficha resolvida quando o veículo já tem outra aberta bate no índice único.
      if (error?.code === '23505') {
        const current = await guardianRepository.get(tenantId, id);
        const open = current ? await guardianRepository.getForVehicle(tenantId, current.vehicleId) : null;
        if (open && open.id !== id && open.status !== 'resolved') throw new OpenTreatmentExistsError(open.id);
      }
      throw error;
    }
  },

  async applyUpdate(tenantId: string, id: string, patch: UpdateTreatmentInput, actor: Actor): Promise<GuardianTreatment> {
    return inTransaction(async client => {
      const { rows } = await client.query('SELECT * FROM guardian_treatments WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, id]);
      if (!rows[0]) throw new TreatmentNotFoundError();
      const current = mapTreatment(rows[0]);
      const sets: string[] = ['updated_at = now()', 'updated_by = $3'];
      const values: unknown[] = [tenantId, id, actor.id];
      const push = (column: string, value: unknown, cast = '') => { values.push(value); sets.push(`${column} = $${values.length}${cast}`); };
      const events: Array<[GuardianEventType, Record<string, unknown>]> = [];

      if (patch.status !== undefined) {
        if (!isGuardianStatus(patch.status)) throw new TreatmentValidationError('Situação inválida.');
        if (patch.status !== current.status) {
          push('status', patch.status);
          if (patch.status === 'resolved') { sets.push('resolved_at = now()'); events.push(['resolved', { from: current.status }]); }
          else {
            if (current.status === 'resolved') { sets.push('resolved_at = NULL'); events.push(['reopened', { to: patch.status }]); }
            else events.push(['status_changed', { from: current.status, to: patch.status }]);
          }
        }
      }
      if (patch.cause !== undefined) {
        if (patch.cause !== null && !isGuardianCause(patch.cause)) throw new TreatmentValidationError('Causa inválida.');
        if (patch.cause !== current.cause) { push('cause', patch.cause); events.push(['cause_set', { from: current.cause, to: patch.cause }]); }
      }
      if (patch.actions !== undefined) {
        if (patch.actions.contact !== undefined && !isGuardianContactResult(patch.actions.contact)) throw new TreatmentValidationError('Resultado do contato inválido.');
        const merged: GuardianActions = normalizeGuardianActions({ ...current.actions, ...patch.actions });
        if (JSON.stringify(merged) !== JSON.stringify(current.actions)) { push('actions', JSON.stringify(merged), '::jsonb'); events.push(['actions_updated', { from: current.actions, to: merged }]); }
      }
      if (patch.contactPhone !== undefined) {
        const phone = text(patch.contactPhone, 40);
        if (phone !== current.contactPhone) { push('contact_phone', phone); events.push(['contact_updated', { phone }]); }
      }
      if (patch.notes !== undefined) push('notes', String(patch.notes).slice(0, 4000));
      if (patch.assignedTo !== undefined) {
        const assignee = patch.assignedTo === null ? null : text(patch.assignedTo, 128);
        if (assignee !== current.assignedTo) {
          push('assigned_to', assignee);
          push('assigned_to_name', assignee ? text(patch.assignedToName, 160) : null);
          events.push([assignee === actor.id ? 'claimed' : 'assigned', { from: current.assignedTo, to: assignee, toName: assignee ? text(patch.assignedToName, 160) : null }]);
        }
      }

      const updated = await client.query(`UPDATE guardian_treatments SET ${sets.join(', ')} WHERE tenant_id = $1 AND id = $2 RETURNING *`, values);
      for (const [type, data] of events) await addEvent(client, tenantId, id, type, actor, data);
      return mapTreatment(updated.rows[0]);
    });
  },

  async addNote(tenantId: string, id: string, note: string, actor: Actor): Promise<GuardianTreatmentEvent> {
    const clean = text(note, 2000);
    if (!clean) throw new TreatmentValidationError('Escreva a anotação.');
    return inTransaction(async client => {
      const { rows } = await client.query('SELECT 1 FROM guardian_treatments WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, id]);
      if (!rows[0]) throw new TreatmentNotFoundError();
      await client.query('UPDATE guardian_treatments SET updated_at = now(), updated_by = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, id, actor.id]);
      const eventId = randomUUID();
      await client.query(
        `INSERT INTO guardian_treatment_events (tenant_id, id, treatment_id, type, actor_id, actor_name, data) VALUES ($1,$2,$3,'note',$4,$5,$6)`,
        [tenantId, eventId, id, actor.id, actor.name, JSON.stringify({ text: clean })],
      );
      const saved = await client.query('SELECT * FROM guardian_treatment_events WHERE tenant_id = $1 AND id = $2', [tenantId, eventId]);
      return mapEvent(saved.rows[0]);
    });
  },

  /** O equipamento voltou a comunicar: registra o fato na ficha (uma vez por queda) sem resolver. */
  async markReconnected(tenantId: string, id: string, lastSeenAt: number, actor: Actor): Promise<boolean> {
    return inTransaction(async client => {
      const { rows } = await client.query('SELECT status FROM guardian_treatments WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, id]);
      if (!rows[0]) throw new TreatmentNotFoundError();
      if (rows[0].status === 'resolved') return false;
      const seen = await client.query(`SELECT 1 FROM guardian_treatment_events WHERE tenant_id = $1 AND treatment_id = $2 AND type = 'reconnected' LIMIT 1`, [tenantId, id]);
      if (seen.rowCount) return false;
      await addEvent(client, tenantId, id, 'reconnected', actor, { lastSeenAt });
      return true;
    });
  },

  /** A equipe confirmou a análise da reconexão: resolve a ficha. */
  async confirmReview(tenantId: string, id: string, actor: Actor): Promise<GuardianTreatment> {
    return inTransaction(async client => {
      const { rows } = await client.query('SELECT status FROM guardian_treatments WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, id]);
      if (!rows[0]) throw new TreatmentNotFoundError();
      const updated = await client.query(
        `UPDATE guardian_treatments SET status = 'resolved', resolved_at = now(), updated_at = now(), updated_by = $3
          WHERE tenant_id = $1 AND id = $2 RETURNING *`,
        [tenantId, id, actor.id],
      );
      if (rows[0].status !== 'resolved') await addEvent(client, tenantId, id, 'review_confirmed', actor, { from: rows[0].status });
      return mapTreatment(updated.rows[0]);
    });
  },

  async getSettings(tenantId: string): Promise<GuardianSettings> {
    const { rows } = await postgres().query('SELECT thresholds_days FROM guardian_settings WHERE tenant_id = $1', [tenantId]);
    return { thresholdsDays: normalizeGuardianThresholds(rows[0]?.thresholds_days) };
  },

  async saveSettings(tenantId: string, settings: GuardianSettings, actor: Actor): Promise<GuardianSettings> {
    const thresholds = normalizeGuardianThresholds(settings.thresholdsDays);
    await postgres().query(
      `INSERT INTO guardian_settings (tenant_id, thresholds_days, updated_by) VALUES ($1, $2, $3)
       ON CONFLICT (tenant_id) DO UPDATE SET thresholds_days = EXCLUDED.thresholds_days, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [tenantId, thresholds, actor.id],
    );
    return { thresholdsDays: thresholds };
  },
};
