import { useCallback, useEffect, useState } from 'react';
import type { SecurityIncident } from '@ktag/shared';
import { securityApi } from '../../../services/securityApi';

/** Carrega a lista de ocorrências (e empresas para os indicadores) e expõe refresh manual. */
export function useIncidents() {
  const [incidents, setIncidents] = useState<SecurityIncident[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    securityApi.list()
      .then(result => {
        if (cancelled) return;
        setIncidents(result.incidents);
        setCompanies(result.companies);
        setError(null);
      })
      .catch(e => { if (!cancelled) setError((e as Error).message || 'Não foi possível carregar as ocorrências.'); })
      .finally(() => { if (!cancelled) { setLoading(false); setRefreshing(false); } });
    return () => { cancelled = true; };
  }, [reloadTick]);

  const reload = useCallback(() => { setRefreshing(true); setReloadTick(tick => tick + 1); }, []);
  return { incidents, companies, loading, refreshing, error, reload };
}
