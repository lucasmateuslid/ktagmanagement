import React from 'react';
import type { ManagedTracker } from '@ktag/shared';
import type { Vehicle } from '../../../types';
import { Modal } from '../../../components/ui/modal';
import { fieldClass } from './TrackerFormModal';

export function TrackerIntegrationModal(props: { configuring: ManagedTracker | null; onClose: () => void; saving: boolean; vehicles: Vehicle[]; selectedVehicleId: string; setSelectedVehicleId: (id: string) => void; tenantBlockingEnabled: boolean; configureAction: (path: string, method: 'POST' | 'PUT' | 'DELETE' | 'PATCH', body?: object) => Promise<void> }) {
  const { configuring, saving, vehicles, selectedVehicleId, setSelectedVehicleId, tenantBlockingEnabled, configureAction } = props;
  const tenant = { settings: { blockingEnabled: tenantBlockingEnabled } };
  return (
    <Modal open={!!configuring} onOpenChange={open => { if (!open) props.onClose(); }} title="Integração e bloqueio" size="md">
      {configuring && <div className="space-y-4 text-sm"><div>IMEI <strong>{configuring.imei}</strong> · Traccar: {configuring.integrationStatus || 'pendente'} {configuring.integrationError && <p className="text-red-500">{configuring.integrationError}</p>}</div>
        <button type="button" disabled={saving} className="rounded-xl bg-zinc-800 px-4 py-2 text-white" onClick={() => void configureAction(`/api/trackers/${configuring.id}/sync`, 'POST')}>Sincronizar com Traccar</button>
        <div className="space-y-2"><label className="block font-bold">Veículo</label><select className={fieldClass} value={selectedVehicleId || configuring.vehicleId || ''} onChange={event => setSelectedVehicleId(event.target.value)}><option value="">Selecione</option>{vehicles.filter(v => !v.trackerId || v.trackerId === configuring.id).map(v => <option key={v.id} value={v.id}>{v.plate} · {v.model}</option>)}</select><div className="flex gap-2"><button type="button" disabled={saving || !(selectedVehicleId || configuring.vehicleId)} className="rounded-xl bg-primary-500 px-4 py-2 font-bold text-black" onClick={() => void configureAction(`/api/trackers/${configuring.id}/vehicle`, 'PUT', { vehicleId: selectedVehicleId || configuring.vehicleId })}>Vincular</button>{configuring.vehicleId && <button type="button" disabled={saving} className="rounded-xl border px-4 py-2" onClick={() => void configureAction(`/api/trackers/${configuring.id}/vehicle`, 'DELETE')}>Desvincular</button>}</div></div>
        <div className="rounded-xl border p-3"><p className="mb-2">Bloqueio: <strong>{configuring.blockingEnabled ? 'habilitado' : 'desativado'}</strong></p><button type="button" disabled={saving || (!configuring.blockingEnabled && (!tenant?.settings?.blockingEnabled || configuring.integrationStatus !== 'registered'))} className="rounded-xl bg-amber-500 px-4 py-2 font-bold text-black disabled:opacity-40" onClick={() => void configureAction(`/api/trackers/${configuring.id}/blocking`, 'PATCH', { enabled: !configuring.blockingEnabled })}>{configuring.blockingEnabled ? 'Desativar bloqueio' : 'Habilitar bloqueio'}</button>{!tenant?.settings?.blockingEnabled && <p className="mt-2 text-xs text-zinc-500">A administração da plataforma ainda não liberou bloqueio para esta empresa.</p>}</div>
      </div>}
    </Modal>
  );
}
