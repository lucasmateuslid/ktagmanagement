// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Technician, User } from '../../types';
import { reportRead, resetReadHealth } from '../../lib/readHealth';

const callable = vi.hoisted(() => vi.fn());
const storageMock = vi.hoisted(() => ({
  getAllUsers: vi.fn(),
  getTechnicians: vi.fn(),
  updateUserProfile: vi.fn(),
  updateUserStatus: vi.fn(),
}));
const addNotification = vi.hoisted(() => vi.fn());

vi.mock('../../services/storage', () => ({ storage: storageMock }));
vi.mock('../../services/firebase', () => ({ functions: {} }));
vi.mock('firebase/functions', () => ({
  httpsCallable: (_functions: unknown, name: string) => (payload: unknown) => callable(name, payload),
}));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'me', name: 'Eu Mesma', email: 'eu@empresa.com', role: 'superadmin' },
    customRoles: [{ id: 'r1', name: 'Financeiro', permissions: [] }],
  }),
}));
vi.mock('../../contexts/TenantContext', () => ({ useTenant: () => ({ tenantId: 'tenant-1' }) }));
vi.mock('../../contexts/NotificationContext', () => ({ useNotification: () => ({ addNotification }) }));

import { UserFormPage } from './UserFormPage';

// O Checkbox (Radix) mede o próprio tamanho; o jsdom não traz ResizeObserver.
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverStub);
// O Select rola a opção ativa para dentro da lista; o jsdom não implementa.
Element.prototype.scrollIntoView = vi.fn();

const ana: User = {
  id: 'u1', name: 'Ana Souza', email: 'ana@empresa.com', role: 'user', customRoleId: 'r1', status: 'approved',
  cpf: '529.982.247-25', phone: '(84) 99999-0000', pixKey: 'ana@pix.com',
};
const me: User = { id: 'me', name: 'Eu Mesma', email: 'eu@empresa.com', role: 'admin', status: 'approved' };
const tech: Technician = { id: 't1', name: 'Téo Campos' } as Technician;

const renderForm = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/settings/users" element={<div>Lista de usuários</div>} />
      <Route path="/settings/users/new" element={<UserFormPage />} />
      <Route path="/settings/users/:id/edit" element={<UserFormPage />} />
    </Routes>
  </MemoryRouter>,
);

const load = (users: User[], usersState: 'ok' | 'failed' = 'ok') => {
  storageMock.getAllUsers.mockImplementation(async () => { reportRead('users', usersState); return usersState === 'ok' ? users : []; });
  storageMock.getTechnicians.mockImplementation(async () => { reportRead('technicians', 'ok'); return [tech]; });
};

const pick = async (label: string, option: string) => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: new RegExp(option) }));
};

beforeEach(() => {
  resetReadHealth();
  storageMock.updateUserProfile.mockResolvedValue(undefined);
  storageMock.updateUserStatus.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('UserFormPage: edição', () => {
  it('mostra o esqueleto enquanto carrega, sem dizer que não encontrou', () => {
    storageMock.getAllUsers.mockReturnValue(new Promise(() => {}));
    storageMock.getTechnicians.mockReturnValue(new Promise(() => {}));
    renderForm('/settings/users/u1/edit');
    expect(screen.queryByText(/não encontrado/i)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('id inexistente com leitura confirmada mostra "não encontrado"', async () => {
    load([ana]);
    renderForm('/settings/users/zzz/edit');
    expect(await screen.findByText('Usuário não encontrado')).toBeTruthy();
  });

  it('leitura que falhou mostra aviso com tentar de novo, não "não encontrado"', async () => {
    load([ana], 'failed');
    renderForm('/settings/users/u1/edit');
    expect(await screen.findByText('Não foi possível carregar este usuário')).toBeTruthy();
    expect(screen.queryByText(/não encontrado/i)).toBeNull();

    load([ana], 'ok');
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    expect(await screen.findByDisplayValue('Ana Souza')).toBeTruthy();
    expect(screen.queryByText('Não foi possível carregar este usuário')).toBeNull();
  });

  it('trocar cargo personalizado por cargo do sistema envia customRoleId: undefined e nada de CPF, telefone ou Pix', async () => {
    load([ana]);
    renderForm('/settings/users/u1/edit');
    await screen.findByDisplayValue('Ana Souza');
    await pick('Cargo', 'Moderador');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => expect(storageMock.updateUserProfile).toHaveBeenCalledTimes(1));
    const [id, patch] = storageMock.updateUserProfile.mock.calls[0] as [string, Record<string, unknown>];
    expect(id).toBe('u1');
    expect(Object.prototype.hasOwnProperty.call(patch, 'customRoleId')).toBe(true);
    expect(patch.customRoleId).toBeUndefined();
    expect(patch.role).toBe('moderator');
    for (const key of ['cpf', 'phone', 'pixKey', 'technicianId']) expect(key in patch).toBe(false);
    expect(storageMock.updateUserStatus).not.toHaveBeenCalled();
    expect(await screen.findByText('Lista de usuários')).toBeTruthy();
  });

  it('mudar só a situação não regrava o perfil', async () => {
    load([ana]);
    renderForm('/settings/users/u1/edit');
    await screen.findByDisplayValue('Ana Souza');
    await pick('Situação', 'Bloqueado');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(storageMock.updateUserStatus).toHaveBeenCalledWith('u1', 'rejected'));
    expect(storageMock.updateUserProfile).not.toHaveBeenCalled();
  });

  it('na própria conta, cargo e situação ficam bloqueados', async () => {
    load([me]);
    renderForm('/settings/users/me/edit');
    await screen.findByDisplayValue('Eu Mesma');
    expect(screen.getByText(/Você não pode mudar o seu próprio cargo/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Cargo/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Situação/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('com a leitura de técnicos falha, a lista não diz que não há técnicos', async () => {
    load([{ ...ana, customRoleId: undefined, role: 'technician', technicianId: undefined }]);
    storageMock.getTechnicians.mockImplementation(async () => { reportRead('technicians', 'failed'); return []; });
    renderForm('/settings/users/u1/edit');
    await screen.findByDisplayValue('Ana Souza');
    expect(screen.getByText('Lista de técnicos indisponível')).toBeTruthy();
    expect(screen.queryByText('Nenhum técnico cadastrado')).toBeNull();
    expect(screen.getByText('Não foi possível carregar os dados')).toBeTruthy();
  });

  it('nome vazio mostra o erro no campo e não grava', async () => {
    load([ana]);
    renderForm('/settings/users/u1/edit');
    const name = await screen.findByDisplayValue('Ana Souza');
    fireEvent.change(name, { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    expect(await screen.findByText('Informe o nome completo.')).toBeTruthy();
    expect(storageMock.updateUserProfile).not.toHaveBeenCalled();
  });
});

describe('UserFormPage: cadastro', () => {
  it('cargo técnico sem técnico escolhido bloqueia o envio', async () => {
    load([]);
    renderForm('/settings/users/new');
    fireEvent.change(await screen.findByLabelText(/Nome completo/), { target: { value: 'Téo' } });
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'teo@empresa.com' } });
    await pick('Cargo', 'Técnico');
    fireEvent.click(screen.getByRole('button', { name: 'Gerar acesso' }));
    expect(await screen.findByText(/Escolha o perfil de técnico/)).toBeTruthy();
    expect(callable).not.toHaveBeenCalled();
  });

  it('cria uma vez, mostra a senha só no diálogo e navega ao fechar', async () => {
    load([]);
    callable.mockResolvedValue({ data: { uid: 'new1', email: 'teo@empresa.com', password: 'Tmp-Nova-456' } });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderForm('/settings/users/new');
    fireEvent.change(await screen.findByLabelText(/Nome completo/), { target: { value: 'Téo Campos' } });
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: ' Teo@Empresa.com ' } });
    await pick('Cargo', 'Técnico');
    await pick('Perfil de técnico', 'Téo Campos');

    const submit = screen.getByRole('button', { name: 'Gerar acesso' });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(await screen.findByText('Tmp-Nova-456')).toBeTruthy();
    expect(callable).toHaveBeenCalledTimes(1);
    expect(callable).toHaveBeenCalledWith('createTenantUser', {
      tenantId: 'tenant-1', email: 'teo@empresa.com', name: 'Téo Campos', role: 'technician',
      customRoleId: undefined, cpf: undefined, phone: undefined, pixKey: undefined, technicianId: 't1',
    });
    expect(screen.queryByText('Lista de usuários')).toBeNull();
    expect(addNotification.mock.calls.flat().join(' ')).not.toContain('Tmp-Nova-456');
    expect(setItem.mock.calls.flat().join(' ')).not.toContain('Tmp-Nova-456');

    fireEvent.click(screen.getByRole('button', { name: 'Já copiei, fechar' }));
    expect(await screen.findByText('Lista de usuários')).toBeTruthy();
    setItem.mockRestore();
  });

  it('falha ao criar mantém o formulário e avisa o motivo', async () => {
    load([]);
    callable.mockRejectedValue(new Error('E-mail já cadastrado.'));
    renderForm('/settings/users/new');
    fireEvent.change(await screen.findByLabelText(/Nome completo/), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText(/E-mail/), { target: { value: 'ana@empresa.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gerar acesso' }));
    await waitFor(() => expect(addNotification).toHaveBeenCalledWith('error', 'Não foi possível criar o usuário', 'E-mail já cadastrado.'));
    expect(screen.getByDisplayValue('Ana')).toBeTruthy();
  });
});
