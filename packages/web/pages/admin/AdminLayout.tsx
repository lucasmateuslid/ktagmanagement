import * as React from 'react';
import { Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useSystemAdmin } from '../../contexts/SystemAdminContext';
import {
  LayoutDashboard, Building2, Users, Shield, LogOut, FileText, CreditCard, Menu,
  ChevronsLeft, ChevronsRight, MoreHorizontal, UserCog, Layers, Cloud, Sun, Moon, KeyRound, type LucideIcon,
} from 'lucide-react';
import { BottomNav, type BottomNavItem } from '../../components/ui/bottom-nav';
import { IconButton } from '../../components/ui/icon-button';
import { MonitoraLogo } from '../../components/ui/monitora-logo';
import { Drawer } from '../../components/layout/Drawer';
import { NavGroup, NavLinkItem } from '../../components/layout/nav';
import { isPathActive } from '../../components/layout/menu';
import { cn } from '../../lib/utils';
import { useAdminTheme } from '../../hooks/useAdminTheme';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  group: 'main' | 'billing' | 'system';
}

const NAV: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true, group: 'main' },
  { to: '/admin/tenants', label: 'Empresas', icon: Building2, group: 'main' },
  { to: '/admin/users', label: 'Usuários', icon: Users, group: 'main' },
  { to: '/admin/financeiro', label: 'Financeiro', icon: CreditCard, group: 'billing' },
  { to: '/admin/plans', label: 'Planos', icon: Layers, group: 'billing' },
  { to: '/admin/access', label: 'Acessos', icon: KeyRound, group: 'system' },
  { to: '/admin/system-admins', label: 'Super admins', icon: Shield, group: 'system' },
  { to: '/admin/audit', label: 'Auditoria', icon: FileText, group: 'system' },
  { to: '/admin/integrations', label: 'Integrações', icon: Cloud, group: 'system' },
  { to: '/admin/account', label: 'Minha conta', icon: UserCog, group: 'system' },
];

const GROUPS = [
  { key: 'main', label: 'Plataforma' },
  { key: 'billing', label: 'Financeiro' },
  { key: 'system', label: 'Sistema' },
] as const;

const BOTTOM_NAV_PRIMARY: BottomNavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard size={20} />, end: true },
  { to: '/admin/tenants', label: 'Empresas', icon: <Building2 size={20} /> },
  { to: '/admin/financeiro', label: 'Financeiro', icon: <CreditCard size={20} /> },
  { to: '/admin/plans', label: 'Planos', icon: <Layers size={20} /> },
];

const SIDEBAR_COLLAPSED_KEY = 'ktag-admin-sidebar-collapsed';

const isActive = (pathname: string, item: NavItem) => (item.end ? pathname === item.to : isPathActive(pathname, item.to));

export const AdminLayout = () => {
  const { admin, logout } = useSystemAdmin();
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggle: toggleTheme } = useAdminTheme();

  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState<boolean>(() => {
    try { return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'; } catch { return false; }
  });

  React.useEffect(() => {
    try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch { /* sem storage */ }
  }, [collapsed]);

  const handleLogout = async () => {
    await logout();
    navigate('/admin');
  };

  const bottomNavItems: BottomNavItem[] = [
    ...BOTTOM_NAV_PRIMARY,
    { label: 'Mais', icon: <MoreHorizontal size={20} />, onClick: () => setMobileOpen(true), active: mobileOpen },
  ];

  const skipToContent = (e: React.MouseEvent) => {
    e.preventDefault(); // href="#..." trocaria a rota do HashRouter
    document.getElementById('conteudo')?.focus();
  };

  const sidebarProps = { pathname: location.pathname, adminEmail: admin?.email || undefined, onLogout: handleLogout };

  return (
    <div className="min-h-screen bg-app text-fg-1">
      <a
        href="#conteudo"
        onClick={skipToContent}
        className="fixed left-4 top-2 z-critical -translate-y-20 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-fg-on-accent focus-visible:translate-y-0"
      >
        Ir para o conteúdo
      </a>

      <div className="flex min-h-screen">
        <aside
          className={cn(
            'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-fast ease-smooth-out md:flex',
            collapsed ? 'w-20' : 'w-64',
          )}
        >
          <AdminSidebarContent {...sidebarProps} collapsed={collapsed} onToggleCollapsed={() => setCollapsed((v) => !v)} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-header flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-4 lg:px-8">
            <IconButton
              aria-label="Abrir menu"
              icon={<Menu size={20} aria-hidden />}
              onClick={() => setMobileOpen(true)}
              className="-ml-2 md:hidden"
            />
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-fg-1">{currentPageTitle(location.pathname)}</p>
            <p className="hidden text-caption text-fg-2 sm:block">
              Ambiente {import.meta.env.MODE === 'production' ? 'de produção' : 'de desenvolvimento'}
            </p>
            <IconButton
              aria-label={theme === 'light' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
              icon={theme === 'light' ? <Moon size={20} aria-hidden /> : <Sun size={20} aria-hidden />}
              onClick={toggleTheme}
            />
          </header>

          <main
            id="conteudo"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1600px] flex-1 overflow-auto px-4 py-5 pb-24 focus:outline-none md:px-6 md:py-7 md:pb-7 lg:px-8 xl:px-10"
          >
            <Outlet />
          </main>
        </div>
      </div>

      <BottomNav items={bottomNavItems} />

      <Drawer open={mobileOpen} onOpenChange={setMobileOpen} title="Menu do painel" className="md:hidden">
        <AdminSidebarContent {...sidebarProps} inDrawer onNavigate={() => setMobileOpen(false)} />
      </Drawer>
    </div>
  );
};

// ============================================================
// SIDEBAR (compartilhada entre a sidebar fixa e a gaveta mobile)
// ============================================================

interface AdminSidebarContentProps {
  pathname: string;
  adminEmail?: string;
  collapsed?: boolean;
  inDrawer?: boolean;
  onNavigate?: () => void;
  onLogout: () => void;
  onToggleCollapsed?: () => void;
}

const footerItem =
  'flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-quick ease-smooth-out';

const AdminSidebarContent = ({
  pathname, adminEmail, collapsed = false, inDrawer, onNavigate, onLogout, onToggleCollapsed,
}: AdminSidebarContentProps) => (
  <>
    <div className={cn('flex items-center gap-3 border-b border-line px-4 py-4', collapsed && 'justify-center px-2', inDrawer && 'pr-14')}>
      {collapsed ? (
        <MonitoraLogo variant="symbol" width={32} />
      ) : (
        <div className="min-w-0 flex-1 space-y-1.5">
          <MonitoraLogo variant="horizontal" width={148} />
          <p className="text-caption text-fg-2">Super admin</p>
        </div>
      )}
    </div>

    <nav aria-label="Menu do painel" className="custom-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-3">
      {GROUPS.map((g) => {
        const items = NAV.filter((n) => n.group === g.key);
        return (
          <NavGroup key={g.key} title={g.label} collapsed={collapsed} hasActive={items.some((i) => isActive(pathname, i))}>
            {items.map((item) => (
              <NavLinkItem
                key={item.to}
                to={item.to}
                label={item.label}
                icon={item.icon}
                active={isActive(pathname, item)}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            ))}
          </NavGroup>
        );
      })}
    </nav>

    <div className="space-y-1 border-t border-line p-3">
      {!collapsed && adminEmail && (
        <Link
          to="/admin/account"
          onClick={onNavigate}
          className="flex min-h-12 items-center gap-3 rounded-xl px-3 transition-colors duration-quick hover:bg-surface-2"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 text-sm font-semibold text-fg-1">
            {adminEmail.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-fg-1">{adminEmail.split('@')[0]}</span>
            <span className="block truncate text-caption text-fg-2">{adminEmail}</span>
          </span>
        </Link>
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

function currentPageTitle(pathname: string): string {
  const found = NAV.find((n) => isActive(pathname, n));
  return found?.label || 'Admin';
}
