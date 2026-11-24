import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CalendarDays, ChevronLeft, ChevronRight, RotateCcw, RotateCw, Wrench, Search } from 'lucide-react';
import { storage } from '../services/storage';
import { Schedule, Technician, Company } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { TrackingModal } from '../components/TrackingModal';
import { useNotification } from '../contexts/NotificationContext';
import { TechnicianAvailabilityAlert } from '../components/TechnicianAvailabilityAlert';
import { whatsappService } from '../services/whatsappService';
import { Alert, Badge, Button, IconButton, PageContainer, PageHeader, SegmentedControl, Select, Skeleton } from '../components/ui';
import { formatBrDate, parseISODate, toLocalISODate, weekDays } from '../utils/scheduleDates';
import { buildTechnicianWeek } from './schedules/utils/technicianWeek';
import { CALENDAR_STATUSES, eventsByDay, monthCells } from './schedules/utils/calendarGrid';
import { firstName, getDelayState, technicianName } from './schedules/utils/scheduleDomain';
import { cn } from '../lib/utils';

type ViewMode = 'month' | 'week' | 'day' | 'team';

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const HOURS = Array.from({ length: 14 }, (_, i) => i + 7); // 07:00 a 20:00

const ServiceIcon: React.FC<{ type: string }> = ({ type }) =>
  type === 'Instalação' ? <Wrench size={14} aria-hidden /> : type === 'Manutenção' ? <Activity size={14} aria-hidden /> : type === 'Retirada' ? <RotateCcw size={14} aria-hidden /> : <Search size={14} aria-hidden />;
const eventTime = (s: Schedule) => s.confirmedTime || s.preferredTime || '';

interface CalendarProps {
  /** Dentro da Central de agendamentos: sem cabeçalho de página nem modal próprio. */
  embedded?: boolean;
  sourceSchedules?: Schedule[];
  sourceTechnicians?: Technician[];
  sourceCompanies?: Company[];
  onOpenSchedule?: (schedule: Schedule) => void;
}

/** Botão de serviço (semana, dia e equipe): hora, placa, serviço e técnico; borda lateral na cor do técnico. */
const EventButton: React.FC<{ ev: Schedule; technicians: Technician[]; onSelect: (s: Schedule) => void; compact?: boolean }> = ({ ev, technicians, onSelect, compact }) => {
  const tech = technicians.find(t => t.id === ev.technicianId);
  const overdue = getDelayState(ev).isOverdue;
  return (
    <button
      type="button"
      onClick={() => onSelect(ev)}
      style={{ borderLeftColor: tech?.color || undefined }}
      className={cn('flex min-h-12 w-full flex-col gap-0.5 rounded-lg border border-l-4 bg-surface-2 px-3 py-2 text-left transition-colors duration-quick hover:border-line-strong', overdue ? 'border-danger' : 'border-line', !tech?.color && 'border-l-line-strong')}
    >
      <span className="flex items-center justify-between gap-2 text-caption text-fg-2 tabular-nums">
        <span>{eventTime(ev) || 'Sem hora'}</span>
        <ServiceIcon type={ev.serviceType} />
      </span>
      <span className="font-mono text-sm font-semibold text-fg-1">{ev.vehiclePlate}</span>
      {!compact && <span className="truncate text-caption text-fg-2">{ev.serviceType} · {tech ? firstName(tech.name) : 'Sem técnico'}</span>}
      <span className="sr-only">{ev.status}{overdue ? ', atrasado' : ''}</span>
    </button>
  );
};

export const Calendar: React.FC<CalendarProps> = ({ embedded, sourceSchedules, sourceTechnicians, sourceCompanies, onOpenSchedule }) => {
  const { user } = useAuth();
  const { addNotification } = useNotification();
  const [ownSchedules, setOwnSchedules] = useState<Schedule[]>([]);
  const [ownTechnicians, setOwnTechnicians] = useState<Technician[]>([]);
  const [ownCompanies, setOwnCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(!sourceSchedules);
  const [loadError, setLoadError] = useState('');
  const [currentDate, setCurrentDate] = useState(() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; });
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [techFilter, setTechFilter] = useState('all');
  const [selectedSchedule, setSelectedSchedule] = useState<Schedule | null>(null);

  const schedules = sourceSchedules ?? ownSchedules;
  const technicians = sourceTechnicians ?? ownTechnicians;
  const companies = sourceCompanies ?? ownCompanies;
  const open = onOpenSchedule ?? setSelectedSchedule;

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey(k => k + 1), []);

  useEffect(() => {
    if (!user || sourceSchedules) return;
    let cancelled = false;
    const run = async () => {
      try {
        const techs = await storage.getTechnicians();
        let queryId = user.id;
        if (user.role === 'technician' || user.role === 'admin_tecnico') {
          const tech = techs.find(t => t.email?.toLowerCase() === user.email?.toLowerCase());
          if (tech) queryId = tech.id;
        }
        const [sch, comps] = await Promise.all([
          storage.getSchedules((user.role === 'admin' || user.role === 'moderator' || user.role === 'admin_tecnico') ? 'admin' : user.role || 'user', queryId),
          storage.getCompanies(),
        ]);
        if (cancelled) return;
        setOwnSchedules(sch);
        setOwnTechnicians(techs);
        setOwnCompanies(comps);
        setLoadError('');
      } catch {
        if (!cancelled) setLoadError('Não foi possível carregar a agenda. Verifique a conexão e tente de novo.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [user, sourceSchedules, reloadKey]);

  const handleUpdateSchedule = async (updated: Schedule) => {
    try {
      const previous = schedules.find(s => s.id === updated.id);
      await storage.saveSchedule(updated);
      addNotification('success', 'Atualizado', 'Agendamento atualizado com sucesso.');
      if (previous && previous.status !== updated.status && updated.clientPhone) {
        whatsappService.sendMessage(updated.clientPhone, whatsappService.getScheduleStatusMessage(
          firstName(updated.clientName || updated.requesterName), updated.vehiclePlate, updated.status,
          updated.confirmedDate ? `${formatBrDate(updated.confirmedDate)} às ${updated.confirmedTime || 'horário a definir'}` : undefined,
        ));
      }
      reload();
      setSelectedSchedule(updated);
    } catch { addNotification('error', 'Erro', 'Falha ao salvar agendamento.'); }
  };

  const handleDeleteSchedule = async (id: string) => {
    try {
      await storage.deleteSchedule(id);
      addNotification('success', 'Excluído', 'Agendamento removido com sucesso.');
      reload();
      setSelectedSchedule(null);
    } catch { addNotification('error', 'Erro', 'Falha ao excluir agendamento.'); }
  };

  const visible = useMemo(() => schedules.filter(s => techFilter === 'all' || (techFilter === 'none' ? !s.technicianId : s.technicianId === techFilter)), [schedules, techFilter]);
  const byDay = useMemo(() => eventsByDay(visible), [visible]);
  const todayKey = toLocalISODate(new Date());
  const currentKey = toLocalISODate(currentDate);

  const navigate = (direction: -1 | 1) => {
    const next = new Date(currentDate);
    if (viewMode === 'month') { next.setDate(1); next.setMonth(currentDate.getMonth() + direction); }
    else if (viewMode === 'day') next.setDate(currentDate.getDate() + direction);
    else next.setDate(currentDate.getDate() + 7 * direction);
    setCurrentDate(next);
  };

  const goToDay = (dateKey: string) => {
    const d = parseISODate(dateKey);
    if (!d) return;
    setCurrentDate(d);
    setViewMode('day');
  };

  const headerText = (() => {
    if (viewMode === 'day') return currentDate.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    if (viewMode === 'month') return currentDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    const days = weekDays(currentDate);
    const a = days[0], b = days[6];
    return `${a.getDate()} ${a.getMonth() === b.getMonth() ? '' : a.toLocaleDateString('pt-BR', { month: 'short' }) + ' '}a ${b.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  })();

  // Serviços de hoje que começam em menos de 1 h
  const soon = useMemo(() => (byDay.get(todayKey) || []).filter(s => { const m = getDelayState(s).minutesToStart; return m !== null && m >= 0 && m <= 60 && !['Concluída', 'Frustrada'].includes(s.status); }), [byDay, todayKey]);

  const dayLabel = (key: string) => { const d = parseISODate(key); return d ? d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : key; };

  // ---- Mês ----
  const renderMonth = () => {
    const cells = monthCells(currentDate);
    const withEvents = cells.filter(c => c.inMonth && byDay.has(c.date));
    return (
      <>
        <div className="hidden md:block">
          <div className="grid grid-cols-7 border-b border-line bg-surface-2 text-center text-caption text-fg-2">
            {WEEKDAYS.map(w => <div key={w} className="py-2">{w}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {cells.map(({ date, inMonth }) => {
              const list = byDay.get(date) || [];
              const day = Number(date.slice(8));
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => goToDay(date)}
                  aria-label={`${dayLabel(date)}: ${list.length} ${list.length === 1 ? 'serviço' : 'serviços'}. Abrir o dia`}
                  className={cn('flex min-h-28 flex-col gap-1 border-b border-r border-line p-2 text-left transition-colors duration-quick hover:bg-surface-2', !inMonth && 'bg-surface-2/50 text-fg-3')}
                >
                  <span className={cn('inline-flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums', date === todayKey ? 'bg-accent font-semibold text-fg-on-accent' : inMonth ? 'text-fg-1' : 'text-fg-3')}>{day}</span>
                  {list.slice(0, 3).map(ev => (
                    <span key={ev.id} className="flex items-center gap-1.5 truncate text-caption text-fg-1">
                      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-fg-3" style={{ backgroundColor: technicians.find(t => t.id === ev.technicianId)?.color }} />
                      <span className="tabular-nums text-fg-2">{eventTime(ev)}</span>
                      <span className="truncate font-mono">{ev.vehiclePlate}</span>
                    </span>
                  ))}
                  {list.length > 3 && <span className="text-caption text-fg-2">+{list.length - 3} {list.length - 3 === 1 ? 'serviço' : 'serviços'}</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="space-y-2 p-3 md:hidden">
          {withEvents.length === 0 && <p className="px-2 py-8 text-center text-sm text-fg-2">Nenhum serviço neste mês.</p>}
          {withEvents.map(({ date }) => (
            <button key={date} type="button" onClick={() => goToDay(date)} className={cn('flex w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left', date === todayKey ? 'border-accent' : 'border-line')}>
              <span className="flex w-12 shrink-0 flex-col items-center"><span className="text-caption text-fg-2">{WEEKDAYS[(parseISODate(date)!.getDay() + 6) % 7]}</span><span className="text-xl font-semibold tabular-nums text-fg-1">{Number(date.slice(8))}</span></span>
              <span className="min-w-0 flex-1 space-y-0.5">
                {(byDay.get(date) || []).slice(0, 3).map(ev => <span key={ev.id} className="flex gap-2 text-sm"><span className="tabular-nums text-fg-2">{eventTime(ev)}</span><span className="truncate font-mono text-fg-1">{ev.vehiclePlate}</span></span>)}
                {(byDay.get(date) || []).length > 3 && <span className="text-caption text-fg-2">+{(byDay.get(date) || []).length - 3} serviços</span>}
              </span>
              <ChevronRight size={16} aria-hidden className="text-fg-3" />
            </button>
          ))}
        </div>
      </>
    );
  };

  // ---- Semana ----
  const renderWeek = () => {
    const days = weekDays(currentDate).map(toLocalISODate);
    return (
      <div className="grid grid-cols-1 md:grid-cols-7">
        {days.map((key, i) => {
          const list = byDay.get(key) || [];
          return (
            <section key={key} aria-label={dayLabel(key)} className={cn('border-b border-line p-3 md:border-b-0 md:border-r md:last:border-r-0', key === todayKey && 'bg-accent-soft')}>
              <button type="button" onClick={() => goToDay(key)} className="mb-2 flex min-h-10 w-full items-baseline gap-2 rounded-md text-left">
                <span className="text-caption text-fg-2">{WEEKDAYS[i]}</span>
                <span className={cn('text-lg font-semibold tabular-nums', key === todayKey ? 'text-accent' : 'text-fg-1')}>{Number(key.slice(8))}</span>
              </button>
              <div className="space-y-2">
                {list.length === 0 ? <p className="py-2 text-caption text-fg-3">Sem serviços</p> : list.map(ev => <EventButton key={ev.id} ev={ev} technicians={technicians} onSelect={open} compact />)}
              </div>
            </section>
          );
        })}
      </div>
    );
  };

  // ---- Dia ----
  const renderDay = () => {
    const events = byDay.get(currentKey) || [];
    const hourOf = (s: Schedule) => parseInt((eventTime(s) || '').split(':')[0], 10);
    const outside = events.filter(s => Number.isNaN(hourOf(s)) || hourOf(s) < HOURS[0] || hourOf(s) > HOURS[HOURS.length - 1]);
    return (
      <div>
        {events.length === 0 && <p className="px-4 py-8 text-center text-sm text-fg-2">Nenhum serviço neste dia.</p>}
        {outside.length > 0 && (
          <div className="border-b border-line p-3">
            <p className="mb-2 text-caption text-fg-2">Fora do horário comercial ou sem hora</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{outside.map(ev => <EventButton key={ev.id} ev={ev} technicians={technicians} onSelect={open} />)}</div>
          </div>
        )}
        {HOURS.map(hour => {
          const list = events.filter(ev => hourOf(ev) === hour);
          return (
            <div key={hour} className="flex flex-col border-b border-line sm:flex-row">
              <div className="border-b border-line bg-surface-2 px-4 py-2 text-left sm:w-20 sm:shrink-0 sm:border-b-0 sm:border-r sm:text-right"><span className="font-mono text-sm text-fg-2">{String(hour).padStart(2, '0')}:00</span></div>
              <div className={cn('grid flex-1 gap-2 p-2 sm:grid-cols-2 lg:grid-cols-3', list.length === 0 && 'min-h-4 py-0 sm:min-h-12')}>
                {list.map(ev => <EventButton key={ev.id} ev={ev} technicians={technicians} onSelect={open} />)}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // ---- Equipe (grade semanal de técnicos) ----
  const renderTeam = () => {
    const week = buildTechnicianWeek(technicians, visible.filter(s => CALENDAR_STATUSES.includes(s.status)), currentDate);
    if (week.rows.length === 0) return <p className="px-4 py-8 text-center text-sm text-fg-2">Nenhum técnico ativo cadastrado.</p>;
    return (
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- região rolável precisa de foco para uso só com teclado
      <div className="overflow-x-auto" role="region" aria-label="Agenda semanal por técnico; deslize para ver todos os dias" tabIndex={0}>
        <table className="w-full min-w-[56rem] border-collapse text-sm">
          <thead>
            <tr className="bg-surface-2 text-left text-caption text-fg-2">
              <th scope="col" className="sticky left-0 z-sticky w-44 bg-surface-2 px-4 py-2 font-medium">Técnico</th>
              {week.days.map((key, i) => (
                <th key={key} scope="col" className={cn('px-2 py-2 font-medium', key === todayKey && 'text-accent')}>
                  <button type="button" onClick={() => goToDay(key)} className="min-h-10 rounded-md px-1 text-left">{WEEKDAYS[i]} {Number(key.slice(8))}</button>
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {week.rows.map(({ technician, cells, total }) => (
              <tr key={technician.id} className="align-top">
                <th scope="row" className="sticky left-0 z-sticky bg-surface px-4 py-3 text-left font-medium text-fg-1">
                  <span className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-fg-3" style={{ backgroundColor: technician.color }} />{technician.name}</span>
                </th>
                {cells.map(cell => (
                  <td key={cell.date} className={cn('min-w-28 px-2 py-2', cell.date === todayKey && 'bg-accent-soft')}>
                    {cell.unavailable && <Badge tone="neutral" size="xs" className="mb-1">Indisponível</Badge>}
                    <div className="space-y-1">
                      {cell.schedules.map(ev => (
                        <button key={ev.id} type="button" onClick={() => open(ev)} className={cn('flex min-h-10 w-full flex-col rounded-md border bg-surface-2 px-2 py-1 text-left hover:border-line-strong', cell.unavailable ? 'border-danger' : 'border-line')}>
                          <span className="text-caption tabular-nums text-fg-2">{eventTime(ev) || 'Sem hora'}</span>
                          <span className="font-mono text-caption font-semibold text-fg-1">{ev.vehiclePlate}</span>
                        </button>
                      ))}
                    </div>
                  </td>
                ))}
                <td className="px-3 py-3 text-right tabular-nums text-fg-2">{total}</td>
              </tr>
            ))}
            {week.unassigned.some(c => c.schedules.length > 0) && (
              <tr className="align-top">
                <th scope="row" className="sticky left-0 z-sticky bg-surface px-4 py-3 text-left font-medium text-fg-2">Sem técnico</th>
                {week.unassigned.map(cell => (
                  <td key={cell.date} className="min-w-28 px-2 py-2">
                    <div className="space-y-1">{cell.schedules.map(ev => (
                      <button key={ev.id} type="button" onClick={() => open(ev)} className="flex min-h-10 w-full flex-col rounded-md border border-line bg-surface-2 px-2 py-1 text-left hover:border-line-strong">
                        <span className="text-caption tabular-nums text-fg-2">{eventTime(ev) || 'Sem hora'}</span>
                        <span className="font-mono text-caption font-semibold text-fg-1">{ev.vehiclePlate}</span>
                      </button>
                    ))}</div>
                  </td>
                ))}
                <td />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  const body = (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <SegmentedControl<ViewMode>
          aria-label="Modo de visualização"
          value={viewMode}
          onChange={setViewMode}
          className="xl:w-96"
          options={[{ value: 'month', label: 'Mês' }, { value: 'week', label: 'Semana' }, { value: 'day', label: 'Dia' }, { value: 'team', label: 'Equipe' }]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Select id="calendar-tech" className="w-full sm:w-52" value={techFilter} onChange={setTechFilter} options={[{ value: 'all', label: 'Todos os técnicos' }, { value: 'none', label: 'Sem técnico' }, ...technicians.filter(t => t.active).map(t => ({ value: t.id, label: t.name }))]} />
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <Button variant="outline" onClick={() => { const d = new Date(); d.setHours(12, 0, 0, 0); setCurrentDate(d); }}>Hoje</Button>
          <div className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border border-line bg-surface p-1 xl:flex-none">
            <IconButton aria-label="Período anterior" icon={<ChevronLeft size={18} aria-hidden />} onClick={() => navigate(-1)} />
            <span className="min-w-0 flex-1 truncate px-2 text-center text-sm font-medium text-fg-1 first-letter:uppercase xl:w-60 xl:flex-none" aria-live="polite">{headerText}</span>
            <IconButton aria-label="Próximo período" icon={<ChevronRight size={18} aria-hidden />} onClick={() => navigate(1)} />
          </div>
          </div>
        </div>
      </div>

      <ul className="flex flex-wrap gap-2 text-caption text-fg-2" aria-label="Legenda dos serviços">
        {['Instalação', 'Manutenção', 'Retirada', 'Vistoria'].map(type => { return <li key={type} className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface px-3 py-1"><ServiceIcon type={type} />{type}</li>; })}
      </ul>

      {!embedded && <TechnicianAvailabilityAlert technicians={technicians} />}
      {soon.length > 0 && (
        <Alert tone="info" title={`${soon.length} ${soon.length === 1 ? 'serviço começa' : 'serviços começam'} em menos de 1 hora`}>
          {soon.map(s => `${s.vehiclePlate} às ${s.confirmedTime} (${technicianName(technicians, s.technicianId)})`).join(' · ')}
        </Alert>
      )}

      {loading ? <Skeleton h={480} rounded="2xl" aria-busy="true" />
        : loadError ? <Alert tone="danger" title="Falha ao carregar a agenda" action={<Button size="sm" variant="outline" onClick={() => { setLoading(true); reload(); }}><RotateCw size={14} aria-hidden /> Tentar de novo</Button>}>{loadError}</Alert>
        : (
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            {viewMode === 'month' && renderMonth()}
            {viewMode === 'week' && renderWeek()}
            {viewMode === 'day' && renderDay()}
            {viewMode === 'team' && renderTeam()}
          </div>
        )}
    </div>
  );

  if (embedded) return body;

  return (
    <PageContainer className="space-y-2">
      <PageHeader title="Calendário" subtitle="Serviços confirmados por dia, semana e técnico." icon={<CalendarDays size={22} aria-hidden />} />
      {body}
      {selectedSchedule && !onOpenSchedule && (
        <TrackingModal
          schedule={selectedSchedule}
          technicians={technicians}
          companies={companies}
          onClose={() => setSelectedSchedule(null)}
          onUpdate={handleUpdateSchedule}
          onDelete={handleDeleteSchedule}
          currentUser={user}
        />
      )}
    </PageContainer>
  );
};
