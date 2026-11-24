import React from 'react';
import { CarFront, Eye, FileText, Link2, MapPin, MoreVertical, Pencil, Power, Send, Trash2 } from 'lucide-react';
import { DropdownMenu, IconButton, type DropdownItem } from '../../../components/ui';
import type { TrackerRow } from '../utils/trackerList';

export type RowActionHandlers = {
  onEdit: (row: TrackerRow) => void;
  onMap: (row: TrackerRow) => void;
  onLog: (row: TrackerRow) => void;
  onCommand: (row: TrackerRow) => void;
  onVehicleHistory: (row: TrackerRow) => void;
  onDetails: (row: TrackerRow) => void;
  onIntegration: (row: TrackerRow) => void;
  onToggleActive: (row: TrackerRow) => void;
  onDelete: (row: TrackerRow) => void;
};

export function TrackerRowActions({ row, handlers }: { row: TrackerRow; handlers: RowActionHandlers }) {
  const icon = (Icon: typeof Eye) => <Icon size={16} aria-hidden />;
  const linked = !!row.tracker.vehicleId;
  const items: DropdownItem[] = [
    { key: 'edit', label: 'Editar', icon: icon(Pencil), onSelect: () => handlers.onEdit(row) },
    { key: 'map', label: 'Ver no mapa', icon: icon(MapPin), disabled: !linked, description: linked ? undefined : 'Sem veículo associado', onSelect: () => handlers.onMap(row) },
    { key: 'log', label: 'Ver log', icon: icon(FileText), onSelect: () => handlers.onLog(row) },
    { key: 'command', label: 'Enviar comando', icon: icon(Send), disabled: !row.active, onSelect: () => handlers.onCommand(row) },
    { key: 'vehicles', label: 'Histórico de veículos', icon: icon(CarFront), disabled: !linked, description: linked ? undefined : 'Sem veículo associado', onSelect: () => handlers.onVehicleHistory(row) },
    { key: 'details', label: 'Detalhes do equipamento', icon: icon(Eye), onSelect: () => handlers.onDetails(row) },
    { key: 'integration', label: 'Vínculo e integração', icon: icon(Link2), onSelect: () => handlers.onIntegration(row) },
    { key: 'toggle', label: row.active ? 'Desativar equipamento' : 'Ativar equipamento', icon: icon(Power), onSelect: () => handlers.onToggleActive(row) },
    { key: 'delete', label: 'Excluir', icon: icon(Trash2), destructive: true, onSelect: () => handlers.onDelete(row) },
  ];
  return (
    <DropdownMenu
      items={items}
      minWidth={240}
      trigger={<IconButton aria-label={`Ações do equipamento ${row.tracker.imei}`} aria-haspopup="menu" icon={<MoreVertical size={18} aria-hidden />} />}
    />
  );
}
