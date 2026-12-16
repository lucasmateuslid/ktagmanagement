import { useCallback, useMemo, useState } from 'react';
import { Schedule } from '../../../types';
import { HISTORY_STEP_DAYS, displayWindowStart, isInDisplayWindow } from '../utils/scheduleQueue';

/**
 * Janela de exibição da fila: OS em aberto e as criadas nos últimos 120 dias.
 * Todos os registros já chegam pela assinatura em tempo real, então "carregar histórico" amplia o recorte
 * (mais 12 meses por clique) e um filtro de data mais antigo amplia sozinho.
 */
export const useScheduleHistory = (schedules: Schedule[], opts: { enabled: boolean; now: number; filterStartDate?: string }) => {
  const [extraDays, setExtraDays] = useState(0);
  const windowStart = useMemo(
    () => (opts.enabled ? displayWindowStart(opts.now, extraDays, opts.filterStartDate) : -Infinity),
    [opts.enabled, opts.now, extraDays, opts.filterStartDate],
  );
  /** Registros fora da janela atual (existem, mas estão escondidos). */
  const hiddenCount = useMemo(() => (opts.enabled ? schedules.filter(s => !isInDisplayWindow(s, windowStart)).length : 0), [schedules, windowStart, opts.enabled]);
  /** Registros do histórico que a ampliação trouxe para a tela. */
  const revealedCount = useMemo(() => {
    if (!opts.enabled || extraDays === 0) return 0;
    const baseStart = displayWindowStart(opts.now, 0);
    return schedules.filter(s => isInDisplayWindow(s, windowStart) && !isInDisplayWindow(s, baseStart)).length;
  }, [schedules, windowStart, opts.enabled, opts.now, extraDays]);
  const loadMore = useCallback(() => setExtraDays(days => days + HISTORY_STEP_DAYS), []);
  return { windowed: opts.enabled, windowStart, hiddenCount, revealedCount, extraDays, loadMore };
};
