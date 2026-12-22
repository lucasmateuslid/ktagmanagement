import { describe, expect, it } from 'vitest';
import { buildEquipmentRows } from './equipmentInfo';

const byId = (rows: ReturnType<typeof buildEquipmentRows>, id: string) => rows.find(row => row.id === id);

describe('buildEquipmentRows', () => {
  it('sem equipamento não mostra nada', () => {
    expect(buildEquipmentRows(null)).toEqual([]);
    expect(buildEquipmentRows(undefined)).toEqual([]);
  });

  it('mostra IMEI, modelo, linha e ICCID do chip', () => {
    const rows = buildEquipmentRows({ imei: '869731052727815', manufacturer: 'Concox', modelName: 'J16', integrationStatus: 'registered', sim: { iccid: '8955', phoneNumber: '(11) 91234-5678', provider: 'arqia' } });
    expect(byId(rows, 'imei')?.value).toBe('869731052727815');
    expect(byId(rows, 'model')?.value).toBe('Concox J16');
    expect(byId(rows, 'msisdn')?.value).toBe('(11) 91234-5678');
    expect(byId(rows, 'provider')?.value).toBe('Arqia');
    expect(byId(rows, 'integration')?.value).toBe('Integrado ao servidor');
  });

  it('chip sem número e sem chip têm motivos diferentes', () => {
    const semNumero = buildEquipmentRows({ imei: '1', sim: { iccid: '8955' } });
    expect(byId(semNumero, 'msisdn')?.value).toBeNull();
    expect(byId(semNumero, 'msisdn')?.missing).toMatch(/não tem número/);
    const semChip = buildEquipmentRows({ imei: '1', sim: null });
    expect(byId(semChip, 'msisdn')?.missing).toBe('Nenhum chip vinculado');
    expect(byId(semChip, 'iccid')?.missing).toBe('Nenhum chip vinculado');
  });

  it('avisa quando o bloqueio foi desativado no equipamento', () => {
    expect(byId(buildEquipmentRows({ imei: '1', blockingDisabled: true }), 'blocking')?.value).toBe('Desativado neste equipamento');
    expect(byId(buildEquipmentRows({ imei: '1' }), 'blocking')).toBeUndefined();
  });
});
