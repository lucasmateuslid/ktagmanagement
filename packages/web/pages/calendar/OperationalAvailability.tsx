import React from 'react';
import { CalendarClock, MapPin, Search, ShieldCheck } from 'lucide-react';
import { zonedNow } from '@ktag/shared';
import { Button, Field, Input } from '../../components/ui';
import { LocationPicker } from '../../components/LocationPicker';
import { SchedulingApiError, schedulingApi, type SalesAvailability } from '../../services/schedulingApi';
import { cn } from '../../lib/utils';
import { useSchedulingContext } from '../../hooks/useSchedulingContext';
import { formatBr } from './dates';

const STATUS_CARD: Record<string, string> = {
  AVAILABLE: 'border-emerald-200 bg-emerald-500/5 dark:border-emerald-900',
  ATTENTION: 'border-yellow-300 bg-yellow-500/5 dark:border-yellow-900',
  CONDITIONAL: 'border-violet-200 bg-violet-500/5 dark:border-violet-900',
};
const statusText = (status: string, available: number) =>
  status === 'AVAILABLE' ? `${available} vaga${available === 1 ? '' : 's'}`
    : status === 'ATTENTION' ? `${available} vaga${available === 1 ? '' : 's'} com atenção`
      : status === 'CONDITIONAL' ? 'Vaga condicional' : 'Sem disponibilidade';

/** Consulta de janelas livres por data e endereço (resposta rápida para Vendas), pela API de agenda. */
export const OperationalAvailability: React.FC = () => {
  const { config, regions } = useSchedulingContext();
  const [date, setDate] = React.useState(() => zonedNow(Date.now(), config.timezone).date);
  const [location, setLocation] = React.useState<{ address: string; lat: number; lng: number } | null>(null);
  const [result, setResult] = React.useState<SalesAvailability | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [routeRequired, setRouteRequired] = React.useState(false);

  const search = async () => {
    if (!location) { setError('Confirme um bairro ou endereço no mapa.'); return; }
    setLoading(true); setError(''); setResult(null); setRouteRequired(false);
    try {
      setResult(await schedulingApi.salesAvailability({ date, days: 1, lat: location.lat, lng: location.lng }));
    } catch (cause) {
      if (cause instanceof SchedulingApiError && cause.code === 'REGION_NOT_FOUND') setRouteRequired(true);
      else if (cause instanceof SchedulingApiError && cause.code === 'NETWORK_ERROR') setError('Não foi possível falar com o servidor de agenda. Verifique a conexão e tente de novo.');
      else setError((cause as Error)?.message || 'Falha ao consultar a capacidade.');
    } finally { setLoading(false); }
  };

  const day = result?.days.find(item => item.date === date) || result?.days[0];
  const next = result?.nextAvailable;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div>
        <div className="flex items-center gap-2 text-primary-600"><CalendarClock size={18} aria-hidden /><span className="m-eyebrow m-eyebrow-accent">Resposta rápida para Vendas</span></div>
        <h2 className="mt-2 font-display text-3xl font-black uppercase tracking-tight text-fg-1">Disponibilidade operacional</h2>
        <p className="mt-1 text-xs font-medium text-fg-2">Consulte capacidade real sem escolher previamente um técnico.</p>
      </div>

      <section className="rounded-3xl border border-line bg-surface p-5 shadow-sm">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Data"><Input type="date" value={date} onChange={event => setDate(event.target.value)} /></Field>
          <div className="rounded-xl border border-line bg-surface-2 px-4 py-3">
            <span className="m-eyebrow">Região automática</span>
            <strong className="mt-2 block text-sm text-fg-1">{result?.region?.name || (regions.length ? 'Será identificada pelo endereço' : 'Identificada pelo endereço')}</strong>
          </div>
        </div>
        <div className="mt-5">
          <div className="m-eyebrow mb-2 flex items-center gap-2"><MapPin size={14} aria-hidden /> Bairro ou endereço exato</div>
          <LocationPicker onLocationSelect={(address, lat, lng) => setLocation({ address, lat, lng })} initialLat={config.mapCenter?.lat} initialLng={config.mapCenter?.lng} />
        </div>
        <Button className="mt-5 w-full" size="lg" onClick={search} loading={loading} disabled={loading}><Search size={15} aria-hidden /> Consultar disponibilidade</Button>
        {error && <p role="alert" className="mt-4 rounded-xl bg-yellow-500/10 p-3 text-xs font-bold text-warning">{error}</p>}
      </section>

      {routeRequired && (
        <section role="status" className="rounded-3xl border border-yellow-300 bg-yellow-500/10 p-5 dark:border-yellow-900">
          <div className="flex items-start gap-3">
            <MapPin aria-hidden className="mt-0.5 shrink-0 text-warning" size={20} />
            <div>
              <h3 className="text-sm font-black uppercase text-warning">Rota sob consulta</h3>
              <p className="mt-2 text-xs font-medium leading-relaxed text-fg-2">Este atendimento está além das regiões operacionais definidas. Não é possível oferecer uma janela de horário agora: a equipe de Agendamento precisará encontrar uma rota disponível, com um tempo maior para retornar a confirmação.</p>
            </div>
          </div>
        </section>
      )}

      {day && (
        <section className="rounded-3xl border border-line bg-surface p-5">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="text-emerald-500" size={18} aria-hidden />
            <div>
              <h3 className="text-sm font-black uppercase text-fg-1">Próximas vagas no calendário</h3>
              <p className="mt-1 text-2xs text-fg-2">Horários livres após considerar capacidade, agendamentos, escalas e bloqueios.</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {day.windows.map(item => (
              <article key={item.code} className={cn('rounded-2xl border p-4', STATUS_CARD[item.status] || 'border-red-200 bg-red-500/5 dark:border-red-900')}>
                <span className="text-2xs font-black text-fg-3">{item.startTime}–{item.endTime}</span>
                <h4 className="mt-1 text-lg font-black text-fg-1">{item.code}</h4>
                <p className="mt-2 text-2xs font-black uppercase text-fg-1">{statusText(item.status, item.available)}</p>
              </article>
            ))}
          </div>
          {next
            ? <p className="mt-5 rounded-xl bg-primary-500/10 p-4 text-xs font-bold text-fg-1">Próxima disponibilidade: {formatBr(next.date)} • {next.windowCode}</p>
            : <p className="mt-5 rounded-xl bg-red-500/10 p-4 text-xs font-bold text-red-600">Sem capacidade operacional encontrada no horizonte configurado.</p>}
        </section>
      )}
    </div>
  );
};

export default OperationalAvailability;
