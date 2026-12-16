import * as React from 'react';
import { CalendarClock, RotateCcw, Save } from 'lucide-react';
import type { OperationalConfig } from '@ktag/shared';
import { Alert, Badge, Button, Skeleton } from '../ui';
import { useNotification } from '../../contexts/NotificationContext';
import { useSchedulingContext } from '../../hooks/useSchedulingContext';
import { schedulingData } from '../../services/schedulingData';
import { sanitizeConfig, validateOperationalConfig, type ConfigErrors } from '../../utils/schedulingConfigForm';
import { DeadlinesSection, GeneralSection } from './scheduling/GeneralSection';
import { WindowsSection } from './scheduling/WindowsSection';
import { RegionsSection } from './scheduling/RegionsSection';

const clone = (config: OperationalConfig): OperationalConfig => JSON.parse(JSON.stringify(config));

/** Preferências > Agenda operacional: fuso, prazos, janelas de vagas e regiões da empresa. */
export function SchedulingConfigModule({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
  const { addNotification } = useNotification();
  const { config, regions, loading, error } = useSchedulingContext();
  const [draft, setDraft] = React.useState<OperationalConfig | null>(null);
  const [baseline, setBaseline] = React.useState('');
  const [errors, setErrors] = React.useState<ConfigErrors>({});
  const [summary, setSummary] = React.useState('');
  const [isSaving, setIsSaving] = React.useState(false);
  const [regionDirty, setRegionDirty] = React.useState(false);

  // Hidrata o rascunho uma vez, quando a configuração da empresa chega.
  if (!draft && !loading) {
    const initial = clone(config);
    setDraft(initial);
    setBaseline(JSON.stringify(initial));
  }

  const configDirty = draft !== null && JSON.stringify(draft) !== baseline;
  const dirty = configDirty || regionDirty;
  React.useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  React.useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  React.useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const patch = React.useCallback((changes: Partial<OperationalConfig>) => {
    setDraft(current => (current ? { ...current, ...changes } : current));
    setErrors(current => {
      const next = { ...current };
      Object.keys(changes).forEach(key => { delete next[key]; delete next[`${key}.lat`]; delete next[`${key}.lng`]; });
      if ('windows' in changes) Object.keys(next).forEach(key => { if (key.startsWith('windows')) delete next[key]; });
      return next;
    });
    setSummary('');
  }, []);

  const save = async () => {
    if (!draft || isSaving) return;
    const clean = sanitizeConfig(draft);
    const found = validateOperationalConfig(clean);
    setErrors(found);
    if (Object.keys(found).length) {
      setSummary(`Corrija ${Object.keys(found).length === 1 ? 'o campo destacado' : `os ${Object.keys(found).length} campos destacados`} para salvar.`);
      return;
    }
    setIsSaving(true);
    setSummary('');
    try {
      await schedulingData.saveConfig(clean);
      const saved = clone(clean);
      setDraft(saved);
      setBaseline(JSON.stringify(saved));
      addNotification('success', 'Agenda operacional', 'Configuração salva. As novas janelas e prazos já valem para a empresa.');
    } catch (cause) {
      setSummary(cause instanceof Error && cause.message ? cause.message : 'Não foi possível salvar a configuração. Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  const discard = () => {
    const original = JSON.parse(baseline) as OperationalConfig;
    setDraft(original);
    setErrors({});
    setSummary('');
  };

  return (
    <div className="space-y-6 pb-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="m-eyebrow m-eyebrow-accent">Preferências · Agenda</p>
          <h1 className="mt-2 flex items-center gap-3 font-display text-2xl font-black uppercase tracking-tight text-fg-1 sm:text-3xl">
            <CalendarClock size={28} aria-hidden className="text-accent" />Agenda operacional
          </h1>
          <p className="mt-1 text-sm font-medium uppercase text-fg-2">Fuso, prazos, janelas de vagas e regiões desta empresa</p>
        </div>
        {dirty && <Badge tone="accent" size="sm">Alterações não salvas</Badge>}
      </header>

      {error && <Alert tone="warning" title="A agenda não carregou por completo">{error}</Alert>}

      {!draft ? (
        <div className="space-y-4" aria-busy="true">
          <Skeleton h={220} rounded="2xl" /><Skeleton h={180} rounded="2xl" /><Skeleton h={320} rounded="2xl" />
        </div>
      ) : (
        <>
          <GeneralSection config={draft} errors={errors} onChange={patch} />
          <DeadlinesSection config={draft} errors={errors} onChange={patch} />
          <WindowsSection config={draft} errors={errors} onChange={windows => patch({ windows })} />

          <div className="sticky bottom-0 z-sticky rounded-2xl border border-line bg-surface px-4 py-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role={summary ? 'alert' : undefined} className={`min-w-0 text-sm ${summary ? 'font-medium text-danger' : 'text-fg-2'}`}>
                {summary || (configDirty ? 'Há alterações em geral, prazos ou janelas ainda não salvas.' : 'Geral, prazos e janelas estão salvos. As regiões são salvas na própria seção.')}
              </p>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button type="button" variant="outline" onClick={discard} disabled={!configDirty || isSaving}><RotateCcw size={16} aria-hidden />Descartar</Button>
                <Button type="button" onClick={() => void save()} loading={isSaving} disabled={!configDirty}><Save size={16} aria-hidden />Salvar configuração</Button>
              </div>
            </div>
          </div>
        </>
      )}

      <RegionsSection regions={regions} config={draft || config} loading={loading} onDirtyChange={setRegionDirty} />
    </div>
  );
}
