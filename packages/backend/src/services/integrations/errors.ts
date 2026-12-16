export type IntegrationErrorCode =
  | 'NOT_CONFIGURED'
  | 'AUTH_INVALID'
  | 'UNAVAILABLE'
  | 'URL_NOT_ALLOWED'
  | 'RATE_LIMITED'
  | 'INVALID_INPUT'
  | 'VAULT_UNAVAILABLE'
  | 'TEST_NOT_AVAILABLE';

const DEFAULT_STATUS: Record<IntegrationErrorCode, number> = {
  NOT_CONFIGURED: 409,
  AUTH_INVALID: 409,
  UNAVAILABLE: 502,
  URL_NOT_ALLOWED: 400,
  RATE_LIMITED: 429,
  INVALID_INPUT: 400,
  VAULT_UNAVAILABLE: 503,
  TEST_NOT_AVAILABLE: 501,
};

/** Erro tipado das integrações. A mensagem é segura para o usuário final: nunca inclui credenciais. */
export class IntegrationError extends Error {
  readonly status: number;
  constructor(readonly code: IntegrationErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'IntegrationError';
    this.status = status ?? DEFAULT_STATUS[code];
  }
}
