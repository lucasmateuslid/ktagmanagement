import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_GUARDIAN_THRESHOLDS, type GuardianTreatment } from '@ktag/shared';
import { storage } from '../../../services/storage';
import { guardianApi } from '../../../services/guardianApi';
import { activeTenant } from '../../../services/activeTenant';
import type { Client, Company, Tag, Vehicle } from '../../../types';
import { buildGuardianRows, buildQueues, guardianStats, type GuardianRow } from '../../../utils/guardian';

/**
 * Dados do Guardião 360. Leitura única (sem listener): frota, tags, clientes e empresas vêm do
 * cadastro; fichas e faixas vêm do servidor (PostgreSQL). O relógio avança a cada minuto só para
 * recalcular "há quanto tempo", sem nova leitura. "Atualizar" refaz a leitura sob demanda.
 */
interface Snapshot {
  tenantId: string;
  loadedAt: number;
  tags: Tag[];
  vehicles: Vehicle[];
  clients: Client[];
  companies: Company[];
  treatments: GuardianTreatment[];
  thresholds: number[];
  /** Fichas indisponíveis (ex.: banco fora do ar): a lista continua útil, mas somente leitura. */
  treatmentsError: string | null;
}

// A ficha de um veículo abre logo após a lista: reaproveita a leitura recente em vez de reler a frota inteira.
const CACHE_TTL_MS = 60_000;
let cached: Snapshot | null = null;

async function fetchSnapshot(tenantId: string): Promise<Snapshot> {
  const [tags, vehicles, clients, companies, treatments, settings] = await Promise.all([
    storage.getTags(), storage.getVehicles(), storage.getClients(), storage.getCompanies(),
    guardianApi.treatments().then(value => ({ value, error: null as string | null }), (error: Error) => ({ value: [] as GuardianTreatment[], error: error.message })),
    guardianApi.settings().then(value => value.thresholdsDays, () => [...DEFAULT_GUARDIAN_THRESHOLDS]),
  ]);
  return { tenantId, loadedAt: Date.now(), tags, vehicles, clients, companies, treatments: treatments.value, thresholds: settings, treatmentsError: treatments.error };
}

export function useGuardianData() {
  const tenantId = activeTenant.id;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => (cached && cached.tenantId === tenantId && Date.now() - cached.loadedAt < CACHE_TTL_MS ? cached : null));
  const [loading, setLoading] = useState(!snapshot);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // 0 = leitura inicial (dispensada quando há leitura recente em cache); cada "Atualizar" soma 1.
  const [reloadTick, setReloadTick] = useState(0);
  const skipInitial = useRef(snapshot !== null);

  useEffect(() => {
    if (reloadTick === 0 && skipInitial.current) return undefined;
    let cancelled = false;
    fetchSnapshot(tenantId)
      .then(next => {
        if (cancelled) return;
        cached = next;
        setSnapshot(next);
        setNow(Date.now());
        setError(null);
      })
      .catch((cause: Error) => { if (!cancelled) setError(cause.message || 'Não foi possível carregar a frota.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [tenantId, reloadTick]);

  const reload = useCallback(() => { setLoading(true); setReloadTick(tick => tick + 1); }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  /** Aplica a ficha devolvida pelo servidor sem reler a frota. */
  const upsertTreatment = useCallback((treatment: GuardianTreatment) => {
    setSnapshot(current => {
      if (!current) return current;
      const others = current.treatments.filter(item => item.id !== treatment.id);
      const next = { ...current, treatments: [treatment, ...others] };
      cached = next;
      return next;
    });
  }, []);

  const setThresholds = useCallback((thresholds: number[]) => {
    setSnapshot(current => {
      if (!current) return current;
      const next = { ...current, thresholds };
      cached = next;
      return next;
    });
  }, []);

  const thresholds = snapshot?.thresholds ?? DEFAULT_GUARDIAN_THRESHOLDS;
  const rows = useMemo<GuardianRow[]>(
    () => (snapshot ? buildGuardianRows(snapshot.vehicles, snapshot.tags, snapshot.clients, snapshot.companies, snapshot.treatments, thresholds, now) : []),
    [snapshot, thresholds, now],
  );
  const stats = useMemo(() => guardianStats(rows, thresholds), [rows, thresholds]);
  const queues = useMemo(() => buildQueues(rows, snapshot?.treatments ?? [], now), [rows, snapshot, now]);

  return {
    rows, stats, queues, thresholds, now,
    vehicles: snapshot?.vehicles ?? [],
    treatments: snapshot?.treatments ?? [],
    treatmentsError: snapshot?.treatmentsError ?? null,
    loadedAt: snapshot?.loadedAt ?? null,
    loading, error, reload, upsertTreatment, setThresholds,
  };
}
