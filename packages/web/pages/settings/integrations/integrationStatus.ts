import type { IntegrationStatus } from '@ktag/shared';

type Tone = 'neutral' | 'accent' | 'emerald' | 'red';

export const INTEGRATION_STATUS: Record<IntegrationStatus, { label: string; tone: Tone }> = {
  not_configured: { label: 'Não configurada', tone: 'neutral' },
  configured: { label: 'Salva, não testada', tone: 'accent' },
  ok: { label: 'Conectada', tone: 'emerald' },
  auth_invalid: { label: 'Credenciais recusadas', tone: 'red' },
  error: { label: 'Com erro', tone: 'red' },
};

export function formatTestedAt(iso: string | null): string {
  if (!iso) return 'Nunca testada';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? 'Nunca testada' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}
