import React, { useEffect, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { authenticatedFetch } from '../services/authenticatedFetch';

type LastCommand = { action?: string; status?: string; requestedAt?: number; sentAt?: number; failedAt?: number } | null | undefined;
type Status = { online: boolean; lastCommand?: LastCommand };

export type BlockingTone = 'idle' | 'ok' | 'warn' | 'bad';
export interface BlockingState { tone: BlockingTone; title: string; detail: string; requested?: 'block' | 'unblock' }

const clock = (timestamp?: number) => (timestamp ? new Date(timestamp).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * Estado do bloqueio para o cliente. O servidor só sabe se o comando foi enviado, recusado ou ficou incerto:
 * o equipamento não devolve uma confirmação. Por isso o texto fala em "solicitado" e nunca em "bloqueado".
 */
export function describeBlockingState(lastCommand: LastCommand): BlockingState {
  const action = lastCommand?.action === 'block' ? 'block' : lastCommand?.action === 'unblock' ? 'unblock' : undefined;
  if (!action) return { tone: 'idle', title: 'Nenhum comando enviado', detail: 'Ainda não pedimos bloqueio nem desbloqueio para este veículo.' };
  const noun = action === 'block' ? 'Bloqueio' : 'Desbloqueio';
  const when = clock(lastCommand?.sentAt || lastCommand?.requestedAt);
  switch (lastCommand?.status) {
    case 'sent': return { tone: 'ok', requested: action, title: `${noun} solicitado`, detail: `Comando enviado em ${when}. O equipamento ainda não confirmou o resultado.` };
    case 'sending': return { tone: 'warn', requested: action, title: `Enviando ${noun.toLowerCase()}…`, detail: 'Aguarde alguns segundos.' };
    case 'failed': return { tone: 'bad', title: `${noun} não enviado`, detail: `A tentativa de ${clock(lastCommand?.failedAt || lastCommand?.requestedAt)} não chegou ao equipamento.` };
    case 'unknown': return { tone: 'warn', title: `${noun} com resultado incerto`, detail: 'Não sabemos se o comando chegou. Confira com o atendimento antes de repetir.' };
    default: return { tone: 'idle', title: 'Último comando sem resultado', detail: 'Não foi possível saber o que aconteceu com o último comando.' };
  }
}

const TONE: Record<BlockingTone, string> = { idle: 'bg-surface text-fg-2', ok: 'bg-success-soft text-success', warn: 'bg-warning-soft text-warning', bad: 'bg-danger-soft text-danger' };

/** Cartão do cliente quando o veículo não tem bloqueio: o item continua na ficha e explica o porquê. */
export function BlockingUnavailableCard({ reason }: { reason: string }) {
  return (
    <section aria-label="Bloqueio do veículo" className="space-y-3 rounded-2xl border border-line bg-surface-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-black text-fg-1"><Lock size={16} aria-hidden />Bloqueio</h3>
        <span className="rounded-full bg-surface px-2.5 py-1 text-2xs font-bold text-fg-3">Indisponível</span>
      </div>
      <p role="status" className="rounded-xl bg-surface px-3 py-2.5 text-xs leading-snug text-fg-2">{reason}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-bold text-fg-1 disabled:opacity-40"><Unlock size={16} aria-hidden />Desbloquear</button>
        <button type="button" disabled className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-bold text-fg-1 disabled:opacity-40"><Lock size={16} aria-hidden />Bloquear</button>
      </div>
    </section>
  );
}

interface Props { vehicleId: string; /** `client`: visual do aplicativo do cliente; padrão: painel da equipe. */ variant?: 'admin' | 'client' }

export function VehicleBlockingControls({ vehicleId, variant = 'admin' }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [unavailable, setUnavailable] = useState<'disabled' | 'error' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const refresh = async () => {
    const response = await authenticatedFetch(`/api/blocking/vehicles/${encodeURIComponent(vehicleId)}`);
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      setStatus(null); setReason(typeof payload?.error === 'string' ? payload.error : '');
      setUnavailable([403, 404, 409].includes(response.status) ? 'disabled' : 'error');
      return;
    }
    setUnavailable(null); setReason('');
    setStatus((await response.json()).data);
  };
  useEffect(() => { setStatus(null); setMessage(''); void refresh().catch(() => { setStatus(null); setUnavailable('error'); }); }, [vehicleId]);
  const send = async (action: 'block' | 'unblock') => {
    if (!window.confirm(action === 'block' ? 'Confirmar bloqueio remoto deste veículo parado?' : 'Confirmar desbloqueio remoto deste veículo?')) return;
    setBusy(true); setMessage('');
    try {
      const response = await authenticatedFetch(`/api/blocking/vehicles/${encodeURIComponent(vehicleId)}/commands`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, confirmed: true }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Comando não enviado.');
      setMessage('Comando enviado. O estado físico depende da confirmação do equipamento.');
      await refresh();
    } catch (error: any) { setMessage(error.message || 'Falha no comando.'); }
    finally { setBusy(false); }
  };
  if (!status) {
    // A equipe vê o item sempre que o veículo tem rastreador, com o motivo de estar indisponível (modelo não homologado, empresa sem bloqueio...).
    if (variant === 'admin') {
      if (!unavailable) return null;
      return <section aria-label="Bloqueio do veículo" className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs">
        <div className="mb-2 font-black uppercase">Bloqueio remoto · Indisponível</div>
        <p className="text-zinc-500">{unavailable === 'error' ? 'Não foi possível consultar o bloqueio agora. Tente de novo em instantes.' : (reason || 'O bloqueio não está habilitado para este veículo.')}</p>
      </section>;
    }
    // Sem bloqueio no veículo (servidor nega ou não conhece): o cliente nem vê o item. Só uma falha de consulta aparece, porque o veículo pode ter bloqueio.
    if (unavailable !== 'error') return null;
    return <BlockingUnavailableCard reason="Não conseguimos consultar o bloqueio agora. Atualize a página ou tente de novo em instantes." />;
  }

  if (variant === 'client') {
    const state = describeBlockingState(status.lastCommand);
    const blockedByOffline = !status.online;
    return (
      <section aria-label="Bloqueio do veículo" className="space-y-3 rounded-2xl border border-line bg-surface-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-black text-fg-1"><Lock size={16} aria-hidden />Bloqueio</h3>
          <span className={`rounded-full px-2.5 py-1 text-2xs font-bold ${status.online ? 'bg-success-soft text-success' : 'bg-surface text-fg-3'}`}>{status.online ? 'Rastreador online' : 'Rastreador offline'}</span>
        </div>
        <div role="status" className={`rounded-xl px-3 py-2.5 ${TONE[state.tone]}`}>
          <p className="text-sm font-bold">{state.title}</p>
          <p className="mt-0.5 text-xs leading-snug opacity-90">{state.detail}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy || blockedByOffline} onClick={() => void send('unblock')} aria-pressed={state.requested === 'unblock'} className={`flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-bold transition-colors duration-quick disabled:opacity-40 ${state.requested === 'unblock' ? 'border-success bg-success-soft text-success' : 'border-line bg-surface text-fg-1 active:bg-line'}`}><Unlock size={16} aria-hidden />Desbloquear</button>
          <button type="button" disabled={busy || blockedByOffline} onClick={() => void send('block')} aria-pressed={state.requested === 'block'} className={`flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-bold transition-colors duration-quick disabled:opacity-40 ${state.requested === 'block' ? 'border-danger bg-danger-soft text-danger' : 'border-line bg-surface text-fg-1 active:bg-line'}`}><Lock size={16} aria-hidden />Bloquear</button>
        </div>
        <p className="text-xs text-fg-3">{blockedByOffline ? 'Só dá para pedir o bloqueio com o rastreador online.' : 'O bloqueio só é aceito com o veículo parado.'}</p>
        {message && <p role="status" className="text-xs font-semibold text-fg-1">{message}</p>}
      </section>
    );
  }

  return <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs">
    <div className="mb-2 font-black uppercase">Bloqueio remoto · {status.online ? 'Online' : 'Offline'}</div>
    <p className="mb-3 text-zinc-500">{status.lastCommand?.action ? `Último comando: ${status.lastCommand.action === 'block' ? 'bloquear' : 'desbloquear'} · ${status.lastCommand.status || 'desconhecido'}` : 'Nenhum comando registrado.'}</p>
    <div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !status.online} onClick={() => void send('block')} className="rounded-xl bg-red-600 px-4 py-2 font-bold text-white disabled:opacity-40">Bloquear</button><button type="button" disabled={busy || !status.online} onClick={() => void send('unblock')} className="rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white disabled:opacity-40">Desbloquear</button></div>
    {message && <p role="status" className="mt-3">{message}</p>}
  </section>;
}
