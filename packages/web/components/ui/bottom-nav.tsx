import * as React from 'react';
import { NavLink, matchPath, useLocation } from 'react-router-dom';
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
  const { pathname } = useLocation();
  const activeIndex = items.findIndex((item) =>
    'to' in item && item.to !== undefined ? Boolean(matchPath({ path: item.to, end: item.end ?? false }, pathname)) : Boolean(item.active),
  );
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
      <div className="relative">
        {/* Marcador que desliza até a aba ativa (some quando nenhuma aba está ativa). */}
        <span
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 flex justify-center transition-[transform,opacity] duration-fast ease-smooth-out motion-reduce:transition-none"
          style={{ width: `${100 / items.length}%`, transform: `translateX(${Math.max(activeIndex, 0) * 100}%)`, opacity: activeIndex < 0 ? 0 : 1 }}
        >
          <span className="mt-1 h-8 w-16 rounded-full bg-accent-soft" />
        </span>
        <ul className={cn('relative grid', cols[items.length] || 'grid-cols-5')}>
          {items.map((item, i) =>
            'to' in item && item.to !== undefined ? (
              <LinkBottomItem key={`${item.to}-${i}`} item={item} />
            ) : (
              <ActionBottomItem key={`act-${item.label}-${i}`} item={item as ActionItem} />
            ),
          )}
        </ul>
      </div>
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
    <span
      aria-hidden
      className={cn(
        'transition-transform duration-quick ease-smooth-out group-active:scale-90 motion-reduce:transition-none',
        active && 'animate-nav-pop',
      )}
    >
      {icon}
    </span>
    <span className={cn('text-2xs transition-[font-weight,opacity] duration-quick', active ? 'font-semibold' : 'font-medium opacity-90')}>{label}</span>
  </>
);
