import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Schedule } from '../../../types';
import { completionMissing } from '../utils/scheduleDomain';

/** Aviso de conclusão no cartão: o que falta para fechar a ficha, ou confirmação de ficha completa. */
export const ScheduleCompletionNotice: React.FC<{ schedule: Schedule }> = ({ schedule }) => {
  if (!['Aguardando Vínculo', 'Concluída'].includes(schedule.status) || !['Instalação', 'Manutenção'].includes(schedule.serviceType)) return null;
  const missing = completionMissing(schedule);
  if (missing.length === 0) {
    return <p className="flex items-center gap-2 text-caption text-success"><CheckCircle2 size={14} aria-hidden />Ficha completa</p>;
  }
  return (
    <p role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-caption text-fg-1">
      <AlertTriangle size={14} aria-hidden className="mt-0.5 shrink-0 text-warning" />
      <span>Ficha incompleta. Falta: {missing.join(', ')}.</span>
    </p>
  );
};
