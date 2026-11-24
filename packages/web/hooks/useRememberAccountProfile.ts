import { useEffect } from 'react';
import { readKnownAccounts, removeKnownAccount, REMEMBER_LOGIN_KEY, upsertKnownAccount, writeKnownAccounts } from '../utils/knownAccounts';

/**
 * Depois de autenticar, guarda NESTE aparelho o nome e o avatar de quem marcou "Lembrar de mim",
 * para personalizar o próximo login. Sem a marcação, o perfil é esquecido.
 */
export function useRememberAccountProfile(
  user: { email?: string; name?: string; avatarUrl?: string } | null | undefined,
  tenantId: string | null | undefined,
): void {
  useEffect(() => {
    const email = user?.email?.trim().toLowerCase();
    if (!email || !tenantId) return;
    let remembered = false;
    try { remembered = Boolean(localStorage.getItem(REMEMBER_LOGIN_KEY)); } catch { /* sem armazenamento */ }
    const list = readKnownAccounts();
    writeKnownAccounts(remembered
      ? upsertKnownAccount(list, { tenantId, loginId: email, name: user?.name, avatarUrl: user?.avatarUrl, savedAt: Date.now() })
      : removeKnownAccount(list, tenantId, email));
  }, [user?.email, user?.name, user?.avatarUrl, tenantId]);
}
