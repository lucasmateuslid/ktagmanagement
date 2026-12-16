import { describe, expect, it } from 'vitest';
import { buildIntegrationValues, validateIntegrationForm } from './integrationForm';

const definition = {
  fields: [
    { key: 'baseUrl', label: 'URL da API', secret: false, required: false, type: 'url' as const },
    { key: 'token', label: 'Token da API', secret: true, required: true, type: 'text' as const },
    { key: 'user', label: 'Usuário', secret: false, required: true, type: 'text' as const },
  ],
};

describe('validateIntegrationForm', () => {
  it('exige campos obrigatórios em um cadastro novo', () => {
    expect(validateIntegrationForm(definition, {}, {})).toEqual({ token: 'Token da API é obrigatório.', user: 'Usuário é obrigatório.' });
  });

  it('segredo já salvo conta como preenchido ao editar', () => {
    expect(validateIntegrationForm(definition, { user: 'op' }, { token: true })).toEqual({});
  });

  it('segredo salvo não dispensa campo não secreto obrigatório', () => {
    expect(validateIntegrationForm(definition, {}, { token: true })).toEqual({ user: 'Usuário é obrigatório.' });
  });

  it('URL opcional vazia passa; http e texto solto são recusados', () => {
    const base = { user: 'op', token: 'x' };
    expect(validateIntegrationForm(definition, { ...base, baseUrl: '' }, {})).toEqual({});
    expect(validateIntegrationForm(definition, { ...base, baseUrl: 'http://x.com' }, {}).baseUrl).toBe('Use um endereço HTTPS.');
    expect(validateIntegrationForm(definition, { ...base, baseUrl: 'abc' }, {}).baseUrl).toBe('Informe uma URL válida.');
    expect(validateIntegrationForm(definition, { ...base, baseUrl: 'https://api.hinova.com.br/v2' }, {})).toEqual({});
  });

  it('ignora espaços', () => {
    expect(validateIntegrationForm(definition, { user: '   ', token: 'x' }, {}).user).toBe('Usuário é obrigatório.');
  });
});

describe('buildIntegrationValues', () => {
  it('omite segredo em branco para o servidor manter o atual e envia o resto aparado', () => {
    expect(buildIntegrationValues(definition, { baseUrl: ' https://a.com ', token: '', user: ' op ' }))
      .toEqual({ baseUrl: 'https://a.com', user: 'op' });
  });

  it('envia segredo novo e campo não secreto vazio (para limpar)', () => {
    expect(buildIntegrationValues(definition, { baseUrl: '', token: ' novo ', user: 'op' }))
      .toEqual({ baseUrl: '', token: 'novo', user: 'op' });
  });
});
