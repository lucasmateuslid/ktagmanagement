import * as React from 'react';
import { Megaphone, Menu, Moon, Sun } from 'lucide-react';
import { IconButton } from '../ui/icon-button';
import { MonitoraLogo } from '../ui/monitora-logo';
import { NotificationsPanel } from './NotificationsPanel';

interface TopbarProps {
  logoSrc?: string;
  appName: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenMenu: () => void;
  onOpenChangelog: () => void;
}

/** Topbar do tenant: 56 px, `bg-surface` com borda inferior. Logo + nome da empresa; ações só-ícone com rótulo. */
export function Topbar({ logoSrc, appName, theme, onToggleTheme, onOpenMenu, onOpenChangelog }: TopbarProps) {
  const isPlatformBrand = !logoSrc && appName === 'Monitora 360';
  return (
    <header className="sticky top-0 z-header flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 print:hidden lg:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <IconButton
          aria-label="Abrir menu"
          icon={<Menu size={20} aria-hidden />}
          onClick={onOpenMenu}
          className="-ml-2 lg:hidden"
        />
        {isPlatformBrand ? (
          // Sem logo nem nome próprios do tenant: a logo horizontal já traz o nome.
          <MonitoraLogo variant="horizontal" width={132} />
        ) : (
          <>
            {logoSrc ? (
              <img src={logoSrc} alt="" className="h-8 w-8 shrink-0 object-contain" />
            ) : (
              <MonitoraLogo variant="symbol" width={28} decorative />
            )}
            <span className="truncate text-sm font-semibold text-fg-1">{appName}</span>
          </>
        )}
      </div>

      <div className="flex items-center gap-1">
        <IconButton aria-label="Novidades do sistema" icon={<Megaphone size={20} aria-hidden />} onClick={onOpenChangelog} />
        <NotificationsPanel />
        <IconButton
          aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
          icon={theme === 'dark' ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}
          onClick={onToggleTheme}
        />
      </div>
    </header>
  );
}
