import React, { useMemo } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import type { LocationHistory, Vehicle, VehicleCategory } from '../../../types';
import { VehicleKindIcon } from '../../../components/icons/VehicleKindIcon';
import { vehicleKind } from '../utils/vehicleKind';
import { vehicleLocation, type FleetLocationIndex } from '../utils/fleetView';
import { vehicleDisplayTagId } from '../utils/vehicleTracking';
import { CLIENT_TEXTS, describeClientStatus, showClientSearch, type ClientStatusTone } from '../utils/clientVehicleStatus';

const TONE_TEXT: Record<ClientStatusTone, string> = { ok: 'text-success', warn: 'text-warning', bad: 'text-danger', idle: 'text-fg-3' };
const TONE_DOT: Record<ClientStatusTone, string> = { ok: 'bg-success', warn: 'bg-warning', bad: 'bg-danger', idle: 'bg-fg-3' };

interface ClientFleetListProps {
  /** Todos os veículos do cliente (decide se a busca aparece). */
  vehicles: Vehicle[];
  /** Resultado da busca. */
  results: Vehicle[];
  categories: VehicleCategory[];
  locations: LocationHistory[];
  locationIndex: FleetLocationIndex;
  now: number;
  search: string;
  onSearch: (value: string) => void;
  onOpenVehicle: (tagId: string) => void;
}

/**
 * Lista de veículos do cliente: sem filtros de operação, sem seleção em lote, sem códigos de equipamento.
 * Fica na base da tela (acima da navegação) para o mapa continuar visível.
 */
export const ClientFleetList: React.FC<ClientFleetListProps> = ({ vehicles, results, categories, locations, locationIndex, now, search, onSearch, onOpenVehicle }) => {
  const categoryById = useMemo(() => new Map(categories.map(category => [category.id, category])), [categories]);
  const withSearch = showClientSearch(vehicles.length);

  return (
    <section
      aria-label="Meus veículos"
      className="absolute inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-dropdown flex max-h-[55dvh] flex-col overflow-hidden rounded-t-card border border-line bg-surface shadow-float md:bottom-auto md:left-4 md:right-auto md:top-4 md:max-h-[80dvh] md:w-96 md:rounded-card"
    >
      <div className="shrink-0 px-4 pb-2 pt-3">
        <h2 className="text-base font-black tracking-tight text-fg-1">{vehicles.length === 1 ? 'Meu veículo' : 'Meus veículos'}</h2>
        {withSearch && (
          <div className="mt-2 flex h-11 items-center gap-2 rounded-xl border border-line px-3 focus-within:border-accent">
            <Search size={16} className="shrink-0 text-fg-3" />
            <input
              type="search"
              inputMode="search"
              value={search}
              onChange={event => onSearch(event.target.value)}
              placeholder={CLIENT_TEXTS.searchPlaceholder}
              aria-label="Buscar veículo"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none text-fg-1 placeholder:text-fg-3"
            />
            {search && <button type="button" onClick={() => onSearch('')} aria-label="Limpar busca" className="flex h-8 w-8 items-center justify-center text-fg-3"><X size={16} /></button>}
          </div>
        )}
      </div>
      <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3 custom-scrollbar">
        {results.length === 0 && <li className="py-8 text-center text-sm text-fg-3">{CLIENT_TEXTS.noResults}</li>}
        {results.map(vehicle => {
          const location = vehicleLocation(vehicle, locations, locationIndex) as LocationHistory | undefined;
          const status = describeClientStatus(location, now);
          const kind = vehicleKind(vehicle, categoryById.get(vehicle.type));
          const details = [vehicle.model, vehicle.color].filter(Boolean).join(' · ');
          return (
            <li key={vehicle.id}>
              <button type="button" onClick={() => onOpenVehicle(location?.tagId || vehicleDisplayTagId(vehicle, locations))} className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left active:bg-surface-2">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent"><VehicleKindIcon kind={kind} size={28} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-black leading-tight uppercase text-fg-1">{vehicle.plate}</span>
                  {details && <span className="block truncate text-xs text-fg-2">{details}</span>}
                  <span className={`mt-0.5 flex items-center gap-1.5 text-xs font-semibold ${TONE_TEXT[status.tone]}`}><span className={`h-1.5 w-1.5 rounded-full ${TONE_DOT[status.tone]}`} />{status.label}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-fg-3" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
