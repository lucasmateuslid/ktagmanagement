import React from 'react';
import { ChevronDown, Filter } from 'lucide-react';
import type { TrackerModel } from '@ktag/shared';
import { Badge, Button, Combobox, Field, Select, type SelectOption } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import { activeFilterCount, emptyFilters, type TrackerFilters as Filters } from '../utils/trackerList';

type Props = {
  applied: Filters;
  onApply: (filters: Filters) => void;
  models: TrackerModel[];
  suppliers: Array<{ id: string; name: string }>;
  stocks: string[];
  batches: string[];
};

const ALL = '__all__';
const ACTIVITY: SelectOption[] = [{ value: 'active', label: 'Ativos' }, { value: 'inactive', label: 'Inativos' }, { value: 'all', label: 'Todos' }];
const VEHICLE: SelectOption[] = [{ value: 'all', label: 'Todos' }, { value: 'linked', label: 'Associado' }, { value: 'unlinked', label: 'Não associado' }];
const withAll = (label: string, options: SelectOption[]): SelectOption[] => [{ value: ALL, label }, ...options];

/** Painel recolhível; os campos são editados em rascunho e só valem ao clicar em Filtrar. */
export function TrackerFilters({ applied, onApply, models, suppliers, stocks, batches }: Props) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<Filters>(applied);
  const panelId = React.useId();
  const count = activeFilterCount(applied);
  React.useEffect(() => { if (open) setDraft(applied); }, [open, applied]);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setDraft(previous => ({ ...previous, [key]: value }));
  const fromAll = (value: string) => (value === ALL ? '' : value);

  return (
    <section aria-label="Filtros" className="rounded-2xl border border-line bg-surface shadow-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(value => !value)}
        className="flex min-h-12 w-full items-center gap-2 rounded-2xl px-4 text-left text-sm font-semibold text-fg-1"
      >
        <Filter size={16} aria-hidden className="text-fg-2" />
        Filtros
        {count > 0 && <Badge tone="accent" size="xs">{count} {count === 1 ? 'ativo' : 'ativos'}</Badge>}
        <ChevronDown size={16} aria-hidden className={cn('ml-auto text-fg-3 transition-transform duration-quick', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={panelId} className="border-t border-line p-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Field label="Equipamentos">
              <Select value={draft.activity} onChange={value => set('activity', value as Filters['activity'])} options={ACTIVITY} />
            </Field>
            <Field label="Veículo">
              <Select value={draft.vehicle} onChange={value => set('vehicle', value as Filters['vehicle'])} options={VEHICLE} />
            </Field>
            <Field label="Tipo e modelo">
              <Combobox value={draft.modelId || ALL} onChange={value => set('modelId', fromAll(value))} searchPlaceholder="Buscar modelo"
                options={withAll('Todos os modelos', models.map(model => ({ value: model.id, label: `${model.manufacturer} ${model.name}` })))} />
            </Field>
            <Field label="Fornecedor">
              <Select value={draft.supplierId || ALL} onChange={value => set('supplierId', fromAll(value))}
                options={withAll('Todos os fornecedores', suppliers.map(supplier => ({ value: supplier.id, label: supplier.name })))} />
            </Field>
            <Field label="Estoque">
              <Select value={draft.stockId || ALL} onChange={value => set('stockId', fromAll(value))}
                options={withAll('Todos os estoques', stocks.map(stock => ({ value: stock, label: stock })))} />
            </Field>
            <Field label="Lote">
              <Combobox value={draft.batch || ALL} onChange={value => set('batch', fromAll(value))} searchPlaceholder="Buscar lote"
                options={withAll('Todos os lotes', batches.map(batch => ({ value: batch, label: batch })))} />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { const cleared = { ...emptyFilters, search: applied.search, band: applied.band }; setDraft(cleared); onApply(cleared); }}>Limpar</Button>
            <Button type="button" onClick={() => onApply(draft)}>Filtrar</Button>
          </div>
        </div>
      )}
    </section>
  );
}
