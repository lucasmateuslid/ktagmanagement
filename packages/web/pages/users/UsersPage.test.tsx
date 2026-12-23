// @vitest-environment jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../../types';
import { reportRead, resetReadHealth } from '../../lib/readHealth';

const callable = vi.hoisted(() => vi.fn());
const storageMock = vi.hoisted(() => ({
  getAllUsers: vi.fn(),
  getTechnicians: vi.fn(),
  updateUserStatus: vi.fn(),
  deleteUser: vi.fn(),
  logAction: vi.fn(),
}));
const addNotification = vi.hoisted(() => vi.fn());

vi.mock('../../services/storage', () => ({ storage: storageMock }));
vi.mock('../../services/firebase', () => ({ functions: {} }));
vi.mock('firebase/functions', () => ({
  httpsCallable: (_functions: unknown, name: string) => (payload: unknown) => callable(name, payload),
}));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', name: 'Eu Mesma', email: 'eu@empresa.com', role: 'superadmin' }, customRoles: [] }),
}));
vi.mock('../../contexts/TenantContext', () => ({ useTenant: () => ({ tenantId: 'tenant-1' }) }));
vi.mock('../../contexts/NotificationContext', () => ({ useNotification: () => ({ addNotification }) }));

import { Users } from '../Users';

const ana: User = { id: 'u1', name: 'Ana Souza', email: 'ana@empresa.com', role: 'moderator', status: 'approved' };
const eu: User = { id: 'me', name: 'Eu Mesma', email: 'eu@empresa.com', role: 'admin', status: 'approved' };
const carla: User = { id: 'p1', name: 'Carla Dias', email: 'carla@empresa.com', status: 'pending' };

const renderUsers = (path = '/settings/users') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/settings" element={<div>Tela de configurações</div>} />
      <Route path="/settings/users" element={<Users />} />
      <Route path="/settings/users/new" element={<div>Formulário novo</div>} />
      <Route path="/settings/users/:id/edit" element={<div>Formulário de edição</div>} />
      <Route path="/preferencias" element={<Users />} />
    </Routes>
  </MemoryRouter>,
);

const loadUsers = (list: User[]) => {
  storageMock.getAllUsers.mockImplementation(async () => { reportRead('users', 'ok'); return list; });
  storageMock.getTechnicians.mockImplementation(async () => { reportRead('technicians', 'ok'); return []; });
};

beforeEach(() => {
  resetReadHealth();
  callable.mockResolvedValue({ data: { ok: true } });
  storageMock.updateUserStatus.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('Usuários: leitura', () => {
  it('leitura falha com lista vazia não diz que não há usuários', async () => {
    storageMock.getAllUsers.mockImplementation(async () => { reportRead('users', 'failed'); return []; });
    storageMock.getTechnicians.mockImplementation(async () => { reportRead('technicians', 'ok'); return []; });
    renderUsers();
    expect(await screen.findByText('Não foi possível carregar os dados')).toBeTruthy();
    expect(screen.queryByText(/Nenhum usuário/)).toBeNull();
  });

  it('cadastro antigo sem nome nem e-mail aparece na lista em vez de derrubar a tela', async () => {
    loadUsers([ana, { id: 'old', role: 'user', status: 'approved' } as User, { id: 'old2', status: 'pending' } as User]);
    renderUsers();
    expect((await screen.findAllByText('Ana Souza')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sem nome').length).toBeGreaterThan(1);
  });

  it('leitura ok e vazia mostra o estado vazio', async () => {
    loadUsers([]);
    renderUsers();
    expect(await screen.findByText('Nenhum usuário cadastrado')).toBeTruthy();
    expect(screen.queryByText('Não foi possível carregar os dados')).toBeNull();
  });

  it('mostra o esqueleto enquanto carrega', () => {
    storageMock.getAllUsers.mockReturnValue(new Promise(() => {}));
    storageMock.getTechnicians.mockReturnValue(new Promise(() => {}));
    renderUsers();
    expect(screen.getByLabelText('Carregando usuários')).toBeTruthy();
    expect(screen.queryByText(/Nenhum usuário/)).toBeNull();
  });

  it('lista situação em português e esconde o painel de pendentes quando não há', async () => {
    loadUsers([ana, eu]);
    renderUsers();
    expect((await screen.findAllByText('Ana Souza')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ativo').length).toBeGreaterThan(0);
    expect(screen.queryByText('approved')).toBeNull();
    expect(screen.queryByLabelText('Cadastros pendentes')).toBeNull();
    expect(screen.queryByText(/Database Sync/)).toBeNull();
    expect(screen.getByRole('button', { name: /Atualizar/ })).toBeTruthy();
  });

  it('busca filtra por nome e avisa quando nada confere', async () => {
    loadUsers([ana, eu]);
    renderUsers();
    await screen.findAllByText('Ana Souza');
    fireEvent.change(screen.getByLabelText('Buscar usuário'), { target: { value: 'zzz' } });
    expect(screen.getByText('Nenhum resultado para esta busca')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Buscar usuário'), { target: { value: 'ana' } });
    expect(screen.getAllByText('Ana Souza').length).toBeGreaterThan(0);
    expect(screen.queryByText('Eu Mesma')).toBeNull();
  });
});

describe('Usuários: ordem e páginas', () => {
  const many = Array.from({ length: 30 }, (_, i): User => {
    const n = String(30 - i).padStart(2, '0');
    return { id: `m${n}`, name: `Pessoa ${n}`, email: `p${n}@empresa.com`, role: 'user', status: 'approved' };
  });

  it('ordena por nome, mostra 25 por página e a busca volta para uma página que existe', async () => {
    loadUsers(many);
    renderUsers();
    expect((await screen.findAllByText('Pessoa 01')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Pessoa 26')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /próxima/i }));
    expect(screen.getAllByText('Pessoa 26').length).toBeGreaterThan(0);
    expect(screen.queryByText('Pessoa 01')).toBeNull();
    fireEvent.change(screen.getByLabelText('Buscar usuário'), { target: { value: 'pessoa 03' } });
    expect(screen.getAllByText('Pessoa 03').length).toBeGreaterThan(0);
  });
});

describe('Usuários: cabeçalho', () => {
  it('na rota própria mostra título e volta para Configurações', async () => {
    loadUsers([ana]);
    renderUsers('/settings/users');
    expect(await screen.findByRole('heading', { level: 1, name: 'Usuários' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Voltar às Configurações/ }));
    expect(await screen.findByText('Tela de configurações')).toBeTruthy();
  });

  it('dentro de Preferências não repete o título nem o botão de voltar', async () => {
    loadUsers([ana]);
    renderUsers('/preferencias');
    await screen.findAllByText('Ana Souza');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.queryByRole('button', { name: /Voltar às Configurações/ })).toBeNull();
  });

  it('Novo usuário abre a página de cadastro', async () => {
    loadUsers([ana]);
    renderUsers();
    await screen.findAllByText('Ana Souza');
    fireEvent.click(screen.getAllByRole('button', { name: /Novo usuário/ })[0]);
    expect(await screen.findByText('Formulário novo')).toBeTruthy();
  });
});

describe('Usuários: excluir', () => {
  it('não exclui antes da confirmação e exclui uma vez depois dela', async () => {
    loadUsers([ana, eu]);
    renderUsers();
    await screen.findAllByText('Ana Souza');

    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir Ana Souza' })[0]);
    expect(callable).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/Ana Souza perderá o acesso/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(callable).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir Ana Souza' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir usuário' }));
    await waitFor(() => expect(callable).toHaveBeenCalledTimes(1));
    expect(callable).toHaveBeenCalledWith('deleteTenantUser', { tenantId: 'tenant-1', userId: 'u1' });
  });

  it('a conta de quem está logado não pode ser excluída e diz o motivo', async () => {
    loadUsers([ana, eu]);
    renderUsers();
    await screen.findAllByText('Eu Mesma');
    const own = screen.getAllByRole('button', { name: /^Excluir Eu Mesma/ });
    own.forEach(button => expect((button as HTMLButtonElement).disabled).toBe(true));
    // O motivo precisa estar visível na tabela (desktop), não só no cartão do celular.
    expect(within(screen.getByRole('table')).getByText(/Esta é a sua conta/)).toBeTruthy();
    fireEvent.click(own[0]);
    expect(callable).not.toHaveBeenCalled();
  });

  it('falha na exclusão fica na confirmação, com a mensagem', async () => {
    loadUsers([ana]);
    callable.mockRejectedValueOnce(new Error('Falha no servidor.'));
    renderUsers();
    await screen.findAllByText('Ana Souza');
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir Ana Souza' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir usuário' }));
    expect(await screen.findByText('Falha no servidor.')).toBeTruthy();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  });
});

describe('Usuários: cadastros pendentes', () => {
  it('recusar só exclui depois de confirmar, uma vez', async () => {
    loadUsers([ana, carla]);
    renderUsers();
    const panel = await screen.findByLabelText('Cadastros pendentes');
    fireEvent.click(within(panel).getByRole('button', { name: /Recusar/ }));
    expect(callable).not.toHaveBeenCalled();
    expect(await screen.findByText('O cadastro de Carla Dias será excluído. Para entrar, a pessoa terá de se cadastrar de novo.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Recusar cadastro' }));
    await waitFor(() => expect(callable).toHaveBeenCalledTimes(1));
    expect(callable).toHaveBeenCalledWith('deleteTenantUser', { tenantId: 'tenant-1', userId: 'p1' });
  });

  it('aprovar muda a situação uma única vez', async () => {
    loadUsers([carla]);
    renderUsers();
    const panel = await screen.findByLabelText('Cadastros pendentes');
    const approve = within(panel).getByRole('button', { name: /Aprovar/ });
    fireEvent.click(approve);
    fireEvent.click(approve);
    await waitFor(() => expect(storageMock.updateUserStatus).toHaveBeenCalledTimes(1));
    expect(storageMock.updateUserStatus).toHaveBeenCalledWith('p1', 'approved');
  });
});

describe('Usuários: nova senha', () => {
  it('pede confirmação antes de gerar e mostra a senha uma vez, só na tela', async () => {
    loadUsers([ana]);
    callable.mockResolvedValueOnce({ data: { userId: 'u1', email: 'ana@empresa.com', password: 'Tmp-Senha-123' } });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    renderUsers();
    await screen.findAllByText('Ana Souza');

    fireEvent.click(screen.getAllByRole('button', { name: 'Gerar nova senha para Ana Souza' })[0]);
    expect(callable).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar nova senha' }));
    await waitFor(() => expect(callable).toHaveBeenCalledTimes(1));
    expect(callable).toHaveBeenCalledWith('resetTenantUserPassword', { tenantId: 'tenant-1', userId: 'u1' });
    expect(await screen.findByText('Tmp-Senha-123')).toBeTruthy();

    expect(addNotification.mock.calls.flat().join(' ')).not.toContain('Tmp-Senha-123');
    expect(setItem.mock.calls.flat().join(' ')).not.toContain('Tmp-Senha-123');
    expect(log).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Já copiei, fechar' }));
    await waitFor(() => expect(screen.queryByText('Tmp-Senha-123')).toBeNull());
    setItem.mockRestore();
    log.mockRestore();
  });
});
