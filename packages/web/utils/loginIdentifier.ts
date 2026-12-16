import { formatCPF, validateCPF } from '@ktag/shared';

/**
 * Identificador de login: e-mail ou CPF. O Firebase Auth só conhece e-mail, então o CPF é
 * convertido para `<11 dígitos>@client.ktag` (mesma convenção do cadastro de clientes).
 */
export type IdentifierKind = 'empty' | 'email' | 'cpf' | 'invalid';

export interface IdentifierResult {
  kind: IdentifierKind;
  /** Valor que o Firebase Auth recebe (e-mail em minúsculas ou CPF convertido). Vazio se inválido. */
  loginId: string;
  /** Mensagem em português quando o valor não pode ser usado. */
  error?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CPF_CHARS = /^[\d.\s-]+$/;

/** Parece um CPF (só dígitos e pontuação), mesmo que incompleto. */
export const looksLikeCpf = (value: string): boolean => !value.includes('@') && CPF_CHARS.test(value.trim());

/** Aplica a máscara de CPF enquanto o usuário digita números; e-mails ficam como estão. */
export function formatIdentifierInput(next: string, allowCpf: boolean): string {
  if (allowCpf && !next.includes('@') && /^[\d.\s-]*$/.test(next)) return formatCPF(next);
  return next;
}

export function resolveIdentifier(raw: string, options: { allowCpf: boolean }): IdentifierResult {
  const value = raw.trim();
  if (!value) {
    return { kind: 'empty', loginId: '', error: options.allowCpf ? 'Informe seu e-mail ou CPF.' : 'Informe seu e-mail.' };
  }

  if (options.allowCpf && looksLikeCpf(value)) {
    const validation = validateCPF(value);
    if (!validation.complete) return { kind: 'invalid', loginId: '', error: 'O CPF deve ter 11 dígitos.' };
    if (!validation.valid) {
      return {
        kind: 'invalid', loginId: '',
        error: validation.reason === 'repeated' ? 'O CPF não pode ter todos os dígitos iguais.' : 'CPF inválido. Confira os dígitos.',
      };
    }
    return { kind: 'cpf', loginId: `${validation.digits}@client.ktag` };
  }

  if (EMAIL.test(value)) return { kind: 'email', loginId: value.toLowerCase() };
  return { kind: 'invalid', loginId: '', error: options.allowCpf ? 'Informe um e-mail ou CPF válido.' : 'Informe um e-mail válido.' };
}

/** Inicial exibida no avatar da etapa de senha. */
export const identifierInitial = (display: string): string => {
  const letter = display.trim().match(/[a-zA-Z]/)?.[0];
  return letter ? letter.toUpperCase() : display.trim().slice(0, 1) || '?';
};

/** Iniciais do nome da empresa para o logo de reserva (ex.: "Lock Proteção" → "LP"). */
export const brandInitials = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return words.slice(0, 2).map(word => word[0]!.toUpperCase()).join('');
};

/** Escolhe o logo do tema atual, com reserva no outro tema e depois no padrão. */
export function pickBrandLogo(
  settings: { light?: string; dark?: string } | null | undefined,
  theme: 'light' | 'dark',
  fallback?: string,
): string | undefined {
  const preferred = theme === 'dark' ? settings?.dark : settings?.light;
  const other = theme === 'dark' ? settings?.light : settings?.dark;
  return preferred || other || fallback || undefined;
}
