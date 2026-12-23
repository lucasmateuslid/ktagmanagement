import * as React from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Bell, Building2, CarFront, ChevronRight, LogOut, Map, MapPin, Menu, Moon, Package, Phone, ShieldCheck, Sun, UserRound,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Dock, type DockItem } from '../ui/fancy-dock';
import { Drawer } from './Drawer';
import { useNotification } from '../../contexts/NotificationContext';
import { buildTenantHref } from '../../utils/tenant';

/** Contador de avisos: mostra o número real até 99 e "99+" acima disso. */
export const badgeText = (count: number) => (count > 99 ? '99+' : String(count));

/** Cabeçalho do cliente no mobile: saudação grande, data em caixa alta e sino e menu em botões de 44 px. */
export function ClientHeader({ firstName, onOpenMenu }: { firstName?: string; onOpenMenu: () => void }) {
  const { unreadCount } = useNotification();
  const action = 'relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2 text-fg-1 transition-colors duration-quick active:bg-line';
  return (
    <header className="flex min-h-[72px] shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
      <div className="min-w-0">
        <h1 className="truncate text-xl font-bold leading-tight text-fg-1">Olá, {firstName}</h1>
        <p className="text-2xs font-semibold uppercase tracking-wider text-fg-2">
          {new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <NavLink
          to="/notificacoes"
          aria-label={unreadCount > 0 ? `Notificações, ${unreadCount} não lidas` : 'Notificações'}
          className={({ isActive }) => cn(action, isActive && 'border-accent bg-accent-soft text-accent')}
        >
          <Bell size={22} aria-hidden />
          {unreadCount > 0 && <span aria-hidden className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-2xs font-bold leading-none text-white ring-2 ring-surface">{badgeText(unreadCount)}</span>}
        </NavLink>
        <button type="button" aria-label="Abrir menu" onClick={onOpenMenu} className={action}><Menu size={22} aria-hidden /></button>
      </div>
    </header>
  );
}

/**
 * Navegação inferior do cliente: só Veículos, Mapa e Contato, em ícones sem nome embaixo (o nome fica para leitor de tela).
 * Avisos e Conta ficam no cabeçalho (sino e menu). O Mapa some no modo travado.
 */
export function ClientBottomNav({ isLockedMode }: { isLockedMode: boolean }) {
  const items: DockItem[] = [{ to: '/vehicles', label: 'Veículos', icon: <CarFront size={20} /> }];
  if (!isLockedMode) items.push({ to: '/map', label: 'Mapa', icon: <MapPin size={20} /> });
  items.push({ to: '/contato', label: 'Contato', icon: <Phone size={20} /> });
  return <Dock items={items} showLabels={false} />;
}

const rowClass =
  'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-fg-1 transition-colors duration-quick hover:bg-surface-2';

interface ClientMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isLockedMode: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLogout: () => void;
  isGlobalAdmin: boolean;
  otherTenants: string[];
  /** Quem está logado: aparece no topo do menu. */
  userName?: string;
  userEmail?: string;
  /** Atalho externo "Rastreamento": opcional, só aparece quando a empresa usa o módulo Envios. */
  showTrackingLink?: boolean;
}

/** Gaveta do cliente no mobile: veículos, mapa, contato, avisos, conta, tema, troca de ambiente e sair. */
export function ClientMenuDrawer({
  open, onOpenChange, isLockedMode, theme, onToggleTheme, onLogout, isGlobalAdmin, otherTenants, showTrackingLink = false, userName, userEmail,
}: ClientMenuProps) {
  const { unreadCount } = useNotification();
  const close = () => onOpenChange(false);
  const locked = (Icon: typeof Map, label: string) => (
    <span aria-disabled="true" className={cn(rowClass, 'cursor-not-allowed text-fg-3 line-through hover:bg-transparent')}>
      <Icon size={18} aria-hidden /> {label}
    </span>
  );
  return (
    <Drawer open={open} onOpenChange={onOpenChange} title="Menu" side="right" className="p-4">
      <div className="flex items-center gap-3 px-3 pb-4 pt-1">
        <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-base font-bold text-accent">{(userName || '?').trim().charAt(0).toUpperCase()}</span>
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-fg-1">{userName || 'Menu'}</h2>
          {userEmail && <p className="truncate text-caption text-fg-2">{userEmail}</p>}
        </div>
      </div>
      <nav aria-label="Menu do cliente" className="flex-1 space-y-1 overflow-y-auto">
        <Link to="/vehicles" onClick={close} className={rowClass}><CarFront size={18} aria-hidden /> Meus veículos</Link>
        {isLockedMode ? locked(Map, 'Mapa ao vivo') : (
          <Link to="/map" onClick={close} className={rowClass}><Map size={18} aria-hidden /> Mapa ao vivo</Link>
        )}
        <Link to="/contato" onClick={close} className={rowClass}><Phone size={18} aria-hidden /> Contato</Link>
        <Link to="/notificacoes" onClick={close} className={rowClass} aria-label={unreadCount > 0 ? `Avisos, ${unreadCount} não lidas` : 'Avisos'}>
          <Bell size={18} aria-hidden /> Avisos
          {unreadCount > 0 && <span aria-hidden className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-2xs font-bold leading-none text-white">{badgeText(unreadCount)}</span>}
        </Link>
        {isLockedMode ? locked(UserRound, 'Conta') : (
          <Link to="/settings" onClick={close} className={rowClass}><UserRound size={18} aria-hidden /> Conta</Link>
        )}
        <button type="button" onClick={() => { onToggleTheme(); close(); }} className={cn(rowClass, 'text-left')}>
          {theme === 'dark' ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
          {theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
        </button>
        {showTrackingLink && (
          <a href="https://www.siterastreio.com.br/" target="_blank" rel="noreferrer" className={rowClass}>
            <Package size={18} aria-hidden /> Rastreamento
          </a>
        )}
        {(isGlobalAdmin || otherTenants.length > 0) && (
          <div className="pt-3">
            <p className="px-3 pb-1 text-caption text-fg-2">Trocar ambiente</p>
            {isGlobalAdmin && (
              <a href={buildTenantHref('admin')} className={rowClass}>
                <ShieldCheck size={18} aria-hidden /> Painel da plataforma <ChevronRight size={14} aria-hidden className="ml-auto text-fg-3" />
              </a>
            )}
            {otherTenants.map((id) => (
              <a key={id} href={buildTenantHref(id)} className={rowClass}>
                <Building2 size={18} aria-hidden /> <span className="truncate">{id}</span>
                <ChevronRight size={14} aria-hidden className="ml-auto text-fg-3" />
              </a>
            ))}
          </div>
        )}
      </nav>
      <button type="button" onClick={onLogout} className={cn(rowClass, 'mt-2 text-danger hover:bg-danger-soft')}>
        <LogOut size={18} aria-hidden /> Sair
      </button>
    </Drawer>
  );
}
