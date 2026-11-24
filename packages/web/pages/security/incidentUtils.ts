import type { SecurityIncident, SecurityIncidentStatus, SecurityIncidentType } from '@ktag/shared';

export type BadgeTone = 'accent' | 'emerald' | 'red' | 'blue' | 'neutral';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatMoney = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value) ? '—' : brl.format(value);

export const formatDateTime = (timestamp: number | null | undefined): string =>
  timestamp ? new Date(timestamp).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

export const incidentTypeLabel = (type: SecurityIncidentType) => (type === 'robbery' ? 'Roubo' : 'Furto');

export const incidentStatusMeta = (status: SecurityIncidentStatus): { label: string; tone: BadgeTone } => {
  switch (status) {
    case 'recovered': return { label: 'Recuperado', tone: 'emerald' };
    case 'lost': return { label: 'Perda total', tone: 'accent' };
    case 'cancelled': return { label: 'Cancelado', tone: 'neutral' };
    default: return { label: 'Em aberto', tone: 'red' };
  }
};

const DAY = 86_400_000;
export const daysSince = (timestamp: number, now = Date.now()) => Math.max(0, Math.floor((now - timestamp) / DAY));

/** Urgência de uma ocorrência aberta pelos dias desde o evento. */
export const urgencyOf = (incident: Pick<SecurityIncident, 'timestamp'>, now = Date.now()): { label: string; tone: BadgeTone } | null => {
  const days = daysSince(incident.timestamp, now);
  if (days >= 7) return { label: 'Crítico', tone: 'red' };
  if (days >= 3) return { label: 'Atenção', tone: 'accent' };
  return null;
};

export const normalizePlateInput = (value: string) => value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 7);

/** Texto de busca da lista: placa, modelo, cliente e B.O., sem acento. */
export const incidentSearchText = (incident: SecurityIncident): string =>
  [incident.vehiclePlate, incident.vehicleModel, incident.clientName, incident.policeReport, incident.companyName]
    .filter(Boolean).join(' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const matchesSearch = (incident: SecurityIncident, search: string): boolean => {
  const needle = search.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[-\s]/g, '');
  if (!needle) return true;
  return incidentSearchText(incident).replace(/[-\s]/g, '').includes(needle);
};

export type PeriodKey = '30d' | '90d' | '12m' | 'all';
export const periodStart = (period: PeriodKey, now = Date.now()): number | undefined =>
  period === '30d' ? now - 30 * DAY : period === '90d' ? now - 90 * DAY : period === '12m' ? now - 365 * DAY : undefined;

/** "YYYY-MM-DD" e "HH:mm" locais → epoch ms; vazio usa agora (sem horário assume 12:00). */
export const toTimestamp = (date: string, time: string, now = Date.now()): number => {
  if (!date) return now;
  const parsed = new Date(`${date}T${time || '12:00'}:00`).getTime();
  return Number.isFinite(parsed) ? parsed : now;
};

export const localDateInput = (timestamp = Date.now()) => {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const localTimeInput = (timestamp = Date.now()) => {
  const d = new Date(timestamp);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
