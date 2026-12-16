import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ManagedTracker } from '@ktag/shared';
import type { EquipmentSupplier, SimCard } from '../../../types';
import { storage } from '../../../services/storage';
import { trackersApi } from '../../trackers/hooks/trackersApi';
import { buildChipRows, type ChipRow } from '../utils/chipList';

/** Chips (Firestore direto, como antes), equipamentos (API, só para o vínculo) e brokers. */
export function useChipsData() {
  const [sims, setSims] = useState<SimCard[]>([]);
  const [trackers, setTrackers] = useState<Array<{ id: string; imei: string; simCardId?: string }>>([]);
  const [suppliers, setSuppliers] = useState<EquipmentSupplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const load = useCallback(async () => {
    try {
      const [simRows, supplierRows, trackerRows] = await Promise.all([storage.getSimCards(), storage.getEquipmentSuppliers(), trackersApi<ManagedTracker[]>('/api/trackers')]);
      if (!mounted.current) return;
      setError(''); setSims(simRows); setSuppliers(supplierRows); setTrackers(trackerRows.map(item => ({ id: item.id, imei: item.imei, simCardId: item.simCardId })));
    } catch (err: any) { if (mounted.current) setError(err.message || 'Não foi possível carregar os chips.'); }
    finally { if (mounted.current) setLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial
  useEffect(() => { void load(); }, [load]);

  const createSupplier = useCallback(async (name: string): Promise<string> => {
    const now = Date.now();
    const supplier: EquipmentSupplier = { id: crypto.randomUUID(), name: name.trim(), active: true, createdAt: now, updatedAt: now };
    await storage.saveEquipmentSupplier(supplier);
    if (mounted.current) setSuppliers(previous => [...previous, supplier]);
    return supplier.id;
  }, []);

  const rows: ChipRow[] = useMemo(() => buildChipRows(sims, trackers, suppliers), [sims, trackers, suppliers]);
  return { rows, sims, suppliers, trackers, loading, error, setError, reload: load, createSupplier };
}
