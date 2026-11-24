/**
 * Integrações por tenant: tipos compartilhados entre backend e web.
 * Segredos nunca trafegam em claro para o navegador; a API devolve apenas a forma mascarada.
 */

export const INTEGRATION_PROVIDER_IDS = ['sga'] as const;
export type IntegrationProviderId = typeof INTEGRATION_PROVIDER_IDS[number];

export type IntegrationCategory = 'erp' | 'telemetry';

/** not_configured: sem registro · configured: salvo e ainda não testado · ok / auth_invalid / error: resultado do último teste ou sincronização. */
export type IntegrationStatus = 'not_configured' | 'configured' | 'ok' | 'auth_invalid' | 'error';

export interface IntegrationFieldDefinition {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  type: 'text' | 'url';
  placeholder?: string;
  hint?: string;
}

export interface IntegrationProviderDefinition {
  id: IntegrationProviderId;
  label: string;
  description: string;
  category: IntegrationCategory;
  fields: IntegrationFieldDefinition[];
  /** Sem adaptador de teste, o botão "Testar conexão" fica indisponível. */
  testable: boolean;
}

/** Visão devolvida ao navegador: campos secretos aparecem mascarados (ou vazios se nunca preenchidos). */
export interface IntegrationView {
  provider: IntegrationProviderId;
  enabled: boolean;
  status: IntegrationStatus;
  values: Record<string, string>;
  secretsSet: Record<string, boolean>;
  lastTestedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
}

/** Prefixo usado para mascarar segredos. Um valor que o começa é tratado como "manter o atual". */
export const INTEGRATION_SECRET_MASK = '••••';

/** Veículo e associado devolvidos pela consulta ao SGA/Hinova (feita no servidor). */
export interface SgaClientInfo {
  name: string;
  cpf: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
}

export interface SgaVehicleInfo {
  hinovaId: string | null;
  plate: string;
  chassis: string;
  model: string;
  year: string;
  color: string;
  fipeCode: string;
  fipeValue: number | null;
  vehicleType: 'carros' | 'motos' | 'caminhoes';
  situation: string | null;
  client: SgaClientInfo;
}
