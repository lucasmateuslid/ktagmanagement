import type { Vehicle, VehicleCategory } from '../../../types';

export type VehicleKind = 'moto' | 'truck' | 'pickup' | 'car' | 'boat' | 'jetski';

/** Picapes e caminhonetes pelo nome do modelo ou da categoria (a FIPE as trata como carro). */
const PICKUP = /pick-?up|picape|caminhonete|\b(hilux|strada|saveiro|s-?10|ranger|toro|amarok|frontier|l200|triton|montana|oroch|maverick|ram|f-?250|f-?1000)\b/;

/**
 * Tipo para escolher o ícone. Usa o tipo FIPE da categoria e, se faltar, o tipo e o nome do veículo.
 * Tipo desconhecido vira carro: um "?" no mapa não ajuda o cliente a achar o que é dele.
 */
export function vehicleKind(vehicle?: Pick<Vehicle, 'type' | 'model'>, category?: Pick<VehicleCategory, 'name' | 'fipeType'>): VehicleKind {
  const fipe = (category?.fipeType || '').toLowerCase();
  const type = (vehicle?.type || '').toLowerCase();
  const text = `${category?.name || ''} ${vehicle?.model || ''}`.toLowerCase();
  // Náuticos primeiro: "moto aquática" também contém "moto".
  const named = `${text} ${type}`;
  if (/jet\s?-?ski|moto aqu[aá]tica/.test(named)) return 'jetski';
  if (/barco|lancha|veleiro|iate|n[aá]utic/.test(named)) return 'boat';
  if (fipe === 'motos' || type === 'motos' || /\bmoto(cicleta)?\b/.test(text)) return 'moto';
  if (PICKUP.test(named)) return 'pickup';
  if (fipe === 'caminhoes' || type === 'caminhoes' || /caminh[aã]o|truck/.test(text)) return 'truck';
  return 'car';
}
