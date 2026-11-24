import type { IntegrationProviderDefinition } from '@ktag/shared';

export type IntegrationFormErrors = Record<string, string>;

/**
 * Valida o formulário no navegador (o servidor valida de novo).
 * Campo secreto já salvo conta como preenchido: deixar em branco significa "manter".
 */
export function validateIntegrationForm(
  definition: Pick<IntegrationProviderDefinition, 'fields'>,
  values: Record<string, string>,
  secretsSet: Record<string, boolean>,
): IntegrationFormErrors {
  const errors: IntegrationFormErrors = {};
  for (const field of definition.fields) {
    const value = (values[field.key] || '').trim();
    const filled = Boolean(value) || (field.secret && Boolean(secretsSet[field.key]));
    if (field.required && !filled) { errors[field.key] = `${field.label} é obrigatório.`; continue; }
    if (field.type === 'url' && value) {
      try {
        const url = new URL(value);
        if (url.protocol !== 'https:') errors[field.key] = 'Use um endereço HTTPS.';
      } catch { errors[field.key] = 'Informe uma URL válida.'; }
    }
  }
  return errors;
}

/** Corpo do PUT: segredos em branco ficam de fora (o servidor mantém o valor atual). */
export function buildIntegrationValues(
  definition: Pick<IntegrationProviderDefinition, 'fields'>,
  values: Record<string, string>,
): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const field of definition.fields) {
    const value = (values[field.key] || '').trim();
    if (field.secret && !value) continue;
    payload[field.key] = value;
  }
  return payload;
}
