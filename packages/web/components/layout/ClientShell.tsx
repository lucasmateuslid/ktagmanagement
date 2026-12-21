import * as React from 'react';
import { Link } from 'react-router-dom';
import {
  Building2, CarFront, ChevronRight, LogOut, Map, MapPin, Menu, Moon, Package, Settings, ShieldCheck, Sun,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { IconButton } from '../ui/icon-button';
import { BottomNav, type BottomNavItem } from '../ui/bottom-nav';
import { Drawer } from './Drawer';
import { NotificationsPanel } from './NotificationsPanel';
import { buildTenantHref } from '../../utils/tenant';

/** Cabeçalho do cliente no mobile (saudação + sino + menu). */
export function ClientHeader({ firstName, onOpenMenu }: { firstName?: string; onOpenMenu: () => void }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4">
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold text-fg-1">Olá, {firstName}</h1>
        <p className="text-caption text-fg-2">
          {new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <NotificationsPanel />
        <IconButton aria-label="Abrir menu" icon={<Menu size={20} aria-hidden />} onClick={onOpenMenu} />
      </div>
    </header>
  );
}

/** Navegação inferior do cliente: Frota e Mapa (Mapa some no modo travado). */
export function ClientBottomNav({ isLockedMode }: { isLockedMode: boolean }) {
  const items: BottomNavItem[] = [{ to: '/vehicles', label: 'Frota', icon: <CarFront size={20} /> }];
  if (!isLockedMode) items.push({ to: '/map', label: 'Mapa', icon: <MapPin size={20} /> });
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
  /** Atalho externo "Rastreamento": opcional, só aparece quando a empresa usa o módulo Envios. */
  showTrackingLink?: boolean;
}

/** Gaveta do cliente no mobile (rota rápida, tema, troca de ambiente e sair). */
export function ClientMenuDrawer({
  open, onOpenChange, isLockedMode, theme, onToggleTheme, onLogout, isGlobalAdmin, otherTenants, showTrackingLink = false,
}: ClientMenuProps) {
  const close = () => onOpenChange(false);
  const locked = (Icon: typeof Map, label: string) => (
    <span aria-disabled="true" className={cn(rowClass, 'cursor-not-allowed text-fg-3 line-through hover:bg-transparent')}>
      <Icon size={18} aria-hidden /> {label}
    </span>
  );
  return (
    <Drawer open={open} onOpenChange={onOpenChange} title="Menu" side="right" className="p-4">
      <h2 className="px-3 pb-3 pt-1 text-lg font-semibold text-fg-1">Menu</h2>
      <nav aria-label="Menu do cliente" className="flex-1 space-y-1 overflow-y-auto">
        <Link to="/vehicles" onClick={close} className={rowClass}><CarFront size={18} aria-hidden /> Minha frota</Link>
        {isLockedMode ? locked(Map, 'Mapa ao vivo') : (
          <Link to="/map" onClick={close} className={rowClass}><Map size={18} aria-hidden /> Mapa ao vivo</Link>
        )}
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
