import React from 'react';
import { Detail } from '../../../components/ui';
import { statusItems } from './trackerStatus';
import type { TrackerRow } from '../utils/trackerList';

const formatDate = (at?: number) => (at ? new Date(at).toLocaleDateString('pt-BR') : 'Sem informação');

/** Detalhes sob a linha: estados de telemetria (em texto) e dados de cadastro. */
export function TrackerExpandedRow({ row }: { row: TrackerRow }) {
  const items = Object.fromEntries(statusItems(row).map(item => [item.key, item.text]));
  const ignition = row.status?.ignition;
  const voltage = row.status?.powerVoltage;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
      <Detail label="Ignição" value={ignition == null ? items.ignition : ignition ? 'Ligada' : 'Desligada'} />
      <Detail label="Bloqueio" value={items.blocked} />
      <Detail label="Alimentação" value={voltage != null ? `${items.power} (${voltage.toFixed(1).replace('.', ',')} V)` : items.power} />
      <Detail label="ICCID" value={row.sim?.iccid ? <span className="font-mono text-caption">{row.sim.iccid}</span> : 'Sem chip'} />
      <Detail label="Lote" value={row.tracker.batch || 'Sem lote'} />
      <Detail label="Data de criação" value={formatDate(row.tracker.createdAt)} />
    </dl>
  );
}
