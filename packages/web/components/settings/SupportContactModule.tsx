import React, { useEffect, useState } from 'react';
import { Phone, Save } from 'lucide-react';
import type { AppSettings } from '../../types';
import { storage } from '../../services/storage';
import { useNotification } from '../../contexts/NotificationContext';
import { contactLinks, type SupportContact } from '../../pages/livemap/utils/clientPanel';

const FIELDS: Array<{ key: keyof SupportContact; label: string; placeholder: string; type?: string }> = [
  { key: 'phone', label: 'Telefone comercial', placeholder: '(84) 3000-0000', type: 'tel' },
  { key: 'emergencyPhone', label: 'Telefone de emergência', placeholder: '(84) 99999-1111', type: 'tel' },
  { key: 'whatsapp', label: 'WhatsApp', placeholder: '(84) 99999-0000', type: 'tel' },
  { key: 'email', label: 'E-mail', placeholder: 'suporte@suaempresa.com.br', type: 'email' },
  { key: 'site', label: 'Site', placeholder: 'suaempresa.com.br', type: 'url' },
  { key: 'hours', label: 'Horário de atendimento', placeholder: 'Seg a sex, 8h às 18h' },
];

/** Contato que o cliente final vê na aba Contato do aplicativo. */
export const SupportContactModule = () => {
  const { addNotification } = useNotification();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [contact, setContact] = useState<SupportContact>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    storage.getSettings().then(loaded => { setSettings(loaded || ({} as AppSettings)); setContact(loaded?.supportContact || {}); });
  }, []);

  const shown = contactLinks(contact).length;
  const save = async () => {
    if (!settings || saving) return;
    setSaving(true);
    try {
      const clean = Object.fromEntries(Object.entries(contact).map(([key, value]) => [key, String(value || '').trim()]).filter(([, value]) => value)) as SupportContact;
      await storage.saveSettings({ ...settings, supportContact: clean });
      setContact(clean);
      addNotification('success', 'Contato salvo', 'O cliente já vê estes dados na aba Contato.');
    } catch (error) {
      addNotification('error', 'Não foi possível salvar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-20">
      <section className="rounded-3xl border border-line bg-surface p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent"><Phone size={20} /></div>
          <div>
            <h2 className="text-lg font-black tracking-tight text-fg-1">Contato para clientes</h2>
            <p className="text-xs font-medium text-fg-2">Preencha só o que a empresa atende. O que ficar em branco não aparece para o cliente.</p>
          </div>
        </div>
        <div className="space-y-4">
          {FIELDS.map(field => (
            <label key={field.key} className="block space-y-1.5">
              <span className="text-2xs font-black uppercase tracking-wider text-fg-2">{field.label}</span>
              <input
                type={field.type || 'text'}
                value={contact[field.key] || ''}
                onChange={event => setContact(current => ({ ...current, [field.key]: event.target.value }))}
                placeholder={field.placeholder}
                className="w-full rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm font-medium text-fg-1 outline-none focus-visible:border-accent"
              />
            </label>
          ))}
        </div>
        <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-fg-2">{shown === 0 ? 'Nenhum contato válido ainda: a aba Contato fica vazia.' : `${shown} ${shown === 1 ? 'forma de contato aparece' : 'formas de contato aparecem'} para o cliente.`}</p>
          <button type="button" onClick={save} disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-bold text-fg-on-accent disabled:opacity-50"><Save size={16} />{saving ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </section>
    </div>
  );
};
