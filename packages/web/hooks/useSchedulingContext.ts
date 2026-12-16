import { useEffect, useState } from 'react';
import {
  resolveOperationalConfig,
  type OperationalConfig, type OperationalRegion, type ScheduleBlock, type TechnicianAvailabilityRule, type TechnicianRegionPlan,
} from '@ktag/shared';
import { schedulingData } from '../services/schedulingData';

export interface SchedulingContext {
  config: OperationalConfig;
  regions: OperationalRegion[];
  rules: TechnicianAvailabilityRule[];
  plans: TechnicianRegionPlan[];
  blocks: ScheduleBlock[];
  /** true até a configuração chegar da primeira vez. */
  loading: boolean;
  error: string | null;
}

/** Configuração e dados de planejamento da agenda da empresa ativa, em tempo real. */
export function useSchedulingContext(): SchedulingContext {
  const [config, setConfig] = useState<OperationalConfig>(() => resolveOperationalConfig());
  const [regions, setRegions] = useState<OperationalRegion[]>([]);
  const [rules, setRules] = useState<TechnicianAvailabilityRule[]>([]);
  const [plans, setPlans] = useState<TechnicianRegionPlan[]>([]);
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fail = (error: Error) => setError(error.message || 'Não foi possível carregar a agenda.');
    const stops = [
      schedulingData.subscribeConfig(next => { setConfig(next); setLoading(false); }, fail),
      schedulingData.subscribeRegions(setRegions, fail),
      schedulingData.subscribeAvailabilityRules(setRules, fail),
      schedulingData.subscribeRegionPlans(setPlans, fail),
      schedulingData.subscribeBlocks(setBlocks, fail),
    ];
    return () => stops.forEach(stop => stop());
  }, []);

  return { config, regions, rules, plans, blocks, loading, error };
}
