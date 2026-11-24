import React from 'react';
import { Technician } from '../../../../types';
import { Select } from '../../../../components/ui';
import { ALL_STATUSES } from '../../utils/scheduleDomain';

interface ScheduleDropdownFiltersProps {
  technicians: Technician[];
  filterTech: string;
  setFilterTech: (val: string) => void;
  filterService: string;
  setFilterService: (val: string) => void;
  filterStatusDropdown: string;
  setFilterStatusDropdown: (val: string) => void;
  filterDevice: string;
  setFilterDevice: (val: string) => void;
}

const labelled = (label: string, node: React.ReactNode) => (
  <div className="min-w-0 space-y-1.5">
    <span className="block text-caption text-fg-2">{label}</span>
    {node}
  </div>
);

export const ScheduleDropdownFilters: React.FC<ScheduleDropdownFiltersProps> = ({
  technicians, filterTech, setFilterTech, filterService, setFilterService,
  filterStatusDropdown, setFilterStatusDropdown, filterDevice, setFilterDevice,
}) => {
  const techOptions = [
    { value: 'Todos Técnicos', label: 'Todos os técnicos' },
    { value: 'Sem Técnico', label: 'Sem técnico' },
    ...technicians
      .filter(t => filterDevice === 'Todos Dispositivos' || !t.services || t.services.length === 0 || t.services.includes(filterDevice))
      .map(t => ({ value: t.name, label: t.name })),
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {labelled('Técnico', <Select id="filter-tech" value={filterTech} onChange={setFilterTech} options={techOptions} />)}
      {labelled('Serviço', <Select id="filter-service" value={filterService} onChange={setFilterService} options={[
        { value: 'Todos Serviços', label: 'Todos os serviços' }, ...['Instalação', 'Manutenção', 'Retirada', 'Vistoria'].map(v => ({ value: v, label: v })),
      ]} />)}
      {labelled('Dispositivo', <Select id="filter-device" value={filterDevice} onChange={setFilterDevice} options={[
        { value: 'Todos Dispositivos', label: 'Todos os dispositivos' }, ...['Tag', 'Rastreador', 'Rastreador + Tag', 'Não precisa'].map(v => ({ value: v, label: v })),
      ]} />)}
      {labelled('Status', <Select id="filter-status" value={filterStatusDropdown} onChange={setFilterStatusDropdown} options={[
        { value: 'Todos Status', label: 'Todos os status' }, ...ALL_STATUSES.map(v => ({ value: v, label: v })),
      ]} />)}
    </div>
  );
};
