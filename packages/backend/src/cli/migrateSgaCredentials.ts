/**
 * Move as credenciais do SGA de tenants/{tid}/settings/config (texto puro) para o cofre
 * de integrações (tenants/{tid}/integrations/sga, cifrado).
 *
 *   npm run integrations:migrate-sga --workspace=@ktag/backend                    # simulação (não grava)
 *   npm run integrations:migrate-sga --workspace=@ktag/backend -- --apply         # grava no cofre
 *   npm run integrations:migrate-sga --workspace=@ktag/backend -- --apply --tenant=acme
 *   ... -- --purge --tenant=acme   # apaga os campos hinova* do settings/config (só tenants cujo teste de conexão no cofre está "ok")
 *
 * Seguro para repetir: tenant que já tem registro no cofre é ignorado. Nunca imprime segredos.
 * Os campos antigos só são apagados com --purge, depois de você confirmar que a consulta funciona pelo cofre.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../services/firebaseAdmin.js';
import { integrationService } from '../services/integrations/integrationStore.js';
import { assertVaultConfiguredForProduction, keyringFromEnv } from '../services/integrations/secretVault.js';

const apply = process.argv.includes('--apply');
const purge = process.argv.includes('--purge');
const tenantArg = process.argv.find(arg => arg.startsWith('--tenant='))?.slice('--tenant='.length);
if (tenantArg && !/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(tenantArg)) throw new Error('tenant inválido');
if (apply && purge) throw new Error('Use --apply e --purge em execuções separadas.');
if (purge && !tenantArg) throw new Error('--purge exige --tenant=<id>, um tenant por vez.');
if ((apply || purge) && !keyringFromEnv()) throw new Error('INTEGRATIONS_MASTER_KEY não configurada: nada será gravado.');
assertVaultConfiguredForProduction();

const LEGACY_FIELDS = ['hinovaUrl', 'hinovaToken', 'hinovaUser', 'hinovaPass'] as const;
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value).trim());

async function tenantIds(): Promise<string[]> {
  if (tenantArg) return [tenantArg];
  return (await adminDb.collection('tenants').select().get()).docs.map(doc => doc.id);
}

const summary = { migrated: 0, alreadyInVault: 0, noLegacy: 0, incomplete: 0, failed: 0, purged: 0 };

for (const tenantId of await tenantIds()) {
  try {
    const configRef = adminDb.doc(`tenants/${tenantId}/settings/config`);
    const data = (await configRef.get()).data() || {};
    const legacy = { baseUrl: text(data.hinovaUrl), token: text(data.hinovaToken), user: text(data.hinovaUser), password: text(data.hinovaPass) };
    const hasAny = LEGACY_FIELDS.some(field => text(data[field]));

    if (purge) {
      const { status } = await integrationService.getView(tenantId, 'sga');
      if (status !== 'ok') { console.log(`${tenantId}: NÃO apagado — o cofre está em "${status}". Rode "Testar conexão" na tela de integrações até ficar "ok".`); continue; }
      await configRef.update(Object.fromEntries(LEGACY_FIELDS.map(field => [field, FieldValue.delete()])));
      summary.purged += 1;
      console.log(`${tenantId}: campos hinova* removidos do settings/config.`);
      continue;
    }

    if (!hasAny) { summary.noLegacy += 1; continue; }
    if ((await integrationService.getView(tenantId, 'sga')).status !== 'not_configured') {
      summary.alreadyInVault += 1; console.log(`${tenantId}: já está no cofre, ignorado.`); continue;
    }
    if (!legacy.token || !legacy.user || !legacy.password) {
      summary.incomplete += 1; console.log(`${tenantId}: credenciais incompletas no legado (faltam: ${['token', 'user', 'password'].filter(key => !legacy[key as keyof typeof legacy]).join(', ')}).`); continue;
    }
    if (apply) await integrationService.save(tenantId, 'sga', { enabled: true, values: legacy }, 'migration');
    summary.migrated += 1;
    console.log(`${tenantId}: ${apply ? 'migrado para o cofre' : 'seria migrado (simulação)'}.`);
  } catch (error) {
    summary.failed += 1;
    // Só a mensagem: nunca o objeto inteiro, para não registrar credenciais.
    console.error(`${tenantId}: falhou — ${(error as Error).message}`);
  }
}

console.log(JSON.stringify({ mode: purge ? 'purge' : apply ? 'apply' : 'dry-run', ...summary }));
process.exit(summary.failed ? 1 : 0);
