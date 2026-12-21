import { deleteDoc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  resolveOperationalConfig,
  type OperationalConfig, type OperationalRegion, type ScheduleBlock, type TechnicianAvailabilityRule, type TechnicianRegionPlan,
} from '@ktag/shared';
import { db } from './firebase';
import { tenantCollection, tenantDoc } from '../lib/firestore';

/**
 * Dados da agenda operacional por empresa (tenants/{tid}/...): configuração, regiões, escalas,
 * planos de região e bloqueios. Coleções pequenas, lidas em tempo real; escrita pelas regras do Firestore.
 */
export const SCHEDULING_COLLECTIONS = {
  CONFIG: 'schedule_config',
  REGIONS: 'schedule_regions',
  AVAILABILITY: 'technician_availability',
  PLANS: 'region_plans',
  BLOCKS: 'schedule_blocks',
} as const;

const CONFIG_DOC = 'main';
const clean = <T extends Record<string, any>>(data: T): T =>
  Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)) as T;

function listen<T>(collectionName: string, onData: (rows: T[]) => void, onError?: (error: Error) => void): () => void {
  if (!db) { onData([]); return () => {}; }
  return onSnapshot(
    tenantCollection(collectionName),
    snap => onData(snap.docs.map(item => ({ ...item.data(), id: item.id } as T))),
    error => onError?.(error),
  );
}

export const schedulingData = {
  subscribeConfig(onData: (config: OperationalConfig) => void, onError?: (error: Error) => void): () => void {
    if (!db) { onData(resolveOperationalConfig()); return () => {}; }
    return onSnapshot(
      tenantDoc(SCHEDULING_COLLECTIONS.CONFIG, CONFIG_DOC),
      snap => onData(resolveOperationalConfig(snap.exists() ? (snap.data() as Partial<OperationalConfig>) : null)),
      error => onError?.(error),
    );
  },
  saveConfig: async (config: Partial<OperationalConfig>) => {
    if (db) await setDoc(tenantDoc(SCHEDULING_COLLECTIONS.CONFIG, CONFIG_DOC), clean(config));
  },

  subscribeRegions: (onData: (rows: OperationalRegion[]) => void, onError?: (error: Error) => void) =>
    listen<OperationalRegion>(SCHEDULING_COLLECTIONS.REGIONS, onData, onError),
  saveRegion: async (region: OperationalRegion) => { if (db) await setDoc(tenantDoc(SCHEDULING_COLLECTIONS.REGIONS, region.id), clean(region)); },
  deleteRegion: async (id: string) => { if (db) await deleteDoc(tenantDoc(SCHEDULING_COLLECTIONS.REGIONS, id)); },

  subscribeAvailabilityRules: (onData: (rows: TechnicianAvailabilityRule[]) => void, onError?: (error: Error) => void) =>
    listen<TechnicianAvailabilityRule>(SCHEDULING_COLLECTIONS.AVAILABILITY, onData, onError),
  saveAvailabilityRule: async (rule: TechnicianAvailabilityRule) => { if (db) await setDoc(tenantDoc(SCHEDULING_COLLECTIONS.AVAILABILITY, rule.id), clean(rule)); },
  deleteAvailabilityRule: async (id: string) => { if (db) await deleteDoc(tenantDoc(SCHEDULING_COLLECTIONS.AVAILABILITY, id)); },

  subscribeRegionPlans: (onData: (rows: TechnicianRegionPlan[]) => void, onError?: (error: Error) => void) =>
    listen<TechnicianRegionPlan>(SCHEDULING_COLLECTIONS.PLANS, onData, onError),
  saveRegionPlan: async (plan: TechnicianRegionPlan) => {
    if (db) await setDoc(tenantDoc(SCHEDULING_COLLECTIONS.PLANS, `${plan.date}_${plan.technicianId}_${plan.windowCode}`), clean(plan));
  },

  subscribeBlocks: (onData: (rows: ScheduleBlock[]) => void, onError?: (error: Error) => void) =>
    listen<ScheduleBlock>(SCHEDULING_COLLECTIONS.BLOCKS, onData, onError),
  saveBlock: async (block: ScheduleBlock) => { if (db) await setDoc(tenantDoc(SCHEDULING_COLLECTIONS.BLOCKS, block.id), clean(block)); },
  deleteBlock: async (id: string) => { if (db) await deleteDoc(tenantDoc(SCHEDULING_COLLECTIONS.BLOCKS, id)); },
};
