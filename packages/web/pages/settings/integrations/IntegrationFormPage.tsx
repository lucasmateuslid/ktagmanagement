import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Loader2, PlugZap, Trash2, XCircle } from 'lucide-react';
import { INTEGRATION_PROVIDER_IDS, type IntegrationProviderId, type IntegrationView } from '@ktag/shared';
import {
  Badge, Button, Checkbox, ConfirmStrongModal, Field, FormPage, FormSection, Input, NotFoundState, Skeleton, StickyFormFooter,
} from '../../../components/ui';
import { PageContainer } from '../../../components/ui';
import { useNotification } from '../../../contexts/NotificationContext';
import { integrationsApi, type IntegrationListItem } from '../../../services/integrationsApi';
import { buildIntegrationValues, validateIntegrationForm, type IntegrationFormErrors } from './integrationForm';
import { INTEGRATION_STATUS, formatTestedAt } from './integrationStatus';

const BACK_PATH = '/settings/integrations';
const isProvider = (value: string | undefined): value is IntegrationProviderId =>
  Boolean(value) && (INTEGRATION_PROVIDER_IDS as readonly string[]).includes(value as string);

/** Cadastro das credenciais de uma plataforma (/settings/integrations/:provider). */
export const IntegrationFormPage = () => {
  const { provider: routeProvider } = useParams<{ provider: string }>();
  const navigate = useNavigate();
  const { addNotification } = useNotification();

  const [item, setItem] = React.useState<IntegrationListItem | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [enabled, setEnabled] = React.useState(true);
  const [errors, setErrors] = React.useState<IntegrationFormErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isTesting, setIsTesting] = React.useState(false);
  const [removeOpen, setRemoveOpen] = React.useState(false);

  const provider = isProvider(routeProvider) ? routeProvider : null;

  const hydrate = React.useCallback((integration: IntegrationView, definitionFields: IntegrationListItem['definition']['fields']) => {
    // Segredos nunca voltam ao formulário: o campo fica vazio e o placeholder mostra a máscara.
    setValues(Object.fromEntries(definitionFields.filter(field => !field.secret).map(field => [field.key, integration.values[field.key] || ''])));
    setEnabled(integration.enabled || integration.status === 'not_configured');
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect -- carga inicial do registro */
  React.useEffect(() => {
    if (!provider) return;
    let cancelled = false;
    integrationsApi.get(provider)
      .then(result => { if (cancelled) return; setItem(result); hydrate(result.integration, result.definition.fields); })
      .catch(error => { if (!cancelled) setLoadError((error as Error).message); });
    return () => { cancelled = true; };
  }, [provider, hydrate]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!provider) return <NotFoundState what="Integração" onBack={() => navigate(BACK_PATH)} />;
  if (loadError) {
    return (
      <PageContainer size="5xl">
        <p role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-danger">{loadError}</p>
        <Button className="mt-4" variant="outline" onClick={() => navigate(BACK_PATH)}>Voltar às integrações</Button>
      </PageContainer>
    );
  }
  if (!item) {
    return <PageContainer size="5xl"><div className="space-y-4" aria-busy="true"><Skeleton h={64} rounded="2xl" /><Skeleton h={280} rounded="2xl" /></div></PageContainer>;
  }

  const { definition, integration } = item;
  const status = INTEGRATION_STATUS[integration.status];
  const isEditing = integration.status !== 'not_configured';

  const setValue = (key: string, value: string) => {
    setValues(prev => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors(prev => ({ ...prev, [key]: '' }));
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;
    setFormError(null);
    const found = validateIntegrationForm(definition, values, integration.secretsSet);
    setErrors(found);
    if (Object.keys(found).length) return;
    setIsSaving(true);
    try {
      const saved = await integrationsApi.save(provider, { enabled, values: buildIntegrationValues(definition, values) });
      setItem({ definition, integration: saved });
      hydrate(saved, definition.fields);
      addNotification('success', definition.label, 'Credenciais salvas. Use "Testar conexão" para confirmar.');
      navigate(BACK_PATH);
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (isTesting) return;
    setIsTesting(true);
    setFormError(null);
    try {
      const tested = await integrationsApi.test(provider);
      setItem({ definition, integration: tested });
      addNotification('success', definition.label, 'Conexão confirmada.');
    } catch (error) {
      setFormError((error as Error).message);
      try { setItem({ definition, integration: (await integrationsApi.get(provider)).integration }); } catch { /* mantém o estado atual */ }
    } finally {
      setIsTesting(false);
    }
  };

  const handleRemove = async () => {
    await integrationsApi.remove(provider);
    addNotification('success', definition.label, 'Integração removida.');
    navigate(BACK_PATH);
  };

  return (
    <>
      <FormPage
        title={definition.label}
        subtitle={definition.description}
        icon={<PlugZap size={20} aria-hidden />}
        backLabel="Voltar às integrações"
        onBack={() => navigate(BACK_PATH)}
        onSubmit={handleSave}
        columns={false}
        footer={<StickyFormFooter onCancel={() => navigate(BACK_PATH)} isSaving={isSaving} submitLabel={isEditing ? 'Salvar alterações' : 'Salvar integração'} />}
      >
        <FormSection
          title="Credenciais"
          description="Segredos já salvos não são exibidos. Deixe o campo vazio para mantê-los ou digite um novo valor para substituir."
          aside={<Badge tone={status.tone} size="xs">{status.label}</Badge>}
        >
          {definition.fields.map(field => (
            <Field key={field.key} label={field.label} hint={field.hint} error={errors[field.key] || undefined} required={field.required}
              className={field.type === 'url' ? 'sm:col-span-2' : undefined}>
              <Input
                type={field.secret ? 'password' : field.type === 'url' ? 'url' : 'text'}
                autoComplete={field.secret ? 'new-password' : 'off'}
                spellCheck={false}
                value={values[field.key] || ''}
                onChange={event => setValue(field.key, event.target.value)}
                placeholder={field.secret && integration.secretsSet[field.key] ? `${integration.values[field.key] || '••••'} (salvo)` : field.placeholder}
              />
            </Field>
          ))}
        </FormSection>

        <FormSection title="Estado e teste" description="A conexão é testada pelo servidor com as credenciais salvas.">
          <div className="sm:col-span-2 space-y-4">
            <Checkbox checked={enabled} onChange={setEnabled}>Integração ativa</Checkbox>
            {formError && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-danger">{formError}</p>}
            {isEditing && (
              <div className="flex flex-wrap items-center gap-3">
                {definition.testable && (
                  <Button type="button" variant="outline" onClick={() => void handleTest()} disabled={isTesting || isSaving} aria-busy={isTesting}>
                    {isTesting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : integration.status === 'ok' ? <CheckCircle2 size={16} aria-hidden /> : integration.status === 'auth_invalid' || integration.status === 'error' ? <XCircle size={16} aria-hidden /> : <PlugZap size={16} aria-hidden />}
                    {isTesting ? 'Testando…' : 'Testar conexão'}
                  </Button>
                )}
                <span className="font-mono text-caption text-fg-3">Último teste: {formatTestedAt(integration.lastTestedAt)}</span>
              </div>
            )}
            {integration.lastError && <p className="text-caption text-danger">Último erro: {integration.lastError}</p>}
            {isEditing && (
              <div className="border-t border-line pt-4">
                <Button type="button" variant="danger" onClick={() => setRemoveOpen(true)}><Trash2 size={16} aria-hidden /> Remover integração</Button>
              </div>
            )}
          </div>
        </FormSection>
      </FormPage>

      <ConfirmStrongModal
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        onConfirm={handleRemove}
        title={`Remover ${definition.label}?`}
        description="As credenciais salvas serão apagadas do servidor. Consultas que dependem desta integração vão parar de funcionar até um novo cadastro."
        confirmText={definition.label}
        confirmLabel="Remover integração"
      />
    </>
  );
};
