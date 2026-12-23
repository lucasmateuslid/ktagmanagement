import { useCallback, useEffect, useRef, useState } from 'react';
import { Tag, Vehicle, Company, VehicleCategory, AppSettings, Schedule, Technician, Client } from '../../../types';
import { storage } from '../../../services/storage';
import { useAuth } from '../../../contexts/AuthContext';

/** Listas lidas por `load`. O nome é o mesmo usado por `lib/readHealth` e por `overviewReadiness`. */
export type DashboardList = 'tags' | 'vehicles' | 'companies' | 'categories' | 'technicians' | 'clients';

/**
 * Dados do cadastro para a visão geral.
 *
 * - Os carregadores de lista não lançam por falha de rede: a saúde de cada leitura fica em `lib/readHealth`.
 *   Se um deles lançar por outro motivo (ex.: decifrar), só aquela lista entra em `listErrors`.
 * - A agenda é uma assinatura e não passa pelo registro de saúde, então este hook devolve o estado dela
 *   (`schedulesLoaded`, `schedulesError` e `schedulesDenied`).
 * - `reload` relê as listas e refaz a assinatura. A anterior é encerrada antes de qualquer espera,
 *   então nunca há duas ativas.
 */
export const useDashboardData = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);

  const [tags, setTags] = useState<Tag[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [listErrors, setListErrors] = useState<DashboardList[]>([]);
  const [schedulesLoaded, setSchedulesLoaded] = useState(false);
  const [schedulesError, setSchedulesError] = useState(false);
  const [schedulesDenied, setSchedulesDenied] = useState(false);

  const unsubscribeRef = useRef<() => void>(() => {});
  const runRef = useRef(0);

  // `run` só muda estado depois de esperar o armazenamento; `reload` limpa o erro da agenda antes.
  const run = useCallback(async () => {
    if (!user) return;
    const runId = ++runRef.current;
    const isCurrent = () => runId === runRef.current;

    unsubscribeRef.current();
    unsubscribeRef.current = () => {};

    try {
      const techsResult = await Promise.allSettled([storage.getTechnicians()]);
      if (!isCurrent()) return;
      const loadedTechs = techsResult[0].status === 'fulfilled' ? techsResult[0].value : [];

      let queryId = user.id;
      if (user.role === 'technician' || user.role === 'admin_tecnico') {
        const tech = user.technicianId
          ? loadedTechs.find(t => t.id === user.technicianId)
          : loadedTechs.find(t => t.email?.toLowerCase() === user.email.toLowerCase());
        if (tech) queryId = tech.id;
      }

      unsubscribeRef.current = storage.subscribeToSchedules(
        (user.role === 'admin' || user.role === 'moderator' || user.role === 'admin_tecnico' ? 'admin' : user.role) || 'user',
        queryId,
        (data) => {
          if (!isCurrent()) return;
          setSchedules(data);
          setSchedulesLoaded(true);
          setSchedulesError(false);
          setSchedulesDenied(false);
        },
        (error) => {
          if (!isCurrent()) return;
          // Sem permissão para a agenda não é falha: o papel simplesmente não a vê (comportamento de hoje).
          if ((error as { code?: unknown } | null)?.code === 'permission-denied') {
            setSchedulesDenied(true);
            return;
          }
          console.error('Falha na assinatura da agenda', error);
          setSchedulesError(true);
        },
      );

      const [tagsR, vehiclesR, companiesR, categoriesR, settingsR, clientsR] = await Promise.allSettled([
        storage.getTags(),
        storage.getVehicles(),
        storage.getCompanies(),
        storage.getCategories(),
        storage.getSettings(),
        storage.getClients(),
      ]);
      if (!isCurrent()) return;

      const failed: DashboardList[] = [];
      if (techsResult[0].status === 'rejected') failed.push('technicians');
      if (tagsR.status === 'fulfilled') setTags(tagsR.value); else failed.push('tags');
      if (vehiclesR.status === 'fulfilled') setVehicles(vehiclesR.value); else failed.push('vehicles');
      if (companiesR.status === 'fulfilled') setCompanies(companiesR.value); else failed.push('companies');
      if (categoriesR.status === 'fulfilled') setCategories(categoriesR.value); else failed.push('categories');
      if (settingsR.status === 'fulfilled') setSettings(settingsR.value);
      if (clientsR.status === 'fulfilled') setClients(clientsR.value); else failed.push('clients');
      setTechnicians(loadedTechs);
      setListErrors(failed);
      if (failed.length) console.error('Falha ao carregar listas do dashboard', failed);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void run();
    return () => {
      runRef.current += 1; // invalida cargas em andamento
      unsubscribeRef.current();
      unsubscribeRef.current = () => {};
    };
  }, [run]);

  const reload = useCallback(async () => {
    setSchedulesError(false);
    setSchedulesDenied(false);
    await run();
  }, [run]);

  return {
    tags,
    vehicles,
    companies,
    categories,
    settings,
    schedules,
    technicians,
    clients,
    loading,
    listErrors,
    schedulesLoaded,
    schedulesError,
    schedulesDenied,
    reload,
  };
};
