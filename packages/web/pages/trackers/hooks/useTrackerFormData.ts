import { useCallback, useEffect, useRef, useState } from 'react';
import type { ManagedTracker, TrackerModel } from '@ktag/shared';
import type { EquipmentSupplier, SimCard } from '../../../types';
import { storage } from '../../../services/storage';
import { trackersApi } from './trackersApi';

/** Dados de apoio das páginas de cadastro/edição/lote de equipamentos. */
export function useTrackerFormData() {
  const [trackers, setTrackers] = useState<ManagedTracker[]>([]);
  const [models, setModels] = useState<TrackerModel[]>([]);
  const [sims, setSims] = useState<SimCard[]>([]);
  const [suppliers, setSuppliers] = useState<EquipmentSupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const load = useCallback(async () => {
    try {
      const [trackerRows, modelRows, simRows, supplierRows] = await Promise.all([
        trackersApi<ManagedTracker[]>('/api/trackers'), trackersApi<TrackerModel[]>('/api/trackers/models'), storage.getSimCards(), storage.getEquipmentSuppliers(),
      ]);
      if (!mounted.current) return;
      setError(''); setTrackers(trackerRows); setModels(modelRows); setSims(simRows); setSuppliers(supplierRows);
    } catch (err: any) { if (mounted.current) setError(err.message || 'Não foi possível carregar os dados.'); }
    finally { if (mounted.current) setLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial
  useEffect(() => { void load(); }, [load]);

  /** Cria o fornecedor/broker na hora (opção "Criar «texto»" do combobox) e devolve o id. */
  const createSupplier = useCallback(async (name: string): Promise<string> => {
    const now = Date.now();
    const supplier: EquipmentSupplier = { id: crypto.randomUUID(), name: name.trim(), active: true, createdAt: now, updatedAt: now };
    await storage.saveEquipmentSupplier(supplier);
    if (mounted.current) setSuppliers(previous => [...previous, supplier]);
    return supplier.id;
  }, []);

  return { trackers, models, sims, suppliers, loading, error, setError, reload: load, createSupplier };
}
