import { useEffect, useMemo, useState } from 'react';
import type { GuardianTreatment, TheftSummary } from '@ktag/shared';
import { DEFAULT_GUARDIAN_THRESHOLDS } from '@ktag/shared';
import type { Client, Company, Tag, Vehicle } from '../../../types';
import { guardianApi } from '../../../services/guardianApi';
import { securityApi } from '../../../services/securityApi';
import { buildGuardianRows, guardianStats } from '../../../utils/guardian';

/**
 * Dados extras da visão geral que não vêm do cadastro: fichas do Guardião e roubos/furtos (PostgreSQL).
 * Cada fonte só é consultada se o usuário tem a permissão correspondente, e uma falha só esconde o card
 * daquela fonte (o resto do dashboard continua funcionando).
 */
export function useOverviewExtras(
  data: { vehicles: Vehicle[]; tags: Tag[]; clients: Client[]; companies: Company[] },
  enabled: { guardian: boolean; security: boolean },
  now: number,
) {
  const [treatments, setTreatments] = useState<GuardianTreatment[]>([]);
  const [thresholds, setThresholds] = useState<number[]>(DEFAULT_GUARDIAN_THRESHOLDS);
  const [guardianReady, setGuardianReady] = useState(false);
  const [thefts, setThefts] = useState<TheftSummary | null>(null);

  useEffect(() => {
    if (!enabled.guardian) return undefined;
    let cancelled = false;
    Promise.all([guardianApi.treatments(), guardianApi.settings()])
      .then(([items, settings]) => { if (!cancelled) { setTreatments(items); setThresholds(settings.thresholdsDays); } })
      .catch(() => undefined) // sem fichas, o Guardião ainda calcula o tempo sem comunicar
      .finally(() => { if (!cancelled) setGuardianReady(true); });
    return () => { cancelled = true; };
  }, [enabled.guardian]);

  useEffect(() => {
    if (!enabled.security) return undefined;
    let cancelled = false;
    securityApi.theftSummary(6).then(summary => { if (!cancelled) setThefts(summary); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [enabled.security]);

  const rows = useMemo(
    () => (enabled.guardian ? buildGuardianRows(data.vehicles, data.tags, data.clients, data.companies, treatments, thresholds, now) : []),
    [enabled.guardian, data.vehicles, data.tags, data.clients, data.companies, treatments, thresholds, now],
  );
  const stats = useMemo(() => (enabled.guardian ? guardianStats(rows, thresholds) : null), [enabled.guardian, rows, thresholds]);

  return { rows, stats, guardianReady, thefts };
}
