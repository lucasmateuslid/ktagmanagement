import React, { useCallback, useState, useSyncExternalStore } from 'react';
import { PackagePlus, Plus, Satellite } from 'lucide-react';
import type { ManagedTracker } from '@ktag/shared';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../contexts/TenantContext';
import { Alert, Button, ConfirmDialog, ConfirmStrongModal, EmptyState, ModuleHeader, Pagination, Select, Skeleton, useToast } from '../../components/ui';
import { hasPermission, PERMISSIONS } from '../../utils/permissions';
import { TrackerBatchModal, TrackerFormModal, emptyForm, type TrackerForm } from './components/TrackerFormModal';
import { TrackerIntegrationModal } from './components/TrackerIntegrationModal';
import { TrackerDetailsModal, type DetailsTab } from './components/TrackerDetailsModal';
import { TrackerCards } from './components/TrackerCards';
import { TrackerFilters } from './components/TrackerFilters';
import { TrackerServerStrip } from './components/TrackerServerStrip';
import { TrackerStatusSummary } from './components/TrackerStatusSummary';
import { TrackerToolbar } from './components/TrackerToolbar';
import { TrackersTable } from './components/TrackersTable';
import type { RowActionHandlers } from './components/TrackerRowActions';
import { jsonInit, trackersApi } from './hooks/trackersApi';
import { useTrackerExport } from './hooks/useTrackerExport';
import { useTrackerList } from './hooks/useTrackerList';
import { useTrackersData } from './hooks/useTrackersData';
import { PAGE_SIZES, type TrackerRow } from './utils/trackerList';

const subscribeWide = (onChange: () => void) => { const media = window.matchMedia('(min-width: 1280px)'); media.addEventListener('change', onChange); return () => media.removeEventListener('change', onChange); };
const useIsWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia('(min-width: 1280px)').matches, () => true);

export function TrackersPage() {
  const data = useTrackersData();
  const list = useTrackerList(data.rows);
  const { toast } = useToast();
  const navigate = useNavigate();
  const { tenant } = useTenant();
  const { user, customRoles } = useAuth();
  const wide = useIsWide();
  const canCommand = hasPermission(user, customRoles, PERMISSIONS.TRACKER_BLOCK);
  const exporter = useTrackerExport(list.filtered, list.selection.selected);

  const [details, setDetails] = useState<{ id: string; tab: DetailsTab } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedTracker | null>(null);
  const [form, setForm] = useState<TrackerForm>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchImeis, setBatchImeis] = useState('');
  const [batchResult, setBatchResult] = useState('');
  const [configuring, setConfiguring] = useState<ManagedTracker | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [deleting, setDeleting] = useState<TrackerRow | null>(null);
  const [toggling, setToggling] = useState<TrackerRow | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);

  const defaultModelId = data.models[0]?.id || '';
  const openCreate = () => { setEditing(null); setForm(emptyForm(defaultModelId)); setFormOpen(true); };
  const openEdit = (row: TrackerRow) => {
    const tracker = row.tracker;
    setEditing(tracker);
    setForm({
      invertedLockOutput: tracker.invertedLockOutput === true, modelId: tracker.modelId, imei: tracker.imei, simCardId: tracker.simCardId || '', password: tracker.password || '',
      minBatteryVoltage: tracker.minBatteryVoltage?.toString() || '', maxBatteryVoltage: tracker.maxBatteryVoltage?.toString() || '',
      purchaseDate: tracker.purchaseDate || '', purchaseValue: tracker.purchaseValue?.toString() || '', supplierId: tracker.supplierId || '',
      warrantyMonths: tracker.warrantyMonths?.toString() || '12', stockId: tracker.stockId || '', batch: tracker.batch || '', serialNumber: tracker.serialNumber || '', notes: tracker.notes || '',
    });
    setFormOpen(true);
  };
  const save = async () => {
    setSaving(true); data.setError('');
    try {
      await trackersApi(editing ? `/api/trackers/${encodeURIComponent(editing.id)}` : '/api/trackers', jsonInit(editing ? 'PATCH' : 'POST', form));
      setFormOpen(false); setEditing(null); await data.load();
      toast.success(editing ? 'Equipamento atualizado' : 'Equipamento cadastrado');
    } catch (err: any) { data.setError(err.message); }
    finally { setSaving(false); }
  };
  const saveBatch = async () => {
    const imeis = batchImeis.split(/[\n;,\t]+/).map(value => value.replace(/\D/g, '')).filter(Boolean);
    if (!imeis.length) return setBatchResult('Informe ao menos um IMEI.');
    setSaving(true); setBatchResult('');
    try {
      const result = await trackersApi<{ created: number; errors: Array<{ row: number; error: string }> }>('/api/trackers/batch', jsonInit('POST', { defaults: { ...form, imei: undefined, simCardId: undefined }, items: imeis.map(imei => ({ imei })) }));
      setBatchResult(`${result.created} equipamento(s) cadastrado(s).${result.errors.length ? ` ${result.errors.length} linha(s) com erro.` : ''}`);
      if (result.created) { setBatchImeis(''); await data.load(); }
    } catch (err: any) { setBatchResult(err.message); }
    finally { setSaving(false); }
  };
  const configureAction = async (path: string, method: 'POST' | 'PUT' | 'DELETE' | 'PATCH', body?: object) => {
    setSaving(true); data.setError('');
    try { await trackersApi(path, jsonInit(method, body)); await data.load(); setConfiguring(null); }
    catch (err: any) { data.setError(err.message); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!deleting) return;
    await trackersApi(`/api/trackers/${encodeURIComponent(deleting.tracker.id)}`, { method: 'DELETE' });
    setDeleting(null); await data.load(); toast.success('Equipamento excluído');
  };
  const toggleActive = async () => {
    if (!toggling) return;
    await trackersApi(`/api/trackers/${encodeURIComponent(toggling.tracker.id)}/active`, jsonInit('PATCH', { active: !toggling.active }));
    toast.success(toggling.active ? 'Equipamento desativado' : 'Equipamento ativado'); setToggling(null); await data.load();
  };
  const removeBulk = async () => {
    const ids = [...list.selection.selected]; const failures: string[] = []; let done = 0;
    for (const id of ids) {
      try { await trackersApi(`/api/trackers/${encodeURIComponent(id)}`, { method: 'DELETE' }); done += 1; }
      catch (err: any) { failures.push(err.message); }
    }
    list.clearSelection(); setBulkOpen(false); await data.load();
    if (failures.length) toast.warning(`${done} excluído(s), ${failures.length} não excluído(s)`, failures[0]); else toast.success(`${done} equipamento(s) excluído(s)`);
  };

  const mapTarget = (row: TrackerRow) => (row.vehicle?.tagId ? `/map?tagId=${encodeURIComponent(row.vehicle.tagId)}` : `/map?vehicleId=${encodeURIComponent(row.tracker.vehicleId || '')}`);
  const handlers: RowActionHandlers = {
    onEdit: openEdit, onMap: row => navigate(mapTarget(row)), onLog: row => setDetails({ id: row.tracker.id, tab: 'logs' }), onCommand: row => setDetails({ id: row.tracker.id, tab: 'commands' }),
    onVehicleHistory: row => navigate(`/vehicles/${row.tracker.vehicleId}`), onDetails: row => setDetails({ id: row.tracker.id, tab: 'commands' }),
    onIntegration: row => { setSelectedVehicleId(row.tracker.vehicleId || ''); setConfiguring(row.tracker); },
    onToggleActive: setToggling, onDelete: setDeleting,
  };
  const openDetails = useCallback((row: TrackerRow) => setDetails({ id: row.tracker.id, tab: 'commands' }), []);
  const detailsRow = details ? data.rows.find(row => row.tracker.id === details.id) ?? null : null;
  const selectedCount = list.selection.selected.size;

  return (
    <div className="space-y-5">
      <ModuleHeader title="Equipamentos rastreadores" subtitle="Estoque, lotes, chips, vínculos e comunicação dos rastreadores."
        actions={<><Button type="button" variant="outline" onClick={() => { setForm(emptyForm(defaultModelId)); setBatchResult(''); setBatchOpen(true); }}><PackagePlus size={16} aria-hidden /> Importar lista</Button><Button type="button" onClick={openCreate}><Plus size={16} aria-hidden /> Adicionar</Button></>} />
      {data.error && <Alert tone="danger" title="Não foi possível concluir" onDismiss={() => data.setError('')}>{data.error}</Alert>}
      {(data.statusWarning || data.statusError) && <Alert tone="warning" title="Status em tempo real indisponível">{data.statusError ? `${data.statusError} As faixas usam os últimos dados conhecidos.` : data.statusWarning}</Alert>}
      <TrackerServerStrip config={data.serverConfig} />
      <TrackerStatusSummary counts={list.counts} selected={list.filters.band} loading={data.loading || data.statusLoading} onSelect={band => list.updateFilters({ band })} />
      <TrackerFilters applied={list.filters} onApply={filters => list.updateFilters(filters)} models={data.models} suppliers={data.suppliers} stocks={list.stocks} batches={list.batches} />
      <TrackerToolbar search={list.filters.search} onSearch={search => list.updateFilters({ search })} onCheckStatus={() => void data.refreshStatus(true)} checking={data.statusLoading}
        onExport={{ pdf: exporter.exportPdf, excel: exporter.exportExcel, csv: exporter.exportCsv }} exporting={exporter.exporting} exportLabel={selectedCount ? `Exportar (${selectedCount})` : 'Exportar'}
        columns={list.columns} onToggleColumn={list.toggleColumn} showColumns={wide} selectedCount={selectedCount} onBatchRemove={() => setBulkOpen(true)} />

      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        {data.loading ? <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
          : list.paged.total === 0 ? <EmptyState icon={<Satellite size={24} aria-hidden />} title="Nenhum equipamento encontrado" description="Ajuste a busca ou os filtros, ou cadastre um novo equipamento." action={<Button type="button" onClick={openCreate}><Plus size={16} aria-hidden /> Adicionar</Button>} />
          : wide ? <TrackersTable rows={list.paged.items} columns={list.columns} sort={list.sort} onSort={list.toggleSort} selection={list.selection} handlers={handlers} onOpenDetails={openDetails} />
          : <TrackerCards rows={list.paged.items} selection={list.selection} handlers={handlers} onOpenDetails={openDetails} />}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 text-caption text-fg-2">
          <label htmlFor="trackers-page-size" className="shrink-0">Itens por página</label>
          <span className="w-24 shrink-0"><Select id="trackers-page-size" value={String(list.pageSize)} onChange={value => list.setPageSize(Number(value))} options={PAGE_SIZES.map(size => ({ value: String(size), label: String(size) }))} /></span>
        </div>
        <Pagination summary={`Total de ${list.paged.total} ${list.paged.total === 1 ? 'item' : 'itens'}`} page={list.page} pageCount={list.paged.pageCount} onPrevious={() => list.setPage(list.page - 1)} onNext={() => list.setPage(list.page + 1)} />
      </div>
      <p className="text-caption text-fg-2">Modelos baseados no <a className="font-medium text-fg-1 underline underline-offset-4" href="https://www.traccar.org/devices/" target="_blank" rel="noreferrer">catálogo oficial de dispositivos do Traccar</a>.</p>

      <TrackerDetailsModal row={detailsRow} tab={details?.tab ?? 'commands'} onTabChange={tab => setDetails(previous => (previous ? { ...previous, tab } : previous))} onClose={() => setDetails(null)} canCommand={canCommand} onSent={() => void data.refreshStatus(true)} />
      <TrackerFormModal open={formOpen} onOpenChange={open => { setFormOpen(open); if (!open) setEditing(null); }} title={editing ? 'Editar equipamento' : 'Cadastrar equipamento'} form={form} setForm={setForm} models={data.models} simCards={data.availableSims} suppliers={data.suppliers} saving={saving} onSave={save} editing={!!editing} />
      <TrackerBatchModal open={batchOpen} onOpenChange={setBatchOpen} form={form} setForm={setForm} models={data.models} suppliers={data.suppliers} saving={saving} batchImeis={batchImeis} setBatchImeis={setBatchImeis} batchResult={batchResult} onSave={saveBatch} />
      <TrackerIntegrationModal configuring={configuring} onClose={() => setConfiguring(null)} saving={saving} vehicles={data.vehicles} selectedVehicleId={selectedVehicleId} setSelectedVehicleId={setSelectedVehicleId} tenantBlockingEnabled={!!tenant?.settings?.blockingEnabled} configureAction={configureAction} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} tone="danger" title="Excluir equipamento" confirmLabel="Excluir"
        description={deleting ? `Tem certeza que deseja excluir o rastreador ${deleting.tracker.imei}? O chip vinculado será liberado para o estoque.` : ''} />
      <ConfirmDialog open={!!toggling} onClose={() => setToggling(null)} onConfirm={toggleActive} tone={toggling?.active ? 'warning' : 'info'} title={toggling?.active ? 'Desativar equipamento' : 'Ativar equipamento'} confirmLabel={toggling?.active ? 'Desativar' : 'Ativar'}
        description={toggling ? (toggling.active ? `O rastreador ${toggling.tracker.imei} deixa de aceitar comandos e some da lista de ativos. Ele precisa estar sem veículo e sem bloqueio.` : `O rastreador ${toggling.tracker.imei} volta a ficar disponível.`) : ''} />
      <ConfirmStrongModal open={bulkOpen} onClose={() => setBulkOpen(false)} onConfirm={removeBulk} title="Remoção em lote" confirmText="excluir" confirmLabel={`Excluir ${selectedCount} equipamento(s)`}
        warningHighlight="Esta ação não pode ser desfeita."
        description={`Os ${selectedCount} equipamentos selecionados serão excluídos e seus chips voltam ao estoque. Equipamentos com veículo ou bloqueio ativo não são excluídos.`} />
    </div>
  );
}
