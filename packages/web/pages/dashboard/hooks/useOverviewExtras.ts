import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GuardianTreatment, TheftSummary } from '@ktag/shared';
import { DEFAULT_GUARDIAN_THRESHOLDS } from '@ktag/shared';
import type { Client, Company, Tag, Vehicle } from '../../../types';
import { guardianApi } from '../../../services/guardianApi';
import { securityApi } from '../../../services/securityApi';
import { buildGuardianRows, guardianStats } from '../../../utils/guardian';

/**
 * Dados extras da visão geral que não vêm do cadastro: fichas do Guardião e roubos/furtos (PostgreSQL).
 * Cada fonte só é consultada se o usuário tem a permissão correspondente (sem ela, a fonte está "desligada"
 * e nada é dito sobre ela). Uma falha não derruba o resto, mas fica registrada em `guardianError` e
 * `theftsError`: sem as fichas, todo veículo offline pareceria "sem tratativa", e sem o resumo de roubos
 * não dá para afirmar que não há ocorrência aberta.
 */
export function useOverviewExtras(
  data: { vehicles: Vehicle[]; tags: Tag[]; clients: Client[]; companies: Company[] },
  enabled: { guardian: boolean; security: boolean },
  now: number,
) {
  const [treatments, setTreatments] = useState<GuardianTreatment[]>([]);
  const [thresholds, setThresholds] = useState<number[]>(DEFAULT_GUARDIAN_THRESHOLDS);
  const [guardianReady, setGuardianReady] = useState(false);
  const [guardianError, setGuardianError] = useState(false);
  const [thefts, setThefts] = useState<TheftSummary | null>(null);
  const [theftsReady, setTheftsReady] = useState(false);
  const [theftsError, setTheftsError] = useState(false);
  const guardianRun = useRef(0);
  const theftsRun = useRef(0);

  // `fetch*` só muda estado depois de esperar a API; `reload` limpa o erro antes.
  const fetchGuardian = useCallback((): Promise<void> => {
    if (!enabled.guardian) return Promise.resolve();
    const run = ++guardianRun.current;
    const current = () => run === guardianRun.current;
    return Promise.all([
      guardianApi.treatments(),
      // Sem os limites, vale o padrão: só as faixas de tempo mudam, não as contagens.
      guardianApi.settings().catch(() => ({ thresholdsDays: DEFAULT_GUARDIAN_THRESHOLDS })),
    ])
      .then(([items, settings]) => { if (current()) { setTreatments(items); setThresholds(settings.thresholdsDays); } })
      .catch(() => { if (current()) setGuardianError(true); })
      .finally(() => { if (current()) setGuardianReady(true); });
  }, [enabled.guardian]);

  const fetchThefts = useCallback((): Promise<void> => {
    if (!enabled.security) return Promise.resolve();
    const run = ++theftsRun.current;
    const current = () => run === theftsRun.current;
    return securityApi.theftSummary(6)
      .then(summary => { if (current()) setThefts(summary); })
      .catch(() => { if (current()) setTheftsError(true); })
      .finally(() => { if (current()) setTheftsReady(true); });
  }, [enabled.security]);

  useEffect(() => {
    void fetchGuardian();
    return () => { guardianRun.current += 1; };
  }, [fetchGuardian]);

  useEffect(() => {
    void fetchThefts();
    return () => { theftsRun.current += 1; };
  }, [fetchThefts]);

  const reload = useCallback(async () => {
    if (enabled.guardian) setGuardianError(false);
    if (enabled.security) setTheftsError(false);
    await Promise.all([fetchGuardian(), fetchThefts()]);
  }, [enabled.guardian, enabled.security, fetchGuardian, fetchThefts]);

  const rows = useMemo(
    () => (enabled.guardian ? buildGuardianRows(data.vehicles, data.tags, data.clients, data.companies, treatments, thresholds, now) : []),
    [enabled.guardian, data.vehicles, data.tags, data.clients, data.companies, treatments, thresholds, now],
  );
  const stats = useMemo(() => (enabled.guardian ? guardianStats(rows, thresholds) : null), [enabled.guardian, rows, thresholds]);

  return { rows, stats, guardianReady, guardianError, thefts, theftsReady, theftsError, reload };
}
