import { Badge } from '../../../components/ui';
import type { CustomRole, User } from '../../../types';
import { SYSTEM_ROLE_LABEL, userStatusLabel } from '../utils/userForm';

const ROLE_TONE: Record<string, 'accent' | 'blue' | 'emerald' | 'neutral'> = {
  admin: 'accent',
  admin_tecnico: 'accent',
  moderator: 'blue',
  technician: 'blue',
  client: 'emerald',
};

export function RoleBadge({ user, customRoles }: { user: Pick<User, 'role' | 'customRoleId'>; customRoles: CustomRole[] }) {
  const custom = user.customRoleId ? customRoles.find(role => role.id === user.customRoleId) : undefined;
  if (custom) {
    return <Badge tone="purple" size="xs" title={custom.name} className="max-w-full"><span className="truncate">{custom.name}</span></Badge>;
  }
  const label = SYSTEM_ROLE_LABEL[user.role || 'user'] ?? user.role ?? 'Usuário';
  return <Badge tone={ROLE_TONE[user.role || 'user'] ?? 'neutral'} size="xs" title={label} className="max-w-full"><span className="truncate">{label}</span></Badge>;
}

const STATUS_TONE = { approved: 'emerald', pending: 'accent', rejected: 'red' } as const;

export function StatusBadge({ status }: { status?: User['status'] }) {
  return <Badge tone={STATUS_TONE[status ?? 'pending'] ?? 'accent'} size="xs">{userStatusLabel(status)}</Badge>;
}

/** Iniciais ou foto do usuário. */
export function UserAvatar({ user, size = 'md' }: { user: Pick<User, 'name' | 'email' | 'avatarUrl'>; size?: 'md' | 'lg' }) {
  const box = size === 'lg' ? 'h-12 w-12 text-lg' : 'h-10 w-10 text-base';
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface-2 font-display font-black uppercase text-fg-2 ${box}`}>
      {user.avatarUrl
        ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
        : (user.name || user.email || '?').charAt(0)}
    </div>
  );
}
