-- Centro de Segurança (Monitora 360): ocorrências de furto/roubo, timeline,
-- rota de recuperação e links de monitoramento. Todas as tabelas são por tenant;
-- o isolamento é aplicado pelos repositórios (WHERE tenant_id = $1).

CREATE TABLE IF NOT EXISTS security_incidents (
  tenant_id text NOT NULL,
  id text NOT NULL,
  vehicle_id text,
  vehicle_plate text NOT NULL,
  vehicle_model text,
  plate_hash text,
  client_id text,
  client_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  company_id text,
  company_name text,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('ktag', 'sga', 'manual')),
  tag_id text,
  has_tracker boolean NOT NULL DEFAULT false,
  has_tag boolean NOT NULL DEFAULT false,
  type text NOT NULL CHECK (type IN ('theft', 'robbery')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'recovered', 'lost', 'cancelled')),
  occurred_at timestamptz NOT NULL,
  occurrence_lat double precision CHECK (occurrence_lat IS NULL OR occurrence_lat BETWEEN -90 AND 90),
  occurrence_lon double precision CHECK (occurrence_lon IS NULL OR occurrence_lon BETWEEN -180 AND 180),
  occurrence_address text,
  neighborhood text,
  city text,
  state text,
  last_lat double precision,
  last_lon double precision,
  last_address text,
  last_position_at timestamptz,
  police_report text,
  notes text,
  stolen_value numeric(14, 2),
  recovered_value numeric(14, 2),
  value_source text CHECK (value_source IS NULL OR value_source IN ('sga', 'ktag', 'manual')),
  recovered_at timestamptz,
  lost_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text,
  cancellation_reason text,
  vehicle_status_before text,
  last_analyzed_at timestamptz,
  interest_point_count integer NOT NULL DEFAULT 0,
  last_location_notified_at timestamptz,
  created_by text,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS security_incidents_status_idx ON security_incidents (tenant_id, status);
CREATE INDEX IF NOT EXISTS security_incidents_occurred_idx ON security_incidents (tenant_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS security_incidents_vehicle_idx ON security_incidents (tenant_id, vehicle_id);
-- No máximo uma ocorrência aberta por placa em cada tenant.
CREATE UNIQUE INDEX IF NOT EXISTS security_incidents_one_open_per_plate
  ON security_incidents (tenant_id, vehicle_plate) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS security_incident_events (
  tenant_id text NOT NULL,
  id text NOT NULL,
  incident_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'edited', 'status_changed', 'cancelled', 'analysis_updated', 'link_created', 'link_revoked')),
  actor_id text,
  actor_name text,
  from_status text,
  to_status text,
  reason text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS security_incident_events_incident_idx
  ON security_incident_events (tenant_id, incident_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS security_incident_locations (
  tenant_id text NOT NULL,
  incident_id text NOT NULL,
  captured_at timestamptz NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  address text,
  PRIMARY KEY (tenant_id, incident_id, captured_at)
);

CREATE TABLE IF NOT EXISTS security_interest_points (
  tenant_id text NOT NULL,
  id text NOT NULL,
  incident_id text NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  radius_meters integer NOT NULL DEFAULT 75,
  point_count integer NOT NULL DEFAULT 0,
  visit_count integer NOT NULL DEFAULT 0,
  total_dwell_ms bigint NOT NULL DEFAULT 0,
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  address text,
  score integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS security_interest_points_incident_idx
  ON security_interest_points (tenant_id, incident_id, score DESC);

-- Links públicos de monitoramento. Só o hash do token fica no banco; o token em
-- texto aparece uma única vez, na criação.
CREATE TABLE IF NOT EXISTS tracking_links (
  tenant_id text NOT NULL,
  id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('incident', 'vehicle')),
  incident_id text,
  vehicle_id text,
  vehicle_plate text,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_access_at timestamptz,
  access_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, id),
  CHECK ((kind = 'incident' AND incident_id IS NOT NULL) OR (kind = 'vehicle' AND vehicle_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS tracking_links_token_hash_idx ON tracking_links (token_hash);
CREATE INDEX IF NOT EXISTS tracking_links_incident_idx ON tracking_links (tenant_id, incident_id);
