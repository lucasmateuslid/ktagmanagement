import * as React from 'react';
import { storage } from '../../../services/storage';
import { invalidateFirestoreReadCache } from '../../../lib/firestoreReadCache';
import { reportRead } from '../../../lib/readHealth';
import { useTenant } from '../../../contexts/TenantContext';
import type { Technician, User } from '../../../types';

/** Coleções que a tela de usuários lê. Use com `ReadStatusAlert` e `useReadHealth`. */
export const USER_READ_SOURCES = ['users', 'technicians'] as const;

/** A leitura de usuários fica 45 s em cache; depois de gravar, descarte-a para a próxima leitura ver a mudança. */
export const invalidateUsersCache = (tenantId: string): void =>
  invalidateFirestoreReadCache(`collection:tenants/${tenantId}/users`);

interface UsersData {
  users: User[];
  technicians: Technician[];
  /** Verdadeiro só até a primeira leitura terminar. */
  loading: boolean;
  /** Relê as duas coleções. Não volta a mostrar o esqueleto. */
  reload: () => Promise<void>;
}

/**
 * Carrega usuários e técnicos. Os carregadores do storage nunca lançam: a saúde de cada leitura
 * fica em `lib/readHealth`. Lista vazia com leitura falha NÃO significa "nenhum usuário".
 */
export function useUsers(enabled: boolean): UsersData {
  const [users, setUsers] = React.useState<User[]>([]);
  const [technicians, setTechnicians] = React.useState<Technician[]>([]);
  const [loading, setLoading] = React.useState(enabled);
  const { tenantId } = useTenant();
  const latest = React.useRef(0);
  const mounted = React.useRef(true);

  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const load = React.useCallback(async (fresh: boolean) => {
    const ticket = ++latest.current;
    if (fresh) invalidateUsersCache(tenantId);
    try {
      const [nextUsers, nextTechnicians] = await Promise.all([storage.getAllUsers(), storage.getTechnicians()]);
      if (!mounted.current || ticket !== latest.current) return;
      setUsers(nextUsers);
      setTechnicians(nextTechnicians);
    } catch {
      // Os carregadores não lançam; se algo escapar, a coleção conta como não lida.
      reportRead('users', 'failed');
    } finally {
      if (mounted.current && ticket === latest.current) setLoading(false);
    }
  }, [tenantId]);

  const reload = React.useCallback(() => load(true), [load]);

  /* eslint-disable react-hooks/set-state-in-effect -- carga inicial da lista */
  React.useEffect(() => {
    if (!enabled) { setLoading(false); return; }
    setLoading(true);
    void load(false);
  }, [enabled, load]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return { users, technicians, loading, reload };
}
