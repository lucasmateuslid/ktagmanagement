import React, { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar } from 'lucide-react';
import { Alert, Badge, Button, SectionHeader } from '../../../components/ui';
import { storage } from '../../../services/storage';
import type { Vehicle } from '../../../types';
import type { Readiness } from '../utils/overviewReadiness';

/** Quantos veículos aparecem de início; o resto fica atrás de "Mostrar todos". */
export const UNTAGGED_VISIBLE = 5;

type Feedback = { tone: 'success' | 'danger'; text: string };

const registeredOn = (createdAt: unknown): string => {
  const date = new Date(createdAt as number);
  return Number.isNaN(date.getTime()) ? 'Não informado' : date.toLocaleDateString('pt-BR');
};

export interface UntaggedVehiclesSectionProps {
  /** Veículos sem tag (já filtrados). */
  vehicles: Vehicle[];
  now: number;
  /** Só administradores alertam o responsável. */
  canAlert: boolean;
  readiness: Readiness;
}

/**
 * Veículos cadastrados sem K-Tag, para revisão. "Alertar responsável" grava só `requiresTagReview`
 * (nunca o veículo inteiro) e só confirma depois que a gravação terminou.
 */
export function UntaggedVehiclesSection({ vehicles, now, canAlert, readiness }: UntaggedVehiclesSectionProps) {
  const [showAll, setShowAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [alerted, setAlerted] = useState<ReadonlySet<string>>(() => new Set());
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const alertResponsible = useCallback(async (vehicle: Vehicle) => {
    if (busyId) return;
    setBusyId(vehicle.id);
    setFeedback(null);
    try {
      await storage.updateVehicleFields(vehicle.id, { requiresTagReview: true });
      setAlerted(previous => new Set(previous).add(vehicle.id));
      setFeedback({ tone: 'success', text: `Responsável por ${vehicle.plate} alertado. A placa foi marcada para revisão.` });
    } catch (error) {
      console.error('Falha ao alertar o responsável', error);
      setFeedback({ tone: 'danger', text: `Não foi possível alertar o responsável por ${vehicle.plate}. Tente de novo.` });
    } finally {
      setBusyId(null);
    }
  }, [busyId]);

  if (readiness === 'failed') {
    return (
      <section aria-label="Veículos sem K-Tag" className="space-y-3">
        <SectionHeader variant="danger">Revisão necessária · veículos sem K-Tag</SectionHeader>
        <Alert tone="warning" title="Não foi possível verificar os veículos sem tag">
          A lista de veículos não carregou. Use &quot;Tentar novamente&quot; no aviso do topo da página.
        </Alert>
      </section>
    );
  }
  if (readiness === 'loading' || vehicles.length === 0) return null;

  const visible = showAll ? vehicles : vehicles.slice(0, UNTAGGED_VISIBLE);
  const hidden = vehicles.length - visible.length;

  return (
    <section aria-label="Veículos sem K-Tag" className="space-y-3">
      <SectionHeader variant="danger">Revisão necessária · veículos sem K-Tag ({vehicles.length.toLocaleString('pt-BR')})</SectionHeader>
      {feedback && (
        <Alert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</Alert>
      )}
      <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
        {visible.map(vehicle => {
          const resolving = Boolean(vehicle.tagReviewUrgentUntil && vehicle.tagReviewUrgentUntil > now);
          const wasAlerted = vehicle.requiresTagReview || alerted.has(vehicle.id);
          const busy = busyId === vehicle.id;
          return (
            <li key={vehicle.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="min-w-0 sm:w-1/3">
                <p className="font-mono text-sm font-bold uppercase text-fg-1">{vehicle.plate}</p>
                <p className="truncate text-caption text-fg-2">{vehicle.model}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold uppercase text-fg-1">{vehicle.createdByName || vehicle.updatedBy || 'Desconhecido'}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-caption text-fg-2"><Calendar size={12} aria-hidden />{registeredOn(vehicle.createdAt)}</p>
              </div>
              <div className="flex shrink-0 items-center sm:justify-end">
                {resolving ? (
                  <div className="flex flex-col items-start gap-1 sm:items-end">
                    <Badge tone="red" size="sm">Resolvendo</Badge>
                    <span className="text-caption text-danger">Tempo: {Math.max(0, Math.ceil(((vehicle.tagReviewUrgentUntil as number) - now) / 60_000))} min</span>
                  </div>
                ) : wasAlerted ? (
                  <Badge tone="accent" size="sm">Alertado</Badge>
                ) : canAlert ? (
                  <Button
                    variant="outline"
                    size="sm"
                    loading={busy}
                    disabled={busyId !== null && !busy}
                    aria-label={`Alertar responsável por ${vehicle.plate}`}
                    onClick={() => void alertResponsible(vehicle)}
                  >
                    Alertar responsável
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-caption text-fg-2">Mostrando {visible.length.toLocaleString('pt-BR')} de {vehicles.length.toLocaleString('pt-BR')}</p>
        <div className="flex flex-wrap items-center gap-2">
          {hidden > 0 && <Button variant="ghost" size="sm" onClick={() => setShowAll(true)}>Mostrar todos ({vehicles.length.toLocaleString('pt-BR')})</Button>}
          <Link to="/vehicles" className="inline-flex min-h-10 items-center gap-1 text-label-xs font-black uppercase text-fg-2 hover:text-fg-1">Abrir veículos <ArrowRight size={14} aria-hidden /></Link>
        </div>
      </div>
    </section>
  );
}
