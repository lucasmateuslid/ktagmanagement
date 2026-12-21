import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
const projectId = 'demo-ktag-local';
const app = initializeApp({ projectId });
const auth = getAuth(app);
const db = getFirestore(app);

const accounts = [
  { uid: 'superadmin-local', email: 'superadmin@local.test', role: 'admin', claims: { superadmin: true } },
  { uid: 'admin-a', email: 'admin.a@local.test', role: 'admin', tenantId: 'empresa-a' },
  { uid: 'operador-a', email: 'operador.a@local.test', role: 'user', tenantId: 'empresa-a', customRoleId: 'operador-rastreadores' },
  { uid: 'cliente-a', email: 'cliente.a@local.test', role: 'client', tenantId: 'empresa-a', clientId: 'cliente-a' },
  { uid: 'admin-b', email: 'admin.b@local.test', role: 'admin', tenantId: 'empresa-b' },
];

for (const account of accounts) {
  await auth.createUser({ uid: account.uid, email: account.email, password: 'Local123!', emailVerified: true }).catch(async error => {
    if (error.code !== 'auth/uid-already-exists') throw error;
    await auth.updateUser(account.uid, { email: account.email, password: 'Local123!', emailVerified: true });
  });
  await auth.setCustomUserClaims(account.uid, account.claims || { tn: { [account.tenantId]: account.role } });
}

const batch = db.batch();
const put = (path, data) => batch.set(db.doc(path), data, { merge: true });
const seededAt = Date.now();
const demoPosition = {
  id: `demo-position-${seededAt}`,
  tagId: 'ktag-demo-local',
  vehicleId: 'veiculo-a',
  provider: 'ktag',
  timestamp: seededAt,
  isodatetime: new Date(seededAt).toISOString(),
  lat: -5.744865,
  lon: -35.264398,
  conf: 100,
  status: 1,
  address: 'Posição demonstrativa local — Avenida Cidade Praia, Natal, RN',
};
put('system_admins/superadmin-local', { uid: 'superadmin-local', email: 'superadmin@local.test' });
put('tenants/empresa-a', { id: 'empresa-a', slug: 'empresa-a', name: 'Empresa A', active: true, settings: { features: ['trackers', 'scheduling'] } });
put('tenants/empresa-b', { id: 'empresa-b', slug: 'empresa-b', name: 'Empresa B', active: true, settings: { features: [] } });
put('tenants/empresa-a/public_settings/meta', { name: 'Empresa A', active: true, plan: 'basic' });
put('tenants/empresa-b/public_settings/meta', { name: 'Empresa B', active: true, plan: 'basic' });
// Identidade própria da empresa-b (whitelabel): azul, para testar botões e cores por empresa.
put('tenants/empresa-b/public_settings/whitelabel', { customAppName: 'Empresa B', themeColors: { primaryColor: '#2563eb' } });
for (const account of accounts.filter(item => item.tenantId)) {
  put(`tenants/${account.tenantId}/users/${account.uid}`, { id: account.uid, email: account.email, tenantId: account.tenantId, role: account.role, status: 'approved', clientId: account.clientId || null, customRoleId: account.customRoleId || null });
  put(`identities/${account.uid}`, { uid: account.uid, email: account.email, isGlobalAdmin: false });
  put(`identities/${account.uid}/memberships/${account.tenantId}`, { uid: account.uid, tenantId: account.tenantId, role: account.role, status: 'approved' });
}
put('tenants/empresa-a/custom_roles/operador-rastreadores', { name: 'Operador de rastreadores', permissions: ['ROUTE_ASSETS'] });
put('tenants/empresa-a/clients/cliente-a', { id: 'cliente-a', name: 'Cliente A', cpf: '', phone: '' });
put('tenants/empresa-a/clients/cliente-b', { id: 'cliente-b', name: 'Cliente B', cpf: '', phone: '' });
put('tenants/empresa-a/tags/ktag-demo-local', {
  id: 'ktag-demo-local', name: 'K-TAG DEMO LOCAL', type: 'K_TAG',
  accessoryId: 'DEMO-LOCAL', status: 'em_uso', linkedEntityType: 'vehicle',
  linkedEntityId: 'veiculo-a', linkedEntityName: 'AAA0A00', createdAt: seededAt,
  lastPosition: demoPosition,
});
// Blind index de placa, igual ao gravado pelo cadastro (web/services/security.ts).
const plateHash = plate => createHash('sha256').update(`${plate}KTAG_BLIND_INDEX_KEY_X9`).digest('hex');
put('tenants/empresa-a/vehicles/veiculo-a', {
  id: 'veiculo-a', clientId: 'cliente-a', plate: 'AAA0A00', plateHash: plateHash('AAA0A00'),
  model: 'Veículo demonstrativo local', type: 'carros', status: 'active',
  tagId: 'ktag-demo-local', createdAt: seededAt, lastPosition: demoPosition,
});
put('tenants/empresa-a/vehicles/veiculo-b', {
  id: 'veiculo-b', clientId: 'cliente-b', plate: 'BBB0B00', plateHash: plateHash('BBB0B00'),
  model: 'Veículo sem rastreador', type: 'carros', status: 'active', createdAt: seededAt,
});
put('tenants/empresa-a/sim_cards/chip-a', { id: 'chip-a', iccid: '8955000000000000001', phoneNumber: '81999990001', status: 'in_stock' });
put('tenants/empresa-b/sim_cards/chip-b', { id: 'chip-b', iccid: '8955000000000000002', phoneNumber: '81999990002', status: 'in_stock' });

// Chips de demonstração para a análise de custos (empresa A): operadoras, valores, uso recente e parados.
{
  const DAY = 86_400_000; const t0 = Date.now();
  const demo = [
    // [provider, custo, status, dias sem comunicar (null = nunca), com equipamento?]
    ['algar', 12, 'installed', 1], ['algar', 12, 'installed', 2], ['algar', 12, 'installed', 0], ['algar', 12, 'installed', 4],
    ['algar', 19.9, 'installed', 1], ['algar', 12, 'in_stock', null], ['algar', 12, 'in_stock', null],
    ['arqia', 9.9, 'installed', 3], ['arqia', 9.9, 'installed', 90], ['arqia', 9.9, 'installed', 1], ['arqia', 14.9, 'installed', 2],
    ['smartsim', 15, 'installed', 5], ['smartsim', 15, 'returned', null], ['smartsim', 15, 'installed', 45], ['smartsim', 22, 'installed', 2],
    ['arya', 18, 'in_stock', null], ['arya', 18, 'installed', 1], ['arya', 18, 'installed', null], ['allcom', 25, 'retired', null],
  ];
  demo.forEach(([provider, monthlyCost, status, silentDays], index) => {
    const id = `seed-chip-${String(index + 1).padStart(2, '0')}`;
    put(`tenants/empresa-a/sim_cards/${id}`, {
      id, iccid: `89550000000000${String(1000 + index)}`, phoneNumber: `8499${String(70000 + index)}`, provider, monthlyCost, status, dataMb: 100,
      lastCommunicationAt: silentDays === null ? null : t0 - silentDays * DAY, stockEnteredAt: t0 - 120 * DAY, createdAt: t0 - 120 * DAY, updatedAt: t0,
    });
  });
}

// ── Frota de demonstração do Guardião 360 ─────────────────────────────────────
// Veículos da empresa-a com K-TAG e a última comunicação em idades variadas (minutos até 60 dias),
// mais equipamentos que nunca comunicaram. As idades são relativas ao momento do seed.
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
put('tenants/empresa-a/companies/regional-natal', { id: 'regional-natal', name: 'Regional Natal' });
put('tenants/empresa-a/companies/regional-recife', { id: 'regional-recife', name: 'Regional Recife' });
const demoClients = ['Transportes Potiguar', 'Maria das Dores', 'João Batista', 'Mercantil Ponta Negra', 'Locadora Ágil', 'Carlos Eduardo', 'Padaria Boa Esperança', 'Ana Paula Lima'];
demoClients.forEach((name, index) => put(`tenants/empresa-a/clients/seed-cliente-${index}`, { id: `seed-cliente-${index}`, name, cpf: '', phone: `8499${String(1000 + index).padStart(4, '0')}${String(2000 + index).slice(-4)}`, createdAt: seededAt - (index % 4) * 20 * DAY }));
const fleetSpec = [
  ['CCC1C11', 3 * MIN], ['CCC2C22', 90 * MIN], ['CCC3C33', 20 * HOUR], ['CCC4C44', 30 * HOUR],
  ['CCC5C55', 40 * HOUR], ['CCC6C66', 55 * HOUR], ['CCC7C77', 4 * DAY + 3 * HOUR], ['CCC8C88', 5 * DAY + 9 * HOUR],
  ['CCC9C99', 9 * DAY], ['DDD1D11', 12 * DAY], ['DDD2D22', 17 * DAY], ['DDD3D33', 25 * DAY],
  ['DDD4D44', 60 * DAY], ['DDD5D55', null], ['DDD6D66', null],
];
fleetSpec.forEach(([plate, age], index) => {
  const id = `seed-veiculo-${plate.toLowerCase()}`;
  const tagId = `seed-tag-${plate.toLowerCase()}`;
  const position = age === null ? null : {
    id: `seed-pos-${plate}`, tagId, vehicleId: id, provider: 'ktag', timestamp: seededAt - age, isodatetime: new Date(seededAt - age).toISOString(),
    lat: -5.79 + (index % 5) * 0.01, lon: -35.21 - (index % 4) * 0.01, conf: 100, status: 1, address: 'Natal, RN',
  };
  put(`tenants/empresa-a/tags/${tagId}`, {
    id: tagId, name: `K-TAG ${plate}`, type: 'K_TAG', accessoryId: `SEED-${plate}`, imei: `35${String(1000000000000 + index * 7919).slice(0, 13)}`,
    status: 'em_uso', linkedEntityType: 'vehicle', linkedEntityId: id, linkedEntityName: plate, createdAt: seededAt - (index % 6) * 12 * DAY,
    ...(position ? { lastPosition: position } : {}),
  });
  put(`tenants/empresa-a/vehicles/${id}`, {
    id, clientId: `seed-cliente-${index % demoClients.length}`, plate, plateHash: plateHash(plate), model: ['Fiat Strada', 'VW Gol', 'Honda CG 160', 'Chevrolet Onix', 'Toyota Hilux'][index % 5],
    type: index % 5 === 2 ? 'motos' : 'carros', status: 'active', tagId, companyId: index % 3 === 0 ? 'regional-recife' : 'regional-natal',
    createdAt: seededAt - (index % 6) * 12 * DAY, ...(position ? { lastPosition: position } : {}),
  });
});
// Serviços de demonstração (hoje, mês atual e mês anterior) para a agenda do dia e os indicadores do dashboard.
const ymd = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const today = new Date(seededAt);
const daysFromToday = offset => ymd(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset));
const previousMonthDay = day => ymd(new Date(today.getFullYear(), today.getMonth() - 1, day));
const scheduleSpec = [
  // [data, hora, status, tipo]
  [daysFromToday(0), '08:30', 'Concluída', 'Instalação'], [daysFromToday(0), '09:00', 'Em andamento', 'Instalação'], [daysFromToday(0), '09:30', 'Confirmada', 'Manutenção'],
  [daysFromToday(0), '10:15', 'Confirmada', 'Instalação'], [daysFromToday(0), '14:00', 'Confirmada', 'Vistoria'], [daysFromToday(0), '15:30', 'Solicitada', 'Retirada'],
  [daysFromToday(0), '16:00', 'Cancelada', 'Manutenção'],
  [daysFromToday(-3), '09:00', 'Concluída', 'Instalação'], [daysFromToday(-5), '11:00', 'Frustrada', 'Manutenção'], [daysFromToday(-6), '14:00', 'Concluída', 'Instalação'],
  [previousMonthDay(5), '09:00', 'Concluída', 'Instalação'], [previousMonthDay(9), '10:00', 'Concluída', 'Manutenção'], [previousMonthDay(12), '13:00', 'Concluída', 'Instalação'],
  [previousMonthDay(15), '15:00', 'Cancelada', 'Instalação'], [previousMonthDay(20), '16:00', 'Frustrada', 'Manutenção'], [previousMonthDay(22), '08:00', 'Concluída', 'Vistoria'],
];
scheduleSpec.forEach(([date, time, status, serviceType], index) => {
  const id = `seed-servico-${index}`;
  put(`tenants/empresa-a/schedules/${id}`, {
    id, requesterId: 'admin-a', requesterName: 'Admin A', clientName: demoClients[index % demoClients.length], vehiclePlate: fleetSpec[index % fleetSpec.length][0],
    vehicleModel: 'Veículo de demonstração', fipeValue: '', deviceType: 'Tag', serviceType, preferredDate: date, preferredTime: time, confirmedDate: date, confirmedTime: time,
    locationAddress: 'Natal, RN', locationLat: -5.79, locationLng: -35.21, status, history: [], createdAt: seededAt - index * HOUR, companyId: 'regional-natal',
  });
});
// Isolamento: a empresa-b tem a própria frota e a própria ficha.
['EEE1E11', 'EEE2E22'].forEach((plate, index) => {
  const id = `seed-b-veiculo-${index}`, tagId = `seed-b-tag-${index}`, age = index === 0 ? 3 * DAY : 5 * MIN;
  const position = { id: `seed-b-pos-${index}`, tagId, vehicleId: id, provider: 'ktag', timestamp: seededAt - age, lat: -8.05, lon: -34.9, conf: 100, status: 1, address: 'Recife, PE' };
  put(`tenants/empresa-b/tags/${tagId}`, { id: tagId, name: `K-TAG ${plate}`, type: 'K_TAG', accessoryId: `SEEDB-${plate}`, status: 'em_uso', linkedEntityType: 'vehicle', linkedEntityId: id, linkedEntityName: plate, createdAt: seededAt, lastPosition: position });
  put(`tenants/empresa-b/vehicles/${id}`, { id, plate, plateHash: plateHash(plate), model: 'Veículo da Empresa B', type: 'carros', status: 'active', tagId, createdAt: seededAt, lastPosition: position });
});
await batch.commit();

console.log('Fixtures locais carregadas. Senha de todas as contas: Local123!');

// ── PostgreSQL (opcional): fichas do Guardião e roubos do Centro de Segurança ─────
if (process.env.DATABASE_URL) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  try {
    await pool.query("DELETE FROM guardian_treatments WHERE id LIKE 'seed-%'");
    await pool.query("DELETE FROM security_incidents WHERE id LIKE 'seed-%'");
    const ago = ms => new Date(seededAt - ms);
    const treatments = [
      // [tenant, veículo, placa, modelo, status, causa, ações, responsável, aberta há, anotação]
      ['empresa-a', 'seed-veiculo-ccc6c66', 'CCC6C66', 'Chevrolet Onix', 'contacting', 'chip_operator', { smsSent: true, maintenanceDone: false, contact: 'no_answer' }, ['operador-a', 'Operador A'], 20 * HOUR, 'SMS enviado ao chip; cliente não atendeu.'],
      ['empresa-a', 'seed-veiculo-ddd1d11', 'DDD1D11', 'Fiat Strada', 'awaiting_client', 'client', { smsSent: false, maintenanceDone: false, contact: 'answered' }, ['admin-a', 'Admin A'], 3 * DAY, 'Cliente disse que o carro está parado na oficina.'],
      ['empresa-a', 'seed-veiculo-ddd3d33', 'DDD3D33', 'Toyota Hilux', 'scheduled', 'equipment', { smsSent: true, maintenanceDone: false, contact: 'answered' }, ['admin-a', 'Admin A'], 5 * DAY, 'Troca do equipamento agendada.'],
      ['empresa-a', 'seed-veiculo-ccc2c22', 'CCC2C22', 'VW Gol', 'no_contact', 'other', { smsSent: false, maintenanceDone: false, contact: 'no_answer' }, [null, null], 2 * DAY, 'Voltou a comunicar depois da ficha aberta.'],
      ['empresa-b', 'seed-b-veiculo-0', 'EEE1E11', 'Veículo da Empresa B', 'pending', null, { smsSent: false, maintenanceDone: false, contact: 'not_tried' }, [null, null], 6 * HOUR, 'Ficha da empresa-b (não deve aparecer na empresa-a).'],
    ];
    for (const [tenant, vehicleId, plate, model, status, cause, actions, [assignee, assigneeName], openedAgo, note] of treatments) {
      const id = `seed-ficha-${plate.toLowerCase()}`;
      await pool.query(
        `INSERT INTO guardian_treatments (tenant_id, id, vehicle_id, vehicle_plate, vehicle_model, status, cause, actions, assigned_to, assigned_to_name, outage_since, opened_at, notes, created_by, created_by_name, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'seed','Seed local','seed')`,
        [tenant, id, vehicleId, plate, model, status, cause, JSON.stringify(actions), assignee, assigneeName, ago(openedAgo + 2 * DAY), ago(openedAgo), note],
      );
      await pool.query(`INSERT INTO guardian_treatment_events (tenant_id, id, treatment_id, type, actor_id, actor_name, data, created_at) VALUES ($1,$2,$3,'created','seed','Seed local','{}',$4)`, [tenant, `${id}-e1`, id, ago(openedAgo)]);
      await pool.query(`INSERT INTO guardian_treatment_events (tenant_id, id, treatment_id, type, actor_id, actor_name, data, created_at) VALUES ($1,$2,$3,'note','seed','Seed local',$4,$5)`, [tenant, `${id}-e2`, id, JSON.stringify({ text: note }), ago(openedAgo - HOUR)]);
    }
    // Roubos e furtos distribuídos pelos últimos seis meses (empresa-a), um cancelado que não deve contar.
    const incidents = [
      [5, 'robbery', 'recovered'], [5, 'theft', 'lost'], [4, 'theft', 'recovered'], [3, 'robbery', 'open'], [3, 'robbery', 'recovered'],
      [2, 'theft', 'recovered'], [1, 'robbery', 'lost'], [1, 'theft', 'open'], [0, 'robbery', 'open'], [2, 'theft', 'cancelled'],
    ];
    for (const [index, [monthsAgo, type, status]] of incidents.entries()) {
      const when = new Date(seededAt - monthsAgo * 30 * DAY - (index % 5) * DAY);
      await pool.query(
        `INSERT INTO security_incidents (tenant_id, id, vehicle_plate, vehicle_model, type, status, occurred_at, source, created_by, created_by_name)
         VALUES ('empresa-a', $1, $2, 'Veículo de demonstração', $3, $4, $5, 'manual', 'seed', 'Seed local')`,
        [`seed-incident-${index}`, `SEED${String(index).padStart(3, '0')}`.slice(0, 7), type, status, when],
      );
    }
    console.log('Fichas do Guardião e roubos de demonstração gravados no PostgreSQL.');
  } catch (error) {
    console.warn('Seed do PostgreSQL ignorado:', error.message);
  } finally {
    await pool.end();
  }
}
