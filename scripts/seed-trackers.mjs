// Dados de teste idempotentes para a lista de equipamentos (emuladores).
// Uso: FIRESTORE_EMULATOR_HOST=127.0.0.1:18080 node scripts/seed-trackers.mjs [tenant]
import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:18080';
const tenant = process.argv[2] || 'empresa-a';
const db = getFirestore(initializeApp({ projectId: 'demo-ktag-local' }, 'seed-trackers'));
const now = Date.now();
const MIN = 60_000, H = 60 * MIN, D = 24 * H;
const path = sub => `tenants/${tenant}/${sub}`;
const plateHash = plate => createHash('sha256').update(`${plate}KTAG_BLIND_INDEX_KEY_X9`).digest('hex');
const luhn = base => { let sum = 0; [...base].reverse().forEach((d, i) => { let n = Number(d); if (i % 2 === 0) { n *= 2; if (n > 9) n -= 9; } sum += n; }); return base + String((10 - (sum % 10)) % 10); };
const imei = n => luhn(`86010000000${String(n).padStart(3, '0')}`);

const suppliers = [
  { id: 'forn-rastro', name: 'Rastro Distribuidora' }, { id: 'forn-telemetria', name: 'Telemetria Brasil' }, { id: 'forn-gps', name: 'GPS Import' },
];
const models = [
  ['teltonika-fmb920', 'Teltonika', 'FMB920'], ['suntech-st340u', 'Suntech', 'ST340U'], ['queclink-gv55', 'Queclink', 'GV55'],
  ['concox-gt06n', 'Concox', 'GT06N'], ['meitrack-t366g', 'Meitrack', 'T366G'], ['jimi-iot-vl103m', 'Jimi IoT', 'VL103M'],
];
const vehicles = [
  ['veic-t1', 'RTA1A11', 'Fiat Strada 2022'], ['veic-t2', 'RTB2B22', 'VW Saveiro 2021'], ['veic-t3', 'RTC3C33', 'Hyundai HB20 2023'],
  ['veic-t4', 'RTD4D44', 'Honda CG 160 2022'], ['veic-t5', 'RTE5E55', 'Toyota Hilux 2020'], ['veic-t6', 'RTF6F66', 'Chevrolet Onix 2021'],
  ['veic-t7', 'RTG7G77', 'Mercedes Accelo 2019'],
];
// [n, model, supplier, stock, batch, vehicle, lastComm (ms atrás | null), simLast, chip?, active, ignition, charging, blockedState, extra]
const rows = [
  [1, 0, 0, 'Estoque Natal', 'L-2411', 'veic-t1', 1 * MIN, null, true, true, true, true, false],
  [2, 1, 0, 'Estoque Natal', 'L-2411', 'veic-t2', 3 * MIN, null, true, true, false, true, false],
  [3, 2, 1, 'Estoque Natal', 'L-2411', 'veic-t3', 3 * H, null, true, true, false, true, true],
  [4, 0, 1, 'Estoque Recife', 'L-2410', 'veic-t4', 14 * H, null, true, true, false, false, false],
  [5, 3, 2, 'Estoque Recife', 'L-2410', 'veic-t5', 22 * H, null, true, true, false, true, false],
  [6, 4, 2, 'Estoque Natal', 'L-2409', 'veic-t6', 30 * H, null, true, true, false, true, false],
  [7, 1, 0, 'Estoque Natal', 'L-2409', 'veic-t7', 34 * H, null, true, true, false, false, false],
  [8, 5, 1, 'Estoque Recife', 'L-2408', null, 2 * D, null, true, true, null, null, null],
  [9, 2, 1, 'Estoque Recife', 'L-2408', null, 5 * D, null, true, true, null, null, null],
  [10, 3, 2, 'Estoque Natal', 'L-2407', null, 12 * D, null, true, true, null, null, null],
  [11, 0, 0, 'Estoque Natal', 'L-2412', null, null, 4 * MIN, true, true, null, null, null],
  [12, 4, 2, 'Estoque Natal', 'L-2412', null, null, 5 * H, true, true, null, null, null],
  [13, 5, 1, 'Estoque Recife', 'L-2412', null, null, null, false, true, null, null, null],
  [14, 1, 0, 'Estoque Recife', 'L-2406', null, null, null, false, false, null, null, null],
];

const batch = db.batch();
suppliers.forEach(s => batch.set(db.doc(path(`equipment_suppliers/${s.id}`)), { ...s, active: true, createdAt: now, updatedAt: now }, { merge: true }));
vehicles.forEach(([id, plate, model]) => batch.set(db.doc(path(`vehicles/${id}`)), { id, plate, plateHash: plateHash(plate), model, type: 'carros', status: 'active', createdAt: now }, { merge: true }));
const audit = [];
rows.forEach(([n, m, s, stock, lot, vehicleId, ago, simAgo, hasChip, active, ignition, charging, blocked]) => {
  const id = imei(n); const [modelId, manufacturer, modelName] = models[m];
  const chipId = hasChip ? `chip-t${n}` : undefined;
  const lastComm = ago == null ? undefined : now - ago;
  if (chipId) batch.set(db.doc(path(`sim_cards/${chipId}`)), {
    id: chipId, iccid: `895501000000000${String(n).padStart(4, '0')}`, phoneNumber: `8499${String(900000 + n).padStart(6, '0')}`.slice(0, 11),
    provider: 'arqia', monthlyCost: 12, status: vehicleId ? 'in_use' : 'reserved', trackerId: id, stockEnteredAt: now - 40 * D, createdAt: now - 40 * D, updatedAt: now,
    ...(simAgo != null ? { lastCommunicationAt: now - simAgo } : {}),
  });
  const doc = {
    id, imei: id, modelId, modelName, manufacturer, status: vehicleId ? 'em_uso' : 'disponível',
    serialNumber: `SN${String(n).padStart(6, '0')}`, stockId: stock, batch: lot, supplierId: suppliers[s].id,
    purchaseDate: new Date(now - (60 + n) * D).toISOString().slice(0, 10), purchaseValue: 189.9, warrantyMonths: 12,
    blockingEnabled: false, active,
    ...(n <= 10 ? { integrationStatus: 'registered', traccarDeviceId: 100 + n } : { integrationStatus: 'pending' }), createdAt: now - (50 - n) * D, updatedAt: now,
    ...(chipId ? { simCardId: chipId } : {}), ...(vehicleId ? { vehicleId } : {}),
    ...(lastComm ? { lastCommunicationAt: lastComm, lastPosition: { lat: -5.79 + n * 0.01, lon: -35.2 - n * 0.01, timestamp: lastComm - MIN } } : {}),
    ...(lastComm && ignition != null ? { lastTelemetry: { ignition, charging, powerVoltage: charging ? 12.4 : 4.1 } } : {}),
    ...(blocked != null ? { blockedState: blocked } : {}),
  };
  batch.set(db.doc(path(`trackers/${id}`)), doc);
  batch.set(db.doc(`traccar_tracker_identifiers/${id}`), { tenantId: tenant, imei: id, createdAt: now }, { merge: true });
  if (vehicleId) batch.set(db.doc(path(`vehicles/${vehicleId}`)), { trackerId: id, installationType: 'tracker_only' }, { merge: true });
  if (vehicleId) batch.set(db.doc(path(`tracker_assignments/seed-${n}`)), { trackerId: id, vehicleId, startedAt: now - 20 * D, endedAt: null }, { merge: true });
  audit.push([`seed-a-${n}-c`, { userId: 'admin-a', tenantId: tenant, event: 'tracker.created', entity: 'Tracker', entityId: id, timestamp: new Date(now - (50 - n) * D) }]);
  if (vehicleId) audit.push([`seed-a-${n}-l`, { userId: 'admin-a', tenantId: tenant, event: 'tracker.linked', entityId: id, vehicleId, timestamp: new Date(now - 20 * D) }]);
});
audit.forEach(([id, data]) => batch.set(db.doc(path(`audit_logs/${id}`)), data));
batch.set(db.doc(path('tracker_commands/seed-cmd-1')), { trackerId: imei(1), key: 'position_single', label: 'Solicitar posição', userId: 'admin-a', at: now - 2 * H, status: 'sent' });
batch.set(db.doc(path('tracker_commands/seed-cmd-2')), { trackerId: imei(1), key: 'reboot', label: 'Reiniciar equipamento', userId: 'admin-a', at: now - 3 * D, status: 'failed', message: 'O envio falhou ou o resultado é incerto.' });
await batch.commit();
console.log(`Seed de rastreadores gravado em ${tenant}: ${rows.length} equipamentos, ${vehicles.length} veículos, ${suppliers.length} fornecedores.`);
