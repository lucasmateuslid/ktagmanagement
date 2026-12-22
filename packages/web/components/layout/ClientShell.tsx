import * as React from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Bell, Building2, CarFront, ChevronRight, LogOut, Map, MapPin, Menu, Moon, Package, Phone, Settings, ShieldCheck, Sun, UserRound,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { IconButton } from '../ui/icon-button';
import { BottomNav, type BottomNavItem } from '../ui/bottom-nav';
import { Drawer } from './Drawer';
import { useNotification } from '../../contexts/NotificationContext';
import { buildTenantHref } from '../../utils/tenant';

/** Cabeçalho do cliente no mobile (saudação + sino + menu). */
export function ClientHeader({ firstName, onOpenMenu }: { firstName?: string; onOpenMenu: () => void }) {
  const { unreadCount } = useNotification();
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4">
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold text-fg-1">Olá, {firstName}</h1>
        <p className="text-caption text-fg-2">
          {new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <NavLink
          to="/notificacoes"
          aria-label={unreadCount > 0 ? `Notificações, ${unreadCount} não lidas` : 'Notificações'}
          className={({ isActive }) => cn('relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-quick active:bg-surface-2', isActive ? 'bg-accent-soft text-accent' : 'text-fg-1')}
        >
          <Bell size={20} aria-hidden />
          {unreadCount > 0 && <span aria-hidden className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-2xs font-bold leading-none text-fg-on-accent ring-2 ring-surface">{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </NavLink>
        <IconButton aria-label="Abrir menu" icon={<Menu size={20} aria-hidden />} onClick={onOpenMenu} />
      </div>
    </header>
  );
}

/**
 * Navegação inferior do cliente: Veículos, Mapa, Contato e Conta (Mapa some no modo travado).
 * "Alertas" fica de fora até haver algo útil para mostrar ali.
 */
export function ClientBottomNav({ isLockedMode, onOpenMenu }: { isLockedMode: boolean; onOpenMenu: () => void }) {
  const items: BottomNavItem[] = [{ to: '/vehicles', label: 'Frota', icon: <CarFront size={22} /> }];
  if (!isLockedMode) items.push({ to: '/map', label: 'Mapa', icon: <MapPin size={22} /> });
  items.push({ to: '/contato', label: 'Contato', icon: <Phone size={22} /> });
  items.push({ onClick: onOpenMenu, label: 'Conta', icon: <UserRound size={22} /> });
  return <BottomNav items={items} />;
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

/** Gaveta do cliente no mobile (rota rápida, tema, troca de ambiente e sair). */
export function ClientMenuDrawer({
  open, onOpenChange, isLockedMode, theme, onToggleTheme, onLogout, isGlobalAdmin, otherTenants, showTrackingLink = false, userName, userEmail,
}: ClientMenuProps) {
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
        {isLockedMode ? locked(Settings, 'Configurações') : (
          <Link to="/settings" onClick={close} className={rowClass}><Settings size={18} aria-hidden /> Configurações</Link>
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
