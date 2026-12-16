import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, ShieldAlert } from 'lucide-react';
import { Button, CurrencyInput, Field, FormPage, FormSection, Input, SegmentedControl, StickyFormFooter, Textarea } from '../../components/ui';
import { LocationPicker } from '../../components/LocationPicker';
import { useNotification } from '../../contexts/NotificationContext';
import { SecurityApiError, securityApi } from '../../services/securityApi';
import { LookupResult } from './components/LookupResult';
import { useVehicleLookup } from './hooks/useVehicleLookup';
import {
  buildIncidentPayload, defaultLocation, lookupModel, suggestedValueCents, validateIncidentForm,
  type IncidentFormErrors, type IncidentFormValues,
} from './incidentForm';
import { localDateInput, localTimeInput, normalizePlateInput } from './incidentUtils';

export const NewIncidentPage: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { addNotification } = useNotification();
  const { result, loading: lookingUp, error: lookupError, search } = useVehicleLookup();
  const initialPlate = normalizePlateInput(params.get('plate') || '');

  const [values, setValues] = useState<IncidentFormValues>(() => ({
    plate: initialPlate, manualModel: '', type: 'robbery', date: localDateInput(), time: localTimeInput(),
    policeReport: '', notes: '', valueCents: 0, valueTouched: false, location: null,
  }));
  const [errors, setErrors] = useState<IncidentFormErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const locationTouched = useRef(false);

  const set = <K extends keyof IncidentFormValues>(key: K, value: IncidentFormValues[K]) => setValues(current => ({ ...current, [key]: value }));

  useEffect(() => { if (initialPlate.length === 7) void search(initialPlate); }, [initialPlate, search]);

  // Preenche valor sugerido e local padrão quando a consulta chega, sem sobrescrever o que o operador editou.
  useEffect(() => {
    if (!result) return;
    setValues(current => ({
      ...current,
      valueCents: current.valueTouched ? current.valueCents : suggestedValueCents(result) || current.valueCents,
      location: locationTouched.current ? current.location : (defaultLocation(result) ?? current.location),
    }));
  }, [result]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    const found = validateIncidentForm(values, result);
    setErrors(found);
    setSubmitError(null);
    if (Object.keys(found).length) return;
    setIsSaving(true);
    try {
      const created = await securityApi.create(buildIncidentPayload(values, result));
      addNotification('success', 'Ocorrência registrada', `Alerta ativado para ${created.incident.vehiclePlate}.`);
      navigate(`/security/incidents/${created.incident.id}`, { replace: true, state: { justCreated: true, trackingToken: created.trackingToken } });
    } catch (error) {
      if (error instanceof SecurityApiError && error.code === 'OPEN_INCIDENT_ALREADY_EXISTS') {
        setErrors({ openIncident: error.message });
      } else {
        setSubmitError((error as Error).message || 'Não foi possível registrar a ocorrência.');
      }
      setIsSaving(false);
    }
  };

  const model = lookupModel(result);

  return (
    <FormPage
      eyebrow="Centro de Segurança"
      title="Registrar roubo / furto"
      subtitle="Ativa o alerta e libera o link de monitoramento"
      icon={<ShieldAlert size={22} aria-hidden />}
      backLabel="Voltar ao Centro de Segurança"
      onBack={() => navigate('/security')}
      onSubmit={handleSubmit}
      footer={<StickyFormFooter onCancel={() => navigate('/security')} isSaving={isSaving} submitLabel="Registrar ocorrência" savingLabel="Registrando…" />}
    >
      <FormSection title="Veículo" description="Consulte a placa para trazer os dados da frota e do SGA.">
        <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-end">
          <Field label="Placa" required error={errors.plate || lookupError || undefined} className="sm:max-w-xs sm:flex-1">
            <Input
              value={values.plate} onChange={event => set('plate', normalizePlateInput(event.target.value))}
              placeholder="ABC1D23" maxLength={7} autoComplete="off" className="font-mono uppercase tracking-widest"
              leadingIcon={<Search size={16} aria-hidden />}
            />
          </Field>
          <Button type="button" variant="outline" disabled={lookingUp || values.plate.length !== 7} onClick={() => void search(values.plate)}>
            {lookingUp ? 'Consultando…' : 'Consultar'}
          </Button>
        </div>
        {errors.openIncident && (
          <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-caption font-semibold text-danger sm:col-span-2">
            {errors.openIncident}{result?.openIncident && <> <button type="button" className="underline" onClick={() => navigate(`/security/incidents/${result.openIncident!.id}`)}>Abrir ocorrência</button></>}
          </p>
        )}
        {result && <div className="sm:col-span-2"><LookupResult data={result} stacked /></div>}
        {!model && (
          <Field label="Modelo do veículo" required error={errors.model} hint="Placa fora da frota e do SGA: informe manualmente." className="sm:col-span-2">
            <Input value={values.manualModel} onChange={event => set('manualModel', event.target.value)} placeholder="Ex.: Fiat Mobi Like 1.0" maxLength={120} />
          </Field>
        )}
      </FormSection>

      <FormSection title="Ocorrência" description="Tipo, quando aconteceu e valor envolvido.">
        <div className="sm:col-span-2">
          <SegmentedControl<'robbery' | 'theft'>
            aria-label="Tipo de ocorrência" value={values.type} onChange={value => set('type', value)}
            options={[{ value: 'robbery', label: 'Roubo', activeClassName: 'bg-danger text-white shadow-sm' }, { value: 'theft', label: 'Furto', activeClassName: 'bg-danger text-white shadow-sm' }]}
          />
        </div>
        <Field label="Data" required error={errors.date}><Input type="date" value={values.date} max={localDateInput()} onChange={event => set('date', event.target.value)} /></Field>
        <Field label="Horário"><Input type="time" value={values.time} onChange={event => set('time', event.target.value)} /></Field>
        <Field label="Boletim de ocorrência"><Input value={values.policeReport} onChange={event => set('policeReport', event.target.value)} maxLength={120} placeholder="Número do B.O." /></Field>
        <Field label="Valor do sinistro" required error={errors.value} hint={result?.value && !values.valueTouched ? `Sugerido pela FIPE ${result.value.source === 'sga' ? 'do SGA' : 'do cadastro'}.` : undefined}>
          <CurrencyInput value={values.valueCents} onChange={cents => setValues(current => ({ ...current, valueCents: cents, valueTouched: true }))} />
        </Field>
        <Field label="Observações" className="sm:col-span-2"><Textarea value={values.notes} onChange={event => set('notes', event.target.value)} rows={3} maxLength={2000} /></Field>
      </FormSection>

      <FormSection title="Local da ocorrência" description="Clique no mapa ou pesquise o endereço. Alimenta o mapa de calor." className="xl:col-span-2">
        <div className="sm:col-span-2">
          {errors.location && <p role="alert" className="mb-3 text-caption font-semibold text-danger">{errors.location}</p>}
          <div className="h-80 overflow-hidden rounded-2xl border border-line">
            <LocationPicker
              initialLat={values.location?.lat} initialLng={values.location?.lon}
              onLocationSelect={(address, lat, lon) => { locationTouched.current = true; set('location', { lat, lon, address }); }}
            />
          </div>
          {values.location && <p className="mt-2 text-caption text-fg-2">{values.location.address || `${values.location.lat.toFixed(5)}, ${values.location.lon.toFixed(5)}`}</p>}
        </div>
      </FormSection>

      {submitError && <p role="alert" className="rounded-xl bg-red-500/10 p-4 text-sm font-semibold text-danger xl:col-span-2">{submitError}</p>}
    </FormPage>
  );
};
