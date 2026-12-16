import React, { useEffect, useState } from 'react';
import { Schedule, User } from '../../../types';
import { storage } from '../../../services/storage';
import { Alert, Button, Modal } from '../../../components/ui';
import { responsibleOf } from '../utils/scheduleQueue';
import { nativeFieldClass } from './fieldStyles';

const STAFF_ROLES = ['admin', 'moderator', 'admin_tecnico'];

/** Quem pode receber a análise: equipe interna aprovada da empresa. */
export const isStaffUser = (user: User): boolean =>
  (STAFF_ROLES.includes(String(user.role)) || !!user.customRoleId) && user.status !== 'pending' && user.status !== 'rejected';

interface FormProps { schedule: Schedule; busy: boolean; onClose: () => void; onConfirm: (schedule: Schedule, userId: string) => void }

const TransferForm: React.FC<FormProps> = ({ schedule, busy, onClose, onConfirm }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');

  useEffect(() => {
    let cancelled = false;
    storage.getAllUsers()
      .then(list => { if (!cancelled) setUsers(list.filter(isStaffUser).sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'))); })
      .catch(() => { if (!cancelled) setError('Não foi possível carregar a equipe. Tente novamente.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const current = responsibleOf(schedule);
  const options = users.filter(user => user.id !== current?.id);
  return (
    <>
      <div className="space-y-3">
        {error && <Alert tone="danger">{error}</Alert>}
        <label className="flex flex-col gap-1 text-2xs font-black uppercase tracking-widest text-fg-2">
          Novo responsável
          <select value={selected} onChange={event => setSelected(event.target.value)} disabled={loading || busy} className={nativeFieldClass}>
            <option value="">{loading ? 'Carregando…' : 'Selecione uma pessoa'}</option>
            {options.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select>
        </label>
      </div>
      <Modal.Footer>
        <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button loading={busy} disabled={!selected} onClick={() => onConfirm(schedule, selected)}>Transferir</Button>
      </Modal.Footer>
    </>
  );
};

/** Transferência do responsável pela análise (a API valida e registra no histórico). */
export const TransferResponsibleModal: React.FC<Omit<FormProps, 'schedule'> & { schedule: Schedule | null }> = ({ schedule, busy, onClose, onConfirm }) => {
  const current = schedule ? responsibleOf(schedule) : null;
  return (
    <Modal
      open={!!schedule}
      onOpenChange={open => { if (!open) onClose(); }}
      title="Transferir responsável"
      description={schedule ? `Quem vai analisar a solicitação ${schedule.vehiclePlate}${current?.name ? ` no lugar de ${current.name}` : ''}.` : undefined}
      size="sm"
    >
      {schedule && <TransferForm key={schedule.id} schedule={schedule} busy={busy} onClose={onClose} onConfirm={onConfirm} />}
    </Modal>
  );
};
