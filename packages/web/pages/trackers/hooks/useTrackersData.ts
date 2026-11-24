import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ManagedTracker, TrackerModel, TrackerServerConfig, TrackerStatusEntry, TrackerStatusResponse } from '@ktag/shared';
import type { EquipmentSupplier, SimCard, Vehicle } from '../../../types';
import { storage } from '../../../services/storage';
import type { AvailableSim } from '../components/TrackerFormModal';
import { buildRows, type TrackerRow } from '../utils/trackerList';
import { trackersApi } from './trackersApi';

const STATUS_POLL_MS = 60_000;

/** Carrega equipamentos e dados de apoio; a telemetria chega depois, sem bloquear a lista. */
export function useTrackersData() {
  const [trackers, setTrackers] = useState<ManagedTracker[]>([]);
  const [models, setModels] = useState<TrackerModel[]>([]);
  const [availableSims, setAvailableSims] = useState<AvailableSim[]>([]);
  const [sims, setSims] = useState<SimCard[]>([]);
  const [suppliers, setSuppliers] = useState<EquipmentSupplier[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [statuses, setStatuses] = useState<Map<string, TrackerStatusEntry>>(new Map());
  const [statusWarning, setStatusWarning] = useState('');
  const [statusError, setStatusError] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [serverConfig, setServerConfig] = useState<TrackerServerConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const refreshStatus = useCallback(async (force = false) => {
    if (force) setStatusLoading(true);
    try {
      const response = await trackersApi<TrackerStatusResponse>(`/api/trackers/status${force ? '?refresh=1' : ''}`);
      if (!mounted.current) return;
      setStatuses(new Map(response.items.map(item => [item.id, item])));
      setStatusWarning(response.warning || ''); setStatusError('');
    } catch (err: any) {
      if (mounted.current) setStatusError(err.message || 'Não foi possível consultar o status.');
    } finally { if (mounted.current) setStatusLoading(false); }
  }, []);

  const load = useCallback(async () => {
    try {
      const [rows, modelRows, chips, simRows, supplierRows, vehicleRows] = await Promise.all([
        trackersApi<ManagedTracker[]>('/api/trackers'), trackersApi<TrackerModel[]>('/api/trackers/models'),
        trackersApi<AvailableSim[]>('/api/trackers/available-sim-cards'), storage.getSimCards(), storage.getEquipmentSuppliers(), storage.getVehicles(),
      ]);
      if (!mounted.current) return;
      setError(''); setTrackers(rows); setModels(modelRows); setAvailableSims(chips); setSims(simRows); setSuppliers(supplierRows); setVehicles(vehicleRows);
    } catch (err: any) { if (mounted.current) setError(err.message || 'Falha ao carregar os equipamentos.'); }
    finally { if (mounted.current) setLoading(false); }
    void refreshStatus();
  }, [refreshStatus]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial dos dados
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    trackersApi<TrackerServerConfig>('/api/trackers/server-config').then(config => { if (mounted.current) setServerConfig(config); }).catch(() => undefined);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshStatus(); }, STATUS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [refreshStatus]);

  const rows: TrackerRow[] = useMemo(() => buildRows(
    trackers, statuses,
    vehicles.map(vehicle => ({ id: vehicle.id, plate: vehicle.plate, model: vehicle.model, tagId: vehicle.tagId })),
    sims.map(sim => ({ id: sim.id, iccid: sim.iccid, phoneNumber: sim.phoneNumber, provider: sim.provider })),
    suppliers,
  ), [trackers, statuses, vehicles, sims, suppliers]);

  return { rows, trackers, models, availableSims, suppliers, vehicles, statuses, statusWarning, statusError, statusLoading, serverConfig, loading, error, setError, load, refreshStatus };
}
