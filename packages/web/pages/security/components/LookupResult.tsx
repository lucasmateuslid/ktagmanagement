import React from 'react';
import { AlertTriangle, Cpu, Database, MapPin, Radio } from 'lucide-react';
import type { SecurityVehicleLookup } from '@ktag/shared';
import { Badge, Detail, DetailGrid, InfoCard } from '../../../components/ui';
import { formatDateTime, formatMoney } from '../incidentUtils';

/** Resultado da consulta: cadastro K-TAG, dados do SGA e valor sugerido do sinistro. */
export const LookupResult: React.FC<{ data: SecurityVehicleLookup; stacked?: boolean }> = ({ data, stacked }) => {
  const { vehicle, sga } = data;
  return (
    <div className={stacked ? 'grid gap-4' : 'grid gap-4 lg:grid-cols-2'}>
      <InfoCard title="Cadastro no sistema" icon={<Database size={16} aria-hidden />} aside={vehicle ? <Badge tone="emerald">Encontrado</Badge> : <Badge tone="neutral">Não cadastrado</Badge>}>
        {vehicle ? (
          <DetailGrid>
            <Detail label="Placa" value={<span className="font-mono">{vehicle.plate}</span>} />
            <Detail label="Modelo" value={vehicle.model || '—'} />
            <Detail label="Cliente" value={vehicle.clientName || '—'} />
            <Detail label="Filial" value={vehicle.companyName || '—'} />
            <Detail label="Situação" value={vehicle.status === 'stolen' ? 'Roubado/furtado' : vehicle.status === 'maintenance' ? 'Manutenção' : 'Ativo'} />
            <Detail label="Equipamento" icon={<Cpu size={12} aria-hidden />} value={[vehicle.hasTag && 'Tag', vehicle.hasTracker && 'Rastreador'].filter(Boolean).join(' + ') || 'Sem equipamento'} />
            <Detail label="Última posição" icon={<MapPin size={12} aria-hidden />} value={vehicle.lastPosition ? `${formatDateTime(vehicle.lastPosition.timestamp)}${vehicle.lastPosition.address ? ` — ${vehicle.lastPosition.address}` : ''}` : '—'} />
          </DetailGrid>
        ) : (
          <p className="text-sm text-fg-2">Esta placa não está cadastrada na frota. Você ainda pode registrar a ocorrência manualmente.</p>
        )}
      </InfoCard>

      <InfoCard title="SGA" icon={<Radio size={16} aria-hidden />} aside={sga ? <Badge tone="blue">Consultado</Badge> : data.sgaError ? <Badge tone="accent">Indisponível</Badge> : <Badge tone="neutral">Sem registro</Badge>}>
        {sga ? (
          <DetailGrid>
            <Detail label="Associado" value={sga.clientName || '—'} />
            <Detail label="Telefone" value={sga.clientPhone || '—'} />
            <Detail label="Veículo" value={sga.model || '—'} />
            <Detail label="Ano / Cor" value={[sga.year, sga.color].filter(Boolean).join(' · ') || '—'} />
            <Detail label="Situação" value={sga.situation || '—'} />
            <Detail label="Valor FIPE" value={formatMoney(sga.fipeValue)} />
          </DetailGrid>
        ) : data.sgaError ? (
          <p className="flex items-start gap-2 text-sm text-fg-2"><AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />{data.sgaError.message}</p>
        ) : (
          <p className="text-sm text-fg-2">Nenhum registro desta placa no SGA.</p>
        )}
      </InfoCard>

      {data.value && (
        <p className="rounded-2xl border border-primary-500/30 bg-primary-500/10 p-4 text-sm text-fg-1 lg:col-span-2">
          Valor sugerido para o sinistro: <strong>{formatMoney(data.value.amount)}</strong> (FIPE {data.value.source === 'sga' ? 'do SGA' : 'do cadastro'}).
        </p>
      )}
    </div>
  );
};
