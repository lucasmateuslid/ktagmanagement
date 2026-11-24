import React from 'react';
import { Alert, Button } from '../../../components/ui';
import { Schedule, Technician } from '../../../types';
import { formatDuration } from '../../../utils/scheduleDates';
import { getDelayState, technicianName } from '../utils/scheduleDomain';

interface OverduePanelProps {
  items: Schedule[];
  technicians: Technician[];
  active: boolean;
  onToggle: () => void;
  onOpen: (schedule: Schedule) => void;
}

/** Atendimentos que passaram do horário e ainda não começaram. Sem atrasos, nada é exibido ("zero não é alerta"). */
export const OverduePanel: React.FC<OverduePanelProps> = ({ items, technicians, active, onToggle, onOpen }) => {
  if (items.length === 0) return null;
  const top = items.slice(0, 3);
  return (
    <Alert
      tone="danger"
      title={`${items.length} ${items.length === 1 ? 'atendimento atrasado' : 'atendimentos atrasados'}`}
      action={<Button size="sm" variant="outline" aria-pressed={active} onClick={onToggle}>{active ? 'Limpar filtro' : 'Ver atrasados'}</Button>}
    >
      <ul className="mt-1 space-y-0.5">
        {top.map(item => (
          <li key={item.id}>
            <button type="button" onClick={() => onOpen(item)} className="min-h-10 rounded-md text-left text-fg-1 underline-offset-2 hover:underline">
              <span className="font-mono">{item.vehiclePlate}</span> · {technicianName(technicians, item.technicianId)} · há {formatDuration(getDelayState(item).overdueMinutes)}
            </button>
          </li>
        ))}
      </ul>
      {items.length > top.length && <p className="text-caption">e mais {items.length - top.length}</p>}
    </Alert>
  );
};
