/**
 * Contas lembradas NESTE aparelho (nome e avatar), usadas só para personalizar a tela de login.
 * Nada é consultado no servidor antes da autenticação: isso revelaria se um e-mail/CPF existe
 * e exporia dados de perfil a qualquer pessoa. Só entra aqui quem marcou "Lembrar de mim".
 */
export const REMEMBER_LOGIN_KEY = 'ktag_remember_login';
const KNOWN_ACCOUNTS_KEY = 'ktag_known_accounts';
const MAX_ACCOUNTS = 5;

export interface KnownAccount {
  tenantId: string;
  /** Identificador que o Firebase Auth recebe (e-mail em minúsculas ou CPF convertido). */
  loginId: string;
  name?: string;
  avatarUrl?: string;
  savedAt: number;
}

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

/** Só imagens HTTPS: evita `javascript:`/`data:` vindos de um perfil adulterado. */
export const safeAvatarUrl = (url?: string | null): string | undefined => (url && /^https:\/\//i.test(url) ? url : undefined);

export const firstName = (name?: string): string => (name ?? '').trim().split(/\s+/)[0] ?? '';

const isAccount = (value: unknown): value is KnownAccount => {
  const item = value as Partial<KnownAccount> | null;
  return Boolean(item && typeof item.tenantId === 'string' && typeof item.loginId === 'string' && typeof item.savedAt === 'number');
};

export function readKnownAccounts(storage: ReadableStorage = localStorage): KnownAccount[] {
  try {
    const parsed = JSON.parse(storage.getItem(KNOWN_ACCOUNTS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter(isAccount).map(item => ({ ...item, avatarUrl: safeAvatarUrl(item.avatarUrl) })) : [];
  } catch {
    return [];
  }
}

export function writeKnownAccounts(list: KnownAccount[], storage: WritableStorage = localStorage): void {
  try { storage.setItem(KNOWN_ACCOUNTS_KEY, JSON.stringify(list)); } catch { /* armazenamento indisponível: segue sem lembrar */ }
}

const same = (a: Pick<KnownAccount, 'tenantId' | 'loginId'>, b: Pick<KnownAccount, 'tenantId' | 'loginId'>) =>
  a.tenantId === b.tenantId && a.loginId === b.loginId;

/** Insere ou atualiza a conta, mais recente primeiro, limitada a poucas entradas. */
export function upsertKnownAccount(list: KnownAccount[], entry: KnownAccount): KnownAccount[] {
  const normalized = { ...entry, loginId: entry.loginId.trim().toLowerCase(), avatarUrl: safeAvatarUrl(entry.avatarUrl) };
  return [normalized, ...list.filter(item => !same(item, normalized))].slice(0, MAX_ACCOUNTS);
}

export function removeKnownAccount(list: KnownAccount[], tenantId: string, loginId: string): KnownAccount[] {
  const target = { tenantId, loginId: loginId.trim().toLowerCase() };
  return list.filter(item => !same(item, target));
}

/** Contas da empresa atual (uma conta lembrada em outra empresa não aparece aqui). */
export const accountsForTenant = (list: KnownAccount[], tenantId: string): KnownAccount[] => list.filter(item => item.tenantId === tenantId);
