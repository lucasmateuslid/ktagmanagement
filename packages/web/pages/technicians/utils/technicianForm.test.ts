import { describe, expect, it } from 'vitest';
import type { ScheduleBlock } from '@ktag/shared';
import type { Technician } from '../../../types';
import {
  attendsAtFixedPoint, attendsAtHome, blockFromDraft, diffBlocks, emptyBlockDraft, futureBlocks, legacyDatesToBlocks,
  newTechnicianDraft, validateBlockDraft, validateMember, validateTechnicianForm,
} from './technicianForm';

const valid = (): Partial<Technician> => ({ ...newTechnicianDraft(), id: 't1', name: 'Ana', email: 'ana@x.com', phone: '84988880001' });

describe('cadastro de técnico', () => {
  it('aceita um cadastro completo (domicílio)', () => expect(validateTechnicianForm(valid())).toEqual({}));

  it('exige nome, e-mail, telefone e ao menos um serviço', () => {
    const e = validateTechnicianForm({ ...valid(), name: ' ', email: 'x', phone: '12', services: [] });
    expect(Object.keys(e).sort()).toEqual(['email', 'name', 'phone', 'services']);
  });

  it('rejeita e-mail repetido de outro técnico, mas não o próprio', () => {
    const other = { ...valid(), id: 't2' } as Technician;
    expect(validateTechnicianForm(valid(), { others: [other] }).email).toMatch(/Já existe/);
    expect(validateTechnicianForm(valid(), { others: [{ ...other, id: 't1' } as Technician] })).toEqual({});
  });

  it('valida CPF quando informado e a capacidade diária', () => {
    expect(validateTechnicianForm({ ...valid(), cpf: '111.111.111-11' }).cpf).toBeDefined();
    expect(validateTechnicianForm({ ...valid(), cpf: '529.982.247-25' }).cpf).toBeUndefined();
    expect(validateTechnicianForm({ ...valid(), dailyCapacity: 0 }).dailyCapacity).toBeDefined();
    expect(validateTechnicianForm({ ...valid(), dailyCapacity: undefined })).toEqual({});
  });

  it('ponto fixo e “ambos” exigem nome, endereço e coordenadas', () => {
    expect(attendsAtFixedPoint({ serviceLocationType: 'Ambos' })).toBe(true);
    expect(attendsAtFixedPoint({ serviceLocationType: 'Domicílio' })).toBe(false);
    expect(attendsAtHome({ serviceLocationType: 'Ponto Fixo' })).toBe(false);
    const e = validateTechnicianForm({ ...valid(), serviceLocationType: 'Ponto Fixo' });
    expect(e.fixedName).toBeDefined();
    expect(e.fixedAddress).toBeDefined();
    const noCoords = validateTechnicianForm({ ...valid(), serviceLocationType: 'Ambos', fixedServiceLocation: { name: 'Base', address: 'Rua A' } });
    expect(noCoords.fixedCoords).toBeDefined();
    expect(validateTechnicianForm({ ...valid(), serviceLocationType: 'Ambos', fixedServiceLocation: { name: 'Base', address: 'Rua A', lat: -5, lng: -35 } })).toEqual({});
  });

  it('gestora: valida os técnicos próprios', () => {
    expect(validateMember({ id: 'm', name: '', dailyCapacity: 50 })).toEqual({ name: expect.any(String), dailyCapacity: expect.any(String) });
    expect(validateMember({ id: 'm', name: 'Bia', phone: '' })).toEqual({});
    const e = validateTechnicianForm({ ...valid(), providerType: 'MANAGEMENT_COMPANY', managedTechnicians: [{ id: 'm', name: '' }] });
    expect(e.members).toBeDefined();
  });
});

describe('bloqueios', () => {
  it('exige data e motivo; horário específico precisa de fim depois do início', () => {
    expect(Object.keys(validateBlockDraft(emptyBlockDraft()))).toEqual(['date', 'reason']);
    expect(validateBlockDraft({ ...emptyBlockDraft(), date: '2026-12-01', reason: 'x', period: 'CUSTOM', startTime: '10:00', endTime: '09:00' }).time).toBeDefined();
    expect(validateBlockDraft({ ...emptyBlockDraft(), date: '2026-11-01', reason: 'x' }, '2026-11-25').date).toMatch(/passado/);
    expect(validateBlockDraft({ ...emptyBlockDraft(), date: '2026-12-01', reason: 'Férias' }, '2026-11-25')).toEqual({});
  });

  it('só guarda horários quando o período é específico', () => {
    expect(blockFromDraft({ ...emptyBlockDraft(), date: '2026-12-01', reason: ' Férias ' }, 'b1')).toEqual({ id: 'b1', date: '2026-12-01', period: 'FULL_DAY', reason: 'Férias' });
    expect(blockFromDraft({ ...emptyBlockDraft(), date: '2026-12-01', reason: 'x', period: 'CUSTOM' }, 'b2')).toMatchObject({ startTime: '08:00', endTime: '09:00' });
  });

  it('converte as datas do cadastro antigo em bloqueios de dia inteiro', () => {
    expect(legacyDatesToBlocks(['2026-12-01', 'lixo'], date => `legacy-${date}`)).toEqual([
      { id: 'legacy-2026-12-01', date: '2026-12-01', period: 'FULL_DAY', reason: 'Convertido do cadastro antigo' },
    ]);
  });

  it('lista só os bloqueios de hoje em diante e calcula o que gravar e apagar', () => {
    const b = (id: string, date: string, reason = 'r'): ScheduleBlock => ({ id, technicianId: 't1', date, period: 'FULL_DAY', reason });
    expect(futureBlocks([b('1', '2026-11-24'), b('2', '2026-11-25')], '2026-11-25').map(x => x.id)).toEqual(['2']);
    const diff = diffBlocks([b('1', '2026-12-01'), b('2', '2026-12-02')], [b('1', '2026-12-01'), b('2', '2026-12-02', 'mudou'), b('3', '2026-12-03')]);
    expect(diff.toSave.map(x => x.id)).toEqual(['2', '3']);
    expect(diffBlocks([b('1', '2026-12-01')], []).toDelete).toEqual(['1']);
  });
});
