import type { SchedulingManagedMember, SchedulingSchedule, SchedulingTechnician } from './types';

/** O par gestora/membro é a identidade do recurso: nome e telefone podem mudar. */
export const managedResourceId = (managerId: string, memberId: string) => `manager:${managerId}:${memberId}`;

export const scheduleResourceId = (schedule: Pick<SchedulingSchedule, 'technicianId' | 'managedTechnicianId'>): string =>
  schedule.managedTechnicianId ? managedResourceId(schedule.technicianId || '', schedule.managedTechnicianId) : schedule.technicianId || '';

export function managedResource(manager: SchedulingTechnician, member: SchedulingManagedMember): SchedulingTechnician {
  return {
    ...manager,
    id: managedResourceId(manager.id, member.id),
    name: member.name,
    phone: member.phone || '',
    active: manager.active && member.active !== false,
    dailyCapacity: member.dailyCapacity ?? manager.dailyCapacity,
    unavailableDates: member.unavailableDates ?? manager.unavailableDates,
    unavailabilityPeriods: member.unavailabilityPeriods ?? manager.unavailabilityPeriods,
    managedTechnicians: [],
    managerId: manager.id,
  };
}

/** Gestora com membros vira um recurso por membro; os demais técnicos são o próprio recurso. */
export function operationalResources(technicians: SchedulingTechnician[]): SchedulingTechnician[] {
  return technicians.flatMap(manager => manager.providerType === 'MANAGEMENT_COMPANY' && manager.managedTechnicians?.length
    ? manager.managedTechnicians.map(member => managedResource(manager, member))
    : [manager]);
}

/** Um serviço só pode apontar para um membro ativo da gestora indicada. */
export function validateManagedAssignment(
  schedule: Pick<SchedulingSchedule, 'technicianId' | 'managedTechnicianId'>,
  manager?: SchedulingTechnician,
): void {
  if (!schedule.managedTechnicianId) return;
  const member = manager?.id === schedule.technicianId && manager?.providerType === 'MANAGEMENT_COMPANY'
    ? manager.managedTechnicians?.find(item => item.id === schedule.managedTechnicianId)
    : undefined;
  if (!member || !manager?.active || member.active === false) {
    throw Object.assign(new Error('MANAGED_TECHNICIAN_NOT_ELIGIBLE'), { status: 422 });
  }
}
