
import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { storage } from '../../services/storage';
import { Plus, Search, CarFront, Activity, X, LayoutGrid, List } from 'lucide-react';

// Hooks
import { useVehiclesData } from './hooks/useVehiclesData';
import { useVehicleFilters } from './hooks/useVehicleFilters';
import { useVehicleSelection } from './hooks/useVehicleSelection';
import { useVehicleExport } from './hooks/useVehicleExport';

// Components
import { VehicleTable } from './components/VehicleTable';
import { VehicleFiltersBar } from './components/VehicleFiltersBar';
import { VehicleKPIModal } from './components/VehicleKPIModal';

import { ConfirmModal } from '../../components/ConfirmModal';
import { Button, EmptyState, ModuleHeader, Pagination } from '../../components/ui';
import { ReadStatusAlert } from '../../components/ReadStatusAlert';
import { FleetTagSummary } from './components/FleetTagSummary';
import { useVehicleSummary } from './hooks/useVehicleSummary';
import { authenticatedFetch } from '../../services/authenticatedFetch';
import { hasPermission, PERMISSIONS } from '../../utils/permissions';
import { showClientSearch, CLIENT_TEXTS } from '../livemap/utils/clientVehicleStatus';
import { ClientSummaryCard, ClientVehicleCard } from './components/ClientVehicleCard';
import { useReadHealth } from '../../lib/readHealth';

// Coleções lidas pela tela: a lista de veículos vem de /api/vehicles (sem registro próprio), o resto da leitura auxiliar.
const VEHICLE_READ_SOURCES = ['vehicles', 'tags', 'categories', 'companies', 'clients'] as const;



const subscribeToMobileViewport = (onChange: () => void) => {
  const mediaQuery = window.matchMedia('(max-width: 767px)');
  mediaQuery.addEventListener('change', onChange);
  return () => mediaQuery.removeEventListener('change', onChange);
};

const getMobileViewportSnapshot = () => window.matchMedia('(max-width: 767px)').matches;
const getMobileViewportServerSnapshot = () => false;

export const VehiclesPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user: currentUser, customRoles } = useAuth();
  const canManageVehicles = hasPermission(currentUser, customRoles, PERMISSIONS.VEHICLES_MANAGE);
  
  // 1. Filters are sent to the backend; only one database page is kept in memory.
  const { 
    searchTerm, setSearchTerm, 
    statusFilter, setStatusFilter,
    companyFilter, setCompanyFilter,
    ownershipFilter, setOwnershipFilter,
    installationFilter, setInstallationFilter,
    tagFilter, setTagFilter
  } = useVehicleFilters([], []);
  const { vehicles, tags, companies, categories, clients, loading, searching, debouncing, error: loadError, reload, removeVehicle, page, pageSize, hasMore, nextPage, previousPage, firstPage } = useVehiclesData(currentUser, {
    search: searchTerm, status: statusFilter, companyId: companyFilter, ownershipStatus: ownershipFilter,
    installationType: installationFilter, tag: tagFilter === 'c_tag' ? 'linked' : tagFilter === 's_tag' ? 'unlinked' : 'all',
  });
  const readHealth = useReadHealth(VEHICLE_READ_SOURCES);
  // Sem lista por falha de leitura não é "nenhum veículo": a tela diz que não foi possível carregar.
  const vehicleListFailed = (readHealth.failed.includes('vehicles') || Boolean(loadError)) && vehicles.length === 0 && !loading;
  // useVehiclesData.reload não devolve promessa: o botão do aviso não mostra progresso.
  const retryReads = async () => { reload(); };
  // Enquanto o debounce (300ms) não dispara, filtra a página em memória para
  // dar resposta imediata. Depois disso o backend é a fonte de verdade: refiltrar
  // aqui esconderia resultados válidos (acento/hífen, nome de cliente fora da lista local).
  const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const filteredVehicles = React.useMemo(() => {
    const term = debouncing ? normalizeSearch(searchTerm) : '';
    return vehicles.filter(vehicle => {
      const clientName = clients.find(client => client.id === vehicle.clientId)?.name || '';
      const tag = tags.find(item => item.id === vehicle.tagId);
      const searchable = normalizeSearch([vehicle.plate, vehicle.model, clientName, tag?.accessoryId, tag?.imei]
        .filter(Boolean).join(' '));
      return (!term || searchable.includes(term))
        && (statusFilter === 'all' || vehicle.status === statusFilter)
        && (companyFilter === 'all' || vehicle.companyId === companyFilter)
        && (ownershipFilter === 'all' || vehicle.ownershipStatus === ownershipFilter)
        && (installationFilter === 'all' || vehicle.installationType === installationFilter)
        && (tagFilter === 'all' || (tagFilter === 'c_tag' ? Boolean(vehicle.tagId) : !vehicle.tagId));
    });
  }, [vehicles, clients, tags, searchTerm, debouncing, statusFilter, companyFilter, ownershipFilter, installationFilter, tagFilter]);

  const isFiltered = Boolean(searchTerm.trim()) || statusFilter !== 'all' || companyFilter !== 'all'
    || ownershipFilter !== 'all' || installationFilter !== 'all' || tagFilter !== 'all';
  const { summary: fleetSummary, untagged: untaggedVehicles, reload: reloadSummary } = useVehicleSummary(Boolean(currentUser) && currentUser?.role !== 'client');

  React.useEffect(() => {
     if (location.state?.searchTarget) {
        setSearchTerm(location.state.searchTarget);
        window.history.replaceState({}, document.title);
     }
  }, [location.state, setSearchTerm]);
  
  // 3. Selection
  const { selectedVehicles, toggleSelect, handleSelectAll, clearSelection } = useVehicleSelection(filteredVehicles);
  
  // 4. Export
  const { isExporting, handleExportPDF, handleExportExcel, handleExportCSV } = useVehicleExport({
    vehicles, filteredVehicles, selectedVehicles, tags, companies, categories, clients, clearSelection
  });

  const isClientView = currentUser?.role === 'client';
  const isMobile = React.useSyncExternalStore(
    subscribeToMobileViewport,
    getMobileViewportSnapshot,
    getMobileViewportServerSnapshot,
  );
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [vehicleToDelete, setVehicleToDelete] = useState<string | null>(null);
  const [isKPIModalOpen, setIsKPIModalOpen] = useState(false);

  // UI State for Client Mobile
  const [listUpdatedAt, setListUpdatedAt] = React.useState(() => Date.now());
  const [refreshingList, setRefreshingList] = React.useState(false);
  const [showSearch, setShowSearch] = React.useState(false);
  const [isGridView, setIsGridView] = React.useState(true);

  const handleDelete = async (id: string) => {
      const v = vehicles.find(v => v.id === id);
      const response = await authenticatedFetch(`/api/vehicles/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Não foi possível excluir o veículo.');
      removeVehicle(id);
      console.info('Veículo excluído', { id, plate: v?.plate });
      // A confirmação já pode fechar; a reconciliação da frota e das coleções
      // auxiliares não deve manter o usuário preso no estado "Excluindo...".
      void reload();
      void reloadSummary();
  };

  // --- RENDER ---

  if (isClientView && isMobile) {
      const withSearch = showClientSearch(vehicles.length) || isFiltered;
      const categoryById = new Map(categories.map(category => [category.id, category]));
      const refreshList = async () => {
          setRefreshingList(true);
          try { await reload(); setListUpdatedAt(Date.now()); } finally { setRefreshingList(false); }
      };
      return (
          <div className="space-y-4 pt-2 pb-8">
              <ReadStatusAlert sources={VEHICLE_READ_SOURCES} onRetry={retryReads} />
              <ClientSummaryCard count={vehicles.length} updatedAt={listUpdatedAt} refreshing={refreshingList} onRefresh={() => void refreshList()} />

              <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-3">
                      <h2 className="text-lg font-display font-black uppercase tracking-tight text-fg-1">{vehicles.length === 1 ? 'Meu veículo' : 'Meus veículos'}</h2>
                      {withSearch && (
                          <button type="button" onClick={() => setShowSearch(open => !open)} aria-label={showSearch ? 'Fechar busca' : 'Buscar veículo'} aria-expanded={showSearch} className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-fg-3 shadow-sm">
                              {showSearch ? <X size={16} /> : <Search size={16} />}
                          </button>
                      )}
                  </div>
                  {vehicles.length > 1 && (
                      <div className="flex rounded-xl bg-line p-1" role="group" aria-label="Modo de exibição">
                          <button type="button" aria-label="Ver em cartões" aria-pressed={isGridView} onClick={() => setIsGridView(true)} className={`flex h-10 w-10 items-center justify-center rounded-lg transition-all ${isGridView ? 'bg-surface text-fg-1 shadow-sm' : 'text-fg-3'}`}><LayoutGrid size={16} /></button>
                          <button type="button" aria-label="Ver em lista" aria-pressed={!isGridView} onClick={() => setIsGridView(false)} className={`flex h-10 w-10 items-center justify-center rounded-lg transition-all ${!isGridView ? 'bg-surface text-fg-1 shadow-sm' : 'text-fg-3'}`}><List size={16} /></button>
                      </div>
                  )}
              </div>

              {/* Busca única: ícone ao lado do título, só com muitos veículos */}
              {withSearch && (showSearch || isFiltered) && (
                  <div className="relative">
                      <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-fg-3" />
                      <input
                          type="search"
                          inputMode="search"
                          placeholder={CLIENT_TEXTS.searchPlaceholder}
                          aria-label="Buscar veículo"
                          value={searchTerm}
                          onChange={e => setSearchTerm(e.target.value)}
                          className="w-full h-12 rounded-2xl bg-surface pl-11 pr-4 text-sm font-medium outline-none border border-line shadow-sm text-fg-1 focus-visible:border-primary-500 transition-colors"
                      />
                  </div>
              )}

              <div className="space-y-3">
                  {filteredVehicles.map(v => (
                      <ClientVehicleCard key={v.id} vehicle={v} category={categoryById.get(v.type)} tag={tags.find((t: any) => t.id === v.tagId)} onRefreshed={() => void reload()} compact={!isGridView} />
                  ))}
                  {filteredVehicles.length === 0 && (
                      <div className="py-16 text-center flex flex-col items-center justify-center gap-4">
                          <div className="w-16 h-16 bg-line rounded-full flex items-center justify-center">
                             <CarFront size={32} className="text-fg-3"/>
                          </div>
                          <p className="text-sm font-semibold text-fg-2">{CLIENT_TEXTS.noResults}</p>
                      </div>
                  )}
              </div>
          </div>
      );
  }

  // --- STANDARD VIEW (DESKTOP & NON-CLIENTS) ---
  return (
    <div className="space-y-6 pb-24">
      <ModuleHeader
        eyebrow="Módulo de operações"
        title={isClientView ? 'Minha frota' : 'Veículos'}
        subtitle={isClientView ? 'Seus veículos e equipamentos.' : 'Gestão operacional da frota.'}
        actions={canManageVehicles ? (
          <>
            <Button type="button" variant="inverse" onClick={() => setIsKPIModalOpen(true)}>
              <Activity size={14} aria-hidden /> Relatório KPI
            </Button>
            <Button type="button" size="pill" onClick={() => navigate('/vehicles/new')}>
              <Plus size={16} strokeWidth={3} aria-hidden /> Adicionar veículo
            </Button>
          </>
        ) : undefined}
      />

      {!isClientView && <FleetTagSummary summary={fleetSummary} untagged={untaggedVehicles} />}

      <VehicleFiltersBar 
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        statusFilter={statusFilter}
        setStatusFilter={setStatusFilter}
        companyFilter={companyFilter}
        setCompanyFilter={setCompanyFilter}
        ownershipFilter={ownershipFilter}
        setOwnershipFilter={setOwnershipFilter}
        installationFilter={installationFilter}
        setInstallationFilter={setInstallationFilter}
        tagFilter={tagFilter}
        setTagFilter={setTagFilter}
        companies={companies}
        isClientView={isClientView}
        selectedCount={selectedVehicles.size}
        totalCount={filteredVehicles.length}
        handleSelectAll={handleSelectAll}
        handleExportPDF={handleExportPDF}
        handleExportExcel={handleExportExcel}
        handleExportCSV={handleExportCSV}
        searchPlaceholder={isClientView ? "Buscar placa, modelo ou IMEI..." : "Buscar placa, modelo, cliente ou IMEI..."}
      />

      <ReadStatusAlert sources={VEHICLE_READ_SOURCES} onRetry={retryReads} />
      {loadError && (
        <div role="alert" className="flex items-center justify-between gap-4 rounded-xl border border-danger bg-danger/10 px-4 py-3 text-sm text-danger">
          <span>{loadError}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>Tentar novamente</Button>
        </div>
      )}

      {vehicleListFailed ? (
        <EmptyState
          icon={<CarFront size={22} aria-hidden />}
          title="Não foi possível carregar os veículos."
          description="Tente novamente pelo aviso acima."
        />
      ) : (
      <VehicleTable
        vehicles={filteredVehicles}
        searching={searching}
        tags={tags}
        categories={categories}
        clients={clients}
        isReadOnly={!canManageVehicles}
        filtered={isFiltered}
        onCreate={() => navigate('/vehicles/new')}
        selectedVehicles={selectedVehicles}
        toggleSelect={toggleSelect}
        onEdit={(v) => navigate(`/vehicles/${encodeURIComponent(v.id)}/edit`)}
        onDelete={(id) => { setVehicleToDelete(id); setIsConfirmDeleteOpen(true); }}
        footer={(page > 1 || hasMore) || filteredVehicles.length > 0 ? (
          <Pagination
            summary={(() => {
              const start = (page - 1) * pageSize + 1;
              const end = start + vehicles.length - 1;
              const showTotal = !isFiltered && fleetSummary;
              return vehicles.length === 0 ? 'Nenhum resultado' : `${start}–${end}${showTotal ? ` de ${fleetSummary.total}` : ''}`;
            })()}
            page={page}
            pageCount={!isFiltered && fleetSummary ? Math.max(1, Math.ceil(fleetSummary.total / pageSize)) : undefined}
            hasNext={hasMore}
            loading={loading}
            onFirst={firstPage}
            onPrevious={previousPage}
            onNext={nextPage}
          />
        ) : undefined}
      />
      )}

      {isKPIModalOpen && (
        <VehicleKPIModal 
          onClose={() => setIsKPIModalOpen(false)}
          vehicles={filteredVehicles}
          companies={companies}
          tags={tags}
          categories={categories}
          clients={clients}
        />
      )}

      <ConfirmModal 
          isOpen={isConfirmDeleteOpen}
          onClose={() => setIsConfirmDeleteOpen(false)}
          onConfirm={() => vehicleToDelete && handleDelete(vehicleToDelete)}
          title="Excluir Veículo"
          message={`Tem certeza que deseja excluir o veículo ${vehicles.find(v => v.id === vehicleToDelete)?.plate}? Esta ação não pode ser desfeita.`}
          confirmText="Sim, Excluir"
          cancelText="Cancelar"
          type="danger"
      />
    </div>
  );
};
