import React, { useEffect, useId, useMemo, useState } from 'react';
import { Anchor, Bell, ChevronDown, Link2 } from 'lucide-react';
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

/**
 * Âncora, link temporário e alertas por veículo. Nenhum dos três tem serviço no servidor ainda:
 * a tela aceita as escolhas (guardadas só neste aparelho) e avisa em cada bloco o que ainda não acontece.
 */
export const ClientVehicleSafety: React.FC<Props> = ({ vehicleId, position, canBlock, hasTracker, onAnchorZone }) => {
  const [prefs, setPrefs] = useState<VehiclePrefs>(() => loadVehiclePrefs(vehicleId));
  const [anchorSaved, setAnchorSaved] = useState(false);
  const [anchorOpen, setAnchorOpen] = useState(false);
  const [linkValue, setLinkValue] = useState(2);
  const [linkUnit, setLinkUnit] = useState<DurationUnit>('hours');

  const persist = (next: VehiclePrefs) => { setPrefs(next); saveVehiclePrefs(vehicleId, next); };
  const anchor = prefs.anchor;
  const setAnchor = (patch: Partial<VehiclePrefs['anchor']>) => { setAnchorSaved(false); setPrefs({ ...prefs, anchor: { ...anchor, ...patch } }); };
  const action: AnchorAction = anchor.action === 'notify_block' && !canBlock ? 'notify' : anchor.action;

  const saveAnchor = () => {
    if (!position) return;
    persist({ ...prefs, anchor: { ...anchor, enabled: true, action, centerLat: position.lat, centerLon: position.lon, centerLabel: position.address, savedAt: Date.now() } });
    setAnchorSaved(true);
  };
  const removeAnchor = () => { persist({ ...prefs, anchor: { ...anchor, enabled: false, centerLat: undefined, centerLon: undefined, centerLabel: undefined, savedAt: undefined } }); setAnchorSaved(false); };
  const toggleAlert = (key: AlertKey) => persist({ ...prefs, alerts: { ...prefs.alerts, [key]: !prefs.alerts[key] } });

  // A área da âncora aparece no mapa enquanto o bloco está aberto (tracejada, em edição) e continua lá depois de salva.
  const centerLat = anchor.enabled && anchor.centerLat !== undefined ? anchor.centerLat : position?.lat;
  const centerLon = anchor.enabled && anchor.centerLon !== undefined ? anchor.centerLon : position?.lon;
  const zone = useMemo(() => (
    (anchorOpen || anchor.enabled) && centerLat !== undefined && centerLon !== undefined
      ? { lat: centerLat, lon: centerLon, radiusM: anchor.radiusM, saved: anchor.enabled }
      : null
  ), [anchorOpen, anchor.enabled, anchor.radiusM, centerLat, centerLon]);
  useEffect(() => { onAnchorZone?.(zone); }, [zone, onAnchorZone]);
  useEffect(() => () => onAnchorZone?.(null), [onAnchorZone]);

  const alertsOn = ALERT_DEFINITIONS.filter(item => prefs.alerts[item.key]).length;
  const anchorSummary = anchor.enabled ? `${formatRadius(anchor.radiusM)} · ${anchor.action === 'notify_block' ? 'avisa e bloqueia' : 'só avisa'} · ainda sem vigilância` : 'Desativada';

  return (
    <div className="space-y-2">
      <Section icon={<Anchor size={18} />} title="Âncora" summary={anchorSummary} onToggle={setAnchorOpen}>
        <p className="text-xs leading-snug text-fg-2">Marque um raio em volta de onde o veículo está agora. Se ele sair desse círculo, você escolhe o que acontece.</p>
        <div>
          <div className="flex items-baseline justify-between"><label htmlFor={`raio-${vehicleId}`} className="text-2xs font-bold uppercase tracking-wider text-fg-3">Raio</label><output htmlFor={`raio-${vehicleId}`} className="text-base font-black text-fg-1">{formatRadius(anchor.radiusM)}</output></div>
          <input id={`raio-${vehicleId}`} type="range" min={RADIUS_MIN_M} max={RADIUS_MAX_M} step={10} value={anchor.radiusM} onChange={event => setAnchor({ radiusM: clampRadius(Number(event.target.value)) })} className="mt-2 h-8 w-full accent-[var(--accent)]" />
          <div className="mt-1 flex flex-wrap gap-2">
            {RADIUS_PRESETS_M.map(preset => <button key={preset} type="button" aria-pressed={anchor.radiusM === preset} onClick={() => setAnchor({ radiusM: preset })} className={chip(anchor.radiusM === preset)}>{formatRadius(preset)}</button>)}
          </div>
        </div>
        <fieldset>
          <legend className="text-2xs font-bold uppercase tracking-wider text-fg-3">Se sair do raio</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={action === 'notify'} onClick={() => setAnchor({ action: 'notify' })} className={chip(action === 'notify')}>Só avisar</button>
            <button type="button" aria-pressed={action === 'notify_block'} disabled={!canBlock} onClick={() => setAnchor({ action: 'notify_block' })} className={`${chip(action === 'notify_block')} disabled:opacity-40`}>Avisar e bloquear</button>
          </div>
          {!canBlock && <p className="mt-2 text-xs text-fg-3">Bloquear só é possível em veículo com rastreador e bloqueio habilitado.</p>}
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={saveAnchor} disabled={!position} className="flex h-12 items-center justify-center rounded-xl bg-accent text-sm font-bold text-fg-on-accent transition-colors duration-quick hover:bg-accent-hover disabled:opacity-40">{anchor.enabled ? 'Atualizar âncora' : 'Salvar âncora'}</button>
          <button type="button" onClick={removeAnchor} disabled={!anchor.enabled} className="flex h-12 items-center justify-center rounded-xl border border-line bg-surface text-sm font-bold text-fg-1 disabled:opacity-40">Remover</button>
        </div>
        {!position && <p className="text-xs text-fg-3">Sem posição recente para ancorar.</p>}
        {anchorSaved && <p role="status" className="text-xs font-semibold text-fg-1">Âncora salva neste aparelho{anchor.centerLabel ? `, em ${anchor.centerLabel}` : ''}.</p>}
        <Notice>Ainda não vigiamos a âncora. O servidor não tem o serviço que compara a posição com o círculo, então hoje nada é avisado nem bloqueado quando o veículo sai.</Notice>
      </Section>

      <Section icon={<Link2 size={18} />} title="Link temporário" summary="Indisponível por enquanto">
        <p className="text-xs leading-snug text-fg-2">Gere um link para outra pessoa acompanhar só este veículo, por um tempo que você escolhe.</p>
        <div className="grid grid-cols-[5rem_1fr] gap-2">
          <label className="sr-only" htmlFor={`prazo-${vehicleId}`}>Quantidade</label>
          <input id={`prazo-${vehicleId}`} type="number" inputMode="numeric" min={1} max={99} value={linkValue} onChange={event => setLinkValue(Math.min(99, Math.max(1, Number(event.target.value) || 1)))} className="h-12 rounded-xl border border-line bg-surface px-3 text-base font-bold text-fg-1" />
          <label className="sr-only" htmlFor={`unidade-${vehicleId}`}>Unidade de tempo</label>
          <select id={`unidade-${vehicleId}`} value={linkUnit} onChange={event => setLinkUnit(event.target.value as DurationUnit)} className="h-12 rounded-xl border border-line bg-surface px-3 text-base font-bold text-fg-1">
            {DURATION_UNITS.map(unit => <option key={unit.value} value={unit.value}>{unit.many}</option>)}
          </select>
        </div>
        <p className="text-xs text-fg-2">O link valeria por {describeDuration(linkValue, linkUnit)}.</p>
        <button type="button" disabled className="flex h-12 w-full items-center justify-center rounded-xl bg-accent text-sm font-bold text-fg-on-accent disabled:opacity-40">Gerar link</button>
        <Notice>Falta o serviço que cria o link e o desliga no prazo. Os links públicos que existem hoje são só de ocorrências de segurança e a empresa é quem cria.</Notice>
      </Section>

      <Section icon={<Bell size={18} />} title="Alertas do veículo" summary={`${alertsOn} de ${ALERT_DEFINITIONS.length} escolhidos`}>
        <p className="text-xs leading-snug text-fg-2">Escolha de quais acontecimentos você quer ser avisado sobre este veículo.</p>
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
        <Notice>Suas escolhas ficam salvas neste aparelho. O servidor ainda não envia estes avisos por veículo: hoje só chegam os avisos do próprio aplicativo.</Notice>
      </Section>
    </div>
  );
};
