import * as React from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '../../lib/utils';

interface BaseItem {
  label: string;
  icon: React.ReactNode;
}

interface LinkItem extends BaseItem {
  to: string;
  end?: boolean;
  onClick?: never;
  active?: never;
}

interface ActionItem extends BaseItem {
  onClick: () => void;
  active?: boolean;
  to?: never;
  end?: never;
}

export type BottomNavItem = LinkItem | ActionItem;

interface BottomNavProps {
  items: BottomNavItem[];
  className?: string;
}

/**
 * Navegação inferior estilo app mobile, visível apenas em telas pequenas.
 * Aceita items NavLink (`to`) ou de ação (`onClick`). Inclui safe-area-inset.
 */
export function BottomNav({ items, className }: BottomNavProps) {
  const cols: Record<number, string> = {
    1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5',
  };
  return (
    <nav
      className={cn(
        'md:hidden fixed inset-x-0 bottom-0 z-sticky',
        'border-t border-line bg-surface',
        'pb-[env(safe-area-inset-bottom)]',
        className,
      )}
      aria-label="Navegação principal"
    >
      <ul className={cn('grid', cols[items.length] || 'grid-cols-5')}>
        {items.map((item, i) =>
          'to' in item && item.to !== undefined ? (
            <LinkBottomItem key={`${item.to}-${i}`} item={item} />
          ) : (
            <ActionBottomItem key={`act-${item.label}-${i}`} item={item as ActionItem} />
          ),
        )}
      </ul>
    </nav>
  );
}

const LinkBottomItem = ({ item }: { item: LinkItem }) => (
  <li>
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'group relative flex min-h-14 flex-col items-center justify-center gap-0.5 py-2 transition-colors duration-quick',
          isActive ? 'text-accent' : 'text-fg-2 hover:text-fg-1',
        )
      }
    >
      {({ isActive }) => <Inner active={isActive} label={item.label} icon={item.icon} />}
    </NavLink>
  </li>
);

const ActionBottomItem = ({ item }: { item: ActionItem }) => (
  <li>
    <button
      type="button"
      onClick={item.onClick}
      className={cn(
        'group relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 py-2 transition-colors duration-quick',
        item.active ? 'text-accent' : 'text-fg-2 hover:text-fg-1',
      )}
    >
      <Inner active={!!item.active} label={item.label} icon={item.icon} />
    </button>
  </li>
);

const Inner = ({ active, label, icon }: { active: boolean; label: string; icon: React.ReactNode }) => (
  <>
    <span aria-hidden>{icon}</span>
    <span className={cn('text-2xs', active ? 'font-semibold' : 'font-medium')}>{label}</span>
  </>
);
