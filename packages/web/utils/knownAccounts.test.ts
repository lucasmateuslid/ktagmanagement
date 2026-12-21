import { describe, expect, it } from 'vitest';
import { accountsForTenant, firstName, readKnownAccounts, removeKnownAccount, safeAvatarUrl, upsertKnownAccount, writeKnownAccounts, type KnownAccount } from './knownAccounts';

const account = (over: Partial<KnownAccount> = {}): KnownAccount => ({ tenantId: 'empresa-a', loginId: 'maria@acme.com', name: 'Maria Silva', avatarUrl: 'https://img.example/a.svg', savedAt: 1, ...over });

describe('knownAccounts', () => {
  it('aceita só avatar HTTPS', () => {
    expect(safeAvatarUrl('https://api.dicebear.com/x.svg')).toBe('https://api.dicebear.com/x.svg');
    expect(safeAvatarUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeAvatarUrl('data:image/svg+xml;base64,AAA')).toBeUndefined();
    expect(safeAvatarUrl('http://inseguro/x.png')).toBeUndefined();
    expect(safeAvatarUrl(undefined)).toBeUndefined();
  });

  it('atualiza a conta existente, normaliza o login e mantém o limite', () => {
    let list: KnownAccount[] = [];
    list = upsertKnownAccount(list, account({ loginId: 'Maria@Acme.com', savedAt: 1 }));
    list = upsertKnownAccount(list, account({ name: 'Maria S.', savedAt: 2 }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ loginId: 'maria@acme.com', name: 'Maria S.', savedAt: 2 });
    for (let i = 0; i < 8; i += 1) list = upsertKnownAccount(list, account({ loginId: `u${i}@acme.com` }));
    expect(list).toHaveLength(5);
    expect(list[0].loginId).toBe('u7@acme.com');
  });

  it('separa contas por empresa e permite esquecer uma delas', () => {
    let list = upsertKnownAccount([], account());
    list = upsertKnownAccount(list, account({ tenantId: 'empresa-b' }));
    expect(accountsForTenant(list, 'empresa-a')).toHaveLength(1);
    list = removeKnownAccount(list, 'empresa-a', 'MARIA@acme.com');
    expect(list.map(item => item.tenantId)).toEqual(['empresa-b']);
  });

  it('lê com segurança dados inválidos e descarta avatar inseguro salvo', () => {
    const store = (value: string | null) => ({ getItem: () => value });
    expect(readKnownAccounts(store('não é json'))).toEqual([]);
    expect(readKnownAccounts(store('{"a":1}'))).toEqual([]);
    expect(readKnownAccounts(store(JSON.stringify([{ tenantId: 'x' }, account({ avatarUrl: 'javascript:1' })])))).toEqual([{ ...account(), avatarUrl: undefined }]);
  });

  it('escreve sem lançar quando o armazenamento falha e extrai o primeiro nome', () => {
    expect(() => writeKnownAccounts([account()], { setItem: () => { throw new Error('cheio'); } })).not.toThrow();
    expect(firstName('  Maria da Silva ')).toBe('Maria');
    expect(firstName(undefined)).toBe('');
  });
});
