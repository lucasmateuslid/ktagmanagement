import React from 'react';
import { Link2, Link2Off, Lock, RefreshCw, Unlock } from 'lucide-react';
import type { ManagedTracker } from '@ktag/shared';
import type { Vehicle } from '../../../types';
import { Alert, Badge, Button, Combobox, ConfirmDialog, Field, Modal } from '../../../components/ui';

type Method = 'POST' | 'PUT' | 'DELETE' | 'PATCH';
type Props = {
  configuring: ManagedTracker | null; onClose: () => void; vehicles: Vehicle[]; tenantBlockingEnabled: boolean;
  /** Lança erro com a mensagem do servidor; o modal a mostra inline e continua aberto. */
  configureAction: (path: string, method: Method, body?: object) => Promise<void>;
};

const INTEGRATION: Record<string, { label: string; tone: 'emerald' | 'red' | 'neutral' }> = {
  registered: { label: 'Sincronizado', tone: 'emerald' }, error: { label: 'Com erro', tone: 'red' }, pending: { label: 'Pendente', tone: 'neutral' },
};

/** Sincronização com o Traccar, vínculo com veículo e bloqueio do equipamento. */
export function TrackerIntegrationModal({ configuring, onClose, vehicles, tenantBlockingEnabled, configureAction }: Props) {
  return (
    <Modal open={!!configuring} onOpenChange={open => { if (!open) onClose(); }} title="Vínculo e integração" description={configuring ? `IMEI ${configuring.imei}` : undefined} size="md">
      {configuring && <IntegrationBody key={configuring.id} tracker={configuring} vehicles={vehicles} tenantBlockingEnabled={tenantBlockingEnabled} configureAction={configureAction} />}
    </Modal>
  );
}

function IntegrationBody({ tracker, vehicles, tenantBlockingEnabled, configureAction }: Omit<Props, 'configuring' | 'onClose'> & { tracker: ManagedTracker }) {
  const [vehicleId, setVehicleId] = React.useState(tracker.vehicleId || '');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState('');
  const [confirmBlock, setConfirmBlock] = React.useState(false);
  const integration = INTEGRATION[tracker.integrationStatus || 'pending'] ?? INTEGRATION.pending;
  const vehicleOptions = React.useMemo(() => vehicles.filter(item => !item.trackerId || item.trackerId === tracker.id).map(item => ({ value: item.id, label: item.plate, description: item.model })), [vehicles, tracker.id]);
  // O bloqueio vale para todo equipamento de modelo homologado; aqui só se tira ou devolve este equipamento.
  const blockingOn = tracker.blockingDisabled !== true;
  const canEnableBlocking = tenantBlockingEnabled && tracker.integrationStatus === 'registered';

  const run = async (key: string, path: string, method: Method, body?: object) => {
    setBusy(key); setError('');
    try { await configureAction(path, method, body); }
    catch (err: any) { setError(err?.message || 'Não foi possível concluir a operação.'); throw err; }
    finally { setBusy(null); }
  };
  const base = `/api/trackers/${encodeURIComponent(tracker.id)}`;

  return (
    <div className="space-y-6">
      {error && <Alert tone="danger" title="Não foi possível concluir" onDismiss={() => setError('')}>{error}</Alert>}

      <section aria-labelledby="int-traccar" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div><h3 id="int-traccar" className="text-sm font-semibold text-fg-1">Servidor de rastreamento</h3><p className="mt-0.5 text-caption text-fg-2">Cadastro do equipamento no Traccar.</p></div>
          <Badge tone={integration.tone} size="xs">{integration.label}</Badge>
        </div>
        {tracker.integrationError && <p className="text-caption text-danger">{tracker.integrationError}</p>}
        <Button type="button" variant="outline" loading={busy === 'sync'} disabled={!!busy} onClick={() => void run('sync', `${base}/sync`, 'POST').catch(() => undefined)}><RefreshCw size={16} aria-hidden /> Sincronizar com o Traccar</Button>
      </section>

      <section aria-labelledby="int-vehicle" className="space-y-3 border-t border-line pt-5">
        <div><h3 id="int-vehicle" className="text-sm font-semibold text-fg-1">Veículo</h3><p className="mt-0.5 text-caption text-fg-2">{tracker.vehicleId ? 'Equipamento associado a um veículo.' : 'Equipamento sem veículo.'}</p></div>
        <Field label="Veículo">
          <Combobox value={vehicleId} onChange={setVehicleId} options={vehicleOptions} searchPlaceholder="Buscar por placa ou modelo" placeholder="Selecione o veículo" emptyText="Nenhum veículo livre" />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="button" loading={busy === 'link'} disabled={!!busy || !vehicleId || vehicleId === tracker.vehicleId} onClick={() => void run('link', `${base}/vehicle`, 'PUT', { vehicleId }).catch(() => undefined)}><Link2 size={16} aria-hidden /> Vincular</Button>
          {tracker.vehicleId && <Button type="button" variant="outline" loading={busy === 'unlink'} disabled={!!busy} onClick={() => void run('unlink', `${base}/vehicle`, 'DELETE').catch(() => undefined)}><Link2Off size={16} aria-hidden /> Desvincular</Button>}
        </div>
      </section>

      <section aria-labelledby="int-block" className="space-y-3 border-t border-line pt-5">
        <div className="flex items-center justify-between gap-3">
          <div><h3 id="int-block" className="text-sm font-semibold text-fg-1">Bloqueio</h3><p className="mt-0.5 text-caption text-fg-2">Permite enviar comandos de bloqueio e desbloqueio.</p></div>
          <Badge tone={blockingOn ? 'emerald' : 'neutral'} size="xs" icon={blockingOn ? <Lock size={12} aria-hidden /> : <Unlock size={12} aria-hidden />}>{blockingOn ? 'Pelo modelo' : 'Desativado neste equipamento'}</Badge>
        </div>
        <Button type="button" variant={blockingOn ? 'outline' : 'primary'} disabled={!!busy || (!blockingOn && !canEnableBlocking)} onClick={() => setConfirmBlock(true)}>
          {blockingOn ? 'Desativar neste equipamento' : 'Reativar bloqueio'}
        </Button>
        {blockingOn && <p className="text-caption text-fg-2">Vale para todos os equipamentos de um modelo homologado, quando a empresa está com o bloqueio liberado. Aqui você tira só este.</p>}
        {!tenantBlockingEnabled && <p className="text-caption text-fg-2">A administração da plataforma ainda não liberou o bloqueio para esta empresa.</p>}
        {tenantBlockingEnabled && tracker.integrationStatus !== 'registered' && <p className="text-caption text-fg-2">Sincronize o equipamento com o Traccar para o bloqueio funcionar.</p>}
      </section>

      <ConfirmDialog open={confirmBlock} onClose={() => setConfirmBlock(false)} tone={blockingOn ? 'warning' : 'info'}
        title={blockingOn ? 'Desativar bloqueio neste equipamento' : 'Reativar bloqueio'} confirmLabel={blockingOn ? 'Desativar' : 'Reativar'}
        description={blockingOn ? 'Este equipamento deixa de aceitar comandos de bloqueio e desbloqueio. Os outros do mesmo modelo não mudam.' : 'Este equipamento volta a aceitar comandos de bloqueio, pelo perfil homologado do modelo. Use com o veículo parado.'}
        onConfirm={() => run('blocking', `${base}/blocking`, 'PATCH', { enabled: !blockingOn })} />
    </div>
  );
}
