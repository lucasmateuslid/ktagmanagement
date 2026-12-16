import React from 'react';
import { Copy, Info } from 'lucide-react';
import type { TrackerServerConfig } from '@ktag/shared';
import { IconButton, Tooltip, useToast } from '../../../components/ui';

const INFO = 'Configure o rastreador para enviar as posições a este endereço e porta, conforme o protocolo do modelo.';

function Endpoint({ protocol, host, port }: { protocol: 'TCP' | 'UDP'; host: string; port: number }) {
  const { toast } = useToast();
  const address = `${host}:${port}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); toast.success(`Endereço ${protocol} copiado`, address); }
    catch { toast.error('Não foi possível copiar', 'Selecione o endereço e copie manualmente.'); }
  };
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="rounded-md border border-line bg-surface-2 px-2 py-0.5 text-caption font-medium text-fg-2">{protocol}</span>
      <span className="min-w-0 truncate font-mono text-sm text-fg-1" title={address}>{address}</span>
      <Tooltip content="Copiar endereço"><IconButton aria-label={`Copiar endereço ${protocol}`} icon={<Copy size={16} aria-hidden />} onClick={copy} /></Tooltip>
    </div>
  );
}

/** Faixa com host/porta de recebimento; some quando o ambiente não configura nenhum protocolo. */
export function TrackerServerStrip({ config }: { config: TrackerServerConfig | null }) {
  if (!config?.tcp && !config?.udp) return null;
  return (
    <section aria-label="Configuração de servidores" className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-2 shadow-sm">
      <h2 className="text-sm font-semibold text-fg-1">Configuração de servidores</h2>
      {config.tcp && <Endpoint protocol="TCP" {...config.tcp} />}
      {config.udp && <Endpoint protocol="UDP" {...config.udp} />}
      <Tooltip content={INFO}>
        <span className="ml-auto inline-flex h-10 items-center gap-1.5 text-caption text-fg-2"><Info size={16} aria-hidden /> Como usar<span className="sr-only">: {INFO}</span></span>
      </Tooltip>
    </section>
  );
}
