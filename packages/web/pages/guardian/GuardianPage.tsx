import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, RadioTower, RefreshCw, ScanLine, Search, Settings2 } from 'lucide-react';
import {
  Alert, Button, EmptyState, Field, Input, KpiCard, ModuleHeader, PageContainer, SearchBar, SectionHeader, SegmentedControl,
  Skeleton, InfoCard, useToast,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { UpdateTagsModal } from '../../components/UpdateTagsModal';
import { guardianApi, GuardianApiError } from '../../services/guardianApi';
import { exportRowsToXlsx } from '../../utils/excel';
import { hasPermission, PERMISSIONS } from '../../utils/permissions';
import {
  buildBands, buildKanban, guardianExportRows, matchesSearch, matchesView, parseThresholds, percentLabel, viewLabel,
  type GuardianRow, type GuardianView,
} from '../../utils/guardian';
import { bandBarClass, RowList, stateLabelOf, treatmentSummary } from './parts';
import { KanbanBoard, type KanbanDrop } from './KanbanBoard';
import { useGuardianData } from './hooks/useGuardianData';
import { cn } from '../../lib/utils';

type Tab = 'central' | 'base';
const TABS: Array<{ value: Tab; label: string }> = [
  { value: 'central', label: 'Central de tratativas' },
  { value: 'base', label: 'Toda a base' },
];
const isTab = (value: string | null): value is Tab => TABS.some(tab => tab.value === value);

const PAGE_SIZE = 40;
const QUEUE_PREVIEW = 6;

/**
 * Guardião 360: quais tags estão comunicando, há quanto tempo cada uma está calada e quais nunca
 * comunicaram, junto com a central de tratativas dos veículos offline há mais de 36 h.
 */
export const GuardianPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const { user, customRoles } = useAuth();
  const { toast } = useToast();
  const data = useGuardianData();
  const canManage = hasPermission(user, customRoles, PERMISSIONS.GUARDIAN_MANAGE);

  const requestedTab = params.get('tab');
  const tab: Tab = isTab(requestedTab) ? requestedTab : 'central';
  const view = (params.get('view') || 'all') as GuardianView;
  const search = params.get('q') || '';
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [exporting, setExporting] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [busyVehicleId, setBusyVehicleId] = useState<string | null>(null);
  const layout = params.get('layout') === 'list' ? 'list' : 'board';

  const update = (next: Record<string, string | null>) => {
    const merged = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) { if (value === null || value === '') merged.delete(key); else merged.set(key, value); }
    setParams(merged, { replace: true });
    setVisible(PAGE_SIZE);
  };
  const openBase = (nextView: GuardianView, query = '') => update({ tab: 'base', view: nextView === 'all' ? null : nextView, q: query || null });

  const bands = useMemo(() => buildBands(data.thresholds), [data.thresholds]);
  const filtered = useMemo(() => data.rows.filter(row => matchesView(row, view) && matchesSearch(row, search)), [data.rows, view, search]);
  const columns = useMemo(() => buildKanban(data.rows, data.treatments, data.now), [data.rows, data.treatments, data.now]);
  const { stats, queues } = data;

  /** Cartão solto numa coluna do Kanban: abre a ficha, troca a etapa ou confirma a reconexão. */
  const moveCard = async ({ move, row, treatment }: KanbanDrop) => {
    const vehicleId = row?.vehicle.id ?? treatment?.vehicleId;
    if (!vehicleId) return;
    setBusyVehicleId(vehicleId);
    try {
      let detail;
      if (move.kind === 'open') {
        detail = await guardianApi.open({ vehicleId, outageSince: row?.lastSeenAt ?? null, claim: true });
        if (move.status !== 'pending' && detail.treatment) detail = await guardianApi.update(detail.treatment.id, { status: move.status });
      } else {
        const id = row?.treatment?.id ?? treatment?.id;
        if (!id) return;
        detail = move.kind === 'confirm' ? await guardianApi.confirmReview(id) : await guardianApi.update(id, { status: move.status });
      }
      if (detail.treatment) data.upsertTreatment(detail.treatment);
      toast.success(move.kind === 'confirm' ? 'Reconexão confirmada.' : 'Etapa atualizada.');
    } catch (error) {
      toast.error(error instanceof GuardianApiError ? error.message : 'Não foi possível mover o veículo. Tente novamente.');
      data.reload();
    } finally {
      setBusyVehicleId(null);
    }
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      const source: GuardianRow[] = tab === 'base' ? filtered : data.rows;
      await exportRowsToXlsx(guardianExportRows(source, stateLabelOf, data.now), 'Guardião 360', `guardiao-360-${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success(`${source.length.toLocaleString('pt-BR')} veículos exportados.`);
    } catch {
      toast.error('Não foi possível gerar a planilha. Tente novamente.');
    } finally {
      setExporting(false);
    }
  };

  const loadedLabel = data.loadedAt ? new Date(data.loadedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <PageContainer size="full" className="space-y-6">
      <ModuleHeader
        eyebrow="Monitoramento"
        title="Guardião 360"
        subtitle={loadedLabel ? `Base lida às ${loadedLabel} · tempo sem comunicar atualizado a cada minuto` : 'Tags conectadas, tempo sem comunicar e tratativa dos veículos offline'}
        actions={(
          <>
            <Button variant="outline" onClick={data.reload} loading={data.loading}><RefreshCw size={16} aria-hidden /> Atualizar</Button>
            {canManage && <Button variant="outline" onClick={() => setScanOpen(true)} disabled={!data.vehicles.length}><ScanLine size={16} aria-hidden /> Escanear base</Button>}
            <Button variant="outline" onClick={exportExcel} loading={exporting} disabled={!data.rows.length}><Download size={16} aria-hidden /> Exportar Excel</Button>
          </>
        )}
      />

      {data.error && <Alert tone="danger" title="Não foi possível ler a frota">{data.error}</Alert>}
      {data.treatmentsError && (
        <Alert tone="warning" title="Fichas de tratativa indisponíveis">
          {data.treatmentsError} A lista abaixo continua correta, mas as fichas não aparecem até o servidor voltar.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard label="Monitoradas" value={data.loading && !data.rows.length ? '—' : stats.total.toLocaleString('pt-BR')} hint={`${stats.online.toLocaleString('pt-BR')} ${stats.online === 1 ? 'conectada' : 'conectadas'}`} />
        <KpiCard label="Offline +36 h" value={stats.offline.toLocaleString('pt-BR')} hint={`${percentLabel(stats.offlinePercent)} da base`} />
        <KpiCard label="Sem tratativa" value={stats.untreated.toLocaleString('pt-BR')} hint={`${stats.newToday.toLocaleString('pt-BR')} ${stats.newToday === 1 ? 'novo' : 'novos'} hoje`} />
        <KpiCard label="Em tratativa" value={stats.inTreatment.toLocaleString('pt-BR')} hint="ficha aberta" />
        <KpiCard className="col-span-2 lg:col-span-1" label="Análise pendente" value={stats.pendingReview.toLocaleString('pt-BR')} hint="voltaram a comunicar" />
      </div>

      <SegmentedControl<Tab> aria-label="Seções do Guardião 360" value={tab} onChange={next => update({ tab: next === 'central' ? null : next })} options={TABS} className="lg:max-w-2xl" />

      {data.loading && !data.rows.length ? (
        <div className="space-y-3" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div>
      ) : !data.rows.length ? (
        <EmptyState
          icon={<RadioTower size={22} aria-hidden />}
          title="Nenhuma tag vinculada a veículo"
          description="O Guardião acompanha as tags que estão vinculadas a veículos ativos. Vincule uma tag a um veículo para começar."
        />
      ) : tab === 'central' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-caption text-fg-2">
              {layout === 'board'
                ? (canManage ? 'Arraste o cartão para a próxima etapa ou use "Mover para…".' : 'Quadro somente leitura: você não tem permissão para gerenciar tratativas.')
                : 'Filas por prioridade.'}
            </p>
            <SegmentedControl<'board' | 'list'>
              aria-label="Visualização da central"
              value={layout}
              onChange={next => update({ layout: next === 'board' ? null : next })}
              options={[{ value: 'board', label: 'Quadro' }, { value: 'list', label: 'Lista' }]}
              className="w-full sm:w-56"
            />
          </div>
          {layout === 'board'
            ? <KanbanBoard columns={columns} canMove={canManage} busyVehicleId={busyVehicleId} onMove={drop => void moveCard(drop)} />
            : <CentralView queues={queues} onSeeAll={openBase} />}
        </div>
      ) : (
        <section aria-label="Toda a base" className="space-y-4">
          <AgingRuler stats={stats} view={view} onSelect={next => update({ view: next === 'all' ? null : next })} />
          <SearchBar
            value={search}
            onChange={value => update({ q: value })}
            placeholder="Buscar por placa, cliente, empresa ou IMEI"
            sticky={false}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-caption text-fg-2">
              <span className="font-black uppercase text-fg-1">{viewLabel(view, bands)}</span>
              {' · '}{filtered.length.toLocaleString('pt-BR')} {filtered.length === 1 ? 'veículo' : 'veículos'}
            </p>
            {(view !== 'all' || search) && <Button variant="ghost" onClick={() => update({ view: null, q: null })}>Limpar filtros</Button>}
          </div>
          <RowList
            rows={filtered.slice(0, visible)}
            empty={<EmptyState icon={<Search size={22} aria-hidden />} title="Nada encontrado" description="Nenhum veículo corresponde a esta faixa e a esta busca." />}
          />
          {filtered.length > visible && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setVisible(count => count + PAGE_SIZE)}>
                Mostrar mais {Math.min(PAGE_SIZE, filtered.length - visible)} de {(filtered.length - visible).toLocaleString('pt-BR')} restantes
              </Button>
            </div>
          )}
          {canManage && <ThresholdsCard thresholds={data.thresholds} onSaved={data.setThresholds} />}
        </section>
      )}
      {/* Mesma varredura da frota usada no dashboard: consulta a última posição de cada tag/rastreador. */}
      <UpdateTagsModal
        isOpen={scanOpen}
        onClose={() => { setScanOpen(false); data.reload(); }}
        vehicles={data.vehicles}
      />
    </PageContainer>
  );
};

function CentralView({ queues, onSeeAll }: { queues: ReturnType<typeof useGuardianData>['queues']; onSeeAll: (view: GuardianView) => void }) {
  const sections: Array<{ key: string; title: string; hint: string; rows: GuardianRow[]; variant?: 'danger' | 'accent' | 'neutral'; view?: GuardianView }> = [
    { key: 'new', title: 'Novos hoje', hint: 'Passaram de 36 h sem comunicar nas últimas 24 h e ainda não têm ficha.', rows: queues.newToday, variant: 'danger' },
    { key: 'untreated', title: 'Sem tratativa', hint: 'Offline há mais de 36 h (ou nunca comunicaram) sem ficha aberta.', rows: queues.untreated, variant: 'danger', view: 'untreated' },
    { key: 'review', title: 'Análise pendente', hint: 'A ficha está aberta, mas a tag voltou a comunicar. Confirme a reconexão para encerrar.', rows: queues.pendingReview, variant: 'accent' },
    { key: 'open', title: 'Em tratativa', hint: 'Fichas abertas com o veículo ainda offline.', rows: queues.inTreatment, variant: 'accent' },
  ];
  return (
    <div className="space-y-8">
      {sections.map(section => (
        <section key={section.key} aria-label={section.title} className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <SectionHeader variant={section.variant}>{section.title} · {section.rows.length.toLocaleString('pt-BR')}</SectionHeader>
              <p className="mt-2 text-caption text-fg-2">{section.hint}</p>
            </div>
            {section.view && section.rows.length > QUEUE_PREVIEW && (
              <Button variant="ghost" onClick={() => onSeeAll(section.view!)}>Ver todos</Button>
            )}
          </div>
          <RowList
            rows={section.rows.slice(0, QUEUE_PREVIEW)}
            empty={<p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-fg-2">Nenhum veículo nesta fila.</p>}
          />
        </section>
      ))}
      <section aria-label="Reconectados" className="space-y-3">
        <div className="min-w-0">
          <SectionHeader variant="neutral">Resolvidos nos últimos 7 dias · {queues.reconnected.length.toLocaleString('pt-BR')}</SectionHeader>
          <p className="mt-2 text-caption text-fg-2">Fichas encerradas depois que a tag voltou a comunicar.</p>
        </div>
        {queues.reconnected.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            {queues.reconnected.slice(0, 8).map(item => (
              <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <Link to={`/guardian/${encodeURIComponent(item.vehicleId)}`} className="min-w-0 truncate font-mono text-sm font-bold uppercase text-fg-1 hover:text-accent">{treatmentSummary(item)}</Link>
                <span className="shrink-0 text-caption text-fg-3">{item.resolvedAt ? new Date(item.resolvedAt).toLocaleDateString('pt-BR') : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-fg-2">Nenhuma ficha resolvida nesta semana.</p>
        )}
      </section>
    </div>
  );
}

/** Régua de envelhecimento: cada faixa é um botão que filtra a lista; a barra mostra a proporção da base. */
function AgingRuler({ stats, view, onSelect }: { stats: ReturnType<typeof useGuardianData>['stats']; view: GuardianView; onSelect: (view: GuardianView) => void }) {
  const total = Math.max(1, stats.total);
  return (
    <div className="m-card space-y-4">
      <div className="flex h-3 overflow-hidden rounded-pill bg-surface-2" role="img" aria-label="Distribuição da base por tempo sem comunicar">
        {stats.bands.filter(item => item.count > 0).map(item => (
          <div key={item.band.id} className={cn('h-full', bandBarClass(item.band))} style={{ width: `${(item.count / total) * 100}%` }} title={`${item.band.label}: ${item.count}`} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Faixas de tempo sem comunicar">
        <FilterChip active={view === 'all'} onClick={() => onSelect('all')} label="Toda a base" count={stats.total} />
        <FilterChip active={view === 'offline'} onClick={() => onSelect('offline')} label="Offline (+36 h)" count={stats.offline} />
        <FilterChip active={view === 'untreated'} onClick={() => onSelect('untreated')} label="Sem tratativa" count={stats.untreated} />
        {stats.bands.map(item => (
          <FilterChip key={item.band.id} active={view === `band:${item.band.id}`} onClick={() => onSelect(`band:${item.band.id}`)} label={item.band.label} count={item.count} />
        ))}
      </div>
    </div>
  );
}

function FilterChip({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-10 items-center gap-2 rounded-md border px-3 text-label-sm font-black uppercase transition-colors duration-quick',
        active ? 'border-accent bg-accent-soft text-fg-1' : 'border-line bg-surface text-fg-2 hover:border-line-strong hover:text-fg-1',
      )}
    >
      {label}
      <span className="tabular-nums text-fg-3">{count.toLocaleString('pt-BR')}</span>
    </button>
  );
}

function ThresholdsCard({ thresholds, onSaved }: { thresholds: number[]; onSaved: (next: number[]) => void }) {
  const { toast } = useToast();
  const [text, setText] = useState(thresholds.join(', '));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const parsed = parseThresholds(text);
    if (!text.trim() || text.split(/[,;\s]+/).filter(Boolean).some(part => !Number.isInteger(Number(part)) || Number(part) <= 0)) {
      setError('Use números inteiros de dias, separados por vírgula. Exemplo: 3, 7, 15.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const saved = await guardianApi.saveSettings({ thresholdsDays: parsed });
      onSaved(saved.thresholdsDays);
      setText(saved.thresholdsDays.join(', '));
      toast.success('Faixas de alerta salvas.');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <InfoCard title="Faixas de alerta" icon={<Settings2 size={16} aria-hidden />} description="Dias sem comunicar que separam as faixas a partir de 36 h. Vale para toda a empresa.">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Limites em dias" hint="Ex.: 3, 7, 15 gera as faixas 36 h a 3 dias, 3 a 6, 7 a 14 e 15 ou mais." error={error} className="sm:max-w-sm sm:flex-1">
          <Input value={text} onChange={event => setText(event.target.value)} inputMode="numeric" />
        </Field>
        <Button onClick={() => void save()} loading={saving}>Salvar faixas</Button>
      </div>
    </InfoCard>
  );
}
