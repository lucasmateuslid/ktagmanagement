import { describe, expect, it } from 'vitest';
import { brandInitials, formatIdentifierInput, identifierInitial, looksLikeCpf, pickBrandLogo, resolveIdentifier } from './loginIdentifier';

const VALID_CPF = '529.982.247-25';

describe('resolveIdentifier', () => {
  it('normaliza e-mail para minúsculas', () => {
    expect(resolveIdentifier('  Maria@Acme.COM ', { allowCpf: true })).toEqual({ kind: 'email', loginId: 'maria@acme.com' });
  });

  it('converte CPF válido, com ou sem máscara, para o login do Firebase', () => {
    expect(resolveIdentifier(VALID_CPF, { allowCpf: true })).toEqual({ kind: 'cpf', loginId: '52998224725@client.ktag' });
    expect(resolveIdentifier('52998224725', { allowCpf: true }).loginId).toBe('52998224725@client.ktag');
  });

  it('explica cada tipo de CPF inválido', () => {
    expect(resolveIdentifier('123.456', { allowCpf: true }).error).toBe('O CPF deve ter 11 dígitos.');
    expect(resolveIdentifier('111.111.111-11', { allowCpf: true }).error).toBe('O CPF não pode ter todos os dígitos iguais.');
    expect(resolveIdentifier('123.456.789-00', { allowCpf: true }).error).toBe('CPF inválido. Confira os dígitos.');
  });

  it('rejeita vazio e e-mail malformado', () => {
    expect(resolveIdentifier('   ', { allowCpf: true })).toMatchObject({ kind: 'empty', error: 'Informe seu e-mail ou CPF.' });
    expect(resolveIdentifier('maria@acme', { allowCpf: true })).toMatchObject({ kind: 'invalid', error: 'Informe um e-mail ou CPF válido.' });
  });

  it('no painel admin só aceita e-mail (CPF não é tratado)', () => {
    expect(resolveIdentifier('', { allowCpf: false }).error).toBe('Informe seu e-mail.');
    expect(resolveIdentifier(VALID_CPF, { allowCpf: false })).toMatchObject({ kind: 'invalid', error: 'Informe um e-mail válido.' });
    expect(resolveIdentifier('root@empresa.com', { allowCpf: false }).kind).toBe('email');
  });
});

describe('formatIdentifierInput e looksLikeCpf', () => {
  it('aplica máscara só para números e preserva e-mails', () => {
    expect(formatIdentifierInput('52998224725', true)).toBe(VALID_CPF);
    expect(formatIdentifierInput('maria@acme.com', true)).toBe('maria@acme.com');
    expect(formatIdentifierInput('5299', false)).toBe('5299');
  });

  it('reconhece CPF incompleto, mas não e-mail', () => {
    expect(looksLikeCpf('529.9')).toBe(true);
    expect(looksLikeCpf('maria@acme.com')).toBe(false);
    expect(looksLikeCpf('abc')).toBe(false);
  });
});

describe('marca', () => {
  it('gera iniciais para o logo de reserva e para o avatar', () => {
    expect(brandInitials('Lock Proteção Veicular')).toBe('LP');
    expect(brandInitials('Monitora')).toBe('M');
    expect(brandInitials('   ')).toBe('?');
    expect(identifierInitial('maria@acme.com')).toBe('M');
    expect(identifierInitial('529.982.247-25')).toBe('5');
  });

  it('escolhe o logo do tema, com reserva no outro tema e no padrão', () => {
    const logos = { light: 'claro.png', dark: 'escuro.png' };
    expect(pickBrandLogo(logos, 'dark')).toBe('escuro.png');
    expect(pickBrandLogo(logos, 'light')).toBe('claro.png');
    expect(pickBrandLogo({ light: 'claro.png' }, 'dark')).toBe('claro.png');
    expect(pickBrandLogo(null, 'dark', '/brand/logo-mark.svg')).toBe('/brand/logo-mark.svg');
    expect(pickBrandLogo(undefined, 'light')).toBeUndefined();
  });
});
