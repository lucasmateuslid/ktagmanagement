import React, { useEffect, useId, useMemo, useState } from 'react';
import { Anchor, Bell, ChevronDown, Link2 } from 'lucide-react';
import { authenticatedFetch } from '../../../services/authenticatedFetch';
import {
  ALERT_DEFINITIONS, DURATION_UNITS, RADIUS_MAX_M, RADIUS_MIN_M, RADIUS_PRESETS_M, clampRadius, describeDuration, formatRadius,
  loadVehiclePrefs, saveVehiclePrefs, type AlertKey, type AnchorAction, type DurationUnit, type VehiclePrefs,
} from '../utils/clientVehiclePrefs';

interface Props {
  vehicleId: string;
  /** Posição atual: vira o centro da âncora quando o cliente salva. */
  position?: { lat: number; lon: number; address?: string };
  /** O veículo tem rastreador com bloqueio habilitado (só ele pode ter âncora que bloqueia). */
  canBlock: boolean;
  /** O veículo tem rastreador (ignição e bateria só existem nele). */
  hasTracker: boolean;
  /** Círculo da âncora (em edição ou salva) para o mapa desenhar; null quando não há nada a mostrar. */
  onAnchorZone?: (zone: { lat: number; lon: number; radiusM: number; saved: boolean } | null) => void;
}

function Section({ icon, title, summary, children, onToggle }: { icon: React.ReactNode; title: string; summary: string; children: React.ReactNode; onToggle?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <section className="rounded-2xl border border-line bg-surface-2">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => { setOpen(!open); onToggle?.(!open); }} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-accent" aria-hidden>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black text-fg-1">{title}</span>
          <span className="block truncate text-xs text-fg-2">{summary}</span>
        </span>
        <ChevronDown size={18} aria-hidden className={`shrink-0 text-fg-3 transition-transform duration-fast ease-smooth-out motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div id={panelId} className="space-y-3 border-t border-line px-4 pb-4 pt-3">{children}</div>}
    </section>
  );
}

const Notice = ({ children }: { children: React.ReactNode }) => (
  <p role="note" className="rounded-xl bg-warning-soft px-3 py-2 text-xs leading-snug text-warning">{children}</p>
);

const chip = (active: boolean) => `min-h-10 rounded-full border px-3.5 text-sm font-bold transition-colors duration-quick ${active ? 'border-accent bg-accent-soft text-fg-1' : 'border-line bg-surface text-fg-2'}`;

type AnchorStatus = 'armed' | 'triggered';
type BlockOutcome = 'sent' | 'queued' | 'failed' | 'unknown' | 'refused' | 'none';
export interface ServerAnchor {
  status: AnchorStatus; action: AnchorAction; radiusM: number; centerLat: number; centerLon: number; centerLabel?: string; armedAt: number;
  triggeredAt?: number; distanceM?: number; blockOutcome?: BlockOutcome; blockNote?: string;
}
interface AnchorState { anchor: ServerAnchor | null; supported: boolean; reason?: string }

const OUTCOME_TEXT: Record<BlockOutcome, string> = {
  sent: 'Bloqueio solicitado.', queued: 'Bloqueio na fila: sai quando o aparelho voltar.', failed: 'Bloqueio não enviado.',
  unknown: 'Bloqueio com resultado incerto.', refused: 'Bloqueio não feito.', none: '',
};
const clock = (ms?: number) => (ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

/** Texto do que aconteceu quando a âncora disparou (o servidor registra, a tela só descreve). */
export function describeTriggered(anchor: ServerAnchor): string {
  const meters = anchor.distanceM ? ` a ${formatRadius(anchor.distanceM)} do ponto` : '';
  const outcome = anchor.blockOutcome ? OUTCOME_TEXT[anchor.blockOutcome] : '';
  return `Saiu do raio em ${clock(anchor.triggeredAt)}${meters}. ${outcome}${anchor.blockNote && anchor.blockOutcome !== 'sent' ? ` ${anchor.blockNote}` : ''}`.trim();
}

/**
 * Âncora (no servidor), link temporário e alertas por veículo. A âncora é vigiada pelo servidor: sair do raio gera aviso por
 * notificação e, se escolhido, pedido de bloqueio. Link e alertas ainda não têm serviço: a tela guarda as escolhas só neste aparelho e avisa.
 */
export const ClientVehicleSafety: React.FC<Props> = ({ vehicleId, position, canBlock, hasTracker, onAnchorZone }) => {
  const [prefs, setPrefs] = useState<VehiclePrefs>(() => loadVehiclePrefs(vehicleId));
  const [server, setServer] = useState<AnchorState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [anchorOpen, setAnchorOpen] = useState(false);
  const [radiusM, setRadiusM] = useState(300);
  const [action, setAction] = useState<AnchorAction>('notify');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [linkValue, setLinkValue] = useState(2);
  const [linkUnit, setLinkUnit] = useState<DurationUnit>('hours');
  const anchorUrl = `/api/anchors/vehicles/${encodeURIComponent(vehicleId)}`;

  const adopt = (state: AnchorState) => {
    setServer(state);
    if (state.anchor) { setRadiusM(state.anchor.radiusM); setAction(state.anchor.action); }
  };
  useEffect(() => {
    let live = true;
    setServer(null); setLoadFailed(false); setMessage('');
    void authenticatedFetch(anchorUrl).then(async response => {
      if (!live) return;
      if (!response.ok) { setLoadFailed(true); return; }
      adopt((await response.json()).data as AnchorState);
    }).catch(() => { if (live) setLoadFailed(true); });
    return () => { live = false; };
  }, [vehicleId]);

  const call = async (method: 'PUT' | 'DELETE') => {
    setBusy(true); setMessage('');
    try {
      const response = await authenticatedFetch(anchorUrl, { method, ...(method === 'PUT' ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ radiusM, action: effectiveAction, centerLabel: position?.address }) } : {}) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Não foi possível salvar a âncora.');
      if (method === 'DELETE') { setServer(current => ({ anchor: null, supported: current?.supported ?? true, reason: current?.reason })); setMessage('Âncora removida.'); }
      else { adopt(payload.data as AnchorState); setMessage('Âncora ativa. Se o veículo sair, você recebe um aviso no celular.'); }
    } catch (error: any) { setMessage(error.message || 'Não foi possível salvar a âncora.'); }
    finally { setBusy(false); }
  };

  const persistAlerts = (next: VehiclePrefs) => { setPrefs(next); saveVehiclePrefs(vehicleId, next); };
  const effectiveAction: AnchorAction = action === 'notify_block' && !canBlock ? 'notify' : action;
  const toggleAlert = (key: AlertKey) => persistAlerts({ ...prefs, alerts: { ...prefs.alerts, [key]: !prefs.alerts[key] } });
  const anchor = server?.anchor ?? null;
  const supported = server ? server.supported : !loadFailed;

  // A área da âncora aparece no mapa enquanto o bloco está aberto (tracejada se ainda não vale) e continua lá enquanto houver âncora.
  const centerLat = anchor ? anchor.centerLat : position?.lat;
  const centerLon = anchor ? anchor.centerLon : position?.lon;
  const zoneRadius = anchorOpen ? radiusM : anchor?.radiusM;
  const zone = useMemo(() => (
    (anchorOpen || anchor) && centerLat !== undefined && centerLon !== undefined && zoneRadius !== undefined
      ? { lat: centerLat, lon: centerLon, radiusM: zoneRadius, saved: Boolean(anchor) && zoneRadius === anchor?.radiusM }
      : null
  ), [anchorOpen, anchor, centerLat, centerLon, zoneRadius]);
  useEffect(() => { onAnchorZone?.(zone); }, [zone, onAnchorZone]);
  useEffect(() => () => onAnchorZone?.(null), [onAnchorZone]);

  const alertsOn = ALERT_DEFINITIONS.filter(item => prefs.alerts[item.key]).length;
  const anchorSummary = loadFailed ? 'Não foi possível consultar'
    : !server ? 'Carregando…'
    : !server.supported ? 'Indisponível'
    : !anchor ? 'Desativada'
    : anchor.status === 'triggered' ? 'Disparou: saiu do raio'
    : `${formatRadius(anchor.radiusM)} · ${anchor.action === 'notify_block' ? 'avisa e bloqueia' : 'só avisa'} · vigiando`;
  const controls = Boolean(server?.supported) && !busy;

  return (
    <div className="space-y-2">
      <Section icon={<Anchor size={18} />} title="Âncora" summary={anchorSummary} onToggle={setAnchorOpen}>
        {loadFailed && <Notice>Não foi possível consultar a âncora agora. Tente de novo em instantes.</Notice>}
        {server && !server.supported && <Notice>{server.reason || 'Âncora indisponível neste veículo.'}</Notice>}
        {anchor?.status === 'triggered' && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold leading-snug text-danger">{describeTriggered(anchor)}</p>}
        <p className="text-xs leading-snug text-fg-2">Raio em volta de onde o veículo está agora.</p>
        <div>
          <div className="flex items-baseline justify-between"><label htmlFor={`raio-${vehicleId}`} className="text-2xs font-bold uppercase tracking-wider text-fg-3">Raio</label><output htmlFor={`raio-${vehicleId}`} className="text-base font-black text-fg-1">{formatRadius(radiusM)}</output></div>
          <input id={`raio-${vehicleId}`} type="range" min={RADIUS_MIN_M} max={RADIUS_MAX_M} step={10} value={radiusM} disabled={!controls} onChange={event => setRadiusM(clampRadius(Number(event.target.value)))} className="mt-2 h-8 w-full accent-[var(--accent)]" />
          <div className="mt-1 flex flex-wrap gap-2">
            {RADIUS_PRESETS_M.map(preset => <button key={preset} type="button" disabled={!controls} aria-pressed={radiusM === preset} onClick={() => setRadiusM(preset)} className={`${chip(radiusM === preset)} disabled:opacity-40`}>{formatRadius(preset)}</button>)}
          </div>
        </div>
        <fieldset>
          <legend className="text-2xs font-bold uppercase tracking-wider text-fg-3">Se sair do raio</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={!controls} aria-pressed={effectiveAction === 'notify'} onClick={() => setAction('notify')} className={`${chip(effectiveAction === 'notify')} disabled:opacity-40`}>Só avisar</button>
            <button type="button" aria-pressed={effectiveAction === 'notify_block'} disabled={!controls || !canBlock} onClick={() => setAction('notify_block')} className={`${chip(effectiveAction === 'notify_block')} disabled:opacity-40`}>Avisar e bloquear</button>
          </div>
          {!canBlock && <p className="mt-2 text-xs text-fg-3">Exige rastreador com bloqueio.</p>}
          {effectiveAction === 'notify_block' && <p className="mt-2 text-xs leading-snug text-warning">O bloqueio é pedido na hora, mesmo com o veículo em movimento. Como e quando o corte acontece depende do rastreador.</p>}
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void call('PUT')} disabled={!controls} className="flex h-12 items-center justify-center rounded-xl bg-accent text-sm font-bold text-fg-on-accent transition-colors duration-quick hover:bg-accent-hover disabled:opacity-40">{busy ? 'Salvando…' : anchor?.status === 'triggered' ? 'Armar de novo' : anchor ? 'Atualizar âncora' : 'Ativar âncora'}</button>
          <button type="button" onClick={() => void call('DELETE')} disabled={!controls || !anchor} className="flex h-12 items-center justify-center rounded-xl border border-line bg-surface text-sm font-bold text-fg-1 disabled:opacity-40">Remover</button>
        </div>
        {message && <p role="status" className="text-xs font-semibold text-fg-1">{message}</p>}
        {anchor?.status === 'armed' && <p className="text-xs leading-snug text-fg-3">Vigiada pelo servidor desde {clock(anchor.armedAt)}{anchor.centerLabel ? `, em ${anchor.centerLabel}` : ''}. O aviso chega por notificação no celular.</p>}
      </Section>

      <Section icon={<Link2 size={18} />} title="Link temporário" summary="Indisponível por enquanto">
        <p className="text-xs leading-snug text-fg-2">Link para outra pessoa acompanhar só este veículo.</p>
        <div className="grid grid-cols-[5rem_1fr] gap-2">
          <label className="sr-only" htmlFor={`prazo-${vehicleId}`}>Quantidade</label>
          <input id={`prazo-${vehicleId}`} type="number" inputMode="numeric" min={1} max={99} value={linkValue} onChange={event => setLinkValue(Math.min(99, Math.max(1, Number(event.target.value) || 1)))} className="h-12 rounded-xl border border-line bg-surface px-3 text-base font-bold text-fg-1" />
          <label className="sr-only" htmlFor={`unidade-${vehicleId}`}>Unidade de tempo</label>
          <select id={`unidade-${vehicleId}`} value={linkUnit} onChange={event => setLinkUnit(event.target.value as DurationUnit)} className="h-12 rounded-xl border border-line bg-surface px-3 text-base font-bold text-fg-1">
            {DURATION_UNITS.map(unit => <option key={unit.value} value={unit.value}>{unit.many}</option>)}
          </select>
        </div>
        <p className="text-xs text-fg-2">Valeria por {describeDuration(linkValue, linkUnit)}.</p>
        <button type="button" disabled className="flex h-12 w-full items-center justify-center rounded-xl bg-accent text-sm font-bold text-fg-on-accent disabled:opacity-40">Gerar link</button>
        <Notice>Ainda não funciona.</Notice>
      </Section>

      <Section icon={<Bell size={18} />} title="Alertas do veículo" summary={`${alertsOn} de ${ALERT_DEFINITIONS.length} escolhidos`}>
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {ALERT_DEFINITIONS.map(item => {
            const unsupported = (item.needsTracker && !hasTracker) || (item.needsBlocking && !canBlock);
            const hint = item.needsTracker && !hasTracker ? 'Só rastreador informa isso' : item.needsBlocking && !canBlock ? 'Sem bloqueio neste veículo' : '';
            const on = prefs.alerts[item.key] && !unsupported;
            return (
              <li key={item.key} className="flex min-h-14 items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-fg-1">{item.label}</span>{hint && <span className="block text-xs text-fg-3">{hint}</span>}</span>
                <button type="button" role="switch" aria-checked={on} aria-label={item.label} disabled={unsupported} onClick={() => toggleAlert(item.key)} className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-quick disabled:opacity-40 ${on ? 'bg-accent' : 'bg-line'}`}>
                  <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-surface shadow transition-transform duration-quick motion-reduce:transition-none ${on ? 'translate-x-5' : ''}`} />
                </button>
              </li>
            );
          })}
        </ul>
        <Notice>Salvo só neste aparelho. Estes avisos por veículo ainda não são enviados.</Notice>
      </Section>
    </div>
  );
};
