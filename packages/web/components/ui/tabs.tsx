import * as React from 'react';
import { cn } from '../../lib/utils';

export interface TabItem<K extends string = string> {
  key: K;
  label: string;
  icon?: React.ReactNode;
  content: React.ReactNode;
  disabled?: boolean;
}

interface TabsProps<K extends string = string> {
  tabs: TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  className?: string;
  /** Nome acessível da lista de abas. */
  'aria-label'?: string;
}

/**
 * Abas acessíveis (WAI-ARIA tabs, ativação automática):
 * role tablist/tab/tabpanel, setas esq/dir, Home/End, tabindex móvel.
 */
export function Tabs<K extends string = string>({ tabs, value, onChange, className, 'aria-label': ariaLabel }: TabsProps<K>) {
  const uid = React.useId();
  const active = tabs.find((t) => t.key === value) ?? tabs[0];
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const enabled = tabs.filter((t) => !t.disabled);

  const focusTab = (key: K) => {
    onChange(key);
    refs.current[key]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const idx = enabled.findIndex((t) => t.key === active?.key);
    if (idx < 0 || enabled.length === 0) return;
    let next: TabItem<K> | undefined;
    if (event.key === 'ArrowRight') next = enabled[(idx + 1) % enabled.length];
    else if (event.key === 'ArrowLeft') next = enabled[(idx - 1 + enabled.length) % enabled.length];
    else if (event.key === 'Home') next = enabled[0];
    else if (event.key === 'End') next = enabled[enabled.length - 1];
    if (!next) return;
    event.preventDefault();
    focusTab(next.key);
  };

  return (
    <div className={className}>
      {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- WAI-ARIA: o foco fica nas abas (tabindex móvel), não na lista */}
      <div
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className="flex items-center gap-1 overflow-x-auto border-b border-line"
      >
        {tabs.map((tab) => {
          const isActive = tab.key === active?.key;
          return (
            <button
              key={tab.key}
              ref={(el) => { refs.current[tab.key] = el; }}
              id={`${uid}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`${uid}-panel-${tab.key}`}
              tabIndex={isActive ? 0 : -1}
              disabled={tab.disabled}
              onClick={() => onChange(tab.key)}
              className={cn(
                '-mb-px flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 px-4 text-sm font-medium transition-colors duration-quick ease-smooth-out',
                isActive
                  ? 'border-accent text-fg-1'
                  : 'border-transparent text-fg-2 hover:text-fg-1',
                'disabled:cursor-not-allowed disabled:opacity-40',
              )}
            >
              {tab.icon}
              {tab.label}
            </button>
          );
        })}
      </div>
      {active && (
        <div
          role="tabpanel"
          id={`${uid}-panel-${active.key}`}
          aria-labelledby={`${uid}-tab-${active.key}`}
          tabIndex={0}
          className="pt-4"
        >
          {active.content}
        </div>
      )}
    </div>
  );
}
