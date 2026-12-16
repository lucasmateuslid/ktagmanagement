import React, { useEffect, useState } from 'react';
import { storage } from '../services/storage';
import { Technician } from '../types';
import { Alert } from './ui';
import { isTechnicianUnavailable } from '../pages/schedules/utils/scheduleDomain';

/** Aviso de equipe: técnicos ativos marcados como indisponíveis hoje. Aceita a lista pronta para evitar nova leitura. */
export const TechnicianAvailabilityAlert: React.FC<{ technicians?: Technician[]; className?: string }> = ({ technicians, className }) => {
  const [fetched, setFetched] = useState<Technician[]>([]);

  useEffect(() => {
    if (technicians) return;
    let cancelled = false;
    storage.getTechnicians().then(list => { if (!cancelled) setFetched(list); }).catch(() => { if (!cancelled) setFetched([]); });
    return () => { cancelled = true; };
  }, [technicians]);

  const unavailable = (technicians ?? fetched).filter(t => t.active && isTechnicianUnavailable(t, new Date()));
  if (unavailable.length === 0) return null;
  return (
    <Alert tone="warning" title="Técnicos indisponíveis hoje" className={className}>
      {unavailable.map(t => t.name).join(', ')}
    </Alert>
  );
};
