import { INTEGRATION_PROVIDER_IDS, INTEGRATION_SECRET_MASK, type BusinessModuleId, type IntegrationProviderDefinition, type IntegrationProviderId } from '@ktag/shared';
import { assertAllowedUrl, type HostPolicy } from './baseClient.js';
import { IntegrationError } from './errors.js';

/** Credenciais decifradas de um tenant para um provedor: valores planos por chave de campo. */
export type IntegrationCredentials = Record<string, string>;

export interface ProviderRegistration {
  definition: IntegrationProviderDefinition;
  /** Módulo contratado exigido para configurar o provedor (ex.: telemetria exige `trackers`). */
  requiredModule?: BusinessModuleId;
  /** Campos do tipo url são validados contra esta política. */
  hostPolicy?: () => HostPolicy;
  /** Teste de conexão do adaptador. Ausente = provedor ainda sem adaptador. */
  test?: (tenantId: string, credentials: IntegrationCredentials) => Promise<void>;
  /** Chamado depois de salvar ou remover (ex.: limpar caches de token do tenant). */
  onChange?: (tenantId: string) => Promise<void>;
}

const SGA_HOSTS = () => ['hinova.com.br', ...(process.env.SGA_ALLOWED_HOSTS || '').split(',')];

const registrations: Record<IntegrationProviderId, ProviderRegistration> = {
  sga: {
    definition: {
      id: 'sga',
      label: 'SGA / Hinova',
      description: 'ERP associativo. Consulta de veículos e associados por placa ou chassi.',
      category: 'erp',
      testable: true,
      fields: [
        { key: 'baseUrl', label: 'URL da API', secret: false, required: false, type: 'url', placeholder: 'https://api.hinova.com.br/api/sga/v2', hint: 'Deixe vazio para usar o endereço padrão da Hinova.' },
        { key: 'token', label: 'Token da API', secret: true, required: true, type: 'text' },
        { key: 'user', label: 'Usuário', secret: false, required: true, type: 'text' },
        { key: 'password', label: 'Senha', secret: true, required: true, type: 'text' },
      ],
    },
    hostPolicy: () => ({ label: 'SGA', allowedHosts: SGA_HOSTS() }),
    // Import dinâmico: o cliente SGA importa o store, que importa este registro.
    test: async (tenantId, credentials) => (await import('../sga/sgaClient.js')).testSgaConnection(tenantId, credentials),
    onChange: async tenantId => (await import('../sga/sgaClient.js')).clearSgaCaches(tenantId),
  },
};

export function isProviderId(value: string): value is IntegrationProviderId {
  return (INTEGRATION_PROVIDER_IDS as readonly string[]).includes(value);
}

export function getRegistration(provider: IntegrationProviderId): ProviderRegistration {
  return registrations[provider];
}

export function listRegistrations(): ProviderRegistration[] {
  return INTEGRATION_PROVIDER_IDS.map(id => registrations[id]);
}

export const isMaskedValue = (value: unknown) => typeof value === 'string' && value.startsWith(INTEGRATION_SECRET_MASK);

/** Máscara exibida no navegador: mantém só os 4 últimos caracteres de segredos longos. */
export function maskSecret(plain: string): string {
  return plain.length > 12 ? `${INTEGRATION_SECRET_MASK}${plain.slice(-4)}` : INTEGRATION_SECRET_MASK;
}

export interface MergeResult { config: Record<string, string>; secrets: Record<string, string> }

/**
 * Aplica os valores enviados sobre o estado atual e valida.
 * Campo secreto vazio ou mascarado mantém o valor atual. Campo não secreto vazio é limpo.
 * Chaves desconhecidas são rejeitadas, para que nada além do esquema chegue ao banco.
 */
export function mergeAndValidate(
  registration: ProviderRegistration,
  incoming: Record<string, unknown>,
  current: { config: Record<string, string>; secrets: Record<string, string> },
): MergeResult {
  const { fields } = registration.definition;
  const known = new Set(fields.map(field => field.key));
  for (const key of Object.keys(incoming)) {
    if (!known.has(key)) throw new IntegrationError('INVALID_INPUT', `Campo desconhecido: ${key}.`);
  }
  const config: Record<string, string> = { ...current.config };
  const secrets: Record<string, string> = { ...current.secrets };
  for (const field of fields) {
    if (!(field.key in incoming)) continue;
    const raw = incoming[field.key];
    if (raw !== null && raw !== undefined && typeof raw !== 'string') throw new IntegrationError('INVALID_INPUT', `${field.label}: valor inválido.`);
    const value = (raw ?? '').trim();
    if (field.secret) {
      if (!value || isMaskedValue(value)) continue;
      secrets[field.key] = value;
    } else if (value) config[field.key] = value;
    else delete config[field.key];
  }
  for (const field of fields) {
    const filled = field.secret ? Boolean(secrets[field.key]) : Boolean(config[field.key]);
    if (field.required && !filled) throw new IntegrationError('INVALID_INPUT', `${field.label} é obrigatório.`);
    if (field.type === 'url' && config[field.key]) {
      const policy = registration.hostPolicy?.();
      if (policy) assertAllowedUrl(config[field.key], policy);
    }
  }
  return { config, secrets };
}
