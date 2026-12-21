import React from 'react';
import { Badge, Detail, Modal } from '../../../components/ui';
import { providerLabel } from '../utils/chipForm';
import { formatMoney, type ChipRow } from '../utils/chipList';
import { ChipStatusBadge } from './ChipsTable';

const date = (at?: number) => (at ? new Date(at).toLocaleString('pt-BR') : 'Sem registro');

export function ChipDetailsModal({ row, onClose }: { row: ChipRow | null; onClose: () => void }) {
  return (
    <Modal open={!!row} onOpenChange={open => { if (!open) onClose(); }} title="Detalhes do chip" size="md">
      {row && (
        <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Detail label="Número" value={row.sim.phoneNumber || 'Sem número'} />
          <Detail label="ICCID" value={<span className="font-mono text-caption">{row.sim.iccid}</span>} />
          <Detail label="Operadora" value={providerLabel(row.sim.provider) || 'Não informada'} />
          <Detail label="Broker" value={row.supplierName || 'Sem broker'} />
          <Detail label="Status" value={<ChipStatusBadge row={row} />} />
          <Detail label="Equipamento" value={row.tracker ? <span className="font-mono text-caption">{row.tracker.imei}</span> : <Badge tone="neutral" size="xs">Não associado</Badge>} />
          <Detail label="MBytes" value={row.sim.dataMb != null ? row.sim.dataMb.toLocaleString('pt-BR') : 'Não informado'} />
          <Detail label="Valor mensal" value={formatMoney(row.sim.monthlyCost)} />
          <Detail label="Última comunicação" value={date(row.sim.lastCommunicationAt)} />
          <Detail label="Cadastro" value={date(row.sim.createdAt)} />
        </dl>
      )}
    </Modal>
  );
}
