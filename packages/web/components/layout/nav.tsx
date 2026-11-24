import * as React from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

interface NavLinkItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  /** Só ícone (sidebar recolhida): o rótulo vira aria-label/title. */
  collapsed?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onNavigate?: () => void;
}

const itemBase =
  'flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-quick ease-smooth-out';

/** Item de menu (sidebar do tenant e do admin): 40 px, sentence case, `aria-current` no ativo. */
export function NavLinkItem({ to, label, icon: Icon, active, collapsed, disabled, disabledReason, onNavigate }: NavLinkItemProps) {
  if (disabled) {
    return (
      <span
        aria-disabled="true"
        title={disabledReason || label}
        className={cn(itemBase, 'cursor-not-allowed text-fg-3 line-through', collapsed && 'justify-center px-0')}
      >
        <Icon size={18} aria-hidden className="shrink-0" />
        {collapsed ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
      </span>
    );
  }
  return (
    <Link
      to={to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        itemBase,
        collapsed && 'justify-center px-0',
        active ? 'bg-accent-soft font-semibold text-fg-1' : 'font-medium text-fg-2 hover:bg-surface-2 hover:text-fg-1',
      )}
    >
      <Icon size={18} aria-hidden className="shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
    </Link>
  );
}

interface NavGroupProps {
  title: string;
  /** Sidebar recolhida: mostra só os itens, sem título. */
  collapsed?: boolean;
  /** Força abrir (ex.: grupo com item ativo). */
  hasActive?: boolean;
  children: React.ReactNode;
}

/** Grupo de menu com alternador de 40 px (`aria-expanded`) e título em caption discreto. */
export function NavGroup({ title, collapsed, hasActive, children }: NavGroupProps) {
  const [open, setOpen] = React.useState(true);
  const id = React.useId();
  // Grupo com item ativo nunca fica fechado (o usuário não perde o contexto).
  const shown = open || !!hasActive;

  if (collapsed) {
    return <div className="space-y-1 border-t border-line pt-2 first:border-t-0 first:pt-0">{children}</div>;
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!shown)}
        aria-expanded={shown}
        aria-controls={id}
        className="flex h-10 w-full items-center justify-between rounded-xl px-3 text-caption font-medium text-fg-2 transition-colors duration-quick hover:text-fg-1"
      >
        <span>{title}</span>
        <ChevronDown
          size={14}
          aria-hidden
          className={cn('transition-transform duration-quick ease-smooth-out', !shown && '-rotate-90')}
        />
      </button>
      {shown && (
        <div id={id} className="space-y-1">
          {children}
        </div>
      )}
    </div>
  );
}
