// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IdentifierFirstLogin, type IdentifierFirstLoginProps } from './IdentifierFirstLogin';

// O Checkbox (Radix) observa tamanho; o jsdom não implementa ResizeObserver.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

afterEach(cleanup);

const setup = (props: Partial<IdentifierFirstLoginProps> = {}) => {
  const onSubmit = vi.fn(async () => undefined as string | undefined);
  render(<IdentifierFirstLogin brand={{ name: 'Lock Proteção', logoUrl: 'logo.png' }} onSubmit={onSubmit} {...props} />);
  return { onSubmit };
};

const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector('form')!);

describe('IdentifierFirstLogin', () => {
  it('mostra o logo e o nome da empresa na etapa de identificação', () => {
    setup();
    expect(screen.getByAltText('Logo de Lock Proteção')).toBeTruthy();
    expect(screen.getAllByText('Lock Proteção').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(screen.queryByLabelText('Senha')).toBeNull();
  });

  it('usa as iniciais quando não há logo', () => {
    setup({ brand: { name: 'Lock Proteção' } });
    expect(screen.getByText('LP')).toBeTruthy();
  });

  it('bloqueia a etapa de senha com identificador inválido e mostra o erro inline', () => {
    setup();
    type(/e-mail ou cpf/i, 'maria@acme');
    submit();
    expect(screen.getByText('Informe um e-mail ou CPF válido.')).toBeTruthy();
    expect(screen.queryByLabelText('Senha')).toBeNull();
  });

  it('avança com e-mail válido, envia o login normalizado e permite voltar', async () => {
    const { onSubmit } = setup();
    type(/e-mail ou cpf/i, 'Maria@Acme.com');
    submit();
    expect(screen.getByText('Maria@Acme.com')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Senha')));

    type(/^senha$/i, 'segredo');
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ loginId: 'maria@acme.com', identifier: 'Maria@Acme.com', password: 'segredo', remember: false }));

    fireEvent.click(screen.getByRole('button', { name: 'Alterar' }));
    expect(screen.getByLabelText(/e-mail ou cpf/i)).toBeTruthy();
  });

  it('exibe o erro devolvido pelo servidor sem sair da etapa de senha', async () => {
    const { onSubmit } = setup();
    onSubmit.mockResolvedValueOnce('E-mail ou senha incorretos.');
    type(/e-mail ou cpf/i, 'maria@acme.com');
    submit();
    type(/^senha$/i, 'errada');
    submit();
    expect((await screen.findByRole('alert')).textContent).toContain('E-mail ou senha incorretos.');
    expect(screen.getByLabelText('Senha')).toBeTruthy();
  });

  it('reconhece CPF, mostra a dica de primeiro acesso e converte para o login do Firebase', async () => {
    const { onSubmit } = setup({ cpfHint: 'No primeiro acesso, use os 6 primeiros dígitos.' });
    type(/e-mail ou cpf/i, '52998224725');
    expect((screen.getByLabelText(/e-mail ou cpf/i) as HTMLInputElement).value).toBe('529.982.247-25');
    expect(screen.getByText('No primeiro acesso, use os 6 primeiros dígitos.')).toBeTruthy();
    submit();
    type(/^senha$/i, '529982');
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ loginId: '52998224725@client.ktag' })));
  });

  it('no modo só e-mail rejeita CPF e esconde "lembrar"', () => {
    setup({ allowCpf: false, showRemember: false });
    type(/^e-mail$/i, '529.982.247-25');
    submit();
    expect(screen.getByText('Informe um e-mail válido.')).toBeTruthy();
    type(/^e-mail$/i, 'root@empresa.com');
    submit();
    expect(screen.queryByText('Lembrar de mim')).toBeNull();
  });

  it('só oferece "Esqueci a senha" quando há mensagem de ajuda', () => {
    setup({ forgotPasswordMessage: 'Fale com o administrador.' });
    type(/e-mail ou cpf/i, 'maria@acme.com');
    submit();
    fireEvent.click(screen.getByRole('button', { name: 'Esqueci a senha' }));
    expect(screen.getByText('Fale com o administrador.')).toBeTruthy();
  });

  it('mostra "Entrando…" depois de um login bem-sucedido e impede novo envio', async () => {
    const { onSubmit } = setup();
    type(/e-mail ou cpf/i, 'maria@acme.com');
    submit();
    type(/^senha$/i, 'segredo');
    submit();
    const button = await screen.findByRole('button', { name: /entrando/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    submit();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('mostra o avatar e o nome de uma conta lembrada neste aparelho e permite esquecê-la', () => {
    const onForget = vi.fn();
    setup({ knownAccounts: [{ loginId: 'maria@acme.com', name: 'Maria Silva', avatarUrl: 'https://img.example/maria.svg' }], onForgetAccount: onForget });
    expect(screen.queryByText('Lembrada neste aparelho')).toBeNull();
    type(/e-mail ou cpf/i, 'Maria@Acme.com');
    expect(screen.getByText('Olá, Maria')).toBeTruthy();
    expect(document.querySelector('img[src="https://img.example/maria.svg"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Esquecer esta conta neste aparelho' }));
    expect(onForget).toHaveBeenCalledWith('maria@acme.com');
  });

  it('não revela nada para um identificador que não foi lembrado e ignora avatar inseguro', () => {
    setup({ knownAccounts: [{ loginId: 'maria@acme.com', name: 'Maria', avatarUrl: 'javascript:alert(1)' }] });
    type(/e-mail ou cpf/i, 'outra@acme.com');
    expect(screen.queryByText(/Olá/)).toBeNull();
    type(/e-mail ou cpf/i, 'maria@acme.com');
    expect(screen.getByText('Olá, Maria')).toBeTruthy();
    expect(document.querySelector('img[src^="javascript"]')).toBeNull();
    expect(document.querySelectorAll('img')).toHaveLength(1); // só o logo da empresa
  });
});
