import assert from 'node:assert/strict';
import test from 'node:test';
import { fleetEntryPlate, splitFleetReport, withReadablePlates, type FleetRefreshReport } from './fleetRefreshService.js';
import { encryptTenantValue } from './vehicleSearch.js';

test('splits thousands of vehicle outcomes and map positions into bounded Firestore parts', () => {
  const report: FleetRefreshReport = {
    id: 'run', tenantId: 'tenant', trigger: 'worker', startedAt: 1, completedAt: 2, busy: false,
    summary: { totalVehicles: 5_001, linkedVehicles: 5_001, positionsUpdated: 5_001, addressesResolved: 0, addressesReused: 0, addressesFailed: 0, withoutPosition: 0, errors: 0 },
    vehicles: Array.from({ length: 5_001 }, (_, index) => ({ vehicleId: String(index), plate: `ABC${index}`, model: '', tagId: String(index), tagIdentifier: String(index), provider: 'traccar' as const, status: 'updated' as const, address: null, timestamp: 1, ageMinutes: 0, attemptedAt: 1 })),
    locations: Array.from({ length: 5_001 }, (_, index) => ({ tagId: String(index), lat: -5.7, lon: -35.2, timestamp: 1 })),
  };
  const parts = splitFleetReport(report);
  assert.equal(parts.length, 51);
  assert.ok(parts.every(part => part.vehicles.length <= 100 && part.locations.length <= 100));
  assert.deepEqual(parts.flatMap(part => part.vehicles), report.vehicles);
  assert.deepEqual(parts.flatMap(part => part.locations), report.locations);
});

test('report shows the readable plate even though the vehicle stores it encrypted', () => {
  const stored = encryptTenantValue('tenant-a', 'ABC1D23');
  assert.notEqual(stored, 'ABC1D23');
  assert.equal(fleetEntryPlate('tenant-a', stored), 'ABC1D23');
  assert.equal(fleetEntryPlate('tenant-a', 'ABC1D23'), 'ABC1D23');
  assert.equal(fleetEntryPlate('tenant-a', ''), 'Sem placa');
  assert.equal(fleetEntryPlate('tenant-a', undefined), 'Sem placa');
});

test('reports saved before the fix are decrypted on read and plain plates pass through', () => {
  const report = { vehicles: [
    { vehicleId: '1', plate: encryptTenantValue('tenant-a', 'XYZ9K88'), model: 'GOL' },
    { vehicleId: '2', plate: 'QWE1R23', model: 'UNO' },
  ] } as unknown as FleetRefreshReport;
  assert.deepEqual(withReadablePlates('tenant-a', report).vehicles.map(entry => entry.plate), ['XYZ9K88', 'QWE1R23']);
});
