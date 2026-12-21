import * as React from 'react';
import { MapPin, Pencil, Plus, Redo2, Trash2, Undo2, X, MousePointerClick } from 'lucide-react';
import type { OperationalConfig, OperationalRegion } from '@ktag/shared';
import { Alert, Badge, Button, Checkbox, ConfirmDialog, EmptyState, Field, FormSection, Input } from '../../ui';
import { useNotification } from '../../../contexts/NotificationContext';
import { schedulingData } from '../../../services/schedulingData';
import { emptyRegion, newRegionId, validateRegion, type ConfigErrors } from '../../../utils/schedulingConfigForm';
import { NumberInput } from './fields';
import { RegionPolygonMap } from './RegionPolygonMap';

const SWATCHES = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#71717a'];

interface Props {
  regions: OperationalRegion[];
  config: OperationalConfig;
  loading: boolean;
  onDirtyChange: (dirty: boolean) => void;
}

/** 4) Regiões: lista com edição do cadastro e do polígono no mapa. Cada região é gravada à parte. */
export function RegionsSection({ regions, config, loading, onDirtyChange }: Props) {
  const { addNotification } = useNotification();
  const [editing, setEditing] = React.useState<OperationalRegion | null>(null);
  const [baseline, setBaseline] = React.useState('');
  const [isNew, setIsNew] = React.useState(false);
  const [errors, setErrors] = React.useState<ConfigErrors>({});
  const [saveError, setSaveError] = React.useState('');
  const [isSaving, setIsSaving] = React.useState(false);
  const [drawing, setDrawing] = React.useState(false);
  const [redo, setRedo] = React.useState<Array<{ lat: number; lng: number }>>([]);
  const [toDelete, setToDelete] = React.useState<OperationalRegion | null>(null);

  const dirty = editing !== null && JSON.stringify(editing) !== baseline;
  React.useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  React.useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const sorted = React.useMemo(
    () => [...regions].sort((a, b) => (a.fallback ? 1 : 0) - (b.fallback ? 1 : 0) || (a.groupName || a.name).localeCompare(b.groupName || b.name, 'pt-BR') || b.priority - a.priority),
    [regions],
  );

  const open = (region: OperationalRegion, creating: boolean) => {
    const copy = { ...region, polygon: (region.polygon || []).map(point => ({ ...point })) };
    setEditing(copy);
    setBaseline(JSON.stringify(copy));
    setIsNew(creating);
    setErrors({});
    setSaveError('');
    setRedo([]);
    setDrawing(creating || !(region.polygon && region.polygon.length));
  };
  const close = () => { setEditing(null); setIsNew(false); setErrors({}); setSaveError(''); setDrawing(false); };
  const patch = (changes: Partial<OperationalRegion>) => {
    setEditing(current => (current ? { ...current, ...changes } : current));
    setErrors(current => { const next = { ...current }; Object.keys(changes).forEach(key => delete next[key]); return next; });
  };
  const setPolygon = (polygon: Array<{ lat: number; lng: number }>, fromUser = true) => { if (fromUser) setRedo([]); patch({ polygon }); };
  const undo = () => {
    const polygon = editing?.polygon || [];
    if (!polygon.length) return;
    setRedo(current => [...current, polygon[polygon.length - 1]]);
    patch({ polygon: polygon.slice(0, -1) });
  };
  const redoLast = () => {
    const point = redo[redo.length - 1];
    if (!point) return;
    setRedo(current => current.slice(0, -1));
    patch({ polygon: [...(editing?.polygon || []), point] });
  };

  const save = async () => {
    if (!editing || isSaving) return;
    const others = regions.filter(item => item.id !== editing.id);
    const found = validateRegion(editing, others);
    setErrors(found);
    if (Object.keys(found).length) { setSaveError('Corrija os campos destacados para salvar a região.'); return; }
    setIsSaving(true);
    setSaveError('');
    try {
      const region: OperationalRegion = {
        ...editing,
        name: editing.name.trim(),
        groupName: editing.groupName?.trim() || undefined,
        code: editing.code?.trim() || undefined,
        polygon: editing.polygon && editing.polygon.length ? editing.polygon : undefined,
      };
      await schedulingData.saveRegion(region);
      addNotification('success', 'Região salva', `${region.name} foi gravada.`);
      close();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Não foi possível salvar a região.');
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    await schedulingData.deleteRegion(toDelete.id);
    addNotification('success', 'Região excluída', `${toDelete.name} foi removida.`);
    if (editing?.id === toDelete.id) close();
  };

  const center = config.mapCenter && Number.isFinite(config.mapCenter.lat) && Number.isFinite(config.mapCenter.lng) ? config.mapCenter : undefined;

  return (
    <FormSection
      title="Regiões"
      description="Áreas de atendimento. O endereço do cliente cai na região de maior prioridade que o contém; sem polígono correspondente, vale a região de queda."
    >
      <div className="space-y-4 sm:col-span-2">
        {!editing && sorted.length > 0 && (
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={() => open(emptyRegion(newRegionId('regiao', regions.map(item => item.id))), true)}><Plus size={16} aria-hidden />Nova região</Button>
          </div>
        )}
        {!editing && (loading ? (
          <p className="text-sm text-fg-2">Carregando regiões…</p>
        ) : sorted.length === 0 ? (
          <EmptyState icon={<MapPin size={22} aria-hidden />} title="Nenhuma região cadastrada" description="Sem regiões, todos os endereços caem na região padrão. Cadastre as áreas que a empresa atende para separar a agenda por zona." action={<Button type="button" onClick={() => open(emptyRegion(newRegionId('regiao', [])), true)}><Plus size={16} aria-hidden />Nova região</Button>} className="py-10" />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {sorted.map(region => (
              <li key={region.id} className="flex flex-wrap items-center gap-3 bg-surface px-4 py-3">
                <span aria-hidden className="h-8 w-1.5 shrink-0 rounded-pill" style={{ backgroundColor: region.color || '#71717a' }} />
                <div className="min-w-0 basis-[calc(100%-1.5rem)] sm:flex-1 sm:basis-0">
                  <p className="truncate text-sm font-black uppercase text-fg-1">{region.name}</p>
                  <p className="truncate text-caption text-fg-2">
                    {region.groupName ? `${region.groupName} · ` : ''}prioridade {region.priority} · {region.polygon?.length ? `${region.polygon.length} vértices` : 'sem polígono'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pl-[1.125rem] sm:pl-0">
                  {region.fallback && <Badge tone="blue" size="xs">Região de queda</Badge>}
                  <Badge tone={region.enabled ? 'emerald' : 'neutral'} size="xs">{region.enabled ? 'Ativa' : 'Inativa'}</Badge>
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <Button type="button" variant="outline" size="sm" onClick={() => open(region, false)}><Pencil size={14} aria-hidden />Editar</Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Excluir região ${region.name}`} className="text-danger" onClick={() => setToDelete(region)}><Trash2 size={16} aria-hidden /></Button>
                </div>
              </li>
            ))}
          </ul>
        ))}

        {editing && (
          <div className="space-y-5 rounded-xl border border-line-2 bg-surface-2 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="m-eyebrow m-eyebrow-accent">{isNew ? 'Nova região' : 'Editando região'}</p>
                <h3 className="mt-1 font-display text-lg font-black uppercase tracking-tight text-fg-1">{editing.name || 'Sem nome'}</h3>
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Fechar editor de região" onClick={close} disabled={isSaving}><X size={18} aria-hidden /></Button>
            </div>
            {saveError && <Alert tone="danger" title={saveError} />}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Nome" required error={errors.name}><Input value={editing.name} onChange={event => patch({ name: event.target.value })} /></Field>
              <Field label="Grupo" hint="Regiões com o mesmo grupo aparecem juntas na grade." error={errors.groupName}><Input value={editing.groupName || ''} onChange={event => patch({ groupName: event.target.value })} /></Field>
              <Field label="Prioridade" required error={errors.priority} hint="Maior vence quando os polígonos se sobrepõem."><NumberInput value={editing.priority} onChange={priority => patch({ priority })} step={1} /></Field>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-fg-1">Cor</span>
                <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Cor da região">
                  {SWATCHES.map(swatch => (
                    <button key={swatch} type="button" role="radio" aria-checked={editing.color === swatch} aria-label={`Cor ${swatch}`} onClick={() => patch({ color: swatch })}
                      className={`h-10 w-10 rounded-full border-2 transition-transform active:scale-95 ${editing.color === swatch ? 'border-fg-1 ring-2 ring-primary-500/30' : 'border-transparent'}`} style={{ backgroundColor: swatch }} />
                  ))}
                  <Input aria-label="Cor em hexadecimal" value={editing.color || ''} onChange={event => patch({ color: event.target.value })} invalid={Boolean(errors.color)} className="w-28 font-mono" />
                </div>
                {errors.color && <p role="alert" className="text-caption font-medium text-danger">{errors.color}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:col-span-2">
                <Checkbox checked={editing.enabled} onChange={enabled => patch({ enabled })}>Região ativa</Checkbox>
                <Checkbox checked={Boolean(editing.fallback)} onChange={fallback => patch({ fallback })}>Região de queda (endereços fora de qualquer polígono)</Checkbox>
              </div>
              {errors.fallback && <p role="alert" className="text-caption font-medium text-danger sm:col-span-2">{errors.fallback}</p>}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="m-eyebrow">Área no mapa</p>
                  <p className="mt-1 text-caption text-fg-2">{drawing ? 'Clique no mapa para criar vértices. Arraste um vértice para ajustar.' : 'Ative o desenho para criar vértices. Arraste um vértice para ajustar.'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant={drawing ? 'default' : 'outline'} aria-pressed={drawing} onClick={() => setDrawing(value => !value)}><MousePointerClick size={16} aria-hidden />{drawing ? 'Desenhando' : 'Desenhar'}</Button>
                  <Button type="button" variant="outline" size="icon" aria-label="Desfazer último vértice" disabled={!editing.polygon?.length} onClick={undo}><Undo2 size={16} aria-hidden /></Button>
                  <Button type="button" variant="outline" size="icon" aria-label="Refazer vértice" disabled={!redo.length} onClick={redoLast}><Redo2 size={16} aria-hidden /></Button>
                  <Button type="button" variant="ghost" disabled={!editing.polygon?.length} onClick={() => setPolygon([])}>Limpar</Button>
                </div>
              </div>
              <RegionPolygonMap regionKey={editing.id} polygon={editing.polygon || []} onChange={polygon => setPolygon(polygon)} color={editing.color} center={center} others={regions.filter(item => item.id !== editing.id)} drawing={drawing} />
              {errors.polygon && <p role="alert" className="text-caption font-medium text-danger">{errors.polygon}</p>}

              <details className="rounded-xl border border-line bg-surface">
                <summary className="flex min-h-10 cursor-pointer items-center px-4 text-label-xs font-black uppercase text-fg-2">Vértices ({editing.polygon?.length || 0}) · editar coordenadas</summary>
                <ul className="space-y-2 border-t border-line p-3">
                  {(editing.polygon || []).length === 0 && <li className="text-caption text-fg-2">Nenhum vértice ainda.</li>}
                  {(editing.polygon || []).map((point, index) => (
                    <li key={index} className="grid grid-cols-[2rem_1fr_1fr_auto] items-center gap-2">
                      <span className="text-caption tabular-nums text-fg-3">{index + 1}</span>
                      <NumberInput aria-label={`Latitude do vértice ${index + 1}`} value={point.lat} step="any" onChange={lat => setPolygon((editing.polygon || []).map((item, i) => (i === index ? { ...item, lat } : item)))} />
                      <NumberInput aria-label={`Longitude do vértice ${index + 1}`} value={point.lng} step="any" onChange={lng => setPolygon((editing.polygon || []).map((item, i) => (i === index ? { ...item, lng } : item)))} />
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remover vértice ${index + 1}`} onClick={() => setPolygon((editing.polygon || []).filter((_, i) => i !== index))}><Trash2 size={16} aria-hidden /></Button>
                    </li>
                  ))}
                </ul>
              </details>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <p className="text-caption text-fg-2">{dirty ? 'Alterações da região ainda não salvas.' : 'Sem alterações.'}</p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={close} disabled={isSaving}>Cancelar</Button>
                <Button type="button" onClick={() => void save()} loading={isSaving} disabled={!dirty && !isNew}>Salvar região</Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        title="Excluir região?"
        description={<>A região <strong>{toDelete?.name}</strong> será removida. Técnicos que atendem só esta região deixam de aparecer nela; agendamentos já feitos não são alterados.</>}
        confirmLabel="Excluir"
        onConfirm={remove}
      />
    </FormSection>
  );
}
