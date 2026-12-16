import * as React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, PlugZap, RefreshCw } from 'lucide-react';
import { Badge, Button, EmptyState, PageContainer, PageHeader, SectionHeader, Skeleton } from '../../../components/ui';
import { integrationsApi, type IntegrationListItem } from '../../../services/integrationsApi';
import { INTEGRATION_STATUS, formatTestedAt } from './integrationStatus';

const CATEGORY_LABEL = { erp: 'ERP associativo', telemetry: 'Telemetria' } as const;

/** Lista das integrações da empresa. As credenciais ficam no servidor, nunca no navegador. */
export const IntegrationsPage = () => {
  const [items, setItems] = React.useState<IntegrationListItem[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try { setItems(await integrationsApi.list()); }
    catch (e) { setError((e as Error).message); setItems([]); }
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect -- carga inicial da lista */
  React.useEffect(() => { void load(); }, [load]);
  /* eslint-enable react-hooks/set-state-in-effect */

  return (
    <PageContainer size="6xl">
      <PageHeader
        title="Integrações"
        subtitle="Contas da sua empresa em plataformas externas"
        icon={<PlugZap size={20} aria-hidden />}
        actions={<Button variant="outline" onClick={() => void load()} aria-label="Atualizar lista"><RefreshCw size={16} aria-hidden /></Button>}
      />
      <p className="max-w-2xl text-sm text-fg-2">
        Cada integração usa as credenciais da sua empresa. Elas são guardadas cifradas no servidor e não aparecem de novo depois de salvas.
      </p>

      <SectionHeader className="mt-8">Plataformas disponíveis</SectionHeader>

      {items === null && (
        <div className="mt-4 space-y-3" aria-busy="true">
          <Skeleton h={88} rounded="2xl" /><Skeleton h={88} rounded="2xl" />
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-danger">{error}</p>
      )}

      {items && !items.length && !error && (
        <EmptyState icon={<PlugZap size={22} aria-hidden />} title="Nenhuma integração disponível" description="Não há plataformas liberadas para a sua empresa." />
      )}

      {items && items.length > 0 && (
        <ul className="mt-4 grid grid-cols-1 gap-3">
          {items.map(({ definition, integration }) => {
            const status = INTEGRATION_STATUS[integration.status];
            return (
              <li key={definition.id}>
                <Link
                  to={`/settings/integrations/${definition.id}`}
                  className="group flex min-h-[5.5rem] items-center gap-4 rounded-2xl border border-line bg-surface p-5 shadow-sm transition-colors hover:border-primary-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-base font-black tracking-tight text-fg-1">{definition.label}</h2>
                      <Badge tone="neutral" size="xs">{CATEGORY_LABEL[definition.category]}</Badge>
                      <Badge tone={status.tone} size="xs">{status.label}</Badge>
                      {integration.status !== 'not_configured' && !integration.enabled && <Badge tone="neutral" size="xs">Desativada</Badge>}
                    </div>
                    <p className="mt-1 text-caption text-fg-2">{definition.description}</p>
                    {integration.status !== 'not_configured' && (
                      <p className="mt-1 font-mono text-caption text-fg-3">Último teste: {formatTestedAt(integration.lastTestedAt)}</p>
                    )}
                  </div>
                  <ChevronRight size={18} className="shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </PageContainer>
  );
};
