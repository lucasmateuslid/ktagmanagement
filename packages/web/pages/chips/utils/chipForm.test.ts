import { describe, expect, it } from 'vitest';
import type { SimCard } from '../../../types';
import { normalizeChipStatus, statusLabel, chipFromForm, chipToForm, emptyChipForm, validateChipForm } from './chipForm';

const base = { ...emptyChipForm(), iccid: '8955170000000000011', provider: 'arqia', monthlyCost: '14,90' };

describe('validateChipForm', () => {
  it('aceita chip completo e só ICCID, operadora e valor são obrigatórios', () => {
    expect(validateChipForm(base, [])).toEqual({});
    const errors = validateChipForm(emptyChipForm(), []);
    expect(Object.keys(errors).sort()).toEqual(['iccid', 'monthlyCost', 'provider']);
  });
  it('valida ICCID, duplicidade, telefone, valor e MBytes', () => {
    expect(validateChipForm({ ...base, iccid: '123' }, []).iccid).toMatch(/18 a 22/);
    expect(validateChipForm(base, [{ id: 'x', iccid: base.iccid }]).iccid).toMatch(/Já existe/);
    expect(validateChipForm(base, [{ id: 'x', iccid: base.iccid }], 'x').iccid).toBeUndefined();
    expect(validateChipForm({ ...base, phoneNumber: '123' }, []).phoneNumber).toBeDefined();
    expect(validateChipForm({ ...base, monthlyCost: 'abc' }, []).monthlyCost).toBeDefined();
    expect(validateChipForm({ ...base, dataMb: '1,5' }, []).dataMb).toBeDefined();
  });
});

describe('chipFromForm', () => {
  it('normaliza e preserva a associação com o equipamento', () => {
    const sim = chipFromForm({ ...base, phoneNumber: '(84) 99999-0001', dataMb: '500' }, { id: 's1', trackerId: 't1', status: 'reserved', createdAt: 5 } as SimCard, 10);
    expect(sim).toMatchObject({ id: 's1', phoneNumber: '84999990001', monthlyCost: 14.9, dataMb: 500, trackerId: 't1', status: 'reserved', createdAt: 5, updatedAt: 10 });
  });
  it('ida e volta do formulário', () => {
    const form = chipToForm({ id: 's', iccid: base.iccid, provider: 'arqia', monthlyCost: 14.9, dataMb: 200, status: 'in_stock', stockEnteredAt: 1, createdAt: 1, updatedAt: 1 });
    expect(form).toMatchObject({ monthlyCost: '14,9', dataMb: '200' });
  });
});

describe('status legado', () => {
  it('in_use vira instalado e desconhecido vira em estoque', () => {
    expect(normalizeChipStatus('in_use')).toBe('installed'); expect(statusLabel('in_use')).toBe('Instalado'); expect(normalizeChipStatus('xyz')).toBe('in_stock');
  });
});
