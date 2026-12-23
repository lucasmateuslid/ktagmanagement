import { httpsCallable } from 'firebase/functions';
import { functions } from '../../../services/firebase';
import { storage } from '../../../services/storage';
import type { User } from '../../../types';
import type { CreateTenantUserPayload } from './userForm';

export interface IssuedCredentials {
  email: string;
  password: string;
}

/**
 * Chamadas às funções do servidor. Todas lançam em caso de falha (quem chama decide como mostrar o erro).
 * A senha devolvida só passa por aqui: não é registrada, nem guardada.
 */
export async function createTenantUser(payload: CreateTenantUserPayload): Promise<IssuedCredentials & { uid: string }> {
  if (!functions) throw new Error('O serviço de criação de usuários está indisponível. Tente de novo em instantes.');
  const call = httpsCallable<CreateTenantUserPayload, { uid: string; email: string; password: string }>(functions, 'createTenantUser');
  const res = await call(payload);
  return { uid: res.data.uid, email: res.data.email, password: res.data.password };
}

export async function resetTenantUserPassword(tenantId: string, userId: string): Promise<IssuedCredentials> {
  if (!functions) throw new Error('O serviço de redefinição de senha está indisponível. Tente de novo em instantes.');
  const call = httpsCallable<{ tenantId: string; userId: string }, { userId: string; email: string; password: string }>(
    functions,
    'resetTenantUserPassword',
  );
  const res = await call({ tenantId, userId });
  return { email: res.data.email, password: res.data.password };
}

/** Exclui o acesso. Recusar um cadastro pendente usa o mesmo caminho. */
export async function deleteTenantUser(tenantId: string, target: Pick<User, 'id'>, currentUserId?: string): Promise<void> {
  if (target.id === currentUserId) throw new Error('Você não pode excluir a sua própria conta.');
  if (functions) {
    const call = httpsCallable<{ tenantId: string; userId: string }, { ok: boolean }>(functions, 'deleteTenantUser');
    await call({ tenantId, userId: target.id });
    return;
  }
  // Sem as funções do servidor, só o cadastro é apagado (o acesso de login fica órfão).
  await storage.deleteUser(target.id);
}
