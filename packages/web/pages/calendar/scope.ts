import type { Schedule, Technician } from '../../types';

/** Escopos da agenda: domicílio, ponto fixo e gestora (agenda por membro). */
export type LocationScope = 'home' | 'fixed';
export type CalendarTab = 'home' | 'fixed' | 'managed' | 'availability';

type ScopeTechnician = Pick<Technician, 'serviceLocationType' | 'providerType'>;

/** Domicílio: atende em domicílio (ou não informou) e não é empresa de equipamento. Fixo: ponto fixo/ambos ou empresa de equipamento. */
export function technicianInScope(technician: ScopeTechnician, scope: LocationScope): boolean {
  const type = technician.serviceLocationType;
  if (scope === 'fixed') return technician.providerType === 'EQUIPMENT_COMPANY' || type === 'Ponto Fixo' || type === 'Ambos';
  return technician.providerType !== 'EQUIPMENT_COMPANY' && (!type || type === 'Domicílio' || type === 'Ambos');
}

export const isManagementCompany = (technician: Pick<Technician, 'providerType'>) => technician.providerType === 'MANAGEMENT_COMPANY';

/** Local do serviço: o que está gravado nele vale mais que o cadastro do técnico. */
export function scheduleLocation(schedule: Pick<Schedule, 'fixedPointId' | 'isRemoteLocation' | 'locationAddress'>, technician?: ScopeTechnician): LocationScope {
  if (schedule.fixedPointId || schedule.isRemoteLocation === false) return 'fixed';
  if (schedule.isRemoteLocation === true) return 'home';
  return technician?.serviceLocationType === 'Ponto Fixo' || schedule.locationAddress === 'Ponto Fixo' ? 'fixed' : 'home';
}

export interface ScopeSpec {
  kind: 'home' | 'fixed' | 'managed';
  managerId?: string;
  memberId?: string;
  /** Só na visão de gestora: domicílio ou ponto fixo. */
  location?: LocationScope;
}

/** O serviço pertence a este escopo? Sem técnico definido, conta como domicílio (aguardando técnico). */
export function scheduleInScope(schedule: Schedule, technicians: Technician[], spec: ScopeSpec, applyMemberFilter = true): boolean {
  const technician = technicians.find(item => item.id === (schedule.technicianId || schedule.fixedPointId));
  const location = scheduleLocation(schedule, technician);
  if (spec.kind === 'managed') {
    if (!spec.managerId || schedule.technicianId !== spec.managerId) return false;
    if (applyMemberFilter && spec.memberId && schedule.managedTechnicianId !== spec.memberId) return false;
    return location === (spec.location ?? 'home');
  }
  if (location !== spec.kind) return false;
  return spec.kind === 'home' ? technician?.providerType !== 'EQUIPMENT_COMPANY' : true;
}
