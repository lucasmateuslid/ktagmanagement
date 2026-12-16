import React from 'react';
import { ChevronDown, Filter } from 'lucide-react';
import { Badge, Button, Combobox, Field, Input, Select, type SelectOption } from '../../../components/ui';
import { cn } from '../../../lib/utils';
import { activeChipFilterCount, emptyChipFilters, type ChipFilters as Filters } from '../utils/chipList';
import { PROVIDERS, STATUS_OPTIONS } from '../utils/chipForm';

const ALL = '__all__';
const withAll = (label: string, options: SelectOption[]): SelectOption[] => [{ value: ALL, label }, ...options];
const ASSOCIATION: SelectOption[] = [{ value: 'all', label: 'Todos' }, { value: 'linked', label: 'Associados' }, { value: 'unlinked', label: 'Não associados' }];

/** Painel recolhível; os campos são editados em rascunho e só valem ao clicar em Filtrar. */
export function ChipFilters({ applied, onApply, suppliers }: { applied: Filters; onApply: (filters: Filters) => void; suppliers: Array<{ id: string; name: string }> }) {
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<Filters>(applied);
  const panelId = React.useId();
  const count = activeChipFilterCount(applied);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setDraft(previous => ({ ...previous, [key]: value }));
  const fromAll = (value: string) => (value === ALL ? '' : value);
  return (
    <section aria-label="Filtros" className="rounded-2xl border border-line bg-surface shadow-sm">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => { if (!open) setDraft(applied); setOpen(value => !value); }}
        className="flex min-h-12 w-full items-center gap-2 rounded-2xl px-4 text-left text-sm font-semibold text-fg-1">
        <Filter size={16} aria-hidden className="text-fg-2" />Filtros
        {count > 0 && <Badge tone="accent" size="xs">{count} {count === 1 ? 'ativo' : 'ativos'}</Badge>}
        <ChevronDown size={16} aria-hidden className={cn('ml-auto text-fg-3 transition-transform duration-quick', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={panelId} className="border-t border-line p-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Número"><Input inputMode="tel" placeholder="DDD e número" value={draft.number} onChange={event => set('number', event.target.value)} /></Field>
            <Field label="ICCID"><Input inputMode="numeric" className="font-mono" value={draft.iccid} onChange={event => set('iccid', event.target.value)} /></Field>
            <Field label="Operadora"><Select value={draft.provider || ALL} onChange={value => set('provider', fromAll(value))} options={withAll('Todas as operadoras', PROVIDERS.map(item => ({ value: item.value, label: item.label })))} /></Field>
            <Field label="Status"><Select value={draft.status || ALL} onChange={value => set('status', fromAll(value))} options={withAll('Todos os status', STATUS_OPTIONS)} /></Field>
            <Field label="Broker">
              <Combobox value={draft.supplierId || ALL} onChange={value => set('supplierId', fromAll(value))} searchPlaceholder="Buscar broker" options={withAll('Todos os brokers', suppliers.map(item => ({ value: item.id, label: item.name })))} />
            </Field>
            <Field label="Associados a equipamentos"><Select value={draft.association} onChange={value => set('association', value as Filters['association'])} options={ASSOCIATION} /></Field>
            <Field label="MBytes (mínimo)"><Input inputMode="numeric" value={draft.minDataMb} onChange={event => set('minDataMb', event.target.value)} /></Field>
            <Field label="Valor (máximo, R$)"><Input inputMode="decimal" value={draft.maxValue} onChange={event => set('maxValue', event.target.value)} /></Field>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { const cleared = { ...emptyChipFilters, search: applied.search }; setDraft(cleared); onApply(cleared); }}>Limpar</Button>
            <Button type="button" onClick={() => onApply(draft)}>Filtrar</Button>
          </div>
        </div>
      )}
    </section>
  );
}
