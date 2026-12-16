import { useCallback, useEffect, useState } from 'react';
import { storage } from '../../services/storage';
import { useAuth } from '../../contexts/AuthContext';
import type { Company, Schedule, Technician } from '../../types';

interface Sources {
  sourceSchedules?: Schedule[];
  sourceTechnicians?: Technician[];
  sourceCompanies?: Company[];
}

export interface CalendarSources {
  schedules: Schedule[];
  technicians: Technician[];
  companies: Company[];
  loading: boolean;
  error: string;
  reload: () => void;
}

/**
 * Dados da agenda. Dentro da Central chegam por props; sozinha (rota /calendar) a tela assina os
 * agendamentos em tempo real e lê técnicos e empresas.
 */
export function useCalendarSources({ sourceSchedules, sourceTechnicians, sourceCompanies }: Sources): CalendarSources {
  const { user, isAdmin } = useAuth();
  const shared = sourceSchedules !== undefined && sourceTechnicians !== undefined;
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(!shared);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => { setLoading(true); setError(''); setReloadKey(key => key + 1); }, []);

  useEffect(() => {
    if (shared || !user) return;
    let cancelled = false;
    let unsubscribe = () => {};
    (async () => {
      try {
        const [techs, comps] = await Promise.all([storage.getTechnicians(), storage.getCompanies()]);
        if (cancelled) return;
        setTechnicians(techs);
        setCompanies(comps);
        let queryId = user.technicianId || user.id;
        if (user.role === 'technician' || user.role === 'admin_tecnico') {
          const tech = user.technicianId ? techs.find(item => item.id === user.technicianId) : techs.find(item => item.email?.toLowerCase() === user.email?.toLowerCase());
          if (tech) queryId = tech.id;
        }
        unsubscribe = storage.subscribeToSchedules(
          (isAdmin || user.role === 'moderator' || user.role === 'admin_tecnico') ? 'admin' : (user.role === 'technician' ? 'technician' : 'user'),
          queryId,
          data => { if (!cancelled) { setSchedules(data); setLoading(false); } },
          () => { if (!cancelled) { setError('Sem permissão ou sem conexão para ler os agendamentos. Tente de novo ou fale com o administrador.'); setLoading(false); } },
        );
      } catch {
        if (!cancelled) { setError('Não foi possível carregar a agenda. Verifique a conexão e tente de novo.'); setLoading(false); }
      }
    })();
    return () => { cancelled = true; unsubscribe(); };
  }, [shared, user, isAdmin, reloadKey]);

  return shared
    ? { schedules: sourceSchedules!, technicians: sourceTechnicians!, companies: sourceCompanies ?? companies, loading: false, error: '', reload }
    : { schedules, technicians, companies, loading, error, reload };
}
