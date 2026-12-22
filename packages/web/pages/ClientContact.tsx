import React, { useEffect, useState } from 'react';
import { Clock3, Globe, Mail, MessageCircle, Phone, Siren } from 'lucide-react';
import { storage } from '../services/storage';
import { contactLinks, type ContactKind, type SupportContact } from './livemap/utils/clientPanel';

const META: Record<ContactKind, { icon: React.ReactNode; hint: string }> = {
  phone: { icon: <Phone size={20} aria-hidden />, hint: 'Toque para ligar' },
  emergency: { icon: <Siren size={20} aria-hidden />, hint: 'Para urgências, como roubo ou furto' },
  whatsapp: { icon: <MessageCircle size={20} aria-hidden />, hint: 'Conversar pelo WhatsApp' },
  email: { icon: <Mail size={20} aria-hidden />, hint: 'Enviar um e-mail' },
  site: { icon: <Globe size={20} aria-hidden />, hint: 'Abrir o site' },
};

/** Aba Contato do cliente: só mostra os canais que a empresa cadastrou em Configurações. */
export const ClientContact = () => {
  const [contact, setContact] = useState<SupportContact | null | undefined>(undefined);
  useEffect(() => {
    let mounted = true;
    storage.getPublicSettings().then(settings => { if (mounted) setContact(settings?.supportContact || null); }).catch(() => { if (mounted) setContact(null); });
    return () => { mounted = false; };
  }, []);

  const links = contactLinks(contact);
  const callLinks = links.filter(link => link.kind === 'phone' || link.kind === 'emergency');
  const otherLinks = links.filter(link => link.kind !== 'phone' && link.kind !== 'emergency');
  return (
    <div className="mx-auto max-w-lg space-y-4 pt-2">
      <div>
        <h1 className="text-xl font-black tracking-tight text-fg-1">Fale com a gente</h1>
        <p className="mt-1 text-sm text-fg-2">Dúvidas sobre o seu veículo, o rastreador ou o aplicativo? Escolha como prefere falar.</p>
      </div>

      {contact === undefined && <p className="py-10 text-center text-sm text-fg-3">Carregando…</p>}

      {contact !== undefined && links.length === 0 && (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-fg-2">A empresa ainda não cadastrou os contatos. Fale com o seu atendente de sempre.</p>
      )}

      {callLinks.length > 0 && (
        <ul className={`grid gap-3 ${callLinks.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {callLinks.map(link => {
            const emergency = link.kind === 'emergency';
            return (
              <li key={link.kind}>
                <a
                  href={link.href}
                  className={`group flex h-full min-h-40 flex-col items-start justify-between rounded-2xl p-4 shadow-sm transition-transform duration-quick active:scale-[0.97] motion-reduce:transition-none ${emergency ? 'bg-danger text-white' : 'bg-accent text-fg-on-accent'}`}
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 transition-transform duration-quick group-active:-rotate-12 motion-reduce:transition-none">{META[link.kind].icon}</span>
                  <span>
                    <span className="block text-base font-black leading-tight">{link.label}</span>
                    <span className="mt-0.5 block text-sm font-semibold opacity-90">{link.value}</span>
                    {emergency && <span className="mt-1 block text-2xs opacity-80">{META[link.kind].hint}</span>}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <ul className="space-y-3">
        {otherLinks.map(link => (
          <li key={link.kind}>
            <a
              href={link.href}
              {...(link.kind === 'whatsapp' || link.kind === 'site' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className="flex min-h-16 items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-sm transition-colors duration-quick active:bg-surface-2"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">{META[link.kind].icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-fg-1">{link.label}</span>
                <span className="block truncate text-sm text-fg-2">{link.value}</span>
                <span className="block text-xs text-fg-3">{META[link.kind].hint}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>

      {contact?.hours && links.length > 0 && (
        <p className="flex items-center gap-2 px-1 text-sm text-fg-2"><Clock3 size={16} aria-hidden />{contact.hours}</p>
      )}
    </div>
  );
};
