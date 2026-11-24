import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { Button, Field, Input, SectionHeader } from '../../components/ui';
import { LookupResult } from './components/LookupResult';
import { useVehicleLookup } from './hooks/useVehicleLookup';
import { incidentTypeLabel, normalizePlateInput } from './incidentUtils';

export const VehicleLookupTab: React.FC<{ canManage: boolean }> = ({ canManage }) => {
  const navigate = useNavigate();
  const [plate, setPlate] = useState('');
  const { result, loading, error, search } = useVehicleLookup();

  return (
    <div className="space-y-6">
      <form
        className="rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6"
        onSubmit={event => { event.preventDefault(); void search(plate); }}
      >
        <SectionHeader>Consultar veículo</SectionHeader>
        <p className="mt-2 text-caption text-fg-2">Pesquisa a placa na frota e no SGA para decidir se há ocorrência ou registrar uma nova.</p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Placa" error={error || undefined} className="sm:max-w-xs sm:flex-1">
            <Input
              value={plate} onChange={event => setPlate(normalizePlateInput(event.target.value))}
              placeholder="ABC1D23" maxLength={7} autoComplete="off" inputMode="text" className="font-mono uppercase tracking-widest"
              leadingIcon={<Search size={16} aria-hidden />}
            />
          </Field>
          <Button type="submit" disabled={loading || plate.length !== 7} aria-busy={loading}>{loading ? 'Consultando…' : 'Consultar'}</Button>
          {result && <Button type="button" variant="outline" disabled={loading} onClick={() => void search(plate, true)}><RefreshCw size={14} aria-hidden /> Atualizar SGA</Button>}
        </div>
      </form>

      {result && (
        <>
          {result.openIncident && (
            <div className="flex flex-col gap-3 rounded-2xl border border-danger/40 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between" role="alert">
              <p className="flex items-center gap-2 text-sm font-semibold text-fg-1"><AlertTriangle size={18} className="text-danger" aria-hidden />Já existe uma ocorrência aberta ({incidentTypeLabel(result.openIncident.type)}) para {result.plate}.</p>
              <Button variant="outline" onClick={() => navigate(`/security/incidents/${result.openIncident!.id}`)}>Abrir ocorrência</Button>
            </div>
          )}
          <LookupResult data={result} />
          {canManage && !result.openIncident && (
            <div className="flex justify-end">
              <Button variant="danger" onClick={() => navigate(`/security/new?plate=${result.plate}`)}><ShieldAlert size={16} aria-hidden /> Registrar roubo / furto</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
