import * as React from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DEFAULT_OPERATIONAL_WINDOWS, type OperationalConfig, type OperationalWindow, type WindowPeriod } from '@ktag/shared';
import { Alert, Badge, Button, Checkbox, ConfirmDialog, Field, FormSection, Input, Select } from '../../ui';
import { WINDOW_PERIOD_OPTIONS, moveItem, newWindow, patchWindow, windowDuration, type ConfigErrors } from '../../../utils/schedulingConfigForm';

interface Props {
  config: OperationalConfig;
  errors: ConfigErrors;
  onChange: (windows: OperationalWindow[]) => void;
}

/** 3) Janelas de vagas: tabela editável com adicionar, remover, reordenar e restaurar padrão. */
export function WindowsSection({ config, errors, onChange }: Props) {
  const { windows } = config;
  const [confirmReset, setConfirmReset] = React.useState(false);
  const update = (index: number, patch: Partial<OperationalWindow>) => onChange(windows.map((item, i) => (i === index ? patchWindow(item, patch) : item)));

  return (
    <FormSection
      title="Janelas de vagas"
      description="Os horários que a empresa oferece. Cada janela marcada na escala de um técnico vale uma vaga. Janelas que aceitam agendamento não podem se sobrepor."
      aside={<Badge tone="neutral" size="xs">{windows.length} janelas</Badge>}
    >
      <div className="space-y-3 sm:col-span-2">
        {errors.windows && <Alert tone="danger">{errors.windows}</Alert>}

        <ol className="space-y-3" aria-label="Janelas de vagas">
          {windows.map((window, index) => {
            const err = (field: string) => errors[`windows.${index}.${field}`];
            return (
              <li key={index} className={`rounded-xl border bg-surface-2 p-3 sm:p-4 ${window.enabled ? 'border-line' : 'border-line-2 opacity-70'}`}>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-[6rem_minmax(0,1fr)_7rem_7rem_9rem]">
                  <Field label="Código" error={err('code')}>
                    <Input value={window.code} maxLength={12} className="font-mono uppercase" onChange={event => update(index, { code: event.target.value })} />
                  </Field>
                  <Field label="Nome" error={err('name')}>
                    <Input value={window.name} onChange={event => update(index, { name: event.target.value })} />
                  </Field>
                  <Field label="Início" error={err('startTime')}>
                    <Input type="time" value={window.startTime} onChange={event => update(index, { startTime: event.target.value })} />
                  </Field>
                  <Field label="Fim" error={err('endTime')}>
                    <Input type="time" value={window.endTime} onChange={event => update(index, { endTime: event.target.value })} />
                  </Field>
                  <div className="col-span-2 flex flex-col gap-1.5 lg:col-span-1">
                    <label htmlFor={`window-period-${index}`} className="select-none text-sm font-medium text-fg-1">Período</label>
                    <Select<WindowPeriod> id={`window-period-${index}`} value={window.period} onChange={period => update(index, { period })} options={WINDOW_PERIOD_OPTIONS} />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-line pt-3">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <Checkbox checked={window.acceptsAppointments} disabled={window.isBreak} onChange={checked => update(index, { acceptsAppointments: checked })}>Aceita agendamentos</Checkbox>
                    <Checkbox checked={window.isBreak} onChange={checked => update(index, { isBreak: checked })}>Intervalo</Checkbox>
                    <Checkbox checked={window.isExtra} disabled={window.isBreak} onChange={checked => update(index, { isExtra: checked })}>Extra (fora do expediente)</Checkbox>
                    <Checkbox checked={window.enabled} onChange={checked => update(index, { enabled: checked })}>Ativa</Checkbox>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="mr-2 text-caption tabular-nums text-fg-3">{windowDuration(window)} min</span>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Subir janela ${window.code || index + 1}`} disabled={index === 0} onClick={() => onChange(moveItem(windows, index, -1))}><ArrowUp size={16} aria-hidden /></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Descer janela ${window.code || index + 1}`} disabled={index === windows.length - 1} onClick={() => onChange(moveItem(windows, index, 1))}><ArrowDown size={16} aria-hidden /></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remover janela ${window.code || index + 1}`} className="text-danger" onClick={() => onChange(windows.filter((_, i) => i !== index))}><Trash2 size={16} aria-hidden /></Button>
                  </div>
                </div>
                {err('acceptsAppointments') && <p role="alert" className="mt-2 text-caption font-medium text-danger">{err('acceptsAppointments')}</p>}
              </li>
            );
          })}
        </ol>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => onChange([...windows, newWindow(windows, config.slotMinutes, config.defaultWorkdayStart)])}><Plus size={16} aria-hidden />Adicionar janela</Button>
          <Button type="button" variant="ghost" onClick={() => setConfirmReset(true)}><RotateCcw size={16} aria-hidden />Restaurar padrão</Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        tone="warning"
        title="Restaurar janelas padrão?"
        description="As janelas atuais serão substituídas pelo modelo inicial (manhã, tarde, intervalos e janelas extras). Nada é gravado até você salvar."
        confirmLabel="Restaurar"
        onConfirm={() => onChange(DEFAULT_OPERATIONAL_WINDOWS.map(window => ({ ...window })))}
      />
    </FormSection>
  );
}
