import { describe, expect, it } from 'vitest';
import { vehicleKind } from './vehicleKind';

describe('vehicleKind', () => {
  it('usa o tipo FIPE da categoria', () => {
    expect(vehicleKind({ type: 'c1', model: 'HAOJUE DR160' }, { name: 'Motos', fipeType: 'motos' })).toBe('moto');
    expect(vehicleKind({ type: 'c2', model: 'Volvo FH' }, { name: 'Pesados', fipeType: 'caminhoes' })).toBe('truck');
    expect(vehicleKind({ type: 'c3', model: 'Fiat Argo' }, { name: 'Leves', fipeType: 'carros' })).toBe('car');
  });
  it('sem categoria, cai para o tipo ou o nome do veículo', () => {
    expect(vehicleKind({ type: 'motos', model: 'CG 160' })).toBe('moto');
    expect(vehicleKind({ type: 'x', model: 'Honda moto elétrica' })).toBe('moto');
    expect(vehicleKind({ type: 'x', model: 'Scania caminhão' })).toBe('truck');
  });
  it('tipo desconhecido vira carro, nunca um ponto de interrogação', () => {
    expect(vehicleKind({ type: '', model: '' }, { name: 'Outros', fipeType: 'none' })).toBe('car');
    expect(vehicleKind(undefined)).toBe('car');
  });
});

describe('veículos náuticos', () => {
  it('barco, lancha e jet ski têm tipo próprio; moto aquática não vira moto', () => {
    expect(vehicleKind({ type: 'barcos', model: 'Focker 242' })).toBe('boat');
    expect(vehicleKind({ type: 'x', model: 'Lancha Schaefer 300' })).toBe('boat');
    expect(vehicleKind({ type: 'jetskis', model: 'Sea-Doo Spark' })).toBe('jetski');
    expect(vehicleKind({ type: 'x', model: 'Moto aquática Yamaha' })).toBe('jetski');
  });
});

describe('picapes', () => {
  it('reconhece a picape pelo modelo ou pela categoria, sem confundir com carro ou caminhão', () => {
    expect(vehicleKind({ type: 'carros', model: 'Toyota Hilux SRV' })).toBe('pickup');
    expect(vehicleKind({ type: 'carros', model: 'Fiat Strada Freedom' })).toBe('pickup');
    expect(vehicleKind({ type: 'x', model: 'Qualquer' }, { name: 'Caminhonete', fipeType: 'carros' })).toBe('pickup');
    expect(vehicleKind({ type: 'carros', model: 'Chevrolet Onix LT' })).toBe('car');
    expect(vehicleKind({ type: 'caminhoes', model: 'Volvo FH 460' })).toBe('truck');
  });
});
