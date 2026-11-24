// Centro de Segurança — tipos e funções puras compartilhadas entre backend
// (mapa de calor, inteligência de recuperação) e web (indicadores).
// Sem imports de express/firebase/pg: precisa entrar no bundle do navegador.
// Origem: ktagmangrlock/utils/securityAnalytics.ts, adaptado ao modelo multi-empresa do Monitora 360.

export type SecurityIncidentType = 'theft' | 'robbery';
export type SecurityIncidentStatus = 'open' | 'recovered' | 'lost' | 'cancelled';
export type SecurityIncidentSource = 'ktag' | 'sga' | 'manual';

export interface SecurityPlace {
  lat: number;
  lon: number;
  address: string;
  neighborhood?: string;
  city?: string;
  state?: string;
}

/** DTO da ocorrência. Datas em epoch ms para facilitar filtros e gráficos no navegador. */
export interface SecurityIncident {
  id: string;
  vehicleId: string | null;
  vehiclePlate: string;
  vehicleModel: string;
  clientId: string | null;
  clientName: string | null;
  companyId: string | null;
  companyName: string | null;
  source: SecurityIncidentSource;
  tagId: string | null;
  hasTracker: boolean;
  hasTag: boolean;
  type: SecurityIncidentType;
  status: SecurityIncidentStatus;
  timestamp: number;
  createdAt: number;
  updatedAt: number;
  occurrenceLocation: SecurityPlace | null;
  /** Última posição conhecida do veículo (atualizada pelo worker enquanto aberto). */
  location: (Pick<SecurityPlace, 'lat' | 'lon' | 'address'> & { at: number | null }) | null;
  neighborhood?: string;
  city?: string;
  state?: string;
  policeReport: string | null;
  notes: string | null;
  stolenValue: number | null;
  recoveredValue: number | null;
  valueSource: 'sga' | 'ktag' | 'manual' | null;
  recoveredAt: number | null;
  lostAt: number | null;
  cancelledAt: number | null;
  cancellationReason: string | null;
  lastAnalyzedAt: number | null;
  interestPointCount: number;
  createdByName: string | null;
}

export interface SecurityIncidentEvent {
  id: string;
  incidentId: string;
  action: 'created' | 'edited' | 'status_changed' | 'cancelled' | 'analysis_updated' | 'link_created' | 'link_revoked';
  actorId: string | null;
  actorName: string | null;
  fromStatus: SecurityIncidentStatus | null;
  toStatus: SecurityIncidentStatus | null;
  reason: string | null;
  timestamp: number;
}

export interface SecurityRoutePoint { lat: number; lon: number; timestamp: number; address?: string | null }

export interface SecurityInterestPoint {
  id: string;
  incidentId: string;
  lat: number;
  lon: number;
  radiusMeters: number;
  pointCount: number;
  visitCount: number;
  totalDwellMs: number;
  firstSeenAt: number;
  lastSeenAt: number;
  address: string | null;
  score: number;
}

// ───────────────────────── Endereço e bairro ─────────────────────────

const NOISE = /^(brasil|brazil|região .*|regi[aã]o .*|\d{5}-?\d{3})$/i;

/** "Bairro, Cidade" a partir dos formatos comuns (Google e Nominatim/Photon). */
export const areaLabel = (address: unknown): string => {
  const raw = String(address ?? '').trim();
  if (!raw) return 'Sem endereço';
  const google = raw.match(/-\s*([^,]+),\s*([^,]+?)\s*-\s*[A-Z]{2}\b/);
  if (google) return `${google[1].trim()}, ${google[2].trim()}`;
  const parts = raw.split(',').map(part => part.trim()).filter(part => part && !NOISE.test(part) && !/^\d+$/.test(part));
  if (parts.length >= 3) return `${parts[1]}, ${parts[2]}`;
  if (parts.length === 2) return parts[1];
  return parts[0] || 'Sem endereço';
};

const plain = (value: unknown): string =>
  String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const STATE_NAMES = new Set([
  'acre', 'alagoas', 'amapa', 'amazonas', 'bahia', 'ceara', 'distrito federal', 'espirito santo', 'goias', 'maranhao', 'mato grosso',
  'mato grosso do sul', 'minas gerais', 'para', 'paraiba', 'parana', 'pernambuco', 'piaui', 'rio de janeiro', 'rio grande do norte',
  'rio grande do sul', 'rondonia', 'roraima', 'santa catarina', 'sao paulo', 'sergipe', 'tocantins',
]);
const STATE_CODES = new Set(['ac', 'al', 'ap', 'am', 'ba', 'ce', 'df', 'es', 'go', 'ma', 'mt', 'ms', 'mg', 'pa', 'pb', 'pr', 'pe', 'pi', 'rj', 'rn', 'rs', 'ro', 'rr', 'sc', 'sp', 'se', 'to']);
const isState = (value: string) => STATE_NAMES.has(plain(value)) || STATE_CODES.has(plain(value));

// Textos que o sistema grava quando não há endereço de verdade.
const SENTINEL = /^(última posição conhecida|ultima posicao conhecida|localização atualizada|localizacao atualizada|lat:|endereço indisponível|endereco indisponivel|coordenadas)/i;
const COORDINATES = /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/;

export const isSentinelAddress = (address: unknown): boolean => {
  const text = String(address ?? '').trim();
  return !text || SENTINEL.test(text) || COORDINATES.test(text);
};

export type AreaParts = { neighborhood?: string; city?: string; state?: string };

const clip = (value: unknown, max = 100): string | undefined => {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, max) : undefined;
};

/** Bairro/cidade/UF a partir da resposta crua de um geocoder (Google, Photon/Geoapify, Nominatim). */
export const neighborhoodFromRaw = (raw: any): AreaParts => {
  if (!raw || typeof raw !== 'object') return {};
  if (Array.isArray(raw.address_components)) {
    const find = (...types: string[]) => raw.address_components.find((component: any) => types.some(type => (component.types || []).includes(type)));
    return {
      neighborhood: clip(find('sublocality_level_1', 'sublocality', 'neighborhood')?.long_name),
      city: clip(find('administrative_area_level_2', 'locality')?.long_name),
      state: clip(find('administrative_area_level_1')?.short_name),
    };
  }
  const source = raw.properties || raw.address || raw;
  return {
    neighborhood: clip(source.district || source.suburb || source.neighbourhood || source.neighborhood || source.city_district || source.quarter || source.locality),
    city: clip(source.city || source.town || source.municipality || source.village),
    state: clip(source.state),
  };
};

const labelOf = (neighborhood?: string, city?: string): string | null =>
  neighborhood ? (city ? `${neighborhood}, ${city}` : neighborhood) : null;

/**
 * Estimativa por texto, sem geocoder. Conservadora: só devolve bairro quando sobram
 * ao menos 3 partes depois de tirar CEP, país, região e estado.
 */
export const estimateAreaFromAddress = (address: unknown): AreaParts => {
  if (isSentinelAddress(address)) return {};
  const raw = String(address).trim();
  const google = raw.match(/-\s*([^,]+),\s*([^,]+?)\s*-\s*[A-Z]{2}\b/);
  if (google) return { neighborhood: clip(google[1]), city: clip(google[2]) };
  const parts = raw.split(',').map(part => part.trim()).filter(part => part && !NOISE.test(part) && !/^\d+[a-z]?$/i.test(part));
  while (parts.length && isState(parts[parts.length - 1])) parts.pop();
  if (parts.length >= 3) return { neighborhood: clip(parts[parts.length - 2]), city: clip(parts[parts.length - 1]) };
  return {};
};

type NeighborhoodSource = Pick<SecurityIncident, 'neighborhood' | 'city' | 'occurrenceLocation' | 'location'>;

/** Rótulo "Bairro, Cidade" da ocorrência, ou null ("Sem bairro"). */
export const neighborhoodOf = (record: NeighborhoodSource): string | null => {
  const place = record.occurrenceLocation;
  const structured = record.neighborhood || place?.neighborhood;
  if (structured) return labelOf(structured, record.city || place?.city);
  const estimated = estimateAreaFromAddress(place?.address ?? record.location?.address);
  return labelOf(estimated.neighborhood, estimated.city);
};

// ───────────────────────── Empresa ─────────────────────────

export const UNKNOWN_COMPANY = 'unknown';
export type CompanyContext = { companies: Array<{ id: string; name: string }> };

/** Cada tenant já é uma empresa; `company` aqui é a regional/filial cadastrada no veículo. */
export const makeCompanyResolver = (context: CompanyContext) => {
  const companies = new Map(context.companies.map(company => [String(company.id), String(company.name || 'Empresa')]));
  return (record: Pick<SecurityIncident, 'companyId' | 'companyName'>): { key: string; label: string } => {
    const id = String(record.companyId ?? '').trim();
    if (id) return { key: id, label: companies.get(id) || record.companyName || 'Empresa' };
    if (record.companyName) return { key: `name:${plain(record.companyName)}`, label: record.companyName };
    return { key: UNKNOWN_COMPANY, label: 'Não identificada' };
  };
};

// ───────────────────────── Tempo de recuperação ─────────────────────────

const MAX_RECOVERY_MS = 2 * 365 * 86_400_000;

/** recoveredAt é o clique do operador, não a recuperação física: só vale se for coerente. */
export const recoveryDurationMs = (record: Pick<SecurityIncident, 'status' | 'timestamp' | 'recoveredAt'>): number | null => {
  if (record.status !== 'recovered') return null;
  const start = Number(record.timestamp), end = Number(record.recoveredAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !record.recoveredAt) return null;
  const duration = end - start;
  return duration >= 0 && duration <= MAX_RECOVERY_MS ? duration : null;
};

export type DurationUnit = 'auto' | 'hours' | 'days';

const oneDecimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const formatDuration = (ms: number | null | undefined, unit: DurationUnit = 'auto'): string => {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return '—';
  if (unit === 'hours') return `${oneDecimal.format(ms / 3_600_000)} h`;
  if (unit === 'days') {
    const days = Math.round(ms / 8_640_000) / 10;
    return `${oneDecimal.format(days)} ${days === 1 ? 'dia' : 'dias'}`;
  }
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} d ${hours % 24} h` : `${days} d`;
};

export const formatPercent = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : `${oneDecimal.format(value)}%`;

// ───────────────────────── Resumo (aba Indicadores) ─────────────────────────

export type IncidentFilters = { from?: number; to?: number; type?: SecurityIncidentType; status?: 'open' | 'recovered' | 'lost' };
export type Share = { key: string; label: string; count: number; pct: number };
export type CompanyStat = Share & { open: number; recovered: number; lost: number; recoveryRate: number | null; meanRecoveryMs: number | null };
export type RecoveryStats = {
  sample: number; excluded: number;
  meanMs: number | null; medianMs: number | null; minMs: number | null; maxMs: number | null;
  byType: Record<SecurityIncidentType, { sample: number; meanMs: number | null }>;
  buckets: Share[];
};
export type TrendPoint = { month: string; label: string; count: number; recovered: number };
export type IncidentSummary = {
  total: number; cancelled: number;
  byType: Share[]; byStatus: Share[]; byCompany: CompanyStat[];
  neighborhoods: Share[]; withNeighborhood: number; neighborhoodCoverage: number;
  trend: TrendPoint[];
  kpis: {
    open: { count: number; value: number };
    recovered: { count: number; value: number };
    lost: { count: number; value: number };
    recoveryRateByCount: number | null;
    recoveryRateByValue: number | null;
  };
  recovery: RecoveryStats;
};

const pct = (count: number, total: number) => (total > 0 ? (count / total) * 100 : 0);
const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export const ONE_HOUR_MS = 3_600_000;
export const ONE_DAY_MS = 86_400_000;
const BUCKETS: Array<{ key: string; label: string; below: number }> = [
  { key: 'd1', label: 'Até 24 h', below: ONE_DAY_MS },
  { key: 'd3', label: '1 a 3 dias', below: 3 * ONE_DAY_MS },
  { key: 'd7', label: '3 a 7 dias', below: 7 * ONE_DAY_MS },
  { key: 'd30', label: '7 a 30 dias', below: 30 * ONE_DAY_MS },
  { key: 'd30p', label: 'Mais de 30 dias', below: Infinity },
];

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthKey = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5)) - 1]}/${key.slice(2, 4)}`;

export const summarizeIncidents = (
  records: SecurityIncident[],
  context: CompanyContext,
  filters: IncidentFilters = {},
  options: { topNeighborhoods?: number; trendMonths?: number } = {},
): IncidentSummary => {
  const resolveCompany = makeCompanyResolver(context);
  // Cancelados saem de todas as contas: são registros desfeitos, não ocorrências.
  const cancelled = records.filter(record => record.status === 'cancelled').length;
  const list = records.filter(record => {
    if (record.status === 'cancelled') return false;
    const at = Number(record.timestamp);
    if (filters.from !== undefined && !(at >= filters.from)) return false;
    if (filters.to !== undefined && !(at <= filters.to)) return false;
    if (filters.type && record.type !== filters.type) return false;
    if (filters.status && record.status !== filters.status) return false;
    return true;
  });
  const total = list.length;

  const share = (key: string, label: string, count: number): Share => ({ key, label, count, pct: pct(count, total) });
  const count = (predicate: (record: SecurityIncident) => boolean) => list.filter(predicate).length;
  const sum = (predicate: (record: SecurityIncident) => boolean, field: 'stolenValue' | 'recoveredValue') =>
    list.filter(predicate).reduce((acc, record) => acc + (Number(record[field]) || 0), 0);

  const byType = [
    share('theft', 'Furto', count(record => record.type !== 'robbery')),
    share('robbery', 'Roubo', count(record => record.type === 'robbery')),
  ];
  const byStatus = [
    share('open', 'Em aberto', count(record => record.status === 'open')),
    share('recovered', 'Recuperado', count(record => record.status === 'recovered')),
    share('lost', 'Perda total', count(record => record.status === 'lost')),
  ];

  const companies = new Map<string, { label: string; records: SecurityIncident[] }>();
  for (const record of list) {
    const company = resolveCompany(record);
    const entry = companies.get(company.key) ?? { label: company.label, records: [] };
    entry.records.push(record);
    companies.set(company.key, entry);
  }
  const byCompany: CompanyStat[] = [...companies.entries()].map(([key, entry]) => {
    const recovered = entry.records.filter(record => record.status === 'recovered');
    const lost = entry.records.filter(record => record.status === 'lost').length;
    return {
      ...share(key, entry.label, entry.records.length),
      open: entry.records.filter(record => record.status === 'open').length,
      recovered: recovered.length, lost,
      recoveryRate: recovered.length + lost > 0 ? pct(recovered.length, recovered.length + lost) : null,
      meanRecoveryMs: mean(recovered.map(recoveryDurationMs).filter((value): value is number => value !== null)),
    };
  }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const areas = new Map<string, number>();
  let withNeighborhood = 0;
  for (const record of list) {
    const label = neighborhoodOf(record);
    if (!label) continue;
    withNeighborhood += 1;
    areas.set(label, (areas.get(label) ?? 0) + 1);
  }
  const neighborhoods = [...areas.entries()]
    .map(([label, value]) => share(label, label, value))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, options.topNeighborhoods ?? 10);

  const months = new Map<string, TrendPoint>();
  for (const record of list) {
    if (!Number.isFinite(Number(record.timestamp))) continue;
    const key = monthKey(Number(record.timestamp));
    const point = months.get(key) ?? { month: key, label: monthLabel(key), count: 0, recovered: 0 };
    point.count += 1;
    if (record.status === 'recovered') point.recovered += 1;
    months.set(key, point);
  }
  const trend = [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-(options.trendMonths ?? 12));

  const recoveredRecords = list.filter(record => record.status === 'recovered');
  const durations = recoveredRecords
    .map(record => ({ record, ms: recoveryDurationMs(record) }))
    .filter((entry): entry is { record: SecurityIncident; ms: number } => entry.ms !== null);
  const values = durations.map(entry => entry.ms);
  const typed = (type: SecurityIncidentType) => {
    const sample = durations.filter(entry => (entry.record.type === 'robbery') === (type === 'robbery')).map(entry => entry.ms);
    return { sample: sample.length, meanMs: mean(sample) };
  };
  const bucketCounts = BUCKETS.map(() => 0);
  for (const value of values) bucketCounts[BUCKETS.findIndex(bucket => value < bucket.below)] += 1;

  const recoveredCount = recoveredRecords.length;
  const lostCount = count(record => record.status === 'lost');
  const closedStolen = sum(record => record.status === 'recovered' || record.status === 'lost', 'stolenValue');
  const recoveredValue = sum(record => record.status === 'recovered', 'recoveredValue');

  return {
    total, cancelled, byType, byStatus, byCompany,
    neighborhoods, withNeighborhood, neighborhoodCoverage: pct(withNeighborhood, total),
    trend,
    kpis: {
      open: { count: count(record => record.status === 'open'), value: sum(record => record.status === 'open', 'stolenValue') },
      recovered: { count: recoveredCount, value: recoveredValue },
      // Perdido = só `lost`. Casos abertos não são prejuízo consumado.
      lost: { count: lostCount, value: sum(record => record.status === 'lost', 'stolenValue') },
      recoveryRateByCount: recoveredCount + lostCount > 0 ? pct(recoveredCount, recoveredCount + lostCount) : null,
      recoveryRateByValue: closedStolen > 0 ? pct(recoveredValue, closedStolen) : null,
    },
    recovery: {
      sample: values.length, excluded: recoveredCount - values.length,
      meanMs: mean(values), medianMs: median(values),
      minMs: values.length ? Math.min(...values) : null, maxMs: values.length ? Math.max(...values) : null,
      byType: { theft: typed('theft'), robbery: typed('robbery') },
      buckets: BUCKETS.map((bucket, index) => ({ key: bucket.key, label: bucket.label, count: bucketCounts[index], pct: pct(bucketCounts[index], values.length) })),
    },
  };
};

// ───────────────────────── Mapa de calor ─────────────────────────

export type HeatmapFilters = IncidentFilters;
export type HeatmapCell = { lat: number; lon: number; count: number; address: string; lastAt: number; incidentIds: string[] };
export type HeatmapArea = { label: string; count: number };
export type HeatmapResult = { points: HeatmapCell[]; areas: HeatmapArea[]; total: number; withoutLocation: number };

// 3 casas decimais ≈ 110 m: junta registros do mesmo quarteirão sem expor o ponto exato.
const GRID_DECIMALS = 3;
const MAX_IDS_PER_CELL = 10;

export const isValidCoordinate = (lat: unknown, lon: unknown): boolean => {
  if (lat === null || lon === null || lat === undefined || lon === undefined || lat === '' || lon === '') return false;
  const la = Number(lat), lo = Number(lon);
  return Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
};

export const aggregateHeatmap = (
  records: Array<Pick<SecurityIncident, 'id' | 'status' | 'type' | 'timestamp' | 'occurrenceLocation' | 'location'>>,
  filters: HeatmapFilters = {},
): HeatmapResult => {
  const cells = new Map<string, HeatmapCell>();
  const areas = new Map<string, number>();
  let total = 0, withoutLocation = 0;
  for (const record of records) {
    if (record.status === 'cancelled') continue;
    const at = Number(record.timestamp);
    if (filters.from !== undefined && !(at >= filters.from)) continue;
    if (filters.to !== undefined && !(at <= filters.to)) continue;
    if (filters.type && record.type !== filters.type) continue;
    if (filters.status && record.status !== filters.status) continue;
    // `location` acompanha o veículo; o local do crime é `occurrenceLocation`.
    const place = record.occurrenceLocation ?? record.location;
    if (!place || !isValidCoordinate(place.lat, place.lon)) { withoutLocation += 1; continue; }
    total += 1;
    const lat = Number(Number(place.lat).toFixed(GRID_DECIMALS));
    const lon = Number(Number(place.lon).toFixed(GRID_DECIMALS));
    const key = `${lat},${lon}`;
    const address = String(place.address || '');
    const cell = cells.get(key) ?? { lat, lon, count: 0, address, lastAt: 0, incidentIds: [] };
    cell.count += 1;
    // O endereço exibido é o do registro mais recente da célula.
    if (at >= cell.lastAt) { cell.lastAt = Number.isFinite(at) ? at : cell.lastAt; if (address) cell.address = address; }
    if (cell.incidentIds.length < MAX_IDS_PER_CELL && record.id) cell.incidentIds.push(String(record.id));
    cells.set(key, cell);
    const label = areaLabel(address);
    areas.set(label, (areas.get(label) ?? 0) + 1);
  }
  return {
    points: [...cells.values()].sort((a, b) => b.count - a.count),
    areas: [...areas.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 15),
    total,
    withoutLocation,
  };
};

/** Aceita YYYY-MM-DD (dia local em -03:00) ou epoch ms. */
export const timestampParam = (value: unknown, endOfDay = false): number | undefined => {
  const raw = String(value ?? '').trim();
  if (!raw) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsed = Date.parse(`${raw}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}-03:00`);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const parseIncidentFilters = (query: Record<string, unknown>): IncidentFilters => ({
  from: timestampParam(query.from),
  to: timestampParam(query.to, true),
  type: query.type === 'theft' || query.type === 'robbery' ? query.type : undefined,
  status: query.status === 'open' || query.status === 'recovered' || query.status === 'lost' ? query.status : undefined,
});

// ───────────────────────── Inteligência de recuperação ─────────────────────────

export const INTEREST_RADIUS_METERS = 75;
export const INTEREST_WINDOW_DAYS = 15;
const VISIT_GAP_MS = 2 * 60 * 60 * 1000;
const DWELL_GAP_CAP_MS = 30 * 60 * 1000;
const MIN_DWELL_MS = 15 * 60 * 1000;
const MIN_VISITS = 2;

export const metersBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => {
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(Number(b.lat) - Number(a.lat));
  const dLon = rad(Number(b.lon) - Number(a.lon));
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(Number(a.lat))) * Math.cos(rad(Number(b.lat))) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

export type InterestCluster = Omit<SecurityInterestPoint, 'id' | 'incidentId' | 'address'>;

/**
 * Agrupa a rota em locais de interesse: cluster guloso de 75 m; uma visita são ≥2 pontos
 * consecutivos dentro do cluster (lacuna > 2 h abre outra visita); permanência soma as
 * lacunas limitadas a 30 min. Mantém o cluster se tiver ≥2 visitas OU ≥15 min de permanência.
 * Geocodificação do endereço fica a cargo do chamador.
 */
export const analyzeInterestPoints = (points: SecurityRoutePoint[]): InterestCluster[] => {
  const ordered = points
    .filter(point => isValidCoordinate(point.lat, point.lon) && Number.isFinite(Number(point.timestamp)))
    .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));

  const clusters: Array<{ lat: number; lon: number; points: SecurityRoutePoint[] }> = [];
  for (const point of ordered) {
    let cluster = clusters.find(item => metersBetween(item, point) <= INTEREST_RADIUS_METERS);
    if (!cluster) { cluster = { lat: Number(point.lat), lon: Number(point.lon), points: [] }; clusters.push(cluster); }
    cluster.points.push(point);
    const size = cluster.points.length;
    cluster.lat += (Number(point.lat) - cluster.lat) / size;
    cluster.lon += (Number(point.lon) - cluster.lon) / size;
  }

  const results: InterestCluster[] = [];
  for (const cluster of clusters) {
    let visits = 0, dwellMs = 0, visitPoints = 0, previousAt = 0, inside = false;
    for (const point of ordered) {
      const isInside = metersBetween(cluster, point) <= INTEREST_RADIUS_METERS;
      const gap = previousAt ? Number(point.timestamp) - previousAt : Infinity;
      if (isInside) {
        if (!inside || gap > VISIT_GAP_MS) { if (visitPoints >= 2) visits += 1; visitPoints = 1; }
        else { visitPoints += 1; dwellMs += Math.min(Math.max(0, gap), DWELL_GAP_CAP_MS); }
      } else if (inside) { if (visitPoints >= 2) visits += 1; visitPoints = 0; }
      inside = isInside; previousAt = Number(point.timestamp);
    }
    if (inside && visitPoints >= 2) visits += 1;
    if (visits < MIN_VISITS && dwellMs < MIN_DWELL_MS) continue;
    const first = cluster.points[0], last = cluster.points[cluster.points.length - 1];
    results.push({
      lat: cluster.lat, lon: cluster.lon, radiusMeters: INTEREST_RADIUS_METERS,
      pointCount: cluster.points.length, visitCount: visits, totalDwellMs: dwellMs,
      firstSeenAt: Number(first.timestamp), lastSeenAt: Number(last.timestamp),
      score: Math.round(visits * 25 + dwellMs / 60_000),
    });
  }
  return results.sort((a, b) => b.score - a.score);
};

/** Últimas posições distintas (células de ≈11 m), da mais recente para trás. */
export const selectRecentRoutePoints = (points: SecurityRoutePoint[], limit = 8): SecurityRoutePoint[] => {
  const seen = new Set<string>();
  const result: SecurityRoutePoint[] = [];
  for (const point of [...points].sort((a, b) => b.timestamp - a.timestamp)) {
    if (!isValidCoordinate(point.lat, point.lon)) continue;
    const key = `${Number(point.lat).toFixed(4)},${Number(point.lon).toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(point);
    if (result.length >= limit) break;
  }
  return result;
};

// ───────────────────────── Consulta de veículo e links ─────────────────────────

export interface SecuritySgaInfo {
  hinovaId: string | null;
  plate: string;
  chassis: string;
  model: string;
  year: string;
  color: string;
  fipeCode: string;
  fipeValue: number | null;
  situation: string | null;
  clientName: string;
  clientPhone: string;
}

export interface SecurityLookupVehicle {
  id: string;
  plate: string;
  model: string;
  status: string;
  clientId: string | null;
  clientName: string | null;
  companyId: string | null;
  companyName: string | null;
  tagId: string | null;
  hasTag: boolean;
  hasTracker: boolean;
  fipeValue: number | null;
  lastPosition: { lat: number; lon: number; timestamp: number; address: string | null } | null;
}

export interface SecurityVehicleLookup {
  plate: string;
  vehicle: SecurityLookupVehicle | null;
  sga: SecuritySgaInfo | null;
  sgaError: { code: string; message: string } | null;
  /** Valor sugerido do sinistro: FIPE do SGA primeiro, depois a FIPE do cadastro do veículo. */
  value: { amount: number; source: 'sga' | 'ktag' } | null;
  openIncident: { id: string; type: SecurityIncidentType; timestamp: number } | null;
  checkedAt: number;
}

export interface TrackingLinkInfo {
  id: string;
  kind: 'incident' | 'vehicle';
  expiresAt: number;
  revokedAt: number | null;
  createdAt: number;
  lastAccessAt: number | null;
  accessCount: number;
  active: boolean;
}

/** Resposta pública do link de monitoramento: somente campos whitelisted. */
export interface PublicTrackingResponse {
  kind: 'incident' | 'vehicle';
  plate: string;
  model: string;
  incidentType: SecurityIncidentType | null;
  status: 'open' | 'recovered' | null;
  location: { lat: number; lon: number; address: string | null; at: number | null } | null;
  expiresAt: number;
  checkedAt: number;
  live: boolean;
}
