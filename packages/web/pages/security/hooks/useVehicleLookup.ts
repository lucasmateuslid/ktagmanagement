import { useCallback, useRef, useState } from 'react';
import type { SecurityVehicleLookup } from '@ktag/shared';
import { securityApi } from '../../../services/securityApi';
import { normalizePlateInput } from '../incidentUtils';

/** Consulta de placa (K-TAG + SGA). Ignora respostas de consultas antigas se o usuário buscar outra placa. */
export function useVehicleLookup() {
  const [result, setResult] = useState<SecurityVehicleLookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);

  const search = useCallback(async (rawPlate: string, refresh = false) => {
    const plate = normalizePlateInput(rawPlate);
    if (plate.length !== 7) { setError('Informe uma placa com 7 caracteres.'); return null; }
    const current = ++sequence.current;
    setLoading(true); setError(null);
    try {
      const data = await securityApi.lookup(plate, refresh);
      if (current === sequence.current) setResult(data);
      return data;
    } catch (e) {
      if (current === sequence.current) { setResult(null); setError((e as Error).message || 'Não foi possível consultar a placa.'); }
      return null;
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, []);

  const reset = useCallback(() => { sequence.current += 1; setResult(null); setError(null); setLoading(false); }, []);
  return { result, loading, error, search, reset };
}
