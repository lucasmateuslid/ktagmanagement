import type { VehicleKind } from '../../pages/livemap/utils/vehicleKind';
import { BoatIcon, CarIcon, MotorcycleIcon, PickupIcon, TruckIcon } from './VehicleShapeIcons';

const ICONS = { moto: MotorcycleIcon, pickup: PickupIcon, truck: TruckIcon, boat: BoatIcon, jetski: BoatIcon, car: CarIcon } as const;

/** Ícone do tipo do veículo: moto, picape, caminhão, carro, lancha ou moto aquática. */
export const VehicleKindIcon = ({ kind, size = 20, className }: { kind: VehicleKind; size?: number; className?: string }) => {
  const Icon = ICONS[kind] || CarIcon;
  return <Icon size={size} className={className} />;
};
