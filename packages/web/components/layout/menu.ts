import type { LucideIcon } from 'lucide-react';
import {
  LayoutGrid, Map, ShieldAlert, Tags, CarFront, FileText, Users, ClipboardList,
  Calendar, Wrench, Plus, Wallet, MessageSquare, Package, Receipt, Boxes, Satellite, RadioTower,
} from 'lucide-react';

export interface MenuItem {
  label: string;
  path: string;
  icon: LucideIcon;
  perm: string;
  module?: string;
  /** Bloqueado pelo modo de revisão de K-TAG pendente. */
  disabled?: boolean;
}

export interface MenuSection {
  title: string;
  items: MenuItem[];
}

/** Rotas que continuam liberadas quando o modo travado (revisão de K-TAG pendente) está ativo. */
export const LOCKED_MODE_ALLOWED_PATHS = ['/vehicles', '/tags', '/schedules'];

/** Item de menu ativo na rota exata ou em subrotas (ex.: /clients/new marca /clients). */
export const isPathActive = (pathname: string, itemPath: string) =>
  pathname === itemPath || (itemPath !== '/' && pathname.startsWith(`${itemPath}/`));

/** Rota permitida no modo travado (a própria rota ou subrotas das liberadas). */
export const isAllowedWhenLocked = (path: string) =>
  LOCKED_MODE_ALLOWED_PATHS.some((allowed) => path === allowed || path.startsWith(`${allowed}/`));

const SCHEDULE_MANAGER_ROLES = ['admin', 'sysadmin', 'moderator', 'admin_tecnico'];

const baseSections = (role?: string): MenuSection[] => [
  {
    title: 'Monitoramento',
    items: [
      { label: 'Dashboard', path: '/', icon: LayoutGrid, perm: 'ROUTE_DASHBOARD' },
      { label: 'Mapa ao vivo', path: '/map', icon: Map, perm: 'ROUTE_MAP' },
    ],
  },
  {
    title: 'Operações',
    items: [
      { label: 'Segurança', path: '/security', icon: ShieldAlert, perm: 'ROUTE_SECURITY' },
      { label: 'Guardião 360', path: '/guardian', icon: RadioTower, perm: 'ROUTE_GUARDIAN' },
      { label: 'Veículos', path: '/vehicles', icon: CarFront, perm: 'ROUTE_VEHICLES' },
      { label: 'Envios', path: '/envios', icon: Package, perm: 'ROUTE_SHIPMENTS', module: 'shipments' },
      { label: 'Clientes', path: '/clients', icon: Users, perm: 'ROUTE_CLIENTS' },
      { label: 'Estoque de tags', path: '/tags', icon: Tags, perm: 'ROUTE_TAGS' },
      { label: 'Rastreadores', path: '/trackers', icon: Satellite, perm: 'ROUTE_ASSETS', module: 'trackers' },
      { label: 'Chips', path: '/assets', icon: Boxes, perm: 'ROUTE_ASSETS', module: 'trackers' },
    ],
  },
  {
    title: 'Agendamentos',
    items: [
      { label: 'Nova solicitação', path: '/schedule/new', icon: Plus, perm: 'ROUTE_SCHEDULE_NEW', module: 'scheduling' },
      {
        label: SCHEDULE_MANAGER_ROLES.includes(role || '') ? 'Central de agenda' : 'Minhas solicitações',
        path: '/schedules', icon: Calendar, perm: 'ROUTE_SCHEDULES', module: 'scheduling',
      },
      { label: 'Calendário', path: '/calendar', icon: Calendar, perm: 'ROUTE_CALENDAR', module: 'scheduling' },
      { label: 'Técnicos', path: '/technicians', icon: Wrench, perm: 'ROUTE_TECHNICIANS', module: 'scheduling' },
    ],
  },
  {
    title: 'Comunidade',
    items: [{ label: 'Feedbacks', path: '/feedback', icon: MessageSquare, perm: 'ROUTE_FEEDBACK' }],
  },
  {
    title: 'Gestão',
    items: [
      { label: 'Relatórios', path: '/reports', icon: FileText, perm: 'ROUTE_REPORTS' },
      { label: 'Gestão financeira', path: '/technicians/financials', icon: Wallet, perm: 'ROUTE_FINANCIAL', module: 'scheduling' },
      { label: 'Mensalidade', path: '/billing', icon: Receipt, perm: 'ROUTE_BILLING' },
      { label: 'Auditoria', path: '/audit', icon: ClipboardList, perm: 'ROUTE_AUDIT' },
    ],
  },
];

interface BuildMenuArgs {
  role?: string;
  enabledModules: string[];
  isLockedMode: boolean;
  /** Decide se o usuário enxerga a permissão (injetado: mantém a função pura e testável). */
  can: (perm: string) => boolean;
}

/** Monta as seções do menu: filtra por módulo habilitado e permissão; trava itens no modo de revisão. */
export function buildMenuSections({ role, enabledModules, isLockedMode, can }: BuildMenuArgs): MenuSection[] {
  return baseSections(role)
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => (!item.module || enabledModules.includes(item.module)) && can(item.perm))
        .map((item) => ({ ...item, disabled: isLockedMode && !isAllowedWhenLocked(item.path) })),
    }))
    .filter((section) => section.items.length > 0);
}
