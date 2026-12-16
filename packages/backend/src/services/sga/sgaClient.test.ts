import assert from 'node:assert/strict';
import test from 'node:test';
import { SgaError, assertAllowedSgaUrl, mapSgaVehicle, normalizeLookupKey, parseBrlValue } from './sgaClient.js';

test('parseBrlValue entende formatos brasileiros e numéricos', () => {
  assert.equal(parseBrlValue('46.415,00'), 46415);
  assert.equal(parseBrlValue('R$ 1.234,56'), 1234.56);
  assert.equal(parseBrlValue('46415.5'), 46415.5);
  assert.equal(parseBrlValue(46415), 46415);
  assert.equal(parseBrlValue(''), null);
  assert.equal(parseBrlValue('0'), null);
  assert.equal(parseBrlValue(undefined), null);
});

test('normalizeLookupKey remove máscara e padroniza caixa', () => {
  assert.equal(normalizeLookupKey(' rfz-4j50 '), 'RFZ4J50');
});

test('assertAllowedSgaUrl aceita só https em domínios esperados', () => {
  assert.doesNotThrow(() => assertAllowedSgaUrl('https://api.hinova.com.br/api/sga/v2'));
  for (const bad of ['http://api.hinova.com.br/api', 'https://169.254.169.254/latest', 'https://evil.example.com/hinova.com.br', 'not a url']) {
    assert.throws(() => assertAllowedSgaUrl(bad), (error: unknown) => error instanceof SgaError && error.code === 'SGA_URL_NOT_ALLOWED');
  }
});

test('assertAllowedSgaUrl respeita SGA_ALLOWED_HOSTS', () => {
  process.env.SGA_ALLOWED_HOSTS = 'sga.minhaempresa.com.br';
  try {
    assert.doesNotThrow(() => assertAllowedSgaUrl('https://sga.minhaempresa.com.br/api/v2'));
    assert.doesNotThrow(() => assertAllowedSgaUrl('https://api.sga.minhaempresa.com.br/v2'));
    assert.throws(() => assertAllowedSgaUrl('https://outra.com.br'));
  } finally {
    delete process.env.SGA_ALLOWED_HOSTS;
  }
});

test('mapSgaVehicle converte o payload do SGA', () => {
  const info = mapSgaVehicle({
    codigo_veiculo: 77, placa: 'rfz4j50', chassi: '9BD', marca: 'FIAT', modelo: 'MOBI LIKE', ano_modelo: 2021,
    codigo_fipe: '001', valor_fipe: '46.415,00', tipo: 'Automóvel', cor: 'BRANCA',
    nome: 'JONATHAN', cpf: '123.456.789-09', ddd_celular: '84', telefone_celular: '99999-1111',
    logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'Natal', estado: 'RN', situacao: 'ATIVO',
  });
  assert.equal(info.plate, 'RFZ4J50');
  assert.equal(info.hinovaId, '77');
  assert.equal(info.model, 'FIAT MOBI LIKE');
  assert.equal(info.fipeValue, 46415);
  assert.equal(info.vehicleType, 'carros');
  assert.equal(info.situation, 'ATIVO');
  assert.equal(info.client.cpf, '12345678909');
  assert.equal(info.client.phone, '84999991111');
  assert.equal(info.client.address, 'Rua A, 10 - Centro');
});

test('mapSgaVehicle detecta moto e tolera campos ausentes', () => {
  const info = mapSgaVehicle({ placa: 'ABC1D23', tipo: 'MOTOCICLETA' });
  assert.equal(info.vehicleType, 'motos');
  assert.equal(info.fipeValue, null);
  assert.equal(info.situation, null);
  assert.equal(info.client.phone, '');
});
