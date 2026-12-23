const AUDIT_ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'EXPORT', 'VIEW'];

export interface AuditActor { uid: string; name: string; email: string }

/**
 * Quem fez a ação, pelo cadastro da conta autenticada (nome já decifrado).
 * `member` é `null` quando a conta não tem cadastro na empresa e `undefined` quando a leitura falhou.
 */
export function auditActor(
  uid: string, globalAdmin: boolean, member: { name?: unknown; email?: unknown } | null | undefined,
): AuditActor {
  const name = String(member?.name || '').slice(0, 200);
  const email = String(member?.email || '').slice(0, 320);
  if (name || email) return { uid, name: name || email, email };
  return { uid, name: member === null && globalAdmin ? 'Administrador da plataforma' : 'Nome não disponível', email: '' };
}

/** Registro da trilha, ou `null` se o evento é inválido. Nome, e-mail e id enviados no corpo são ignorados. */
export function buildAuditEntry(body: Record<string, unknown> | null | undefined, actor: AuditActor) {
  const action = String(body?.action || '');
  const entity = String(body?.entity || '').slice(0, 80);
  if (!AUDIT_ACTIONS.includes(action) || !entity) return null;
  return {
    userId: actor.uid, userName: actor.name, userEmail: actor.email, action, entity,
    entityId: body?.entityId ? String(body.entityId).slice(0, 160) : null,
    details: String(body?.details || '').slice(0, 4000),
  };
}
