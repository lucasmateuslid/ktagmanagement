-- Guardião 360 (Monitora 360): fichas de tratativa dos veículos sem comunicar e
-- configuração das faixas de alerta. Todas as tabelas são por tenant; o isolamento
-- é aplicado pelos repositórios (WHERE tenant_id = $1), como na 002_security.sql.
-- A fonte do "tempo sem comunicar" continua sendo a última posição do equipamento
-- (Firestore/Traccar); aqui só vive o que a equipe registra sobre cada veículo.

CREATE TABLE IF NOT EXISTS guardian_settings (
  tenant_id text PRIMARY KEY,
  thresholds_days integer[] NOT NULL DEFAULT ARRAY[3, 7, 15],
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS guardian_treatments (
  tenant_id text NOT NULL,
  id text NOT NULL,
  vehicle_id text NOT NULL,
  vehicle_plate text NOT NULL,
  vehicle_model text,
  tag_id text,
  tracker_id text,
  client_id text,
  client_name text,
  company_id text,
  company_name text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'contacting', 'awaiting_client', 'scheduled', 'no_contact', 'resolved')),
  cause text
    CHECK (cause IS NULL OR cause IN ('equipment', 'chip_operator', 'client', 'installation', 'vehicle_stopped', 'other')),
  actions jsonb NOT NULL DEFAULT '{"smsSent": false, "maintenanceDone": false, "contact": "not_tried"}'::jsonb,
  contact_phone text,
  notes text NOT NULL DEFAULT '',
  -- Identificador do usuário (uid), não o nome: o nome pode mudar e repetir.
  assigned_to text,
  assigned_to_name text,
  outage_since timestamptz,
  opened_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  created_by text,
  created_by_name text,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS guardian_treatments_status_idx ON guardian_treatments (tenant_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS guardian_treatments_vehicle_idx ON guardian_treatments (tenant_id, vehicle_id);
CREATE INDEX IF NOT EXISTS guardian_treatments_assignee_idx ON guardian_treatments (tenant_id, assigned_to);
-- No máximo uma ficha aberta por veículo em cada tenant.
CREATE UNIQUE INDEX IF NOT EXISTS guardian_one_open_per_vehicle
  ON guardian_treatments (tenant_id, vehicle_id) WHERE status <> 'resolved';

CREATE TABLE IF NOT EXISTS guardian_treatment_events (
  tenant_id text NOT NULL,
  id text NOT NULL,
  treatment_id text NOT NULL,
  type text NOT NULL
    CHECK (type IN ('created', 'note', 'status_changed', 'claimed', 'assigned', 'cause_set', 'actions_updated',
                    'contact_updated', 'reconnected', 'review_confirmed', 'resolved', 'reopened')),
  actor_id text,
  actor_name text,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, treatment_id) REFERENCES guardian_treatments (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS guardian_events_treatment_idx ON guardian_treatment_events (tenant_id, treatment_id, created_at DESC);
