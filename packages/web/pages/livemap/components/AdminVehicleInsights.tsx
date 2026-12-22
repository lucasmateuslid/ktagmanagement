import React, { useEffect, useState } from 'react';
import type { LocationHistory, Tag, Vehicle } from '../../../types';
import { authenticatedFetch } from '../../../services/authenticatedFetch';
import { ClientVehicleSafety } from './ClientVehicleSafety';
import { describeClientStatus, type ClientStatusTone } from '../utils/clientVehicleStatus';
import { buildPanelSlots, extrasFromLocation } from '../utils/clientPanel';
import { buildEquipmentRows, type VehicleEquipment } from '../utils/equipmentInfo';

const DOT: Record<ClientStatusTone, string> = { ok: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-red-500', idle: 'bg-zinc-400' };
const dateTime = (timestamp?: number) => (timestamp ? new Date(timestamp).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const box = 'rounded-2xl border border-zinc-200 p-3 dark:border-zinc-700';
const heading = 'mb-2 text-[9px] font-bold uppercase tracking-wider text-zinc-400';

interface Props {
  vehicle?: Vehicle;
  tag?: Tag;
  lastLoc?: LocationHistory;
  resolvedAddress?: string;
  now: number;
  onAnchorZone?: (zone: { lat: number; lon: number; radiusM: number; saved: boolean } | null) => void;
}

/** Equipamento do veículo (só rastreador tem endpoint): IMEI, modelo, chip. Falha silenciosa: a ficha segue sem a seção. */
function useEquipment(vehicleId?: string, enabled = false) {
  const [equipment, setEquipment] = useState<VehicleEquipment | null>(null);
  useEffect(() => {
    setEquipment(null);
    if (!vehicleId || !enabled) return;
    let alive = true;
    authenticatedFetch(`/api/trackers/by-vehicle/${encodeURIComponent(vehicleId)}`)
      .then(response => (response.ok ? response.json() : null))
      .then(payload => { if (alive) setEquipment(payload?.data ?? null); })
      .catch(() => { if (alive) setEquipment(null); });
    return () => { alive = false; };
  }, [vehicleId, enabled]);
  return equipment;
}

/** Ficha completa da equipe: status, painel (velocidade, ignição, máxima, odômetro, voltagem), equipamento e âncora, como no app do cliente. */
export const AdminVehicleInsights: React.FC<Props> = ({ vehicle, tag, lastLoc, resolvedAddress, now, onAnchorZone }) => {
  const hasTracker = Boolean(vehicle?.trackerId);
  const equipment = useEquipment(vehicle?.id, hasTracker);
  const status = describeClientStatus(lastLoc, now);
  const slots = buildPanelSlots(lastLoc, extrasFromLocation(lastLoc), hasTracker ? 'tracker' : 'tag');
  const rows = buildEquipmentRows(equipment);
  return (
    <>
      <section aria-label="Situação do veículo" className={box}>
        <p role="status" className="mb-2 inline-flex items-center gap-2 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-bold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100"><span className={`h-2 w-2 rounded-full ${DOT[status.tone]}`} />{status.label}</p>
        {lastLoc && <>
          <p className="text-[9px] text-zinc-400">Onde está agora</p>
          <p className="mb-3 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">{resolvedAddress || 'Buscando o endereço…'}</p>
          <dl aria-label="Horários" className="grid grid-cols-2 gap-1.5">
            <div className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-800"><dt className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Posicionou</dt><dd className="mt-0.5 font-mono text-[10px] font-bold">{dateTime(lastLoc.timestamp)}</dd></div>
            <div className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-800"><dt className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">Comunicou</dt><dd className="mt-0.5 font-mono text-[10px] font-bold">{lastLoc.communicatedAt ? dateTime(lastLoc.communicatedAt) : '—'}</dd></div>
          </dl>
        </>}
      </section>

      <section className={box}>
        <h4 className={heading}>Painel do veículo</h4>
        <dl aria-label="Painel do veículo" className="grid grid-cols-2 gap-1.5">
          {slots.map(slot => (
            <div key={slot.id} className="rounded-xl bg-zinc-50 px-2.5 py-2 dark:bg-zinc-800">
              <dt className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">{slot.label}</dt>
              {slot.value !== null
                ? <dd className="mt-0.5 text-sm font-black">{slot.value}</dd>
                : <dd className="mt-0.5"><span className="text-sm font-black text-zinc-400" aria-label="Sem dado">—</span><span className="block text-[9px] leading-tight text-zinc-400">{slot.missing}</span></dd>}
            </div>
          ))}
        </dl>
      </section>

      {(rows.length > 0 || tag) && <section aria-label="Equipamento" className={box}>
        <h4 className={heading}>Equipamento</h4>
        <dl className="space-y-2">
          {rows.map(row => (
            <div key={row.id} className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-2 last:border-0 last:pb-0 dark:border-zinc-800">
              <dt className="text-[10px] text-zinc-400">{row.label}</dt>
              <dd className={`text-right text-[10px] font-semibold text-zinc-800 dark:text-zinc-200 ${row.mono ? 'font-mono' : ''}`}>{row.value ?? <span className="font-normal text-zinc-400">{row.missing}</span>}</dd>
            </div>
          ))}
          {tag && <div className="flex items-start justify-between gap-3"><dt className="text-[10px] text-zinc-400">K-TAG</dt><dd className="text-right font-mono text-[10px] font-semibold text-zinc-800 dark:text-zinc-200">{tag.identifierOriginal || tag.accessoryId || tag.name || tag.id}</dd></div>}
        </dl>
      </section>}

      {vehicle && <ClientVehicleSafety
        key={`seguranca-${vehicle.id}`}
        vehicleId={vehicle.id}
        position={lastLoc ? { lat: lastLoc.lat, lon: lastLoc.lon, address: resolvedAddress } : undefined}
        canBlock={hasTracker && equipment?.blockingDisabled !== true}
        hasTracker={hasTracker}
        onAnchorZone={onAnchorZone}
      />}
    </>
  );
};
