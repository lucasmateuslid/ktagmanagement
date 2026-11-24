
import { useState, useMemo } from 'react';
import { Schedule, Technician, User } from '../../../types';
import { useAuth } from '../../../contexts/AuthContext';
import { toLocalISODate } from '../../../utils/scheduleDates';
import { FINAL_STATUSES, PENDING_STATUSES, SCHEDULED_STATUSES, countQueues, getDelayState, scheduleMatchesSearch } from '../utils/scheduleDomain';

export const useScheduleFilters = (
  schedules: Schedule[],
  technicians: Technician[],
  user: User | null,
  _viewDate?: Date
) => {
  const { isAdmin } = useAuth();
  const isPrivileged = isAdmin || user?.role === 'moderator' || user?.role === 'admin_tecnico';

  // State
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('active'); // User logic
  const [adminTab, setAdminTab] = useState<'pendentes' | 'agendados' | 'historico'>('pendentes'); // Admin logic
  const [showMyRequests, setShowMyRequests] = useState(false);
  
  // Dropdowns (Admin)
  const [filterTech, setFilterTech] = useState('Todos Técnicos');
  const [filterService, setFilterService] = useState('Todos Serviços');
  const [filterStatusDropdown, setFilterStatusDropdown] = useState('Todos Status');
  const [filterDevice, setFilterDevice] = useState('Todos Dispositivos');
  
  // Date Filter (Overrides month view)
  const [filterDate, setFilterDate] = useState('');
  const [filterOverdue, setFilterOverdue] = useState(false);

  const filteredList = useMemo(() => {
    let filtered = schedules;

    // 1. Search Text
    if (searchTerm) filtered = filtered.filter(s => scheduleMatchesSearch(s, searchTerm));

    if (isPrivileged) {
        // 2. Admin Logic
        if (showMyRequests) {
            // Filtra por ID do usuário ou histórico de ação
            filtered = filtered.filter(s => s.requesterId === user?.id || (s.history || []).some(h => h.actionBy === user?.name));
            
            // APLICA LÓGICA DE USUÁRIO (Abas: Em Andamento vs Histórico)
            if (statusFilter === 'active') {
                filtered = filtered.filter(s => !['Concluída', 'Cancelada', 'Frustrada'].includes(s.status));
            } else if (statusFilter === 'completed') {
                filtered = filtered.filter(s => ['Concluída', 'Cancelada', 'Frustrada'].includes(s.status));
            }
        } else if (filterOverdue) {
            filtered = filtered.filter(s => getDelayState(s).isOverdue);
        } else {
            if (adminTab === 'pendentes') {
                filtered = filtered.filter(s => (PENDING_STATUSES as string[]).includes(s.status));
                // Para pendentes, filtro de data é opcional (geralmente vê tudo), mas se tiver data, filtra pela preferred
                if (filterDate) {
                    filtered = filtered.filter(s => s.preferredDate === filterDate);
                }
            } else if (adminTab === 'agendados') {
                filtered = filtered.filter(s => (SCHEDULED_STATUSES as string[]).includes(s.status));
                // Agendados são a fila ativa: sem recorte por mês, só pela data escolhida.
                if (filterDate) filtered = filtered.filter(s => (s.confirmedDate || s.preferredDate) === filterDate);

            } else if (adminTab === 'historico') {
                filtered = filtered.filter(s => (FINAL_STATUSES as string[]).includes(s.status));
                if (filterDate) {
                    filtered = filtered.filter(s => (s.confirmedDate || (s.createdAt ? toLocalISODate(new Date(s.createdAt)) : '')) === filterDate);
                }
            }
        }

        // 3. Dropdown Filters (Apenas se não estiver vendo Minhas Solicitações)
        if (!showMyRequests) {
            if (filterService !== 'Todos Serviços') {
                filtered = filtered.filter(s => s.serviceType === filterService);
            }
            if (filterStatusDropdown !== 'Todos Status') {
                filtered = filtered.filter(s => s.status === filterStatusDropdown);
            }
            if (filterDevice !== 'Todos Dispositivos') {
                filtered = filtered.filter(s => s.deviceType === filterDevice);
            }
            if (filterTech !== 'Todos Técnicos') {
                if (filterTech === 'Sem Técnico') {
                    filtered = filtered.filter(s => !s.technicianId);
                } else {
                    const techId = technicians.find(t => t.name === filterTech)?.id;
                    if (techId) filtered = filtered.filter(s => s.technicianId === techId);
                }
            }
        }

    } else if (user?.role === 'technician') {
        // 4. Technician Logic
        const techId = technicians.find(t => t.email?.toLowerCase() === user?.email?.toLowerCase())?.id || user?.id;
        filtered = filtered.filter(s => s.technicianId === techId);
        
        if (statusFilter === 'active') {
            filtered = filtered.filter(s => !['Concluída', 'Cancelada', 'Frustrada'].includes(s.status));
        } else if (statusFilter === 'completed') {
            filtered = filtered.filter(s => ['Concluída', 'Cancelada', 'Frustrada'].includes(s.status));
        }
    } else {
        // 5. User Logic
        if (statusFilter === 'active') {
            filtered = filtered.filter(s => !['Concluída', 'Cancelada', 'Frustrada'].includes(s.status));
        } else if (statusFilter === 'completed') {
            filtered = filtered.filter(s => ['Concluída', 'Cancelada', 'Frustrada'].includes(s.status));
        }
    }

    return filtered;
  }, [schedules, searchTerm, statusFilter, adminTab, isPrivileged, filterTech, filterService, filterStatusDropdown, filterDevice, filterDate, filterOverdue, technicians, showMyRequests, user]);

  const queueCounts = useMemo(() => countQueues(schedules), [schedules]);

  return {
    searchTerm, setSearchTerm,
    statusFilter, setStatusFilter,
    adminTab, setAdminTab,
    showMyRequests, setShowMyRequests,
    filterTech, setFilterTech,
    filterService, setFilterService,
    filterStatusDropdown, setFilterStatusDropdown,
    filterDevice, setFilterDevice,
    filterDate, setFilterDate,
    filterOverdue, setFilterOverdue,
    queueCounts,
    filteredList,
    isPrivileged
  };
};
