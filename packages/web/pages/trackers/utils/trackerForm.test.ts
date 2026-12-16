import { describe, expect, it } from 'vitest';
import { emptyTrackerForm, parseDecimal, toTrackerPayload, trackerToForm, validateTrackerForm } from './trackerForm';

const valid = { ...emptyTrackerForm('suntech-st340u'), imei: '490154203237518' };

describe('validateTrackerForm', () => {
  it('aceita um cadastro completo', () => { expect(validateTrackerForm(valid, { editing: false })).toEqual({}); });
  it('exige modelo, IMEI e estoque', () => {
    const errors = validateTrackerForm({ ...emptyTrackerForm(), stockId: ' ' }, { editing: false });
    expect(errors.modelId).toBeDefined(); expect(errors.imei).toBeDefined(); expect(errors.stockId).toBeDefined();
  });
  it('rejeita IMEI curto, com letras e com dígito verificador errado', () => {
    expect(validateTrackerForm({ ...valid, imei: '1234' }, { editing: false }).imei).toMatch(/15 dígitos/);
    expect(validateTrackerForm({ ...valid, imei: '49015420323751A' }, { editing: false }).imei).toMatch(/dígitos/);
    expect(validateTrackerForm({ ...valid, imei: '490154203237519' }, { editing: false }).imei).toMatch(/inválido/i);
  });
  it('não valida o IMEI na edição (ele não muda)', () => { expect(validateTrackerForm({ ...valid, imei: '' }, { editing: true }).imei).toBeUndefined(); });
  it('exige voltagem mínima menor ou igual à máxima', () => {
    expect(validateTrackerForm({ ...valid, minBatteryVoltage: '30', maxBatteryVoltage: '12' }, { editing: false }).minBatteryVoltage).toMatch(/maior/);
    expect(validateTrackerForm({ ...valid, minBatteryVoltage: '9,5', maxBatteryVoltage: '30' }, { editing: false })).toEqual({});
  });
  it('valida números de valor, garantia e voltagem', () => {
    const errors = validateTrackerForm({ ...valid, purchaseValue: 'abc', warrantyMonths: '1.5', minBatteryVoltage: 'x' }, { editing: false });
    expect(errors.purchaseValue).toBeDefined(); expect(errors.warrantyMonths).toBeDefined(); expect(errors.minBatteryVoltage).toBeDefined();
  });
});

describe('parseDecimal', () => {
  it('aceita vírgula e ponto, vazio e inválido', () => {
    expect(parseDecimal('12,5')).toBe(12.5); expect(parseDecimal('12.5')).toBe(12.5);
    expect(parseDecimal('  ')).toBeUndefined(); expect(parseDecimal('1,2,3')).toBeNaN();
  });
});

describe('toTrackerPayload / trackerToForm', () => {
  it('só envia a senha quando preenchida e o IMEI só na criação', () => {
    expect(toTrackerPayload(valid, { editing: false })).toMatchObject({ imei: '490154203237518' });
    expect('password' in toTrackerPayload(valid, { editing: false })).toBe(false);
    const edit = toTrackerPayload({ ...valid, password: ' nova ' }, { editing: true });
    expect(edit.password).toBe('nova'); expect('imei' in edit).toBe(false);
  });
  it('a edição começa com a senha vazia (nunca vem do servidor)', () => {
    const form = trackerToForm({ id: '1', imei: '490154203237518', modelId: 'm', hasPassword: true, stockId: 'A' } as any);
    expect(form.password).toBe(''); expect(form.stockId).toBe('A');
  });
});
