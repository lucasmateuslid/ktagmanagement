// Dados de teste idempotentes para Agendamentos e Calendário (emuladores).
// Uso: FIRESTORE_EMULATOR_HOST=127.0.0.1:18080 node scripts/seed-schedules.mjs [tenant]
// Cria 6 técnicos e 30 agendamentos espalhados em 3 semanas (anterior, atual e próxima), em todos os status e tipos.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:18080';
const tenant = process.argv[2] || 'empresa-a';
const db = getFirestore(initializeApp({ projectId: 'demo-ktag-local' }, 'seed-schedules'));
const path = sub => `tenants/${tenant}/${sub}`;
const now = Date.now();
const DAY = 86_400_000;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = new Date(); today.setHours(12, 0, 0, 0);
const weekStart = new Date(today); weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7));
const day = offset => { const d = new Date(weekStart); d.setDate(weekStart.getDate() + offset); return iso(d); }; // offset 0 = segunda desta semana

const technicians = [
  { id: 'tec-1', name: 'Carlos Menezes', phone: '84991110001', color: '#2563eb', services: ['Rastreador', 'Rastreador + Tag', 'Tag'], serviceLocationType: 'Domicílio' },
  { id: 'tec-2', name: 'Fernanda Lima', phone: '84991110002', color: '#16a34a', services: ['Rastreador', 'Tag'], serviceLocationType: 'Domicílio' },
  { id: 'tec-3', name: 'Rafael Souza', phone: '84991110003', color: '#9333ea', services: ['Rastreador', 'Rastreador + Tag'], serviceLocationType: 'Ponto Fixo' },
  { id: 'tec-4', name: 'Juliana Prado', phone: '84991110004', color: '#db2777', services: ['Rastreador', 'Rastreador + Tag', 'Tag'], serviceLocationType: 'Domicílio' },
  { id: 'tec-5', name: 'Marcos Tavares', phone: '84991110005', color: '#0891b2', services: ['Rastreador'], serviceLocationType: 'Domicílio' },
  { id: 'tec-6', name: 'Patricia Nunes', phone: '84991110006', color: '#ea580c', services: ['Rastreador + Tag', 'Tag'], serviceLocationType: 'Ponto Fixo' },
].map((t, i) => ({
  ...t, email: `tecnico${i + 1}@local.test`, active: true,
  unavailableDates: i === 1 ? [day(1 + 0), day(8)] : i === 4 ? [day(2), day(3)] : [], // tec-2 e tec-5 indisponíveis (hoje cai em um deles conforme o dia)
  serviceRates: { installation: 80, maintenance: 60, removal: 40, inspection: 30, tagInstallation: 25, tagRemoval: 15, tagExchange: 20 },
  balanceInHand: 0,
}));
// Garante que algum técnico esteja indisponível hoje (aviso de equipe).
technicians[2].unavailableDates = [iso(today)];

const people = [
  { clientId: 'cliente-a', name: 'Cliente A', phone: '84988880001' },
  { clientId: 'cliente-b', name: 'Cliente B', phone: '84988880002' },
];
const vehicles = [
  ['veic-t1', 'RTA1A11', 'Fiat Strada 2022', 'cliente-a'], ['veic-t2', 'RTB2B22', 'VW Saveiro 2021', 'cliente-a'],
  ['veic-t3', 'RTC3C33', 'Hyundai HB20 2023', 'cliente-a'], ['veic-t4', 'RTD4D44', 'Honda CG 160 2022', 'cliente-b'],
  ['veic-t5', 'RTE5E55', 'Toyota Hilux 2020', 'cliente-b'], ['veic-t6', 'RTF6F66', 'Chevrolet Onix 2021', 'cliente-b'],
  ['veic-t7', 'RTG7G77', 'Mercedes Accelo 2019', 'cliente-a'], ['veiculo-a', 'AAA0A00', 'Veículo demonstrativo local', 'cliente-a'],
];
const places = [
  ['Av. Prudente de Morais, 1200 - Lagoa Nova, Natal/RN', -5.8128, -35.2056], ['Rua Mipibu, 45 - Petrópolis, Natal/RN', -5.7945, -35.2033],
  ['Av. Engenheiro Roberto Freire, 2500 - Capim Macio, Natal/RN', -5.8586, -35.2055], ['Rua Seridó, 300 - Tirol, Natal/RN', -5.8004, -35.2018],
  ['Av. Salgado Filho, 1800 - Candelária, Natal/RN', -5.8276, -35.2246], ['Rua Raimundo Chaves, 90 - Candelária, Natal/RN', -5.8369, -35.2187],
];
const times = ['08:00', '09:30', '11:00', '13:30', '15:00', '16:30'];
const SERVICES = ['Instalação', 'Manutenção', 'Retirada', 'Vistoria'];
const DEVICES = ['Rastreador', 'Rastreador + Tag', 'Tag', 'Não precisa'];
const STATUSES = ['Solicitada', 'Em análise', 'Em orçamento', 'Autorizada', 'Confirmada', 'Reagendada', 'Técnico no local', 'Cliente no local', 'Em andamento', 'Cancelada', 'Concluída', 'Frustrada', 'Aguardando Vínculo'];
const NEEDS_TECH = new Set(['Confirmada', 'Reagendada', 'Técnico no local', 'Cliente no local', 'Em andamento', 'Concluída', 'Frustrada', 'Aguardando Vínculo', 'Autorizada']);

// [offset de dia, status, serviço, dispositivo] — 3 semanas: -7..13
const plan = [
  [-7, 'Concluída'], [-7, 'Concluída'], [-6, 'Concluída'], [-6, 'Frustrada'], [-5, 'Concluída'], [-5, 'Cancelada'], [-4, 'Aguardando Vínculo'], [-3, 'Concluída'], [-2, 'Concluída'],
  [-1, 'Concluída'], [0, 'Concluída'], [0, 'Em andamento'], [0, 'Técnico no local'], [0, 'Cliente no local'], [0, 'Confirmada'], [1, 'Confirmada'], [1, 'Reagendada'],
  [2, 'Confirmada'], [2, 'Autorizada'], [3, 'Confirmada'], [3, 'Em orçamento'], [4, 'Confirmada'], [4, 'Em análise'], [5, 'Solicitada'], [7, 'Confirmada'],
  [8, 'Confirmada'], [9, 'Solicitada'], [10, 'Em análise'], [11, 'Reagendada'], [12, 'Solicitada'],
];

const batch = db.batch();
technicians.forEach(t => batch.set(db.doc(path(`technicians/${t.id}`)), t, { merge: true }));
plan.forEach(([offset, status], i) => {
  const service = SERVICES[i % SERVICES.length];
  const device = DEVICES[(i + (service === 'Retirada' ? 1 : 0)) % 3];
  const [vid, plate, model, clientId] = vehicles[i % vehicles.length];
  const person = people.find(p => p.clientId === clientId);
  const [address, lat, lng] = places[i % places.length];
  const tech = NEEDS_TECH.has(status) ? technicians[i % 6] : undefined;
  const date = day(offset);
  const time = times[i % times.length];
  const created = Math.min(new Date(`${date}T08:00:00`).getTime() - (2 + (i % 3)) * DAY, now - (1 + (i % 7)) * 5 * 3_600_000); // nunca no futuro
  const confirmed = !['Solicitada', 'Em análise', 'Em orçamento', 'Cancelada'].includes(status);
  const id = `seed-ag-${String(i + 1).padStart(2, '0')}`;
  batch.set(db.doc(path(`schedules/${id}`)), {
    id, requesterId: 'admin-a', requesterName: 'Admin A', clientId, clientName: person.name, clientPhone: person.phone,
    vehicleId: vid, vehiclePlate: plate, vehicleModel: model, fipeValue: String(40000 + i * 3500),
    deviceType: service === 'Vistoria' ? 'Não precisa' : device, serviceType: service,
    preferredDate: date, preferredTime: time, locationAddress: address, locationLat: lat, locationLng: lng,
    status, history: [{ actionBy: 'Admin A', action: 'Solicitação criada', timestamp: created, statusSnapshot: 'Solicitada' }],
    createdAt: created, needsInspection: service === 'Vistoria', paymentOnSite: i % 4 === 0,
    ...(i % 5 === 0 ? { notes: 'Cliente pede atendimento no estacionamento coberto.' } : {}),
    ...(status === 'Cancelada' ? { cancellationReason: 'Cliente desistiu do serviço.' } : {}),
    ...(tech ? { technicianId: tech.id } : {}),
    ...(confirmed ? { confirmedDate: date, confirmedTime: time } : {}),
    ...(['Em andamento', 'Concluída', 'Aguardando Vínculo'].includes(status) ? { displacementValue: 20 + (i % 4) * 5, adhesionValue: 150 + (i % 3) * 30, financialObs: '' } : {}),
    ...(status === 'Concluída' ? { technicianPaid: i % 2 === 0, technicianPaymentAmount: 80 } : {}),
  }, { merge: false });
});

// ---- Agenda operacional por empresa (janelas, regiões, escalas, bloqueios e gestora) ----
batch.set(db.doc(path('schedule_config/main')), { timezone: 'America/Fortaleza', slotMinutes: 60, defaultDailyCapacity: 8 }, { merge: true });
const box = (south, north) => [{ lat: south, lng: -35.35 }, { lat: south, lng: -35.10 }, { lat: north, lng: -35.10 }, { lat: north, lng: -35.35 }];
[
  { id: 'zona-sul', code: 'ZONA_SUL', name: 'Zona Sul', groupName: 'Zona Sul / Parnamirim', color: '#10b981', priority: 30, enabled: true, polygon: box(-5.95, -5.82) },
  { id: 'central', code: 'CENTRAL', name: 'Central', groupName: 'Central / Zona Norte', color: '#3b82f6', priority: 20, enabled: true, polygon: box(-5.82, -5.78) },
  { id: 'zona-norte', code: 'ZONA_NORTE', name: 'Zona Norte', groupName: 'Central / Zona Norte', color: '#6366f1', priority: 30, enabled: true, polygon: box(-5.78, -5.65) },
  { id: 'outras', code: 'OTHER', name: 'Outras regiões', color: '#71717a', priority: -1, enabled: true, fallback: true },
].forEach(region => batch.set(db.doc(path(`schedule_regions/${region.id}`)), region, { merge: true }));
const MORNING = ['M1', 'M2', 'M3', 'M4'], AFTERNOON = ['T1', 'T2', 'T3', 'T4'];
['tec-1', 'tec-2', 'tec-4'].forEach(technicianId => {
  [1, 2, 3, 4, 5].forEach(dayOfWeek => {
    const id = `${technicianId}-w${dayOfWeek}`;
    batch.set(db.doc(path(`technician_availability/${id}`)), {
      id, technicianId, scope: 'WEEKLY', dayOfWeek, startTime: '08:00', endTime: '17:00', enabled: true, breaks: [],
      allowedWindows: [...MORNING, ...AFTERNOON],
    }, { merge: true });
  });
});
batch.set(db.doc(path('technicians/tec-g1')), {
  id: 'tec-g1', name: 'Gestora Alfa', companyName: 'Gestora Alfa Serviços', phone: '84991110099', email: 'alfa@local.test', active: true, color: '#7c3aed',
  providerType: 'MANAGEMENT_COMPANY', serviceLocationType: 'Domicílio', services: ['Rastreador', 'Rastreador + Tag', 'Tag'], dailyCapacity: 6,
  managedTechnicians: [{ id: 'm1', name: 'Diego Alfa', phone: '84991110098' }, { id: 'm2', name: 'Eduarda Alfa', phone: '84991110097' }],
  serviceRates: { installation: 80, maintenance: 60, removal: 40, inspection: 30 }, balanceInHand: 0,
}, { merge: true });
[
  { id: 'seed-bloq-1', technicianId: 'tec-1', date: iso(today), period: 'CUSTOM', startTime: '11:00', endTime: '12:00', reason: 'Consulta médica' },
  { id: 'seed-bloq-2', technicianId: 'tec-5', date: iso(today), period: 'CUSTOM', startTime: '08:00', endTime: '19:00', reason: 'Serviços apenas em João Pessoa' },
  { id: 'seed-bloq-3', technicianId: 'tec-4', date: day(2), period: 'MORNING', reason: 'Treinamento' },
].forEach(block => batch.set(db.doc(path(`schedule_blocks/${block.id}`)), block, { merge: true }));
await batch.commit();
console.log(`seed-schedules: ${technicians.length + 1} técnicos, ${plan.length} agendamentos, 4 regiões, escalas e 3 bloqueios em ${tenant}`);
