import {
  DEFAULT_GUARDIAN_THRESHOLDS, GUARDIAN_OFFLINE_FLOOR_HOURS, normalizeGuardianThresholds,
  type GuardianTreatment, type GuardianTreatmentStatus,
} from '@ktag/shared';
import type { Client, Company, Tag, Vehicle } from '../types';

/**
 * Regras puras do Guardião 360. O tempo sem comunicar vem da última posição da tag; a ficha de
 * tratativa vem do servidor (PostgreSQL). Nada aqui lê banco nem relógio: o `now` é sempre parâmetro.
 */

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Até este tempo a tag é "recente"; entre isto e o piso de 36 h ela está "atrasada", mas ainda sem ficha. */
export const RECENT_WINDOW_MS = 24 * HOUR_MS;
/** A partir daqui o veículo é considerado offline e entra na fila de tratativa. */
export const OFFLINE_FLOOR_MS = GUARDIAN_OFFLINE_FLOOR_HOURS * HOUR_MS;
/** "Novo hoje": cruzou o piso de 36 h nas últimas 24 h. */
export const NEW_TODAY_WINDOW_MS = OFFLINE_FLOOR_MS + DAY_MS;

export const normalizeThresholds = normalizeGuardianThresholds;
export const DEFAULT_THRESHOLDS = DEFAULT_GUARDIAN_THRESHOLDS;

export const parseThresholds = (text: string): number[] =>
  normalizeThresholds(text.split(/[,;\s]+/).filter(Boolean).map(Number));

export type BandKind = 'recent' | 'delayed' | 'early' | 'alert' | 'never';

/** Uma faixa da régua. As faixas particionam a base: toda tag cai em exatamente uma. */
export interface GuardianBand {
  id: string;
  label: string;
  kind: BandKind;
  /** Nas faixas de alerta: posição na escala de gravidade, de 0 (âmbar) a 3 (vermelho escuro). */
  severity?: number;
  minDays?: number;
  maxDays?: number;
}

export type GuardianView = 'all' | 'offline' | 'untreated' | 'never' | `band:${string}`;

const dayWord = (count: number) => (count === 1 ? 'dia' : 'dias');
const severityFor = (index: number, count: number) => (count <= 3 ? index + 3 - count : Math.round((index * 3) / (count - 1)));

export function buildBands(thresholds: number[]): GuardianBand[] {
  const limits = normalizeThresholds(thresholds);
  const alerts = limits.map((minDays, index): GuardianBand => {
    const next = limits[index + 1];
    const label = next === undefined
      ? `${minDays} ${dayWord(minDays)} ou mais`
      : next - 1 === minDays ? `${minDays} ${dayWord(minDays)}` : `${minDays} a ${next - 1} dias`;
    return { id: `alert-${minDays}`, label, kind: 'alert', minDays, maxDays: next === undefined ? undefined : next - 1, severity: severityFor(index, limits.length) };
  });
  return [
    { id: 'recent', label: 'Recentes', kind: 'recent' },
    { id: 'delayed', label: 'Atrasadas', kind: 'delayed' },
    { id: 'early', label: `36 h a ${limits[0]} ${dayWord(limits[0])}`, kind: 'early', maxDays: limits[0] - 1 },
    ...alerts,
    { id: 'never', label: 'Nunca comunicaram', kind: 'never' },
  ];
}

const positionTime = (holder: unknown): number | null => {
  const raw = (holder as { lastPosition?: { timestamp?: unknown } | null } | null | undefined)?.lastPosition?.timestamp;
  const value = typeof raw === 'string' ? Date.parse(raw) : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
};

/**
 * Última comunicação do veículo (ms) ou null quando nunca comunicou. O veículo guarda a posição promovida
 * da tag/rastreador (mesma fonte do dashboard); a posição da própria tag complementa se for mais nova.
 */
export function lastSeenOf(vehicle: unknown, tag?: unknown): number | null {
  const times = [positionTime(vehicle), positionTime(tag)].filter((value): value is number => value !== null);
  return times.length ? Math.max(...times) : null;
}

/** Veículos fora de operação não entram na fila (roubados são tratados no Centro de Segurança). */
export const isMonitoredVehicle = (vehicle: Pick<Vehicle, 'status'>): boolean => vehicle.status !== 'stolen';

function bandFor(bands: GuardianBand[], ageMs: number | null): GuardianBand {
  const byId = (id: string) => bands.find(band => band.id === id)!;
  if (ageMs === null) return byId('never');
  if (ageMs <= RECENT_WINDOW_MS) return byId('recent');
  if (ageMs < OFFLINE_FLOOR_MS) return byId('delayed');
  const days = Math.floor(ageMs / DAY_MS);
  const alert = bands.find(band => band.kind === 'alert' && days >= band.minDays! && (band.maxDays === undefined || days <= band.maxDays));
  return alert || byId('early');
}

export type TreatmentState =
  /** Offline e sem ficha aberta. */
  | 'untreated'
  /** Offline com ficha aberta. */
  | 'in_treatment'
  /** Tem ficha aberta, mas a tag voltou a comunicar: falta a equipe confirmar a análise. */
  | 'pending_review'
  /** Em dia, sem ficha aberta. */
  | 'ok';

export interface GuardianRow {
  vehicle: Vehicle;
  /** Ausente quando o veículo só tem rastreador. */
  tag?: Tag;
  equipment: 'tag' | 'tracker';
  client?: Client;
  company?: Company;
  /** Timestamp da última comunicação; null quando nunca comunicou. */
  lastSeenAt: number | null;
  ageMs: number | null;
  days: number | null;
  band: GuardianBand;
  /** Offline: nunca comunicou ou passou do piso de 36 h. */
  offline: boolean;
  identifier: string;
  treatment: GuardianTreatment | null;
  state: TreatmentState;
  /** Offline que cruzou as 36 h nas últimas 24 h e ainda não tem ficha. */
  newToday: boolean;
}

/** Ficha "aberta" é qualquer uma que não esteja resolvida. */
export const isOpenTreatment = (treatment: GuardianTreatment | null | undefined): treatment is GuardianTreatment =>
  Boolean(treatment && treatment.status !== 'resolved');

export function treatmentStateOf(offline: boolean, treatment: GuardianTreatment | null): TreatmentState {
  const open = isOpenTreatment(treatment);
  if (open && offline) return 'in_treatment';
  if (open && !offline) return 'pending_review';
  return offline ? 'untreated' : 'ok';
}

/** Linhas da base monitorada (um veículo com tag ou rastreador por linha): nunca comunicou primeiro, depois quem está calado há mais tempo. */
export function buildGuardianRows(
  vehicles: Vehicle[], tags: Tag[], clients: Client[], companies: Company[],
  treatments: GuardianTreatment[], thresholds: number[], now = Date.now(),
): GuardianRow[] {
  const bands = buildBands(thresholds);
  const tagById = new Map(tags.map(tag => [tag.id, tag]));
  const clientById = new Map(clients.map(client => [client.id, client]));
  const companyById = new Map(companies.map(company => [company.id, company]));
  // Uma ficha por veículo: a aberta tem prioridade; senão a resolvida mais recente.
  const treatmentByVehicle = new Map<string, GuardianTreatment>();
  for (const treatment of treatments) {
    const current = treatmentByVehicle.get(treatment.vehicleId);
    if (!current) { treatmentByVehicle.set(treatment.vehicleId, treatment); continue; }
    const better = isOpenTreatment(treatment) !== isOpenTreatment(current) ? isOpenTreatment(treatment) : treatment.openedAt > current.openedAt;
    if (better) treatmentByVehicle.set(treatment.vehicleId, treatment);
  }

  const rows: GuardianRow[] = [];
  for (const vehicle of vehicles) {
    if (!(vehicle.tagId || vehicle.trackerId) || !isMonitoredVehicle(vehicle)) continue;
    const tag = vehicle.tagId ? tagById.get(vehicle.tagId) : undefined;
    const lastSeenAt = lastSeenOf(vehicle, tag);
    const ageMs = lastSeenAt === null ? null : Math.max(0, now - lastSeenAt);
    const offline = ageMs === null || ageMs >= OFFLINE_FLOOR_MS;
    const treatment = treatmentByVehicle.get(vehicle.id) || null;
    const state = treatmentStateOf(offline, treatment);
    rows.push({
      vehicle, tag, equipment: vehicle.tagId ? 'tag' : 'tracker',
      client: vehicle.clientId ? clientById.get(vehicle.clientId) : undefined,
      company: vehicle.companyId ? companyById.get(vehicle.companyId) : undefined,
      lastSeenAt, ageMs,
      days: ageMs === null ? null : Math.floor(ageMs / DAY_MS),
      band: bandFor(bands, ageMs),
      offline,
      identifier: tag?.imei || tag?.accessoryId || tag?.traqcareId || '',
      treatment, state,
      newToday: state === 'untreated' && ageMs !== null && ageMs < NEW_TODAY_WINDOW_MS,
    });
  }
  return rows.sort((a, b) => {
    if (a.lastSeenAt === null && b.lastSeenAt === null) return String(a.vehicle.plate).localeCompare(String(b.vehicle.plate));
    if (a.lastSeenAt === null) return -1;
    if (b.lastSeenAt === null) return 1;
    return a.lastSeenAt - b.lastSeenAt;
  });
}

export interface GuardianStats {
  total: number;
  online: number;
  offline: number;
  never: number;
  untreated: number;
  inTreatment: number;
  pendingReview: number;
  newToday: number;
  offlinePercent: number;
  bands: Array<{ band: GuardianBand; count: number }>;
}

export function guardianStats(rows: GuardianRow[], thresholds: number[]): GuardianStats {
  const bands = buildBands(thresholds);
  const counts = new Map<string, number>();
  const stats = { offline: 0, never: 0, untreated: 0, inTreatment: 0, pendingReview: 0, newToday: 0 };
  for (const row of rows) {
    counts.set(row.band.id, (counts.get(row.band.id) || 0) + 1);
    if (row.offline) stats.offline += 1;
    if (row.band.kind === 'never') stats.never += 1;
    if (row.state === 'untreated') stats.untreated += 1;
    if (row.state === 'in_treatment') stats.inTreatment += 1;
    if (row.state === 'pending_review') stats.pendingReview += 1;
    if (row.newToday) stats.newToday += 1;
  }
  return {
    total: rows.length,
    online: rows.length - stats.offline,
    ...stats,
    offlinePercent: rows.length ? (stats.offline / rows.length) * 100 : 0,
    bands: bands.map(band => ({ band, count: counts.get(band.id) || 0 })),
  };
}

export function matchesView(row: GuardianRow, view: GuardianView): boolean {
  if (view === 'all') return true;
  if (view === 'offline') return row.offline;
  if (view === 'untreated') return row.state === 'untreated';
  if (view === 'never') return row.band.kind === 'never';
  return row.band.id === view.slice('band:'.length);
}

const fold = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Busca sem acento e com placa em qualquer grafia: "abc-1d23" encontra "ABC1D23". */
export function matchesSearch(row: GuardianRow, search: string): boolean {
  const query = fold(search).trim();
  if (!query) return true;
  const compact = query.replace(/[^a-z0-9]/g, '');
  const fields = [row.tag?.name, row.tag?.imei, row.tag?.accessoryId, row.tag?.traqcareId, row.vehicle.plate, row.vehicle.model, row.client?.name, row.company?.name].map(fold);
  return fields.some(field => field.includes(query) || (compact.length > 0 && field.replace(/[^a-z0-9]/g, '').includes(compact)));
}

export function viewLabel(view: GuardianView, bands: GuardianBand[]): string {
  if (view === 'all') return 'Toda a base';
  if (view === 'offline') return 'Offline (mais de 36 h)';
  if (view === 'untreated') return 'Sem tratativa';
  if (view === 'never') return 'Nunca comunicaram';
  return bands.find(band => band.id === view.slice('band:'.length))?.label || 'Toda a base';
}

/** Tempo sem comunicar em poucas palavras: "12 min", "30 h", "5 dias" ou "Nunca". */
export function silenceLabel(row: Pick<GuardianRow, 'lastSeenAt' | 'ageMs'>): string {
  if (row.lastSeenAt === null || row.ageMs === null) return 'Nunca';
  const age = row.ageMs;
  if (age >= 2 * DAY_MS) { const days = Math.floor(age / DAY_MS); return `${days.toLocaleString('pt-BR')} ${dayWord(days)}`; }
  if (age >= HOUR_MS) return `${Math.floor(age / HOUR_MS)} h`;
  return `${Math.floor(age / MIN_MS)} min`;
}

/** Duração por extenso para a ficha: "5 dias e 9 h", "30 h", "Nunca comunicou". */
export function outageLabel(row: Pick<GuardianRow, 'lastSeenAt' | 'ageMs'>): string {
  if (row.lastSeenAt === null || row.ageMs === null) return 'Nunca comunicou';
  const age = row.ageMs;
  const days = Math.floor(age / DAY_MS);
  const hours = Math.floor((age % DAY_MS) / HOUR_MS);
  if (days >= 1) return hours ? `${days} ${dayWord(days)} e ${hours} h` : `${days} ${dayWord(days)}`;
  if (hours >= 1) return `${hours} h`;
  return `${Math.floor(age / MIN_MS)} min`;
}

/** Filas da central de tratativas. Uma linha pode aparecer em mais de uma fila (ex.: novo hoje e sem tratativa). */
export interface GuardianQueues {
  newToday: GuardianRow[];
  untreated: GuardianRow[];
  inTreatment: GuardianRow[];
  pendingReview: GuardianRow[];
  /** Fichas resolvidas nos últimos 7 dias, para conferência. */
  reconnected: GuardianTreatment[];
}

export function buildQueues(rows: GuardianRow[], treatments: GuardianTreatment[], now = Date.now()): GuardianQueues {
  const sevenDaysAgo = now - 7 * DAY_MS;
  const bySilence = (a: GuardianRow, b: GuardianRow) => (b.ageMs ?? Infinity) - (a.ageMs ?? Infinity);
  return {
    newToday: rows.filter(row => row.newToday).sort(bySilence),
    untreated: rows.filter(row => row.state === 'untreated').sort(bySilence),
    inTreatment: rows.filter(row => row.state === 'in_treatment').sort(bySilence),
    pendingReview: rows.filter(row => row.state === 'pending_review'),
    reconnected: treatments
      .filter(item => item.status === 'resolved' && (item.resolvedAt ?? 0) >= sevenDaysAgo)
      .sort((a, b) => (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0)),
  };
}

export const percentLabel = (value: number) => `${value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** Cabeçalhos e valores da planilha de exportação (Excel). */
export function guardianExportRows(rows: GuardianRow[], stateLabel: (row: GuardianRow) => string, now = Date.now()) {
  return rows.map(row => ({
    Placa: row.vehicle.plate,
    Modelo: row.vehicle.model || '',
    Cliente: row.client?.name || '',
    Empresa: row.company?.name || '',
    Identificador: row.identifier,
    Faixa: row.band.label,
    'Última comunicação': row.lastSeenAt ? new Date(row.lastSeenAt) : 'Nunca',
    'Tempo sem comunicar': outageLabel(row),
    'Dias sem comunicar': row.days ?? '',
    Situação: stateLabel(row),
    Responsável: row.treatment?.assignedToName || '',
    'Ficha aberta em': row.treatment && row.treatment.status !== 'resolved' ? new Date(row.treatment.openedAt) : '',
    Gerado: new Date(now),
  }));
}

/** Colunas do Kanban: o processo da tratativa, da detecção à resolução. */
export type KanbanColumnId = 'untreated' | GuardianTreatmentStatus | 'review';

export interface KanbanColumn {
  id: KanbanColumnId;
  title: string;
  hint: string;
  rows: GuardianRow[];
  /** Fichas resolvidas recentemente (só na coluna "resolved"). */
  resolved?: GuardianTreatment[];
}

export const KANBAN_ORDER: KanbanColumnId[] = ['untreated', 'pending', 'contacting', 'awaiting_client', 'scheduled', 'no_contact', 'review', 'resolved'];

const KANBAN_TEXT: Record<KanbanColumnId, { title: string; hint: string }> = {
  untreated: { title: 'Sem tratativa', hint: 'Offline há 36 h ou mais, sem ficha' },
  pending: { title: 'Pendente', hint: 'Ficha aberta, aguardando o primeiro contato' },
  contacting: { title: 'Em contato', hint: 'Falando com o cliente' },
  awaiting_client: { title: 'Aguardando cliente', hint: 'O cliente ficou de resolver' },
  scheduled: { title: 'Agendado', hint: 'Serviço técnico marcado' },
  no_contact: { title: 'Sem contato', hint: 'Cliente não atendeu' },
  review: { title: 'Análise pendente', hint: 'Voltou a comunicar; falta confirmar' },
  resolved: { title: 'Resolvido', hint: 'Últimos 7 dias' },
};

export function buildKanban(rows: GuardianRow[], treatments: GuardianTreatment[], now = Date.now()): KanbanColumn[] {
  const sevenDaysAgo = now - 7 * DAY_MS;
  const byAge = (a: GuardianRow, b: GuardianRow) => (b.ageMs ?? Infinity) - (a.ageMs ?? Infinity);
  const offlineIds = new Set(rows.filter(row => row.state === 'untreated').map(row => row.vehicle.id));
  return KANBAN_ORDER.map(id => {
    const text = KANBAN_TEXT[id];
    if (id === 'untreated') return { id, ...text, rows: rows.filter(row => row.state === 'untreated').sort(byAge) };
    if (id === 'review') return { id, ...text, rows: rows.filter(row => row.state === 'pending_review').sort(byAge) };
    if (id === 'resolved') {
      return {
        id, ...text, rows: [],
        // Quem voltou a ficar offline sem ficha já está em "Sem tratativa": não aparece nas duas colunas.
        resolved: treatments.filter(item => item.status === 'resolved' && (item.resolvedAt ?? 0) >= sevenDaysAgo && !offlineIds.has(item.vehicleId)).sort((a, b) => (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0)),
      };
    }
    return { id, ...text, rows: rows.filter(row => row.state === 'in_treatment' && row.treatment?.status === id).sort(byAge) };
  });
}

export type KanbanMove =
  | { kind: 'open'; status: GuardianTreatmentStatus }
  | { kind: 'status'; status: GuardianTreatmentStatus }
  | { kind: 'confirm' }
  | { kind: 'reopen'; status: GuardianTreatmentStatus };

/**
 * Para onde um cartão pode ir. Sem tratativa e Análise pendente são colunas calculadas (dependem da
 * comunicação da tag), então nenhum cartão é arrastado para elas. Quem está em Análise pendente já
 * voltou a comunicar: a única saída é confirmar a reconexão (Resolvido); mudar a etapa não o tiraria dali.
 */
export function kanbanMove(from: KanbanColumnId, to: KanbanColumnId, context: { offline?: boolean } = {}): KanbanMove | null {
  if (from === to || to === 'untreated' || to === 'review') return null;
  if (from === 'review') return to === 'resolved' ? { kind: 'confirm' } : null;
  if (from === 'untreated') return to === 'resolved' ? null : { kind: 'open', status: to };
  // Resolver com o veículo ainda offline o devolveria para "Sem tratativa": só se encerra depois que a tag volta (Análise pendente).
  if (to === 'resolved') return context.offline ? null : { kind: 'status', status: 'resolved' };
  if (from === 'resolved') return { kind: 'reopen', status: to };
  return { kind: 'status', status: to };
}
