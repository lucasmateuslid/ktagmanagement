import * as React from 'react';
import { Check, UserPlus, X } from 'lucide-react';
import { Badge, Button, ConfirmDialog, SectionHeader } from '../../../components/ui';
import type { User } from '../../../types';
import { UserAvatar } from './UserBadges';

interface PendingUsersPanelProps {
  users: User[];
  /** Deve lançar se não conseguir aprovar: o motivo aparece no cartão. */
  onApprove: (user: User) => Promise<void>;
  /** Chamada só depois da confirmação. Se lançar, o erro aparece na confirmação, que continua aberta. */
  onRefuse: (user: User) => Promise<void>;
}

const requestedOn = (createdAt?: number): string | null => {
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('pt-BR');
};

/** Cadastros que aguardam decisão. Não aparece quando não há nenhum. */
export function PendingUsersPanel({ users, onApprove, onRefuse }: PendingUsersPanelProps) {
  const [approving, setApproving] = React.useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [refusing, setRefusing] = React.useState<User | null>(null);
  // O ref fecha a janela entre dois cliques no mesmo instante, antes de o estado atualizar.
  const inFlight = React.useRef(new Set<string>());

  if (users.length === 0) return null;

  const approve = async (user: User) => {
    if (inFlight.current.has(user.id)) return;
    inFlight.current.add(user.id);
    setApproving(new Set(inFlight.current));
    setErrors(current => {
      if (!(user.id in current)) return current;
      const next = { ...current };
      delete next[user.id];
      return next;
    });
    try {
      await onApprove(user);
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : 'Não foi possível aprovar o cadastro. Tente de novo.';
      setErrors(current => ({ ...current, [user.id]: message }));
    } finally {
      inFlight.current.delete(user.id);
      setApproving(new Set(inFlight.current));
    }
  };

  return (
    <section aria-label="Cadastros pendentes" className="rounded-2xl border border-primary-500/30 bg-surface p-5 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <SectionHeader className="min-w-0 flex-1">Cadastros pendentes</SectionHeader>
        <Badge tone="accent" size="xs" icon={<UserPlus size={12} aria-hidden />}>
          {users.length} aguardando
        </Badge>
      </div>
      <p className="mt-2 text-caption text-fg-2">Pessoas que pediram acesso. Aprove para liberar a entrada ou recuse para excluir o pedido.</p>

      <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {users.map(user => {
          const busy = approving.has(user.id);
          const date = requestedOn(user.createdAt);
          return (
            <li key={user.id} className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar user={user} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-fg-1" title={user.name}>{user.name}</p>
                  <p className="truncate text-caption text-fg-2" title={user.email}>{user.email}</p>
                  {date && <p className="text-caption text-fg-3">Pedido em {date}</p>}
                </div>
              </div>
              {errors[user.id] && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-caption text-danger">{errors[user.id]}</p>}
              <div className="flex gap-2">
                <Button className="flex-1" loading={busy} onClick={() => void approve(user)}>
                  <Check size={16} aria-hidden /> Aprovar
                </Button>
                <Button className="flex-1 text-danger" variant="outline" disabled={busy} onClick={() => setRefusing(user)}>
                  <X size={16} aria-hidden /> Recusar
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={refusing !== null}
        onClose={() => setRefusing(null)}
        tone="danger"
        title="Recusar cadastro?"
        description={refusing ? `O cadastro de ${refusing.name} será excluído. Para entrar, a pessoa terá de se cadastrar de novo.` : undefined}
        confirmLabel="Recusar cadastro"
        onConfirm={() => (refusing ? onRefuse(refusing) : undefined)}
      />
    </section>
  );
}
