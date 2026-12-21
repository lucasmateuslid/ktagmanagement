import { describe, expect, it } from 'vitest';
import type { Schedule, Technician } from '../../types';
import { scheduleInScope, scheduleLocation, technicianInScope } from './scope';

const tech = (over: Partial<Technician> = {}): Technician => ({ id: 't', name: 'T', phone: '', active: true, ...over });
const job = (over: Partial<Schedule> = {}): Schedule => ({ id: 's', status: 'Confirmada', technicianId: 't', locationAddress: 'Rua A', ...over } as Schedule);

describe('escopo do técnico', () => {
  it('domicílio: Domicílio, Ambos ou ausente, e nunca empresa de equipamento', () => {
    expect(technicianInScope(tech(), 'home')).toBe(true);
    expect(technicianInScope(tech({ serviceLocationType: 'Domicílio' }), 'home')).toBe(true);
    expect(technicianInScope(tech({ serviceLocationType: 'Ambos' }), 'home')).toBe(true);
    expect(technicianInScope(tech({ serviceLocationType: 'Ponto Fixo' }), 'home')).toBe(false);
    expect(technicianInScope(tech({ serviceLocationType: 'Ambos', providerType: 'EQUIPMENT_COMPANY' }), 'home')).toBe(false);
  });

  it('ponto fixo: Ponto Fixo, Ambos ou empresa de equipamento', () => {
    expect(technicianInScope(tech({ serviceLocationType: 'Ponto Fixo' }), 'fixed')).toBe(true);
    expect(technicianInScope(tech({ serviceLocationType: 'Ambos' }), 'fixed')).toBe(true);
    expect(technicianInScope(tech({ providerType: 'EQUIPMENT_COMPANY' }), 'fixed')).toBe(true);
    expect(technicianInScope(tech(), 'fixed')).toBe(false);
  });
});

describe('escopo do serviço', () => {
  it('o local gravado no serviço vence o cadastro do técnico', () => {
    expect(scheduleLocation(job({ isRemoteLocation: true }), tech({ serviceLocationType: 'Ponto Fixo' }))).toBe('home');
    expect(scheduleLocation(job({ isRemoteLocation: false }))).toBe('fixed');
    expect(scheduleLocation(job({ fixedPointId: 'p' }))).toBe('fixed');
    expect(scheduleLocation(job(), tech({ serviceLocationType: 'Ponto Fixo' }))).toBe('fixed');
    expect(scheduleLocation(job())).toBe('home');
  });

  it('serviço sem técnico conta como domicílio (aguardando técnico)', () => {
    expect(scheduleInScope(job({ technicianId: undefined }), [tech()], { kind: 'home' })).toBe(true);
    expect(scheduleInScope(job({ technicianId: undefined }), [tech()], { kind: 'fixed' })).toBe(false);
  });

  it('gestora: só os serviços da gestora escolhida, filtrando o membro quando pedido', () => {
    const manager = tech({ id: 'g', providerType: 'MANAGEMENT_COMPANY' });
    const spec = { kind: 'managed' as const, managerId: 'g', memberId: 'm1', location: 'home' as const };
    expect(scheduleInScope(job({ technicianId: 'g', managedTechnicianId: 'm1' }), [manager], spec)).toBe(true);
    expect(scheduleInScope(job({ technicianId: 'g', managedTechnicianId: 'm2' }), [manager], spec)).toBe(false);
    expect(scheduleInScope(job({ technicianId: 'g', managedTechnicianId: 'm2' }), [manager], spec, false)).toBe(true);
    expect(scheduleInScope(job({ technicianId: 'outro' }), [manager], spec)).toBe(false);
  });
});
