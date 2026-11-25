import { useCallback, useMemo, useState } from 'react';
import { useScheduleHistory } from './useScheduleHistory';
import { Schedule, Technician, User } from '../../../types';
import { useAuth } from '../../../contexts/AuthContext';
import {
  DEFAULT_QUEUE_FILTERS, filterQueueBase, filterQueueStage, isRequestedBy, queueStage, queueTabCounts,
  type QueueFilters, type QueueStage,
} from '../utils/scheduleQueue';

export type AdminTab = QueueStage;

/**
 * Estado e listas da Central. A lógica de filtro é pura (`utils/scheduleQueue.ts`, com testes);
 * aqui só ficam os estados e a escolha da lista conforme o perfil.
 */
export const useScheduleFilters = (
  schedules: Schedule[],
  technicians: Technician[],
  user: User | null,
  now: number,
  initial?: Partial<QueueFilters>,
) => {
  const { isAdmin } = useAuth();
  const isPrivileged = isAdmin || user?.role === 'moderator' || user?.role === 'admin_tecnico';

  const [filters, setFilters] = useState<QueueFilters>({ ...DEFAULT_QUEUE_FILTERS, ...initial });
  const [adminTab, setAdminTab] = useState<AdminTab>('pendentes');
  /** Solicitante e "Minhas solicitações" usam esta alternância (em andamento / histórico). */
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [showMyRequests, setShowMyRequests] = useState(false);

  const setFilter = useCallback(<K extends keyof QueueFilters>(key: K, value: QueueFilters[K]) => setFilters(previous => ({ ...previous, [key]: value })), []);
  const resetFilters = useCallback(() => setFilters(DEFAULT_QUEUE_FILTERS), []);

  const history = useScheduleHistory(schedules, { enabled: isPrivileged, now, filterStartDate: filters.startDate });
  const filterCtx = useMemo(() => ({ userId: user?.id, now, windowStart: history.windowStart }), [user?.id, now, history.windowStart]);
  const base = useMemo(() => filterQueueBase(schedules, filters, filterCtx), [schedules, filters, filterCtx]);

  const filteredList = useMemo(() => {
    const finalStage = (s: Schedule) => queueStage(s) === 'historico';
    const byStatusFilter = (list: Schedule[]) => statusFilter === 'completed' ? list.filter(finalStage) : statusFilter === 'active' ? list.filter(s => !finalStage(s)) : list;

    if (isPrivileged && !showMyRequests) return filterQueueStage(base, adminTab, filters, filterCtx);
    if (isPrivileged) return byStatusFilter(base.filter(s => isRequestedBy(s, user?.id)));
    if (user?.role === 'technician') {
      const techId = technicians.find(t => t.email?.toLowerCase() === user?.email?.toLowerCase())?.id || user?.id;
      return byStatusFilter(base.filter(s => s.technicianId === techId));
    }
    return byStatusFilter(base);
  }, [base, adminTab, filters, filterCtx, isPrivileged, showMyRequests, statusFilter, technicians, user]);

  const tabCounts = useMemo(
    () => (isPrivileged && !showMyRequests ? queueTabCounts(base, filters, filterCtx) : null),
    [base, filters, filterCtx, isPrivileged, showMyRequests],
  );

  return {
    filters, setFilter, resetFilters,
    adminTab, setAdminTab,
    statusFilter, setStatusFilter,
    showMyRequests, setShowMyRequests,
    base, filteredList, tabCounts, isPrivileged, history, windowStart: history.windowStart,
  };
};
