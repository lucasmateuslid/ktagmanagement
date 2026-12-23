import { describe, expect, it } from 'vitest';
import type { User } from '../../../types';
import {
  buildCreatePayload,
  buildUserPatch,
  emptyUserForm,
  formFromUser,
  parseRoleOption,
  roleOptionValue,
  userStatusLabel,
  validateUserForm,
} from './userForm';

const base: User = {
  id: 'u1',
  name: 'Ana Souza',
  email: 'ana@empresa.com',
  role: 'user',
  status: 'approved',
  cpf: '529.982.247-25',
  phone: '(84) 99999-0000',
  pixKey: 'ana@pix.com',
};

describe('validateUserForm', () => {
  it('exige nome e e-mail', () => {
    const errors = validateUserForm({ ...emptyUserForm(), name: '  ', email: '' });
    expect(errors.name).toMatch(/nome/i);
    expect(errors.email).toMatch(/e-mail/i);
  });

  it('rejeita e-mail em formato inválido', () => {
    expect(validateUserForm({ ...emptyUserForm(), name: 'Ana', email: 'ana@' }).email).toMatch(/inválido/i);
  });

  it('aceita nome e e-mail válidos', () => {
    expect(validateUserForm({ ...emptyUserForm(), name: 'Ana', email: 'ana@empresa.com' })).toEqual({});
  });

  it('cargo técnico exige perfil de técnico vinculado', () => {
    const values = { ...emptyUserForm(), name: 'Téo', email: 't@e.com', role: 'technician' };
    expect(validateUserForm(values).technicianId).toMatch(/técnico/i);
    expect(validateUserForm({ ...values, technicianId: 'tech-1' })).toEqual({});
  });

  it('técnico antigo sem vínculo pode ser editado; perder um vínculo existente não pode', () => {
    const values = { ...emptyUserForm(), name: 'Téo', email: 't@e.com', role: 'technician' };
    expect(validateUserForm(values, { role: 'technician' })).toEqual({});
    expect(validateUserForm(values, { role: 'technician', technicianId: 't1' }).technicianId).toBeTruthy();
    expect(validateUserForm(values, { role: 'user' }).technicianId).toBeTruthy();
  });

  it('sem situação gravada o formulário mostra pendente, como a lista', () => {
    expect(formFromUser({ ...base, status: undefined }).status).toBe('pending');
  });

  it('perfil de técnico só é cobrado para o cargo técnico', () => {
    expect(validateUserForm({ ...emptyUserForm(), name: 'A', email: 'a@b.co', role: 'moderator' }).technicianId).toBeUndefined();
  });
});

describe('opções de cargo', () => {
  it('converte entre valor da lista e campos do formulário', () => {
    expect(parseRoleOption('base:admin')).toEqual({ role: 'admin', customRoleId: undefined });
    expect(parseRoleOption('custom:r1')).toEqual({ role: 'user', customRoleId: 'r1' });
    expect(roleOptionValue({ role: 'user', customRoleId: 'r1' })).toBe('custom:r1');
    expect(roleOptionValue({ role: 'moderator' })).toBe('base:moderator');
  });
});

describe('buildUserPatch', () => {
  it('trocar cargo personalizado por cargo do sistema envia customRoleId: undefined', () => {
    const original: User = { ...base, customRoleId: 'r1' };
    const values = { ...formFromUser(original), ...parseRoleOption('base:moderator') };
    const patch = buildUserPatch(original, values);
    expect(patch).toHaveProperty('customRoleId', undefined);
    expect(Object.prototype.hasOwnProperty.call(patch, 'customRoleId')).toBe(true);
    expect(patch.role).toBe('moderator');
  });

  it('nunca toca em CPF, telefone ou chave Pix, que o formulário não mostra', () => {
    const values = { ...formFromUser(base), name: 'Ana Maria Souza' };
    const patch = buildUserPatch(base, values);
    expect(patch).toStrictEqual({ name: 'Ana Maria Souza' });
    for (const key of ['cpf', 'phone', 'pixKey']) expect(key in patch).toBe(false);
  });

  it('sem alteração devolve patch vazio', () => {
    expect(buildUserPatch(base, formFromUser(base))).toStrictEqual({});
  });

  it('não envia customRoleId quando o usuário nunca teve cargo personalizado', () => {
    const values = { ...formFromUser(base), ...parseRoleOption('base:admin') };
    expect('customRoleId' in buildUserPatch(base, values)).toBe(false);
  });

  it('trocar cargo de sistema por personalizado grava o cargo e mantém o papel base como usuário', () => {
    const original: User = { ...base, role: 'admin' };
    const values = { ...formFromUser(original), ...parseRoleOption('custom:r9') };
    expect(buildUserPatch(original, values)).toStrictEqual({ role: 'user', customRoleId: 'r9' });
  });

  it('sair do cargo técnico limpa o vínculo com o técnico', () => {
    const original: User = { ...base, role: 'technician', technicianId: 't1' };
    const values = { ...formFromUser(original), ...parseRoleOption('base:user') };
    const patch = buildUserPatch(original, values);
    expect(patch).toHaveProperty('technicianId', undefined);
    expect(Object.prototype.hasOwnProperty.call(patch, 'technicianId')).toBe(true);
  });

  it('normaliza o e-mail e a isenção de alerta', () => {
    const values = { ...formFromUser(base), email: ' ANA@Empresa.com ', exemptFromKtagAlert: true };
    expect(buildUserPatch(base, values)).toStrictEqual({ exemptFromKtagAlert: true });
    const changed = { ...formFromUser(base), email: ' Nova@Empresa.com ' };
    expect(buildUserPatch(base, changed)).toStrictEqual({ email: 'nova@empresa.com' });
  });
});

describe('buildCreatePayload', () => {
  it('mantém as chaves esperadas pela função createTenantUser', () => {
    const values = { ...emptyUserForm(), name: 'Téo', email: ' T@E.com ', role: 'technician', technicianId: 't1' };
    const payload = buildCreatePayload('tenant-1', values);
    expect(payload).toStrictEqual({
      tenantId: 'tenant-1',
      email: 't@e.com',
      name: 'Téo',
      role: 'technician',
      customRoleId: undefined,
      cpf: undefined,
      phone: undefined,
      pixKey: undefined,
      technicianId: 't1',
    });
  });

  it('cargo personalizado vai como role user com customRoleId', () => {
    const payload = buildCreatePayload('t', { ...emptyUserForm(), name: 'A', email: 'a@b.co', ...parseRoleOption('custom:r2') });
    expect(payload.role).toBe('user');
    expect(payload.customRoleId).toBe('r2');
  });
});

describe('userStatusLabel', () => {
  it('traduz a situação', () => {
    expect(userStatusLabel('approved')).toBe('Ativo');
    expect(userStatusLabel('pending')).toBe('Pendente');
    expect(userStatusLabel('rejected')).toBe('Bloqueado');
    expect(userStatusLabel(undefined)).toBe('Pendente');
  });
});
