import type { User } from '../../../types';

/** Campos que o formulário de usuário mostra e edita. Nada além disto entra num patch. */
export interface UserFormValues {
  name: string;
  email: string;
  /** Cargo base. Com cargo personalizado fica sempre 'user'. */
  role: string;
  customRoleId?: string;
  technicianId?: string;
  status: NonNullable<User['status']>;
  exemptFromKtagAlert: boolean;
}

export interface UserFormErrors {
  name?: string;
  email?: string;
  technicianId?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emptyUserForm = (): UserFormValues => ({
  name: '',
  email: '',
  role: 'user',
  customRoleId: undefined,
  technicianId: undefined,
  status: 'approved',
  exemptFromKtagAlert: false,
});

export const formFromUser = (user: User): UserFormValues => ({
  name: user.name || '',
  email: user.email || '',
  role: user.role || 'user',
  customRoleId: user.customRoleId || undefined,
  technicianId: user.technicianId || undefined,
  // Sem situação gravada o acesso não é liberado (regras do Firestore): conta como pendente, igual à lista.
  status: user.status || 'pending',
  exemptFromKtagAlert: Boolean(user.exemptFromKtagAlert),
});

export const normalizeUserEmail = (email: string) => email.toLowerCase().trim();

/**
 * Valida o formulário; devolve campo → mensagem (vazio = válido).
 * `original` é o cadastro em edição: técnico antigo, que já estava sem perfil vinculado, pode ser salvo sem ele.
 */
export function validateUserForm(
  values: Pick<UserFormValues, 'name' | 'email' | 'role' | 'customRoleId' | 'technicianId'>,
  original?: Pick<User, 'role' | 'customRoleId' | 'technicianId'>,
): UserFormErrors {
  const errors: UserFormErrors = {};
  if (!values.name.trim()) errors.name = 'Informe o nome completo.';
  const email = values.email.trim();
  if (!email) errors.email = 'Informe o e-mail.';
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'E-mail inválido. Confira o endereço digitado.';
  const wasUnlinkedTechnician = original?.role === 'technician' && !original.customRoleId && !original.technicianId;
  if (values.role === 'technician' && !values.customRoleId && !values.technicianId && !wasUnlinkedTechnician) {
    errors.technicianId = 'Escolha o perfil de técnico que esta pessoa usa. O cargo Técnico exige esse vínculo.';
  }
  return errors;
}

/** Valor da lista de cargos: `base:<cargo>` ou `custom:<id>`. */
export const roleOptionValue = (values: Pick<UserFormValues, 'role' | 'customRoleId'>): string =>
  values.customRoleId ? `custom:${values.customRoleId}` : `base:${values.role || 'user'}`;

export function parseRoleOption(value: string): Pick<UserFormValues, 'role' | 'customRoleId'> {
  if (value.startsWith('custom:')) return { role: 'user', customRoleId: value.slice('custom:'.length) };
  return { role: value.replace(/^base:/, ''), customRoleId: undefined };
}

/** Técnico só vale para o cargo Técnico do sistema. */
const effectiveTechnicianId = (values: UserFormValues) =>
  values.role === 'technician' && !values.customRoleId ? values.technicianId || undefined : undefined;

/**
 * Patch de edição só com o que o usuário mudou. Uma chave com valor `undefined` significa "apagar o campo"
 * (o `updateUserProfile` apaga `customRoleId` e `technicianId` nesse caso) e só aparece quando o campo tinha valor.
 * CPF, telefone e chave Pix não entram: o formulário não os mostra. A situação vai por `updateUserStatus`.
 */
export function buildUserPatch(original: User, values: UserFormValues): Partial<User> {
  const patch: Partial<User> = {};

  const name = values.name.trim();
  if (name !== (original.name || '')) patch.name = name;

  const email = normalizeUserEmail(values.email);
  if (email !== normalizeUserEmail(original.email || '')) patch.email = email;

  if (values.role !== (original.role || 'user')) patch.role = values.role;

  const customRoleId = values.customRoleId || undefined;
  if (customRoleId !== (original.customRoleId || undefined)) patch.customRoleId = customRoleId;

  const technicianId = effectiveTechnicianId(values);
  if (technicianId !== (original.technicianId || undefined)) patch.technicianId = technicianId;

  if (values.exemptFromKtagAlert !== Boolean(original.exemptFromKtagAlert)) {
    patch.exemptFromKtagAlert = values.exemptFromKtagAlert;
  }
  return patch;
}

export interface CreateTenantUserPayload {
  tenantId: string;
  email: string;
  name: string;
  role: string;
  customRoleId: string | undefined;
  cpf: undefined;
  phone: undefined;
  pixKey: undefined;
  technicianId: string | undefined;
}

/** Mesmas chaves que a função `createTenantUser` já recebia. */
export function buildCreatePayload(tenantId: string, values: UserFormValues): CreateTenantUserPayload {
  return {
    tenantId,
    email: normalizeUserEmail(values.email),
    name: values.name.trim(),
    role: values.role || 'user',
    customRoleId: values.customRoleId || undefined,
    cpf: undefined,
    phone: undefined,
    pixKey: undefined,
    technicianId: effectiveTechnicianId(values),
  };
}

export const USER_STATUS_LABEL: Record<NonNullable<User['status']>, string> = {
  approved: 'Ativo',
  pending: 'Pendente',
  rejected: 'Bloqueado',
};

export const userStatusLabel = (status?: User['status']): string => USER_STATUS_LABEL[status ?? 'pending'] ?? 'Pendente';

export const SYSTEM_ROLE_LABEL: Record<string, string> = {
  user: 'Usuário',
  moderator: 'Moderador',
  admin: 'Administrador',
  admin_tecnico: 'Admin técnico',
  technician: 'Técnico',
  client: 'Cliente',
  superadmin: 'Superadmin',
};
