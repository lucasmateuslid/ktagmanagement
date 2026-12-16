import { describe, expect, it } from 'vitest';
import type { ManagedTracker } from '@ktag/shared';
import { mapTrackersToExportData, toCsv } from './trackerExport';
import type { TrackerRow } from './trackerList';

const tracker = { id: '1', imei: '860100000000015', modelId: 'm', modelName: 'FMB920', manufacturer: 'Teltonika', status: 'em_uso', stockId: 'Natal', batch: 'L-1', createdAt: 0, updatedAt: 0 } as ManagedTracker;
const row: TrackerRow = {
  tracker, band: 'online', active: true, code: '#000015',
  status: { id: '1', band: 'online', lastConnectionAt: Date.UTC(2026, 10, 24, 15), lastPositionAt: null, ignition: true, blocked: false, charging: null, batteryLevel: null, powerVoltage: null, source: 'cache' },
  vehicle: { id: 'v', plate: 'ABC1D23', model: 'Strada' }, sim: { id: 's', iccid: '8955', phoneNumber: '(84) 99999-0001', provider: 'arqia' },
};

describe('trackerExport', () => {
  it('mapeia linhas para colunas legíveis, com "Sem informação" quando falta dado', () => {
    const [out] = mapTrackersToExportData([row, { ...row, status: undefined, vehicle: undefined, band: 'unknown', active: false }]);
    expect(out).toMatchObject({ 'Código': '#000015', 'Veículo': 'ABC1D23 - Strada', 'Comunicação': 'Online', 'Ignição': 'Ligada', 'Bloqueio': 'Desbloqueado', 'Alimentação': 'Sem informação', 'Situação': 'Ativo' });
    const second = mapTrackersToExportData([{ ...row, status: undefined, vehicle: undefined, band: 'unknown', active: false }])[0];
    expect(second).toMatchObject({ 'Veículo': 'Sem veículo', 'Situação': 'Inativo', 'Comunicação': 'Sem informação', 'Última conexão': '' });
  });
  it('gera CSV com BOM, aspas escapadas e proteção contra fórmula', () => {
    const csv = toCsv([{ A: 'diz "oi"', B: '=SOMA(1)' }]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('"diz ""oi"""');
    expect(csv).toContain(`"'=SOMA(1)"`);
    expect(toCsv([])).toBe('');
  });
});
