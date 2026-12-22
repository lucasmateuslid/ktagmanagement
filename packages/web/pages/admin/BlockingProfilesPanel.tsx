import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { authenticatedFetch } from '../../services/authenticatedFetch';
import {
  STATUS_LABEL, filterModels, formFromProfile, formToBody, isSavedDraft, profileStatus, trackersText,
  type ModelRow, type ProfileFilter, type ProfileForm, type ProfileStatus,
} from './blockingProfiles';

const API = '/api/admin/integrations/traccar/blocking-profiles';
const BADGE: Record<ProfileStatus, string> = { approved: 'bg-emerald-500/15 text-emerald-300', draft: 'bg-amber-500/15 text-amber-300', none: 'bg-white/5 text-zinc-400' };
const FILTERS: Array<[ProfileFilter, string]> = [['all', 'Todos'], ['approved', 'Homologados'], ['draft', 'Rascunhos'], ['none', 'Sem perfil']];
const when = (value?: number | null) => (value ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(url, init);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Falha na requisição.');
  return payload.data as T;
}

/** Perfis de bloqueio por modelo: escolher o modelo na lista, salvar como rascunho e homologar em um segundo passo. */
export function BlockingProfilesPanel() {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [orphans, setOrphans] = useState<ModelRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ProfileFilter>('all');
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState<ProfileForm>(formFromProfile(null));
  const [types, setTypes] = useState<{ source: string; types: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await call<{ models: ModelRow[]; orphans: ModelRow[] }>(`${API}/models`);
      setModels(data.models); setOrphans(data.orphans);
    } catch (error: any) { setMessage({ tone: 'bad', text: error.message || 'Não foi possível carregar os modelos.' }); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const selected = useMemo(() => models.find(model => model.modelId === selectedId) || orphans.find(model => model.modelId === selectedId) || null, [models, orphans, selectedId]);
  const visible = useMemo(() => filterModels(models, query, filter), [models, query, filter]);

  const select = (row: ModelRow) => {
    setSelectedId(row.modelId); setForm(formFromProfile(row.profile)); setMessage(null); setTypes(null);
    if (row.protocol) call<{ source: string; types: string[] }>(`${API}/commands?protocol=${encodeURIComponent(row.protocol)}`).then(setTypes).catch(() => setTypes(null));
  };

  const save = async (approved: boolean, successText: string) => {
    if (!selected) return;
    setBusy(true); setMessage(null);
    try {
      await call(`${API}/${encodeURIComponent(selected.modelId)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formToBody(form, approved)) });
      await load();
      setMessage({ tone: 'ok', text: successText });
    } catch (error: any) { setMessage({ tone: 'bad', text: error.message || 'Falha ao salvar.' }); }
    finally { setBusy(false); }
  };
  const approve = async () => {
    if (!selected) return;
    const count = selected.trackers;
    const scope = count === 0 ? 'Nenhum rastreador usa este modelo ainda; todos os próximos também terão bloqueio.' : `Isto libera o bloqueio para os ${trackersText(count)} deste modelo, em todas as empresas.`;
    if (!window.confirm(`Homologar ${selected.manufacturer} ${selected.name}?\n\n${scope}\n\nConfirme que você testou bloquear e desbloquear em um equipamento físico deste modelo, instalado em um veículo.`)) return;
    await save(true, 'Modelo homologado. O bloqueio já vale para todos os equipamentos dele.');
  };
  const remove = async (row: ModelRow) => {
    if (!window.confirm(`Remover o perfil "${row.modelId}"? Ele não corresponde a nenhum modelo do catálogo. Esta ação não pode ser desfeita.`)) return;
    setBusy(true); setMessage(null);
    try { await call(`${API}/${encodeURIComponent(row.modelId)}`, { method: 'DELETE' }); if (selectedId === row.modelId) setSelectedId(''); await load(); setMessage({ tone: 'ok', text: 'Perfil removido.' }); }
    catch (error: any) { setMessage({ tone: 'bad', text: error.message || 'Não foi possível remover.' }); }
    finally { setBusy(false); }
  };

  const status = selected ? profileStatus(selected) : 'none';
  const saved = selected ? isSavedDraft(form, selected.profile) : false;
  const options = (current: string) => [...new Set([current, ...(types?.types || [])])].filter(Boolean);
  const field = 'w-full rounded-xl bg-zinc-900 p-2.5 text-sm';

  return <section aria-label="Perfis de bloqueio por modelo" className="space-y-4 rounded-3xl border border-white/10 p-5">
    <div>
      <h2 className="font-bold">Perfis de bloqueio por modelo</h2>
      <p className="mt-1 text-xs text-zinc-500">A homologação vale para todos os rastreadores do modelo, em todas as empresas. Escolha o modelo, salve os comandos como rascunho e só então homologue, depois de testar bloquear e desbloquear em um equipamento físico.</p>
    </div>
    {message && <p role="status" className={`rounded-xl px-3 py-2 text-xs ${message.tone === 'ok' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-red-500/10 text-red-300'}`}>{message.text}</p>}

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-2">
        <input aria-label="Buscar modelo" placeholder="Buscar fabricante, modelo ou protocolo" value={query} onChange={event => setQuery(event.target.value)} className={field} />
        <div className="flex flex-wrap gap-1.5">{FILTERS.map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)} className={`rounded-full border px-3 py-1 text-xs font-bold ${filter === key ? 'border-amber-500 bg-amber-500/15 text-amber-300' : 'border-white/10 text-zinc-400'}`}>{label}</button>)}</div>
        <ul className="max-h-96 space-y-1 overflow-y-auto pr-1">
          {loading && <li className="p-3 text-xs text-zinc-500">Carregando modelos…</li>}
          {!loading && visible.length === 0 && <li className="p-3 text-xs text-zinc-500">Nenhum modelo encontrado.</li>}
          {visible.map(row => <li key={row.modelId}><button type="button" onClick={() => select(row)} aria-current={selectedId === row.modelId} className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left ${selectedId === row.modelId ? 'border-amber-500/60 bg-amber-500/5' : 'border-white/10'}`}>
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{row.manufacturer} {row.name}</span><span className="block truncate text-[11px] text-zinc-500">{row.protocol || 'protocolo não informado'} · {trackersText(row.trackers)}</span></span>
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${BADGE[profileStatus(row)]}`}>{STATUS_LABEL[profileStatus(row)]}</span>
          </button></li>)}
        </ul>
      </div>

      <div className="rounded-2xl border border-white/10 p-4">
        {!selected && <p className="text-xs text-zinc-500">Escolha um modelo na lista para ver e editar o perfil de bloqueio.</p>}
        {selected && <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><h3 className="truncate text-sm font-bold">{selected.manufacturer} {selected.name}</h3><p className="truncate font-mono text-[11px] text-zinc-500">{selected.modelId}</p></div>
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${BADGE[status]}`}>{STATUS_LABEL[status]}</span>
          </div>
          {selected.profile?.approved && selected.profile.verifiedAt && <p className="text-[11px] text-zinc-500">Homologado em {when(selected.profile.verifiedAt)}. Vale para {trackersText(selected.trackers)}.</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-[11px] text-zinc-400">Comando de bloqueio<select value={form.blockType} onChange={event => setForm({ ...form, blockType: event.target.value })} className={field}>{options(form.blockType).map(type => <option key={type}>{type}</option>)}</select></label>
            <label className="space-y-1 text-[11px] text-zinc-400">Comando de desbloqueio<select value={form.unblockType} onChange={event => setForm({ ...form, unblockType: event.target.value })} className={field}>{options(form.unblockType).map(type => <option key={type}>{type}</option>)}</select></label>
          </div>
          <p className="text-[11px] text-zinc-500">{types ? (types.source === 'traccar' ? `Comandos que o Traccar oferece para o protocolo ${selected.protocol}.` : 'Não foi possível consultar o Traccar agora; mostrando os comandos de bloqueio mais comuns.') : selected.protocol ? 'Consultando o Traccar…' : 'Modelo sem protocolo: digite apenas comandos que o equipamento aceita.'}</p>
          <details className="rounded-xl bg-white/5 p-3 text-[11px] text-zinc-400"><summary className="cursor-pointer font-bold">Atributos avançados (JSON)</summary>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <input aria-label="Atributos do bloqueio em JSON" value={form.blockAttributes} onChange={event => setForm({ ...form, blockAttributes: event.target.value })} className={`${field} font-mono text-xs`} />
              <input aria-label="Atributos do desbloqueio em JSON" value={form.unblockAttributes} onChange={event => setForm({ ...form, unblockAttributes: event.target.value })} className={`${field} font-mono text-xs`} />
            </div></details>
          <div className="space-y-2 border-t border-white/10 pt-3">
            <p className="text-[11px] text-zinc-500"><b className="text-zinc-300">1.</b> Salve os comandos como rascunho. <b className="text-zinc-300">2.</b> Teste no equipamento físico. <b className="text-zinc-300">3.</b> Homologue.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void save(false, status === 'approved' ? 'Homologação desativada e comandos salvos.' : 'Rascunho salvo.')} className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold disabled:opacity-40">{status === 'approved' ? 'Desativar homologação e salvar' : 'Salvar rascunho'}</button>
              {status !== 'approved' && <button type="button" disabled={busy || !saved} onClick={() => void approve()} className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-black disabled:opacity-40">Homologar modelo</button>}
            </div>
            {status !== 'approved' && !saved && <p className="text-[11px] text-zinc-500">{selected.profile ? 'Você alterou os comandos: salve o rascunho de novo para poder homologar.' : 'Salve o rascunho primeiro: só dá para homologar o que já está salvo.'}</p>}
          </div>
        </div>}
      </div>
    </div>

    {orphans.length > 0 && <div className="space-y-2 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
      <h3 className="text-xs font-bold text-amber-300">Perfis sem modelo no catálogo ({orphans.length})</h3>
      <p className="text-[11px] text-zinc-500">O ID destes perfis não é de nenhum modelo. Eles não liberam bloqueio por modelo e costumam ser criados com o ID errado (por exemplo, um IMEI).</p>
      <ul className="space-y-1">{orphans.map(row => <li key={row.modelId} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2">
        <span className="min-w-0"><span className="block truncate font-mono text-xs">{row.modelId}</span><span className="text-[11px] text-zinc-500">{STATUS_LABEL[profileStatus(row)]} · {trackersText(row.trackers)}</span></span>
        <button type="button" disabled={busy} onClick={() => void remove(row)} className="shrink-0 rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-bold text-red-300 disabled:opacity-40">Remover</button>
      </li>)}</ul>
    </div>}
  </section>;
}
