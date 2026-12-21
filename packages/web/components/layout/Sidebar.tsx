import * as React from 'react';
import { ChevronsLeft, ChevronsRight, ExternalLink, LogOut, Settings } from 'lucide-react';
import { IconButton } from '../ui/icon-button';
import { cn } from '../../lib/utils';
import { NavGroup, NavLinkItem } from './nav';
import { isPathActive, type MenuSection } from './menu';

const LOCK_REASON = 'Acesso bloqueado pendente de resolução K-TAG';

export function roleLabel(role?: string): string | null {
  switch (role) {
    case 'admin': return 'Administrador';
    case 'moderator': return 'Moderador';
    case 'client': return null;
    default: return 'Usuário';
  }
}

interface SidebarContentProps {
  sections: MenuSection[];
  pathname: string;
  collapsed?: boolean;
  isLockedMode: boolean;
  user?: { name?: string; email?: string; avatarUrl?: string; role?: string } | null;
  onNavigate?: () => void;
  onLogout: () => void;
  /** Presente só na sidebar fixa (desktop): mostra o botão Recolher. */
  onToggleCollapsed?: () => void;
  /** Dentro da gaveta: reserva espaço para o botão de fechar. */
  inDrawer?: boolean;
  /** Atalho externo "Rastreamento": opcional, só aparece quando a empresa usa o módulo Envios. */
  showTrackingLink?: boolean;
}

/** Conteúdo do menu lateral (compartilhado entre a sidebar fixa e a gaveta mobile). */
export function SidebarContent({
  sections, pathname, collapsed = false, isLockedMode, user, onNavigate, onLogout, onToggleCollapsed, inDrawer, showTrackingLink = false,
}: SidebarContentProps) {
  const role = roleLabel(user?.role);
  const footerItem =
    'flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-quick ease-smooth-out';

  return (
    <>
      <div className={cn('flex items-center gap-3 border-b border-line px-4 py-4', collapsed && 'justify-center px-2', inDrawer && 'pr-14')}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-surface-2 text-sm font-semibold text-fg-1">
          {user?.avatarUrl ? (
            <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            (user?.name?.charAt(0) || 'U').toUpperCase()
          )}
        </span>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-fg-1">{user?.name}</p>
            <p className="truncate text-caption text-fg-2">{user?.email}</p>
            {role && <p className="text-caption text-fg-2">{role}</p>}
          </div>
        )}
      </div>

      <nav aria-label="Menu principal" className="custom-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {sections.map((section) => (
          <NavGroup
            key={section.title}
            title={section.title}
            collapsed={collapsed}
            hasActive={section.items.some((i) => isPathActive(pathname, i.path))}
          >
            {section.items.map((item) => (
              <NavLinkItem
                key={item.path}
                to={item.path}
                label={item.label}
                icon={item.icon}
                active={isPathActive(pathname, item.path)}
                collapsed={collapsed}
                disabled={item.disabled}
                disabledReason={LOCK_REASON}
                onNavigate={onNavigate}
              />
            ))}
          </NavGroup>
        ))}
      </nav>

      <div className="space-y-1 border-t border-line p-3">
        <NavLinkItem
          to="/settings"
          label="Preferências"
          icon={Settings}
          active={isPathActive(pathname, '/settings')}
          collapsed={collapsed}
          disabled={isLockedMode}
          disabledReason={LOCK_REASON}
          onNavigate={onNavigate}
        />
        {showTrackingLink && (
          <a
            href="https://www.siterastreio.com.br/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={collapsed ? 'Rastreamento (abre em nova aba)' : undefined}
            title={collapsed ? 'Rastreamento' : undefined}
            className={cn(footerItem, 'text-fg-2 hover:bg-surface-2 hover:text-fg-1', collapsed && 'justify-center px-0')}
          >
            <ExternalLink size={18} aria-hidden className="shrink-0" />
            {!collapsed && <span>Rastreamento</span>}
          </a>
        )}
        <div className={cn('flex gap-1', collapsed && 'flex-col')}>
          <button
            type="button"
            onClick={onLogout}
            aria-label={collapsed ? 'Sair' : undefined}
            title={collapsed ? 'Sair' : undefined}
            className={cn(footerItem, 'flex-1 text-danger hover:bg-danger-soft', collapsed && 'justify-center px-0')}
          >
            <LogOut size={18} aria-hidden className="shrink-0" />
            {!collapsed && <span>Sair</span>}
          </button>
          {onToggleCollapsed && (
            <IconButton
              aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Expandir menu' : 'Recolher menu'}
              onClick={onToggleCollapsed}
              icon={collapsed ? <ChevronsRight size={18} aria-hidden /> : <ChevronsLeft size={18} aria-hidden />}
              className={cn('text-fg-2', collapsed && 'w-full')}
            />
          )}
        </div>
      </div>
    </>
  );
}

interface DesktopSidebarProps extends SidebarContentProps {
  collapsed: boolean;
}

/** Sidebar fixa (≥ lg). Em telas menores o mesmo conteúdo abre numa gaveta (Drawer). */
export function DesktopSidebar(props: DesktopSidebarProps) {
  return (
    <aside
      className={cn(
        'hidden shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-fast ease-smooth-out print:hidden lg:flex',
        props.collapsed ? 'w-20' : 'w-72',
      )}
    >
      <SidebarContent {...props} />
    </aside>
  );
}
