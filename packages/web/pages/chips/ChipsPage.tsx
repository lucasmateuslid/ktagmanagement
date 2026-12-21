import React, { useState, useSyncExternalStore } from 'react';
import { PackagePlus, Plus, SquareStack } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, ConfirmDialog, ConfirmStrongModal, EmptyState, ModuleHeader, Pagination, SegmentedControl, Select, Skeleton, useToast } from '../../components/ui';
import { storage } from '../../services/storage';
import { jsonInit, trackersApi } from '../trackers/hooks/trackersApi';
import { PAGE_SIZES } from '../trackers/utils/trackerList';
import { ChipCards } from './components/ChipCards';
import { ChipCostPanel } from './components/ChipCostPanel';
import { ChipDetailsModal } from './components/ChipDetailsModal';
import { ChipFilters } from './components/ChipFilters';
import type { ChipActionHandlers } from './components/ChipRowActions';
import { ChipStatusSummary } from './components/ChipStatusSummary';
import { ChipToolbar } from './components/ChipToolbar';
import { ChipsTable } from './components/ChipsTable';
import { useChipExport } from './hooks/useChipExport';
import { useChipList } from './hooks/useChipList';
import { useChipsData } from './hooks/useChipsData';
import type { ChipRow } from './utils/chipList';

const subscribeWide = (onChange: () => void) => { const media = window.matchMedia('(min-width: 1280px)'); media.addEventListener('change', onChange); return () => media.removeEventListener('change', onChange); };
const useIsWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia('(min-width: 1280px)').matches, () => true);

/** Lista de chips (/assets). Cadastro e edição vivem em páginas próprias. */
export function ChipsPage() {
  const data = useChipsData();
  const list = useChipList(data.rows);
  const exporter = useChipExport(list.filtered, list.selection.selected);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: 'list' | 'costs' = params.get('tab') === 'costs' ? 'costs' : 'list';
  const [now] = useState(() => Date.now());
  const { toast } = useToast();
  const wide = useIsWide();
  const [details, setDetails] = useState<string | null>(null);
  const [unlinking, setUnlinking] = useState<ChipRow | null>(null);
  const [deleting, setDeleting] = useState<ChipRow | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const selectedCount = list.selection.selected.size;
  const detailsRow = details ? data.rows.find(row => row.sim.id === details) ?? null : null;

  const handlers: ChipActionHandlers = {
    onEdit: row => navigate(`/assets/chips/${encodeURIComponent(row.sim.id)}/edit`), onDetails: row => setDetails(row.sim.id), onUnlink: setUnlinking, onDelete: setDeleting,
  };
  const unlink = async () => {
    if (!unlinking) return;
    await trackersApi(`/api/trackers/sim-cards/${encodeURIComponent(unlinking.sim.id)}/tracker`, jsonInit('DELETE'));
    toast.success('Chip desassociado do equipamento'); setUnlinking(null); await data.reload();
  };
  const remove = async () => {
    if (!deleting) return;
    await storage.deleteSimCard(deleting.sim.id, deleting.sim.iccid);
    toast.success('Chip excluído'); setDeleting(null); await data.reload();
  };
  const removeBulk = async () => {
    const targets = data.rows.filter(row => list.selection.selected.has(row.sim.id));
    const skipped = targets.filter(row => row.tracker).length; let done = 0; let failed = 0;
    for (const row of targets.filter(item => !item.tracker)) {
      try { await storage.deleteSimCard(row.sim.id, row.sim.iccid); done += 1; } catch { failed += 1; }
    }
    list.clearSelection(); setBulkOpen(false); await data.reload();
    if (skipped || failed) toast.warning(`${done} excluído(s), ${skipped + failed} não excluído(s)`, skipped ? 'Chips associados a equipamentos não são excluídos.' : 'Falha ao excluir alguns chips.');
    else toast.success(`${done} chip(s) excluído(s)`);
  };

  return (
    <div className="space-y-5">
      <ModuleHeader title="Lista de chips" subtitle="Linhas, operadoras, brokers e associação com os equipamentos."
        actions={<><Button type="button" variant="outline" onClick={() => navigate('/assets/chips/batch')}><PackagePlus size={16} aria-hidden /> Cadastro em lote</Button><Button type="button" onClick={() => navigate('/assets/chips/new')}><Plus size={16} aria-hidden /> Adicionar</Button></>} />
      {data.error && <Alert tone="danger" title="Não foi possível carregar" onDismiss={() => data.setError('')}>{data.error}</Alert>}
      <SegmentedControl<'list' | 'costs'> aria-label="Seções dos chips" value={tab} className="sm:max-w-sm"
        onChange={next => setParams(next === 'costs' ? { tab: 'costs' } : {}, { replace: true })}
        options={[{ value: 'list', label: 'Lista' }, { value: 'costs', label: 'Custos e economia' }]} />
      {tab === 'costs' ? <ChipCostPanel rows={data.rows} loading={data.loading} now={now} /> : (<>
      <ChipStatusSummary counts={list.counts} association={list.filters.association} loading={data.loading} onSelect={association => list.updateFilters({ association })} />
      <ChipFilters applied={list.filters} onApply={filters => list.updateFilters(filters)} suppliers={data.suppliers} />
      <ChipToolbar search={list.filters.search} onSearch={search => list.updateFilters({ search })}
        onExport={{ pdf: exporter.exportPdf, excel: exporter.exportExcel, csv: exporter.exportCsv }} exporting={exporter.exporting} exportLabel={selectedCount ? `Exportar (${selectedCount})` : 'Exportar'}
        columns={list.columns} onToggleColumn={list.toggleColumn} showColumns={wide} selectedCount={selectedCount} onBatchRemove={() => setBulkOpen(true)} />

      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        {data.loading ? <div className="space-y-2 p-4">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
          : list.paged.total === 0 ? <EmptyState icon={<SquareStack size={24} aria-hidden />} title="Nenhum chip encontrado" description="Ajuste a busca ou os filtros, ou cadastre um novo chip." action={<Button type="button" onClick={() => navigate('/assets/chips/new')}><Plus size={16} aria-hidden /> Adicionar</Button>} />
          : wide ? <ChipsTable rows={list.paged.items} columns={list.columns} sort={list.sort} onSort={list.toggleSort} selection={list.selection} handlers={handlers} />
          : <ChipCards rows={list.paged.items} selection={list.selection} handlers={handlers} />}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 text-caption text-fg-2">
          <label htmlFor="chips-page-size" className="shrink-0">Itens por página</label>
          <span className="w-24 shrink-0"><Select id="chips-page-size" value={String(list.pageSize)} onChange={value => list.setPageSize(Number(value))} options={PAGE_SIZES.map(size => ({ value: String(size), label: String(size) }))} /></span>
        </div>
        <Pagination summary={`Total de ${list.paged.total} ${list.paged.total === 1 ? 'item' : 'itens'}`} page={list.page} pageCount={list.paged.pageCount} onPrevious={() => list.setPage(list.page - 1)} onNext={() => list.setPage(list.page + 1)} />
      </div>

      </>)}

      <ChipDetailsModal row={detailsRow} onClose={() => setDetails(null)} />
      <ConfirmDialog open={!!unlinking} onClose={() => setUnlinking(null)} onConfirm={unlink} tone="warning" title="Desassociar chip" confirmLabel="Desassociar"
        description={unlinking ? `O chip ${unlinking.sim.phoneNumber || unlinking.sim.iccid} deixa de ser usado pelo equipamento ${unlinking.tracker?.imei} e volta para o estoque.` : ''} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={remove} tone="danger" title="Excluir chip" confirmLabel="Excluir"
        description={deleting ? `Tem certeza que deseja excluir o chip ${deleting.sim.phoneNumber || deleting.sim.iccid}? Esta ação não pode ser desfeita.` : ''} />
      <ConfirmStrongModal open={bulkOpen} onClose={() => setBulkOpen(false)} onConfirm={removeBulk} title="Remoção em lote" confirmText="excluir" confirmLabel={`Excluir ${selectedCount} chip(s)`}
        warningHighlight="Esta ação não pode ser desfeita." description={`Os ${selectedCount} chips selecionados serão excluídos. Chips associados a equipamentos não são excluídos; desassocie-os antes.`} />
    </div>
  );
}
