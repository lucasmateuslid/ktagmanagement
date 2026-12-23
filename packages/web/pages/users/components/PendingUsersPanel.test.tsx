// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../../../types';
import { PendingUsersPanel } from './PendingUsersPanel';

const pending: User[] = [
  { id: 'p1', name: 'Carla Dias', email: 'carla@empresa.com', status: 'pending', createdAt: new Date(2026, 11, 20, 12).getTime() },
  { id: 'p2', name: 'Davi Reis', email: 'davi@empresa.com', status: 'pending' },
];

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('PendingUsersPanel', () => {
  it('não aparece sem cadastros pendentes', () => {
    const { container } = render(<PendingUsersPanel users={[]} onApprove={vi.fn()} onRefuse={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('mostra nome, e-mail e a data do pedido quando existe', () => {
    render(<PendingUsersPanel users={pending} onApprove={vi.fn()} onRefuse={vi.fn()} />);
    expect(screen.getByText('Carla Dias')).toBeTruthy();
    expect(screen.getByText('carla@empresa.com')).toBeTruthy();
    expect(screen.getByText(/Pedido em 20\/12\/2026/)).toBeTruthy();
    expect(screen.getAllByText(/Pedido em/)).toHaveLength(1);
  });

  it('recusar só abre a confirmação e não exclui antes de confirmar', async () => {
    const onRefuse = vi.fn().mockResolvedValue(undefined);
    render(<PendingUsersPanel users={pending} onApprove={vi.fn()} onRefuse={onRefuse} />);

    fireEvent.click(screen.getAllByRole('button', { name: /Recusar/ })[0]);
    expect(onRefuse).not.toHaveBeenCalled();
    expect(await screen.findByText('O cadastro de Carla Dias será excluído. Para entrar, a pessoa terá de se cadastrar de novo.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onRefuse).not.toHaveBeenCalled();
  });

  it('recusar chama a exclusão uma única vez depois de confirmar', async () => {
    const onRefuse = vi.fn().mockResolvedValue(undefined);
    render(<PendingUsersPanel users={pending} onApprove={vi.fn()} onRefuse={onRefuse} />);

    fireEvent.click(screen.getAllByRole('button', { name: /Recusar/ })[0]);
    const confirm = await screen.findByRole('button', { name: 'Recusar cadastro' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(onRefuse).toHaveBeenCalledTimes(1));
    expect(onRefuse).toHaveBeenCalledWith(pending[0]);
  });

  it('aprovar não envia duas vezes com cliques rápidos', async () => {
    let finish: () => void = () => {};
    const onApprove = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<PendingUsersPanel users={pending} onApprove={onApprove} onRefuse={vi.fn()} />);

    const approve = screen.getAllByRole('button', { name: /Aprovar/ })[0];
    fireEvent.click(approve);
    fireEvent.click(approve);
    expect(onApprove).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() => expect((screen.getAllByRole('button', { name: /Aprovar/ })[0] as HTMLButtonElement).disabled).toBe(false));
  });

  it('falha ao aprovar mostra o motivo no cartão e libera o botão', async () => {
    const onApprove = vi.fn().mockRejectedValue(new Error('Sem permissão para aprovar.'));
    render(<PendingUsersPanel users={pending} onApprove={onApprove} onRefuse={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Aprovar/ })[0]);
    expect(await screen.findByText('Sem permissão para aprovar.')).toBeTruthy();
    expect((screen.getAllByRole('button', { name: /Aprovar/ })[0] as HTMLButtonElement).disabled).toBe(false);
  });
});
