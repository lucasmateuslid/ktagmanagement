import React from 'react';
import { Eye, Link2Off, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { DropdownMenu, IconButton, type DropdownItem } from '../../../components/ui';
import type { ChipRow } from '../utils/chipList';

export type ChipActionHandlers = { onEdit: (row: ChipRow) => void; onDetails: (row: ChipRow) => void; onUnlink: (row: ChipRow) => void; onDelete: (row: ChipRow) => void };

export function ChipRowActions({ row, handlers }: { row: ChipRow; handlers: ChipActionHandlers }) {
  const linked = !!row.tracker;
  const items: DropdownItem[] = [
    { key: 'edit', label: 'Editar', icon: <Pencil size={16} aria-hidden />, onSelect: () => handlers.onEdit(row) },
    { key: 'details', label: 'Detalhes', icon: <Eye size={16} aria-hidden />, onSelect: () => handlers.onDetails(row) },
    { key: 'unlink', label: 'Desassociar do equipamento', icon: <Link2Off size={16} aria-hidden />, disabled: !linked, description: linked ? undefined : 'Sem equipamento associado', onSelect: () => handlers.onUnlink(row) },
    { key: 'delete', label: 'Excluir', icon: <Trash2 size={16} aria-hidden />, destructive: true, disabled: linked, description: linked ? 'Desassocie o chip antes de excluir' : undefined, onSelect: () => handlers.onDelete(row) },
  ];
  return <DropdownMenu items={items} minWidth={240} trigger={<IconButton aria-label={`Ações do chip ${row.sim.phoneNumber || row.sim.iccid}`} aria-haspopup="menu" icon={<MoreVertical size={18} aria-hidden />} />} />;
}
