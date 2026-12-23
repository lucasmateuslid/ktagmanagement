import * as React from 'react';
import { KeyRound, Pencil, Trash2 } from 'lucide-react';
import { Badge, Button, IconButton, Pagination, ResponsiveTable, SectionHeader } from '../../../components/ui';
import type { CustomRole, User } from '../../../types';
import { RoleBadge, StatusBadge, UserAvatar } from './UserBadges';

export interface UserListProps {
  title: string;
  users: User[];
  customRoles: CustomRole[];
  currentUserId?: string;
  onEdit: (user: User) => void;
  onResetPassword: (user: User) => void;
  onDelete: (user: User) => void;
}

const PAGE_SIZE = 25;
const SELF_DELETE_HINT = 'Esta é a sua conta. Ela não pode ser excluída por aqui.';

function Identity({ user, isSelf }: { user: User; isSelf: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <UserAvatar user={user} />
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-bold text-fg-1">
          <span className="truncate" title={user.name}>{user.name}</span>
          {isSelf && <Badge tone="neutral" size="xs" className="shrink-0">Você</Badge>}
        </p>
        <p className="truncate text-caption text-fg-2" title={user.email}>{user.email}</p>
        {isSelf && <p className="text-caption text-fg-2">{SELF_DELETE_HINT}</p>}
      </div>
    </div>
  );
}

/** Lista de usuários: cartões com alvos de 40 px no celular, tabela a partir de md. */
export function UserList({ title, users, customRoles, currentUserId, onEdit, onResetPassword, onDelete }: UserListProps) {
  const [requestedPage, setPage] = React.useState(1);
  const pageCount = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
  // A busca ou uma exclusão pode encurtar a lista: nunca fica numa página que não existe mais.
  const page = Math.min(requestedPage, pageCount);
  const start = (page - 1) * PAGE_SIZE;
  const visible = users.slice(start, start + PAGE_SIZE);

  const columns = [
    { key: 'name', header: 'Pessoa', width: '38%', render: (user: User) => <Identity user={user} isSelf={user.id === currentUserId} /> },
    { key: 'role', header: 'Cargo', width: '24%', render: (user: User) => <RoleBadge user={user} customRoles={customRoles} /> },
    { key: 'status', header: 'Situação', width: '16%', render: (user: User) => <StatusBadge status={user.status} /> },
    {
      key: 'actions',
      header: <span className="sr-only">Ações</span>,
      align: 'right' as const,
      width: '22%',
      render: (user: User) => {
        const isSelf = user.id === currentUserId;
        return (
          <div className="flex justify-end gap-1">
            <IconButton aria-label={`Editar ${user.name}`} title="Editar" icon={<Pencil size={16} aria-hidden />} onClick={() => onEdit(user)} />
            <IconButton aria-label={`Gerar nova senha para ${user.name}`} title="Gerar nova senha" icon={<KeyRound size={16} aria-hidden />} onClick={() => onResetPassword(user)} />
            <IconButton
              aria-label={isSelf ? `Excluir ${user.name} (indisponível: ${SELF_DELETE_HINT})` : `Excluir ${user.name}`}
              title={isSelf ? SELF_DELETE_HINT : 'Excluir'}
              className="text-danger"
              disabled={isSelf}
              icon={<Trash2 size={16} aria-hidden />}
              onClick={() => onDelete(user)}
            />
          </div>
        );
      },
    },
  ];

  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <div className="flex items-center gap-3">
        <SectionHeader className="min-w-0 flex-1">{title}</SectionHeader>
        <Badge tone="neutral" size="xs" className="tabular-nums">{users.length}</Badge>
      </div>

      <ul className="flex flex-col gap-3 md:hidden">
        {visible.map(user => {
          const isSelf = user.id === currentUserId;
          return (
            <li key={user.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
              <Identity user={user} isSelf={isSelf} />
              <div className="flex flex-wrap items-center gap-2">
                <RoleBadge user={user} customRoles={customRoles} />
                <StatusBadge status={user.status} />
              </div>
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                <Button className="flex-1" variant="secondary" onClick={() => onEdit(user)} aria-label={`Editar ${user.name}`}>
                  <Pencil size={16} aria-hidden /> Editar
                </Button>
                <Button className="flex-1" variant="secondary" onClick={() => onResetPassword(user)} aria-label={`Gerar nova senha para ${user.name}`}>
                  <KeyRound size={16} aria-hidden /> Nova senha
                </Button>
                <Button className="flex-1 text-danger" variant="outline" disabled={isSelf} onClick={() => onDelete(user)} aria-label={`Excluir ${user.name}`}>
                  <Trash2 size={16} aria-hidden /> Excluir
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="hidden md:block">
        <ResponsiveTable data={visible} columns={columns} mobileVariant="scroll" rowKey={user => user.id} />
      </div>

      {pageCount > 1 && (
        <Pagination
          summary={`${start + 1}–${start + visible.length} de ${users.length}`}
          page={page}
          pageCount={pageCount}
          hasNext={page < pageCount}
          onFirst={() => setPage(1)}
          onPrevious={() => setPage(page - 1)}
          onNext={() => setPage(page + 1)}
        />
      )}
    </section>
  );
}
