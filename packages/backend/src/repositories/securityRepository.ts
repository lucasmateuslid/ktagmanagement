import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type {
  TheftSummary, InterestCluster, SecurityIncident, SecurityIncidentEvent, SecurityIncidentSource, SecurityIncidentStatus,
  SecurityIncidentType, SecurityInterestPoint, SecurityRoutePoint,
} from '@ktag/shared';
import { postgres } from '../services/postgres.js';

/**
 * Persistência do Centro de Segurança. Toda consulta é filtrada por tenant_id;
 * o tenant vem sempre do servidor (req.tenantId), nunca do corpo da requisição.
 */

type Row = Record<string, any>;
const ms = (value: unknown): number | null => (value === null || value === undefined ? null : new Date(value as any).getTime());
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const nullable = (value: unknown) => (value === undefined || value === '' ? null : value);

export const normalizePlate = (value: unknown) => String(value ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

export function mapIncident(row: Row): SecurityIncident {
  const snapshot = (row.client_snapshot || {}) as Row;
  const hasOccurrence = row.occurrence_lat !== null && row.occurrence_lon !== null;
  const hasLast = row.last_lat !== null && row.last_lon !== null;
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    vehiclePlate: row.vehicle_plate,
    vehicleModel: row.vehicle_model || '',
    clientId: row.client_id,
    clientName: snapshot.name ? String(snapshot.name) : null,
    companyId: row.company_id,
    companyName: row.company_name,
    source: row.source,
    tagId: row.tag_id,
    hasTracker: Boolean(row.has_tracker),
    hasTag: Boolean(row.has_tag),
    type: row.type,
    status: row.status,
    timestamp: ms(row.occurred_at) as number,
    createdAt: ms(row.created_at) as number,
    updatedAt: ms(row.updated_at) as number,
    occurrenceLocation: hasOccurrence ? {
      lat: Number(row.occurrence_lat), lon: Number(row.occurrence_lon), address: row.occurrence_address || '',
      neighborhood: row.neighborhood || undefined, city: row.city || undefined, state: row.state || undefined,
    } : null,
    location: hasLast ? { lat: Number(row.last_lat), lon: Number(row.last_lon), address: row.last_address || '', at: ms(row.last_position_at) } : null,
    neighborhood: row.neighborhood || undefined,
    city: row.city || undefined,
    state: row.state || undefined,
    policeReport: row.police_report,
    notes: row.notes,
    stolenValue: num(row.stolen_value),
    recoveredValue: num(row.recovered_value),
    valueSource: row.value_source,
    recoveredAt: ms(row.recovered_at),
    lostAt: ms(row.lost_at),
    cancelledAt: ms(row.cancelled_at),
    cancellationReason: row.cancellation_reason,
    lastAnalyzedAt: ms(row.last_analyzed_at),
    interestPointCount: Number(row.interest_point_count || 0),
    createdByName: row.created_by_name,
  };
}

export interface NewIncident {
  vehicleId: string | null;
  vehiclePlate: string;
  vehicleModel: string;
  plateHash?: string | null;
  clientId?: string | null;
  clientSnapshot?: Record<string, unknown>;
  companyId?: string | null;
  companyName?: string | null;
  source: SecurityIncidentSource;
  tagId?: string | null;
  hasTracker?: boolean;
  hasTag?: boolean;
  type: SecurityIncidentType;
  occurredAt: number;
  occurrence?: { lat: number; lon: number; address?: string; neighborhood?: string; city?: string; state?: string } | null;
  last?: { lat: number; lon: number; address?: string; at?: number | null } | null;
  policeReport?: string | null;
  notes?: string | null;
  stolenValue?: number | null;
  valueSource?: 'sga' | 'ktag' | 'manual' | null;
  vehicleStatusBefore?: string | null;
  createdBy: string;
  createdByName: string | null;
}

export class OpenIncidentExistsError extends Error {
  constructor(readonly existingId: string | null) { super('Já existe uma ocorrência aberta para esta placa.'); }
}

export const securityRepository = {
  /** Roubos e furtos por mês nos últimos `months` meses (fuso de Brasília), com meses sem ocorrência zerados. */
  async theftSummary(tenantId: string, months = 6): Promise<TheftSummary> {
    const span = Math.min(24, Math.max(1, Math.floor(months) || 6));
    const local = "date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')";
    const [series, open] = await Promise.all([
      postgres().query(
        `WITH months AS (
           SELECT to_char(m, 'YYYY-MM') AS month
             FROM generate_series(${local} - (($2::int - 1) * interval '1 month'), ${local}, interval '1 month') m
         ), counts AS (
           SELECT to_char(date_trunc('month', occurred_at AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS month,
                  count(*) FILTER (WHERE type = 'theft')::int AS theft,
                  count(*) FILTER (WHERE type = 'robbery')::int AS robbery
             FROM security_incidents
            WHERE tenant_id = $1 AND status <> 'cancelled'
              AND (occurred_at AT TIME ZONE 'America/Sao_Paulo') >= ${local} - (($2::int - 1) * interval '1 month')
            GROUP BY 1
         )
         SELECT m.month, coalesce(c.theft, 0) AS theft, coalesce(c.robbery, 0) AS robbery
           FROM months m LEFT JOIN counts c USING (month) ORDER BY m.month`,
        [tenantId, span],
      ),
      postgres().query(`SELECT count(*)::int AS open FROM security_incidents WHERE tenant_id = $1 AND status = 'open'`, [tenantId]),
    ]);
    const rows = series.rows.map((row: Row) => ({ month: String(row.month), theft: Number(row.theft), robbery: Number(row.robbery) }));
    return { months: rows, total: rows.reduce((sum, row) => sum + row.theft + row.robbery, 0), open: Number(open.rows[0]?.open ?? 0) };
  },

  async list(tenantId: string): Promise<SecurityIncident[]> {
    const { rows } = await postgres().query('SELECT * FROM security_incidents WHERE tenant_id = $1 ORDER BY occurred_at DESC, id DESC LIMIT 5000', [tenantId]);
    return rows.map(mapIncident);
  },

  async get(tenantId: string, id: string): Promise<SecurityIncident | null> {
    const { rows } = await postgres().query('SELECT * FROM security_incidents WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
    return rows[0] ? mapIncident(rows[0]) : null;
  },

  async vehicleStatusBefore(tenantId: string, id: string): Promise<string | null> {
    const { rows } = await postgres().query('SELECT vehicle_status_before FROM security_incidents WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
    return rows[0]?.vehicle_status_before ?? null;
  },

  async listForIncidentLinks(tenantId: string, incidentId: string): Promise<TrackingLinkRecord[]> {
    return trackingLinkRepository.listForIncident(tenantId, incidentId);
  },

  async findOpenByPlate(tenantId: string, plate: string): Promise<SecurityIncident | null> {
    const { rows } = await postgres().query(
      `SELECT * FROM security_incidents WHERE tenant_id = $1 AND vehicle_plate = $2 AND status = 'open' LIMIT 1`,
      [tenantId, normalizePlate(plate)],
    );
    return rows[0] ? mapIncident(rows[0]) : null;
  },

  /** Retorna a ocorrência aberta mais recente do veículo (usado pelo worker de posição). */
  async listOpen(tenantId?: string): Promise<Array<SecurityIncident & { tenantId: string }>> {
    const { rows } = await postgres().query(
      `SELECT * FROM security_incidents WHERE status = 'open' AND ($1::text IS NULL OR tenant_id = $1) ORDER BY occurred_at DESC LIMIT 5000`,
      [tenantId ?? null],
    );
    return rows.map(row => ({ ...mapIncident(row), tenantId: row.tenant_id }));
  },

  async create(tenantId: string, input: NewIncident): Promise<SecurityIncident> {
    const id = randomUUID();
    const plate = normalizePlate(input.vehiclePlate);
    const client = await postgres().connect();
    try {
      await client.query('BEGIN');
      try {
        await client.query(
          `INSERT INTO security_incidents (
             tenant_id, id, vehicle_id, vehicle_plate, vehicle_model, plate_hash, client_id, client_snapshot,
             company_id, company_name, source, tag_id, has_tracker, has_tag, type, status, occurred_at,
             occurrence_lat, occurrence_lon, occurrence_address, neighborhood, city, state,
             last_lat, last_lon, last_address, last_position_at, police_report, notes, stolen_value, value_source,
             vehicle_status_before, created_by, created_by_name)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,'open',to_timestamp($16 / 1000.0),
             $17,$18,$19,$20,$21,$22,$23,$24,$25,to_timestamp($26 / 1000.0),$27,$28,$29,$30,$31,$32,$33)`,
          [
            tenantId, id, nullable(input.vehicleId), plate, input.vehicleModel || '', nullable(input.plateHash), nullable(input.clientId),
            JSON.stringify(input.clientSnapshot || {}), nullable(input.companyId), nullable(input.companyName), input.source,
            nullable(input.tagId), Boolean(input.hasTracker), Boolean(input.hasTag), input.type, input.occurredAt,
            input.occurrence?.lat ?? null, input.occurrence?.lon ?? null, nullable(input.occurrence?.address),
            nullable(input.occurrence?.neighborhood), nullable(input.occurrence?.city), nullable(input.occurrence?.state),
            input.last?.lat ?? null, input.last?.lon ?? null, nullable(input.last?.address), input.last?.at ?? null,
            nullable(input.policeReport), nullable(input.notes), input.stolenValue ?? null, nullable(input.valueSource),
            nullable(input.vehicleStatusBefore), input.createdBy, input.createdByName,
          ],
        );
      } catch (error: any) {
        if (error?.code === '23505') {
          await client.query('ROLLBACK');
          const existing = await securityRepository.findOpenByPlate(tenantId, plate);
          throw new OpenIncidentExistsError(existing?.id ?? null);
        }
        throw error;
      }
      await insertEvent(client, tenantId, { incidentId: id, action: 'created', actorId: input.createdBy, actorName: input.createdByName, toStatus: 'open' });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return (await securityRepository.get(tenantId, id))!;
  },

  async update(tenantId: string, id: string, patch: {
    type?: SecurityIncidentType; occurredAt?: number; policeReport?: string | null; notes?: string | null; stolenValue?: number | null;
  }, actor: { id: string; name: string | null }): Promise<SecurityIncident | null> {
    const sets: string[] = []; const values: unknown[] = [tenantId, id];
    const push = (column: string, value: unknown, cast = '') => { values.push(value); sets.push(`${column} = $${values.length}${cast}`); };
    if (patch.type !== undefined) push('type', patch.type);
    if (patch.occurredAt !== undefined) { values.push(patch.occurredAt); sets.push(`occurred_at = to_timestamp($${values.length} / 1000.0)`); }
    if (patch.policeReport !== undefined) push('police_report', nullable(patch.policeReport));
    if (patch.notes !== undefined) push('notes', nullable(patch.notes));
    if (patch.stolenValue !== undefined) push('stolen_value', patch.stolenValue);
    if (!sets.length) return securityRepository.get(tenantId, id);
    const client = await postgres().connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`UPDATE security_incidents SET ${sets.join(', ')}, updated_at = now() WHERE tenant_id = $1 AND id = $2`, values);
      if (!result.rowCount) { await client.query('ROLLBACK'); return null; }
      await insertEvent(client, tenantId, { incidentId: id, action: 'edited', actorId: actor.id, actorName: actor.name });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return securityRepository.get(tenantId, id);
  },

  /** Altera o status. As regras de negócio (motivo, reabertura) ficam na rota; aqui só a gravação atômica. */
  async setStatus(tenantId: string, id: string, status: Exclude<SecurityIncidentStatus, 'cancelled'>, options: {
    recoveredValue?: number | null; reason?: string | null; actor: { id: string; name: string | null };
  }): Promise<SecurityIncident | null> {
    const client = await postgres().connect();
    try {
      await client.query('BEGIN');
      const current = await client.query('SELECT status FROM security_incidents WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, id]);
      if (!current.rowCount) { await client.query('ROLLBACK'); return null; }
      const from = current.rows[0].status as SecurityIncidentStatus;
      try {
        await client.query(
          `UPDATE security_incidents SET status = $3,
             recovered_at = CASE WHEN $3 = 'recovered' THEN now() ELSE NULL END,
             lost_at = CASE WHEN $3 = 'lost' THEN now() ELSE NULL END,
             recovered_value = CASE WHEN $3 = 'recovered' THEN COALESCE($4::numeric, stolen_value) ELSE NULL END,
             cancelled_at = NULL, cancelled_by = NULL, cancellation_reason = NULL, updated_at = now()
           WHERE tenant_id = $1 AND id = $2`,
          [tenantId, id, status, options.recoveredValue ?? null],
        );
      } catch (error: any) {
        if (error?.code === '23505') { await client.query('ROLLBACK'); throw new OpenIncidentExistsError(null); }
        throw error;
      }
      await insertEvent(client, tenantId, {
        incidentId: id, action: 'status_changed', actorId: options.actor.id, actorName: options.actor.name,
        fromStatus: from, toStatus: status, reason: options.reason ?? null,
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return securityRepository.get(tenantId, id);
  },

  async cancel(tenantId: string, id: string, reason: string, actor: { id: string; name: string | null }): Promise<SecurityIncident | null> {
    const client = await postgres().connect();
    try {
      await client.query('BEGIN');
      const current = await client.query('SELECT status FROM security_incidents WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, id]);
      if (!current.rowCount) { await client.query('ROLLBACK'); return null; }
      await client.query(
        `UPDATE security_incidents SET status = 'cancelled', cancelled_at = now(), cancelled_by = $3, cancellation_reason = $4, updated_at = now()
         WHERE tenant_id = $1 AND id = $2`,
        [tenantId, id, actor.id, reason],
      );
      await client.query(
        `UPDATE tracking_links SET revoked_at = COALESCE(revoked_at, now()) WHERE tenant_id = $1 AND incident_id = $2`,
        [tenantId, id],
      );
      await insertEvent(client, tenantId, {
        incidentId: id, action: 'cancelled', actorId: actor.id, actorName: actor.name,
        fromStatus: current.rows[0].status, toStatus: 'cancelled', reason,
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return securityRepository.get(tenantId, id);
  },

  async remove(tenantId: string, id: string): Promise<boolean> {
    const client = await postgres().connect();
    try {
      await client.query('BEGIN');
      for (const table of ['security_incident_events', 'security_incident_locations', 'security_interest_points']) {
        await client.query(`DELETE FROM ${table} WHERE tenant_id = $1 AND incident_id = $2`, [tenantId, id]);
      }
      await client.query('DELETE FROM tracking_links WHERE tenant_id = $1 AND incident_id = $2', [tenantId, id]);
      const result = await client.query('DELETE FROM security_incidents WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
      await client.query('COMMIT');
      return (result.rowCount || 0) > 0;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  },

  async updateLastPosition(tenantId: string, id: string, position: { lat: number; lon: number; address?: string | null; at: number }, notified = false): Promise<void> {
    await postgres().query(
      `UPDATE security_incidents SET last_lat = $3, last_lon = $4, last_address = COALESCE($5, last_address),
         last_position_at = to_timestamp($6 / 1000.0),
         last_location_notified_at = CASE WHEN $7 THEN now() ELSE last_location_notified_at END, updated_at = now()
       WHERE tenant_id = $1 AND id = $2 AND status = 'open'`,
      [tenantId, id, position.lat, position.lon, nullable(position.address), position.at, notified],
    );
  },

  async events(tenantId: string, incidentId: string, limit = 100): Promise<SecurityIncidentEvent[]> {
    const { rows } = await postgres().query(
      'SELECT * FROM security_incident_events WHERE tenant_id = $1 AND incident_id = $2 ORDER BY occurred_at DESC LIMIT $3',
      [tenantId, incidentId, limit],
    );
    return rows.map(row => ({
      id: row.id, incidentId: row.incident_id, action: row.action, actorId: row.actor_id, actorName: row.actor_name,
      fromStatus: row.from_status, toStatus: row.to_status, reason: row.reason, timestamp: ms(row.occurred_at) as number,
    }));
  },

  async addEvent(tenantId: string, event: EventInput): Promise<void> {
    const client = await postgres().connect();
    try { await insertEvent(client, tenantId, event); } finally { client.release(); }
  },

  async locations(tenantId: string, incidentId: string, limit = 5000): Promise<SecurityRoutePoint[]> {
    const { rows } = await postgres().query(
      'SELECT captured_at, latitude, longitude, address FROM security_incident_locations WHERE tenant_id = $1 AND incident_id = $2 ORDER BY captured_at ASC LIMIT $3',
      [tenantId, incidentId, limit],
    );
    return rows.map(row => ({ lat: Number(row.latitude), lon: Number(row.longitude), timestamp: ms(row.captured_at) as number, address: row.address }));
  },

  async interestPoints(tenantId: string, incidentId: string): Promise<SecurityInterestPoint[]> {
    const { rows } = await postgres().query(
      'SELECT * FROM security_interest_points WHERE tenant_id = $1 AND incident_id = $2 ORDER BY score DESC',
      [tenantId, incidentId],
    );
    return rows.map(row => ({
      id: row.id, incidentId: row.incident_id, lat: Number(row.latitude), lon: Number(row.longitude), radiusMeters: Number(row.radius_meters),
      pointCount: Number(row.point_count), visitCount: Number(row.visit_count), totalDwellMs: Number(row.total_dwell_ms),
      firstSeenAt: ms(row.first_seen_at) as number, lastSeenAt: ms(row.last_seen_at) as number, address: row.address, score: Number(row.score),
    }));
  },

  /** Substitui a rota e os pontos de interesse da análise numa única transação. */
  async saveAnalysis(tenantId: string, incidentId: string, route: SecurityRoutePoint[], clusters: Array<InterestCluster & { address: string | null }>, actor: { id: string; name: string | null }): Promise<void> {
    const client = await postgres().connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM security_incident_locations WHERE tenant_id = $1 AND incident_id = $2', [tenantId, incidentId]);
      for (let start = 0; start < route.length; start += 500) {
        const chunk = route.slice(start, start + 500);
        const params: unknown[] = [tenantId, incidentId];
        const tuples = chunk.map(point => {
          params.push(point.timestamp, point.lat, point.lon, point.address ?? null);
          const base = params.length - 3;
          return `($1, $2, to_timestamp($${base} / 1000.0), $${base + 1}, $${base + 2}, $${base + 3})`;
        });
        await client.query(
          `INSERT INTO security_incident_locations (tenant_id, incident_id, captured_at, latitude, longitude, address)
           VALUES ${tuples.join(',')} ON CONFLICT DO NOTHING`,
          params,
        );
      }
      await client.query('DELETE FROM security_interest_points WHERE tenant_id = $1 AND incident_id = $2', [tenantId, incidentId]);
      for (const cluster of clusters) {
        await client.query(
          `INSERT INTO security_interest_points (tenant_id, id, incident_id, latitude, longitude, radius_meters, point_count, visit_count,
             total_dwell_ms, first_seen_at, last_seen_at, address, score)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10 / 1000.0),to_timestamp($11 / 1000.0),$12,$13)`,
          [tenantId, randomUUID(), incidentId, cluster.lat, cluster.lon, cluster.radiusMeters, cluster.pointCount, cluster.visitCount,
            cluster.totalDwellMs, cluster.firstSeenAt, cluster.lastSeenAt, cluster.address, cluster.score],
        );
      }
      await client.query(
        'UPDATE security_incidents SET last_analyzed_at = now(), interest_point_count = $3, updated_at = now() WHERE tenant_id = $1 AND id = $2',
        [tenantId, incidentId, clusters.length],
      );
      await insertEvent(client, tenantId, { incidentId, action: 'analysis_updated', actorId: actor.id, actorName: actor.name });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  },
};

// ───────────────────────── Links de monitoramento ─────────────────────────

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,160}$/;
export const isValidTokenShape = (token: unknown): token is string => typeof token === 'string' && TOKEN_PATTERN.test(token);

export interface TrackingLinkRecord {
  tenantId: string; id: string; kind: 'incident' | 'vehicle'; incidentId: string | null; vehicleId: string | null;
  vehiclePlate: string | null; expiresAt: number; revokedAt: number | null; createdAt: number; lastAccessAt: number | null; accessCount: number;
}

const mapLink = (row: Row): TrackingLinkRecord => ({
  tenantId: row.tenant_id, id: row.id, kind: row.kind, incidentId: row.incident_id, vehicleId: row.vehicle_id, vehiclePlate: row.vehicle_plate,
  expiresAt: ms(row.expires_at) as number, revokedAt: ms(row.revoked_at), createdAt: ms(row.created_at) as number,
  lastAccessAt: ms(row.last_access_at), accessCount: Number(row.access_count || 0),
});

export const trackingLinkRepository = {
  /** Cria o link e devolve o token em texto uma única vez; só o hash é persistido. */
  async create(tenantId: string, input: {
    kind: 'incident' | 'vehicle'; incidentId?: string | null; vehicleId?: string | null; vehiclePlate?: string | null;
    expiresAt: number; createdBy: string;
  }): Promise<{ link: TrackingLinkRecord; token: string }> {
    const token = randomBytes(24).toString('base64url');
    const id = randomUUID();
    const { rows } = await postgres().query(
      `INSERT INTO tracking_links (tenant_id, id, kind, incident_id, vehicle_id, vehicle_plate, token_hash, expires_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8 / 1000.0),$9) RETURNING *`,
      [tenantId, id, input.kind, nullable(input.incidentId), nullable(input.vehicleId), nullable(input.vehiclePlate), hashToken(token), input.expiresAt, input.createdBy],
    );
    return { link: mapLink(rows[0]), token };
  },

  async listForIncident(tenantId: string, incidentId: string): Promise<TrackingLinkRecord[]> {
    const { rows } = await postgres().query(
      'SELECT * FROM tracking_links WHERE tenant_id = $1 AND incident_id = $2 ORDER BY created_at DESC LIMIT 50', [tenantId, incidentId],
    );
    return rows.map(mapLink);
  },

  async revoke(tenantId: string, linkId: string): Promise<TrackingLinkRecord | null> {
    const { rows } = await postgres().query(
      'UPDATE tracking_links SET revoked_at = COALESCE(revoked_at, now()) WHERE tenant_id = $1 AND id = $2 RETURNING *', [tenantId, linkId],
    );
    return rows[0] ? mapLink(rows[0]) : null;
  },

  /** Resolve o token (global, único) e registra o acesso. Não valida expiração: o chamador decide a resposta. */
  async resolve(token: string): Promise<TrackingLinkRecord | null> {
    const { rows } = await postgres().query(
      `UPDATE tracking_links SET last_access_at = now(), access_count = access_count + 1 WHERE token_hash = $1 RETURNING *`, [hashToken(token)],
    );
    return rows[0] ? mapLink(rows[0]) : null;
  },
};

type EventInput = {
  incidentId: string; action: SecurityIncidentEvent['action']; actorId?: string | null; actorName?: string | null;
  fromStatus?: SecurityIncidentStatus | null; toStatus?: SecurityIncidentStatus | null; reason?: string | null;
};

async function insertEvent(client: PoolClient, tenantId: string, event: EventInput) {
  await client.query(
    `INSERT INTO security_incident_events (tenant_id, id, incident_id, action, actor_id, actor_name, from_status, to_status, reason)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [tenantId, randomUUID(), event.incidentId, event.action, nullable(event.actorId), nullable(event.actorName),
      nullable(event.fromStatus), nullable(event.toStatus), nullable(event.reason)],
  );
}
