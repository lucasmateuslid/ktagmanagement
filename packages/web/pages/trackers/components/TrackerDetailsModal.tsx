import React from 'react';
import { CheckCircle2, ClipboardList, Send, XCircle } from 'lucide-react';
import type { TrackerCommandOption, TrackerCommandRecord, TrackerLogEntry } from '@ktag/shared';
import { Alert, Badge, Button, EmptyState, Field, Modal, Select, Skeleton, Tabs } from '../../../components/ui';
import { ConfirmDialog } from '../../../components/ui/confirm-dialog';
import { cn } from '../../../lib/utils';
import { trackersApi, jsonInit } from '../hooks/trackersApi';
import type { TrackerRow } from '../utils/trackerList';
import { statusItems, TONE_TEXT } from './trackerStatus';

export type DetailsTab = 'commands' | 'logs';
type Props = { row: TrackerRow | null; tab: DetailsTab; onTabChange: (tab: DetailsTab) => void; onClose: () => void; canCommand: boolean; onSent: () => void };

const dateTime = (at: number) => new Date(at).toLocaleString('pt-BR');
const COMMAND_TYPES = [{ value: 'predefined', label: 'Comandos predefinidos' }];

function StatusPanel({ row }: { row: TrackerRow }) {
  return (
    <section aria-labelledby="tracker-status-title" className="rounded-2xl border border-line bg-surface-2 p-4">
      <h3 id="tracker-status-title" className="text-sm font-semibold text-fg-1">Status do equipamento</h3>
      <ul className="mt-3 divide-y divide-line">
        {statusItems(row).map(({ key, Icon, tone, text, label }) => (
          <li key={key} className="flex items-center gap-3 py-2.5 text-sm">
            <Icon size={18} aria-hidden className={cn('shrink-0', TONE_TEXT[tone])} />
            <span className="flex-1 text-fg-1"><span className="sr-only">{label}: </span>{text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CommandsTab({ row, canCommand, onSent }: { row: TrackerRow; canCommand: boolean; onSent: () => void }) {
  const id = row.tracker.id;
  const [options, setOptions] = React.useState<TrackerCommandOption[]>([]);
  const [recent, setRecent] = React.useState<TrackerCommandRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [selected, setSelected] = React.useState('');
  const [confirming, setConfirming] = React.useState(false);
  const [success, setSuccess] = React.useState('');

  const load = React.useCallback(async () => {
    try {
      const data = await trackersApi<{ available: TrackerCommandOption[]; recent: TrackerCommandRecord[] }>(`/api/trackers/${encodeURIComponent(id)}/commands`);
      setOptions(data.available); setRecent(data.recent); setError('');
    } catch (err: any) { setError(err.message || 'Não foi possível carregar os comandos.'); }
    finally { setLoading(false); }
  }, [id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial dos dados
  React.useEffect(() => { void load(); }, [load]);

  const chosen = options.find(option => option.key === selected);
  const allDisabled = options.length > 0 && options.every(option => option.disabledReason);
  const send = async () => {
    await trackersApi(`/api/trackers/${encodeURIComponent(id)}/command`, jsonInit('POST', { command: selected, confirmed: true }));
    setSuccess(`${chosen?.label || 'Comando'} enviado. A confirmação depende do protocolo do equipamento.`);
    setSelected(''); onSent(); await load();
  };

  if (!canCommand) return <Alert tone="info" title="Sem permissão para enviar comandos">Peça a um administrador a permissão de bloqueio de rastreadores.</Alert>;
  return (
    <div className="space-y-5">
      {error && <Alert tone="danger" title="Não foi possível concluir">{error}</Alert>}
      {success && <Alert tone="success" title="Comando enviado" onDismiss={() => setSuccess('')}>{success}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo de comando"><Select value="predefined" onChange={() => undefined} options={COMMAND_TYPES} /></Field>
        <Field label="Comando" hint={chosen?.description}>
          <Select value={selected || undefined} onChange={setSelected} placeholder={loading ? 'Carregando comandos' : 'Selecione um comando'} disabled={loading || !options.length}
            options={options.map(option => ({ value: option.key, label: option.label, description: option.disabledReason, disabled: !!option.disabledReason }))} />
        </Field>
      </div>
      {allDisabled && <Alert tone="warning" title="Nenhum comando disponível agora">{options[0].disabledReason}</Alert>}
      <Button type="button" disabled={!selected || loading} onClick={() => setConfirming(true)}><Send size={16} aria-hidden /> Enviar comando</Button>

      <section aria-labelledby="recent-commands">
        <h3 id="recent-commands" className="text-sm font-semibold text-fg-1">Últimos comandos enviados</h3>
        {loading ? <div className="mt-3 space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
          : recent.length === 0 ? <EmptyState icon={<ClipboardList size={22} aria-hidden />} title="Nenhum comando enviado recentemente" />
          : (
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
              {recent.map(item => (
                <li key={item.id} className="px-3 py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 font-medium text-fg-1">{item.label}</span>
                    {item.status === 'sent'
                      ? <Badge tone="emerald" size="xs" icon={<CheckCircle2 size={12} aria-hidden />}>Enviado</Badge>
                      : <Badge tone="red" size="xs" icon={<XCircle size={12} aria-hidden />}>Falhou</Badge>}
                  </div>
                  <p className="mt-0.5 text-caption text-fg-2">{item.userName || 'Usuário'} · <span className="font-mono tabular-nums">{dateTime(item.at)}</span></p>
                </li>
              ))}
            </ul>
          )}
      </section>

      <ConfirmDialog open={confirming} onClose={() => setConfirming(false)} onConfirm={send} tone={selected === 'block' ? 'danger' : 'warning'}
        title={`Enviar "${chosen?.label ?? 'comando'}"?`} confirmLabel="Enviar comando"
        description={<>O comando será enviado ao equipamento <span className="font-mono">{row.tracker.imei}</span>{row.vehicle ? <> do veículo <span className="font-mono">{row.vehicle.plate}</span></> : null}. A ação fica registrada no log.</>} />
    </div>
  );
}

function LogsTab({ row }: { row: TrackerRow }) {
  const id = row.tracker.id;
  const [items, setItems] = React.useState<TrackerLogEntry[]>([]);
  const [cursor, setCursor] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [more, setMore] = React.useState(false);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async (before?: number) => {
    try {
      const data = await trackersApi<{ items: TrackerLogEntry[]; nextCursor: number | null }>(`/api/trackers/${encodeURIComponent(id)}/log?limit=15${before ? `&before=${before}` : ''}`);
      setItems(previous => (before ? [...previous, ...data.items] : data.items)); setCursor(data.nextCursor); setError('');
    } catch (err: any) { setError(err.message || 'Não foi possível carregar o log.'); }
    finally { setLoading(false); setMore(false); }
  }, [id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial dos dados
  React.useEffect(() => { void load(); }, [load]);

  if (loading) return <div className="space-y-2"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>;
  if (error && !items.length) return <Alert tone="danger" title="Não foi possível carregar o log" action={<Button type="button" variant="outline" size="sm" onClick={() => { setLoading(true); void load(); }}>Tentar novamente</Button>}>{error}</Alert>;
  if (!items.length) return <EmptyState icon={<ClipboardList size={22} aria-hidden />} title="Nenhum registro ainda" description="Cadastro, vínculos, bloqueios e comandos deste equipamento aparecem aqui." />;
  return (
    <div className="space-y-3">
      <ol className="divide-y divide-line rounded-xl border border-line">
        {items.map(item => (
          <li key={item.id} className="px-3 py-2.5 text-sm">
            <p className="font-medium text-fg-1">{item.description}</p>
            <p className="mt-0.5 text-caption text-fg-2"><span className="font-mono tabular-nums">{dateTime(item.at)}</span> · {item.userName || (item.userId ? 'Usuário' : 'Sistema')}</p>
          </li>
        ))}
      </ol>
      {error && <Alert tone="danger">{error}</Alert>}
      {cursor && <Button type="button" variant="outline" loading={more} onClick={() => { setMore(true); void load(cursor); }}>Carregar mais</Button>}
    </div>
  );
}

/** Detalhes operacionais (somente leitura, exceto o envio de comando confirmado). */
export function TrackerDetailsModal({ row, tab, onTabChange, onClose, canCommand, onSent }: Props) {
  const subtitle = row ? `${row.tracker.manufacturer} ${row.tracker.modelName} · Chip ${row.sim?.phoneNumber || row.sim?.iccid || 'sem chip'}` : undefined;
  return (
    <Modal open={!!row} onOpenChange={open => { if (!open) onClose(); }} size="xl" className="max-w-4xl" title={row ? <span className="font-mono">IMEI {row.tracker.imei}</span> : 'Equipamento'} description={subtitle}>
      {row && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(15rem,1fr)]">
          <Tabs aria-label="Detalhes do equipamento" value={tab} onChange={onTabChange} tabs={[
            { key: 'commands', label: 'Comandos', content: <CommandsTab key={row.tracker.id} row={row} canCommand={canCommand} onSent={onSent} /> },
            { key: 'logs', label: 'Logs', content: <LogsTab key={row.tracker.id} row={row} /> },
          ]} />
          <StatusPanel row={row} />
        </div>
      )}
    </Modal>
  );
}
