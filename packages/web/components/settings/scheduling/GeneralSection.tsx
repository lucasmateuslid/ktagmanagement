import * as React from 'react';
import { LocateFixed } from 'lucide-react';
import type { OperationalConfig } from '@ktag/shared';
import { Button, Field, FormSection, Input, Select } from '../../ui';
import { BRAZIL_TIMEZONES, DEADLINE_FIELDS, type ConfigErrors } from '../../../utils/schedulingConfigForm';
import { NumberInput } from './fields';

interface SectionProps {
  config: OperationalConfig;
  errors: ConfigErrors;
  onChange: (patch: Partial<OperationalConfig>) => void;
}

const CUSTOM_TZ = '__custom__';

/** 1) Fuso, durações, capacidade, expediente padrão e centro do mapa. */
export function GeneralSection({ config, errors, onChange }: SectionProps) {
  const known = BRAZIL_TIMEZONES.some(item => item.value === config.timezone);
  const [custom, setCustom] = React.useState(!known);
  const [locating, setLocating] = React.useState(false);
  const [locateError, setLocateError] = React.useState('');

  const options = [...BRAZIL_TIMEZONES.map(item => ({ value: item.value, label: item.label, description: item.value })), { value: CUSTOM_TZ, label: 'Outro fuso (digitar)', description: 'Identificador IANA' }];

  const useMyLocation = () => {
    setLocateError('');
    if (!navigator.geolocation) { setLocateError('Este navegador não oferece geolocalização.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      position => { setLocating(false); onChange({ mapCenter: { lat: Math.round(position.coords.latitude * 1e6) / 1e6, lng: Math.round(position.coords.longitude * 1e6) / 1e6 } }); },
      () => { setLocating(false); setLocateError('Não foi possível obter sua localização. Informe as coordenadas à mão.'); },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  return (
    <FormSection title="Geral" description="Fuso, duração dos serviços, vagas e o expediente usado por quem ainda não tem escala.">
      <Field label="Fuso horário" htmlFor="cfg-timezone" required error={errors.timezone} className="sm:col-span-2" hint="Todo horário de agendamento é convertido neste fuso.">
        <div className="space-y-2">
          <Select
            value={custom ? CUSTOM_TZ : config.timezone}
            onChange={value => { if (value === CUSTOM_TZ) setCustom(true); else { setCustom(false); onChange({ timezone: value }); } }}
            options={options}
            id="cfg-timezone"
          />
          {custom && (
            <Input
              aria-label="Identificador IANA do fuso"
              value={config.timezone}
              placeholder="Ex.: America/Sao_Paulo"
              invalid={Boolean(errors.timezone)}
              onChange={event => onChange({ timezone: event.target.value })}
              className="font-mono"
            />
          )}
        </div>
      </Field>

      <Field label="Duração padrão do serviço" required error={errors.defaultServiceDurationMinutes}>
        <NumberInput value={config.defaultServiceDurationMinutes} onChange={value => onChange({ defaultServiceDurationMinutes: value })} min={5} max={1440} suffix="min" />
      </Field>
      <Field label="Tamanho da vaga" required error={errors.slotMinutes} hint="15 a 240 min, em múltiplos de 5.">
        <NumberInput value={config.slotMinutes} onChange={value => onChange({ slotMinutes: value })} min={15} max={240} step={5} suffix="min" />
      </Field>
      <Field label="Capacidade diária padrão" required error={errors.defaultDailyCapacity} hint="Vagas por dia de quem não define a sua.">
        <NumberInput value={config.defaultDailyCapacity} onChange={value => onChange({ defaultDailyCapacity: value })} min={1} max={50} suffix="vagas" />
      </Field>
      <div className="hidden sm:block" aria-hidden />

      <Field label="Expediente padrão: início" required error={errors.defaultWorkdayStart}>
        <Input type="time" value={config.defaultWorkdayStart} onChange={event => onChange({ defaultWorkdayStart: event.target.value })} />
      </Field>
      <Field label="Expediente padrão: fim" required error={errors.defaultWorkdayEnd}>
        <Input type="time" value={config.defaultWorkdayEnd} onChange={event => onChange({ defaultWorkdayEnd: event.target.value })} />
      </Field>

      <div className="sm:col-span-2">
        <p className="m-eyebrow">Centro do mapa</p>
        <p className="mt-1 text-caption text-fg-2">Onde os mapas de agenda e de regiões abrem. Deixe vazio para usar o padrão do sistema.</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
          <Field label="Latitude" error={errors['mapCenter.lat']}>
            <NumberInput value={config.mapCenter?.lat} step="any" onChange={lat => onChange({ mapCenter: { lat, lng: config.mapCenter?.lng ?? Number.NaN } })} />
          </Field>
          <Field label="Longitude" error={errors['mapCenter.lng']}>
            <NumberInput value={config.mapCenter?.lng} step="any" onChange={lng => onChange({ mapCenter: { lat: config.mapCenter?.lat ?? Number.NaN, lng } })} />
          </Field>
          <div className="flex gap-2 sm:pt-[1.75rem]">
            <Button type="button" variant="outline" onClick={useMyLocation} loading={locating}><LocateFixed size={16} aria-hidden />Usar minha localização</Button>
            {config.mapCenter && <Button type="button" variant="ghost" onClick={() => onChange({ mapCenter: undefined })}>Limpar</Button>}
          </div>
        </div>
        {locateError && <p role="alert" className="mt-2 text-caption font-medium text-danger">{locateError}</p>}
      </div>
    </FormSection>
  );
}

/** 2) Prazos da fila e demais tempos de decisão. */
export function DeadlinesSection({ config, errors, onChange }: SectionProps) {
  return (
    <FormSection title="Prazos" description="Tempos da fila de solicitações, em minutos (1 a 10080, ou seja, até 7 dias).">
      {DEADLINE_FIELDS.map(({ key, label, hint }) => (
        <Field key={key} label={label} required error={errors[key]} hint={hint}>
          <NumberInput value={config[key] as number} onChange={value => onChange({ [key]: value } as Partial<OperationalConfig>)} min={1} max={10080} suffix="min" />
        </Field>
      ))}
      <Field label="Folga mínima entre serviços" error={errors.attentionSlackMinutes} hint="Abaixo disto o encaixe vira “atenção”.">
        <NumberInput value={config.attentionSlackMinutes} onChange={value => onChange({ attentionSlackMinutes: value })} min={0} max={240} suffix="min" />
      </Field>
      <Field label="Busca da próxima disponibilidade" error={errors.nextAvailabilityDays} hint="Quantos dias à frente procurar vaga.">
        <NumberInput value={config.nextAvailabilityDays} onChange={value => onChange({ nextAvailabilityDays: value })} min={1} max={90} suffix="dias" />
      </Field>
      <Field label="Corte de decisão do dia" error={errors.decisionCutoffTime} hint="Marca a auditoria das decisões tomadas depois deste horário.">
        <Input type="time" value={config.decisionCutoffTime} onChange={event => onChange({ decisionCutoffTime: event.target.value })} />
      </Field>
    </FormSection>
  );
}
