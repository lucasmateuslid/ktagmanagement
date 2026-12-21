import { DEFAULT_OPERATIONAL_CONFIG } from './config';
import { scheduleDate, scheduleDuration, scheduleTime } from './availability';
import { scheduleResourceId } from './managed';
import { occupiesCapacity } from './status';
import { timeToMinutes } from './time';
import type { OperationalConfig, OperationalRisk, SchedulingSchedule } from './types';

export const CONFLICT_REASON_OVERLAP = 'Conflito com outro serviço no mesmo horário';
export const CONFLICT_REASON_TRAVEL = 'Deslocamento maior que o intervalo entre os serviços';
export const CONFLICT_REASON_TIGHT = 'Folga curta entre os serviços';

export interface DayConflict {
  scheduleId: string;
  risk: OperationalRisk;
  reasons: string[];
  /** Serviço anterior do mesmo recurso que causa o conflito. */
  previousScheduleId?: string;
  /** Folga (min) entre o fim do anterior e o início deste, já descontado o deslocamento. */
  slackMinutes?: number;
}

/**
 * Detecta, por recurso, serviços que se sobrepõem ou ficam apertados. O risco é gravado no serviço
 * SEGUINTE do par (como no Lock). `travelMinutes` é opcional: sem rota, só há conflito por sobreposição.
 */
export function detectDayConflicts<S extends SchedulingSchedule>(
  schedules: S[],
  options: { config?: OperationalConfig; travelMinutes?: (previous: S, current: S) => number | null | undefined } = {},
): Map<string, DayConflict> {
  const config = options.config || DEFAULT_OPERATIONAL_CONFIG;
  const result = new Map<string, DayConflict>();
  const byResource = new Map<string, S[]>();
  for (const schedule of schedules) {
    if (!occupiesCapacity(schedule) || !scheduleResourceId(schedule) || !scheduleDate(schedule)) continue;
    const key = `${scheduleResourceId(schedule)}|${scheduleDate(schedule)}`;
    byResource.set(key, [...(byResource.get(key) || []), schedule]);
  }
  for (const list of byResource.values()) {
    const ordered = [...list].sort((a, b) => timeToMinutes(scheduleTime(a)) - timeToMinutes(scheduleTime(b)));
    // `anchor` é o serviço que termina mais tarde até aqui: pega sobreposições que não são do vizinho imediato.
    let anchor: S | undefined;
    let anchorEnd = -1;
    for (const current of ordered) {
      const start = timeToMinutes(scheduleTime(current));
      if (anchor) {
        const gap = start - anchorEnd;
        if (gap < 0) {
          result.set(current.id, { scheduleId: current.id, risk: 'UNFEASIBLE', reasons: [CONFLICT_REASON_OVERLAP], previousScheduleId: anchor.id, slackMinutes: gap });
        } else {
          const travel = options.travelMinutes?.(anchor, current);
          if (travel != null) {
            const slack = gap - travel;
            if (slack < 0) result.set(current.id, { scheduleId: current.id, risk: 'UNFEASIBLE', reasons: [CONFLICT_REASON_TRAVEL], previousScheduleId: anchor.id, slackMinutes: slack });
            else if (slack < config.attentionSlackMinutes) result.set(current.id, { scheduleId: current.id, risk: 'ATTENTION', reasons: [CONFLICT_REASON_TIGHT], previousScheduleId: anchor.id, slackMinutes: slack });
          }
        }
      }
      const end = start + scheduleDuration(current, config);
      if (end > anchorEnd) { anchor = current; anchorEnd = end; }
    }
  }
  return result;
}

/** Texto do motivo para exibir; traduz códigos em inglês que possam vir de integrações. */
export function conflictReasonsText(reasons: string[] | undefined): string {
  const dictionary: Record<string, string> = {
    'Time conflict': 'Conflito com outro serviço no mesmo horário',
    'Travel time exceeds gap': CONFLICT_REASON_TRAVEL,
  };
  return (reasons || []).map(reason => dictionary[reason] || reason).join(' · ');
}
