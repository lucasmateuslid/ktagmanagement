import type { IntegrationProviderId, IntegrationStatus, IntegrationView } from '@ktag/shared';
import { IntegrationError } from './errors.js';
import { getRegistration, maskSecret, mergeAndValidate, type IntegrationCredentials } from './registry.js';
import { secretVault, type SecretVault } from './secretVault.js';

/** Documento persistido em tenants/{tid}/integrations/{provider}. Segredos só em `secrets`, sempre cifrados. */
export interface IntegrationRecord {
  provider: IntegrationProviderId;
  enabled: boolean;
  config: Record<string, string>;
  secrets: Record<string, string>;
  status: IntegrationStatus;
  lastTestedAt: string | null;
  lastError: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

export interface IntegrationRepository {
  get(tenantId: string, provider: IntegrationProviderId): Promise<IntegrationRecord | null>;
  put(tenantId: string, record: IntegrationRecord): Promise<void>;
  remove(tenantId: string, provider: IntegrationProviderId): Promise<void>;
  list(tenantId: string): Promise<IntegrationRecord[]>;
}

/** Firestore via Admin SDK. As regras do Firestore negam qualquer acesso do cliente a este caminho. */
export const firestoreIntegrationRepository: IntegrationRepository = {
  async get(tenantId, provider) {
    const { adminDb } = await import('../firebaseAdmin.js');
    const snapshot = await adminDb.doc(`tenants/${tenantId}/integrations/${provider}`).get();
    return snapshot.exists ? (snapshot.data() as IntegrationRecord) : null;
  },
  async put(tenantId, record) {
    const { adminDb } = await import('../firebaseAdmin.js');
    await adminDb.doc(`tenants/${tenantId}/integrations/${record.provider}`).set(record);
  },
  async remove(tenantId, provider) {
    const { adminDb } = await import('../firebaseAdmin.js');
    await adminDb.doc(`tenants/${tenantId}/integrations/${provider}`).delete();
  },
  async list(tenantId) {
    const { adminDb } = await import('../firebaseAdmin.js');
    const snapshot = await adminDb.collection(`tenants/${tenantId}/integrations`).get();
    return snapshot.docs.map(doc => doc.data() as IntegrationRecord);
  },
};

const emptyView = (provider: IntegrationProviderId): IntegrationView => ({
  provider, enabled: false, status: 'not_configured', values: {}, secretsSet: {}, lastTestedAt: null, lastError: null, updatedAt: null,
});

export function createIntegrationService(
  repository: IntegrationRepository = firestoreIntegrationRepository,
  vault: SecretVault = secretVault,
  now: () => Date = () => new Date(),
) {
  const ctx = (tenantId: string, provider: IntegrationProviderId, field: string) => ({ tenantId, provider, field });

  /** Segredos decifrados do registro. Só deve ser chamado dentro do backend. */
  function decryptSecrets(tenantId: string, record: IntegrationRecord): Record<string, string> {
    return Object.fromEntries(Object.entries(record.secrets || {}).map(([field, blob]) => [field, vault.decrypt(blob, ctx(tenantId, record.provider, field))]));
  }

  function toView(tenantId: string, record: IntegrationRecord | null, provider: IntegrationProviderId): IntegrationView {
    if (!record) return emptyView(provider);
    const secretFields = getRegistration(provider).definition.fields.filter(field => field.secret);
    const values: Record<string, string> = { ...record.config };
    const secretsSet: Record<string, boolean> = {};
    for (const field of secretFields) {
      const blob = record.secrets?.[field.key];
      secretsSet[field.key] = Boolean(blob);
      if (blob) values[field.key] = maskSecret(vault.decrypt(blob, ctx(tenantId, provider, field.key)));
    }
    return {
      provider, enabled: record.enabled, status: record.status, values, secretsSet,
      lastTestedAt: record.lastTestedAt, lastError: record.lastError, updatedAt: record.updatedAt,
    };
  }

  return {
    async getView(tenantId: string, provider: IntegrationProviderId): Promise<IntegrationView> {
      return toView(tenantId, await repository.get(tenantId, provider), provider);
    },

    async listViews(tenantId: string, providers: IntegrationProviderId[]): Promise<IntegrationView[]> {
      const records = new Map((await repository.list(tenantId)).map(record => [record.provider, record]));
      return providers.map(provider => toView(tenantId, records.get(provider) || null, provider));
    },

    async save(tenantId: string, provider: IntegrationProviderId, input: { enabled?: boolean; values?: Record<string, unknown> }, actorUid: string | null): Promise<IntegrationView> {
      const registration = getRegistration(provider);
      const existing = await repository.get(tenantId, provider);
      const current = {
        config: existing?.config || {},
        secrets: existing ? decryptSecrets(tenantId, existing) : {},
      };
      const merged = mergeAndValidate(registration, input.values || {}, current);
      const secrets = Object.fromEntries(Object.entries(merged.secrets).map(([field, plain]) => [field, vault.encrypt(plain, ctx(tenantId, provider, field))]));
      const record: IntegrationRecord = {
        provider,
        enabled: input.enabled ?? existing?.enabled ?? true,
        config: merged.config,
        secrets,
        // Mudou credencial: o resultado do último teste deixa de valer.
        status: 'configured',
        lastTestedAt: null,
        lastError: null,
        updatedBy: actorUid,
        updatedAt: now().toISOString(),
      };
      await repository.put(tenantId, record);
      return toView(tenantId, record, provider);
    },

    async recordResult(tenantId: string, provider: IntegrationProviderId, result: { status: IntegrationStatus; error?: string | null }): Promise<void> {
      const existing = await repository.get(tenantId, provider);
      if (!existing) return;
      await repository.put(tenantId, { ...existing, status: result.status, lastError: result.error ?? null, lastTestedAt: now().toISOString() });
    },

    async remove(tenantId: string, provider: IntegrationProviderId): Promise<void> {
      await repository.remove(tenantId, provider);
    },

    /**
     * Credenciais prontas para os clientes. Não há fallback para variáveis de ambiente globais:
     * cada empresa usa a própria conta ou a integração fica indisponível.
     */
    async resolve(tenantId: string, provider: IntegrationProviderId): Promise<IntegrationCredentials> {
      const record = await repository.get(tenantId, provider);
      if (!record || !record.enabled) throw new IntegrationError('NOT_CONFIGURED', `Integração ${getRegistration(provider).definition.label} não configurada para esta empresa.`);
      const credentials = { ...record.config, ...decryptSecrets(tenantId, record) };
      for (const field of getRegistration(provider).definition.fields) {
        if (field.required && !credentials[field.key]) throw new IntegrationError('NOT_CONFIGURED', `Integração ${getRegistration(provider).definition.label} incompleta.`);
      }
      return credentials;
    },
  };
}

export const integrationService = createIntegrationService();
