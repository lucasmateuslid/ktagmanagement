import { User, CustomRole } from '../types';

// =============================================================================
// Catálogo central de permissões — usado por sidebar, RoleProtectedRoute e
// PermissionsModule. Cada constante é o ID gravado em CustomRole.permissions.
// =============================================================================
export const PERMISSIONS = {
  DASHBOARD: 'ROUTE_DASHBOARD',
  MAP: 'ROUTE_MAP',
  SECURITY: 'ROUTE_SECURITY',
  SECURITY_MANAGE: 'ACTION_SECURITY_MANAGE',
  SECURITY_DELETE: 'ACTION_SECURITY_DELETE',
  GUARDIAN: 'ROUTE_GUARDIAN',
  GUARDIAN_MANAGE: 'ACTION_GUARDIAN_MANAGE',
  VEHICLES: 'ROUTE_VEHICLES',
  VEHICLES_MANAGE: 'ACTION_VEHICLES_MANAGE',
  SHIPMENTS: 'ROUTE_SHIPMENTS',
  CLIENTS: 'ROUTE_CLIENTS',
  TAGS: 'ROUTE_TAGS',
  TAGS_MANAGE: 'ACTION_TAGS_MANAGE',
  ASSETS: 'ROUTE_ASSETS',
  TRACKER_BLOCK: 'ACTION_TRACKER_BLOCK',
  SCHEDULE_NEW: 'ROUTE_SCHEDULE_NEW',
  SCHEDULES: 'ROUTE_SCHEDULES',
  CALENDAR: 'ROUTE_CALENDAR',
  TECHNICIANS: 'ROUTE_TECHNICIANS',
  OPERATIONAL_PLAN: 'ACTION_OPERATIONAL_PLAN',
  OPERATIONAL_CONFIG: 'ACTION_OPERATIONAL_CONFIG',
  OPERATIONAL_CONFLICT_OVERRIDE: 'ACTION_OPERATIONAL_CONFLICT_OVERRIDE',
  FEEDBACK: 'ROUTE_FEEDBACK',
  REPORTS: 'ROUTE_REPORTS',
  FINANCIAL: 'ROUTE_FINANCIAL',
  BILLING: 'ROUTE_BILLING',
  AUDIT: 'ROUTE_AUDIT',
  SETTINGS_MODULE_SYSTEM: 'ROUTE_SETTINGS_MODULE_SYSTEM',
  INTEGRATIONS_MANAGE: 'ACTION_INTEGRATIONS_MANAGE',
  SETTINGS_MODULE_ROLES: 'ROUTE_SETTINGS_MODULE_ROLES',
  SETTINGS_MODULE_USERS: 'ROUTE_SETTINGS_MODULE_USERS',
  SETTINGS_MODULE_ANNOUNCEMENT: 'ROUTE_SETTINGS_MODULE_ANNOUNCEMENT',
} as const;

export type PermissionId = typeof PERMISSIONS[keyof typeof PERMISSIONS];

// IDs em ordem canônica — fonte para o PermissionsModule listar checkboxes.
export const ALL_PERMISSION_IDS: PermissionId[] = Object.values(PERMISSIONS);

export const BUSINESS_MODULES = [
  {
    id: 'scheduling',
    label: 'Módulo de Agendamentos',
    description: 'Solicitações, central de agenda, calendário e gestão de técnicos.',
    permissions: [PERMISSIONS.SCHEDULE_NEW, PERMISSIONS.SCHEDULES, PERMISSIONS.CALENDAR, PERMISSIONS.TECHNICIANS, PERMISSIONS.OPERATIONAL_PLAN, PERMISSIONS.OPERATIONAL_CONFIG, PERMISSIONS.OPERATIONAL_CONFLICT_OVERRIDE, PERMISSIONS.FINANCIAL],
  },
  {
    id: 'trackers',
    label: 'Módulo de Rastreadores',
    description: 'Cadastro de rastreadores, modelos globais, ativos e chips.',
    permissions: [PERMISSIONS.ASSETS, PERMISSIONS.TRACKER_BLOCK],
  },
  {
    id: 'shipments',
    label: 'Módulo de Envios',
    description: 'Remessas, cotações, etiquetas, impressão e rastreamento logístico.',
    permissions: [PERMISSIONS.SHIPMENTS],
  },
] as const;

export const BUSINESS_MODULE_PERMISSION_IDS = new Set<string>(BUSINESS_MODULES.flatMap(module => [...module.permissions]));

// Defaults por role base do sistema. Quando o usuário tem um cargo do sistema
// (sem customRoleId), ou quando o cargo customizado não foi encontrado, caímos
// aqui. Manter sincronizado com o seed em PermissionsModule.tsx.
export const DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionId[]> = {
  sysadmin: [...ALL_PERMISSION_IDS],
  admin: [...ALL_PERMISSION_IDS],
  admin_tecnico: [
    PERMISSIONS.DASHBOARD,
    PERMISSIONS.SCHEDULES,
    PERMISSIONS.CALENDAR,
    PERMISSIONS.TECHNICIANS,
    PERMISSIONS.OPERATIONAL_PLAN,
    PERMISSIONS.FINANCIAL,
    PERMISSIONS.SHIPMENTS,
  ],
  moderator: [
    PERMISSIONS.DASHBOARD,
    PERMISSIONS.MAP,
    PERMISSIONS.SECURITY,
    PERMISSIONS.SECURITY_MANAGE,
    PERMISSIONS.GUARDIAN,
    PERMISSIONS.GUARDIAN_MANAGE,
    PERMISSIONS.VEHICLES,
    PERMISSIONS.VEHICLES_MANAGE,
    PERMISSIONS.SHIPMENTS,
    PERMISSIONS.CLIENTS,
    PERMISSIONS.TAGS,
    PERMISSIONS.TAGS_MANAGE,
    PERMISSIONS.ASSETS,
    PERMISSIONS.TRACKER_BLOCK,
    PERMISSIONS.SCHEDULE_NEW,
    PERMISSIONS.SCHEDULES,
    PERMISSIONS.CALENDAR,
    PERMISSIONS.TECHNICIANS,
    PERMISSIONS.OPERATIONAL_PLAN,
    PERMISSIONS.FEEDBACK,
    PERMISSIONS.REPORTS,
  ],
  user: [
    PERMISSIONS.DASHBOARD,
    PERMISSIONS.MAP,
    PERMISSIONS.VEHICLES,
    PERMISSIONS.SHIPMENTS,
    PERMISSIONS.SCHEDULE_NEW,
    PERMISSIONS.SCHEDULES,
    PERMISSIONS.CALENDAR,
    PERMISSIONS.FEEDBACK,
  ],
  technician: [
    PERMISSIONS.DASHBOARD,
    PERMISSIONS.SCHEDULES,
    PERMISSIONS.CALENDAR,
    PERMISSIONS.FINANCIAL,
    PERMISSIONS.SHIPMENTS,
  ],
  client: [
    PERMISSIONS.DASHBOARD,
    PERMISSIONS.MAP,
    PERMISSIONS.VEHICLES,
    PERMISSIONS.SCHEDULE_NEW,
  ],
};

// Admin recebe tudo *exceto* gerenciar cargos? Não — admin gerencia cargos.
// O Super Admin é o único com privilégio absoluto e imutável.
DEFAULT_ROLE_PERMISSIONS.admin = [...ALL_PERMISSION_IDS];

/**
 * Verifica se um usuário tem determinada permissão.
 *
 * Ordem de prioridade:
 *   1. Se o user tem customRoleId, usa o cargo customizado (fonte autoritativa).
 *   2. Senão, se o user.role bate com um cargo do sistema cadastrado, usa ele.
 *   3. Por fim, cai para DEFAULT_ROLE_PERMISSIONS (defesa em profundidade pra
 *      o caso do cargo do sistema não ter sido seedado ainda).
 *
 * Importante: sysadmin sempre passa, mesmo sem cargo cadastrado — evita lock-out
 * em situações de seed quebrado.
 */
export const hasPermission = (
  user: User | null,
  customRoles: CustomRole[],
  permission: string
): boolean => {
  if (!user) return false;

  // Super admin curto-circuita — não confiamos em cargo cadastrado pra esse.
  if (user.role === 'sysadmin' || user.role === 'superadmin') return true;

  if (user.customRoleId) {
    const role = customRoles.find(r => r.id === user.customRoleId);
    if (role) return role.permissions.includes(permission);
    // customRoleId aponta pra cargo que não existe mais — cai pra default.
  }

  // Permissões de ação foram adicionadas depois dos cargos de sistema já
  // persistidos em alguns tenants. Enquanto o seed é atualizado, o default do
  // cargo base é autoritativo para evitar regressão de admin/moderador.
  if ((permission === PERMISSIONS.TAGS_MANAGE || permission === PERMISSIONS.VEHICLES_MANAGE
      || permission === PERMISSIONS.SECURITY_MANAGE || permission === PERMISSIONS.SECURITY_DELETE
      || permission === PERMISSIONS.GUARDIAN || permission === PERMISSIONS.GUARDIAN_MANAGE
      || permission === PERMISSIONS.INTEGRATIONS_MANAGE
      || permission === PERMISSIONS.OPERATIONAL_PLAN || permission === PERMISSIONS.OPERATIONAL_CONFIG
      || permission === PERMISSIONS.OPERATIONAL_CONFLICT_OVERRIDE)
      && (DEFAULT_ROLE_PERMISSIONS[user.role || ''] || []).includes(permission as PermissionId)) return true;

  if (user.role) {
    const role = customRoles.find(r => r.id === user.role);
    if (role) return role.permissions.includes(permission);
  }

  const fallback = DEFAULT_ROLE_PERMISSIONS[user.role || 'user'] || [];
  return fallback.includes(permission as PermissionId);
};
