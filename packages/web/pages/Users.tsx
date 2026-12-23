import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock, Plus, RefreshCw, Search, UserCheck, Users as UsersIcon } from 'lucide-react';
import { normalizeDigits, normalizePhone } from '@ktag/shared';
import { storage } from '../services/storage';
import { ReadStatusAlert } from '../components/ReadStatusAlert';
import { getReadState, useReadHealth } from '../lib/readHealth';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useTenant } from '../contexts/TenantContext';
import { hasPermission, PERMISSIONS } from '../utils/permissions';
import {
  Alert,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  PageContainer,
  RecordHeader,
  Skeleton,
} from '../components/ui';
import type { User } from '../types';
import { USER_READ_SOURCES, useUsers } from './users/hooks/useUsers';
import { CredentialsDialog } from './users/components/CredentialsDialog';
import { PendingUsersPanel } from './users/components/PendingUsersPanel';
import { UserList } from './users/components/UserList';
import { deleteTenantUser, resetTenantUserPassword, type IssuedCredentials } from './users/utils/userCallables';

export interface UsersProps {
  /**
   * `true` dentro de Preferências (sem título nem botão de voltar, que a página de fora já tem).
   * Sem o prop, vale a rota: em /settings/users a página mostra o próprio cabeçalho.
   */
  embedded?: boolean;
}

const matchesSearch = (user: User, term: string, digits: string, phoneTerm: string) =>
  user.name.toLowerCase().includes(term)
  || user.email.toLowerCase().includes(term)
  || (digits.length > 0 && normalizeDigits(user.cpf).includes(digits))
  || (digits.length > 0 && normalizePhone(user.phone).includes(phoneTerm));

/** Cadastros antigos podem não ter nome ou e-mail gravados: a lista precisa mostrá-los, não quebrar. */
const withDisplayFields = (user: User): User => (
  user.name && user.email ? user : { ...user, name: user.name || user.email || 'Sem nome', email: user.email || '' }
);

/** Gestão de usuários da empresa: lista, cadastros pendentes, senha e exclusão. Cadastro e edição ficam em páginas próprias. */
export const Users = ({ embedded }: UsersProps) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const standalone = embedded === undefined ? pathname.startsWith('/settings/users') : !embedded;

  const { user: currentUser, customRoles } = useAuth();
  const { tenantId } = useTenant();
  const { addNotification } = useNotification();
  // Acesso governado pela permissão (não pelo isAdmin cru): cargo personalizado com "Usuários" também gerencia.
  const canManageUsers = hasPermission(currentUser, customRoles || [], PERMISSIONS.SETTINGS_MODULE_USERS);

  const { users: loadedUsers, loading, reload } = useUsers(canManageUsers);
  const users = React.useMemo(() => loadedUsers.map(withDisplayFields), [loadedUsers]);
  const health = useReadHealth(USER_READ_SOURCES);
  const [searchTerm, setSearchTerm] = React.useState('');
  const [refreshing, setRefreshing] = React.useState(false);
  const [userToDelete, setUserToDelete] = React.useState<User | null>(null);
  const [userToReset, setUserToReset] = React.useState<User | null>(null);
  // Senha gerada: só na memória desta página, até o diálogo fechar.
  const [credentials, setCredentials] = React.useState<IssuedCredentials | null>(null);

  const pendingUsers = React.useMemo(() => users.filter(user => user.status === 'pending'), [users]);

  const { staffUsers, clientUsers } = React.useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    const digits = normalizeDigits(searchTerm);
    const phoneTerm = normalizePhone(searchTerm);
    const visible = users
      .filter(user => user.status !== 'pending')
      .filter(user => matchesSearch(user, term, digits, phoneTerm))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return {
      staffUsers: visible.filter(user => user.role !== 'client'),
      clientUsers: visible.filter(user => user.role === 'client'),
    };
  }, [users, searchTerm]);

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try { await reload(); } finally { setRefreshing(false); }
  };

  const approveUser = async (user: User) => {
    await storage.updateUserStatus(user.id, 'approved');
    void storage.logAction(currentUser, 'UPDATE', 'User', `Aprovou o cadastro de ${user.name}`, user.id);
    addNotification('success', 'Acesso liberado', `${user.name} agora pode entrar no sistema.`);
    void reload();
  };

  const removeUser = async (user: User, successTitle: string, successMessage: string) => {
    await deleteTenantUser(tenantId, user, currentUser?.id);
    addNotification('success', successTitle, successMessage);
    void reload();
  };

  const issuePassword = async (user: User) => {
    const issued = await resetTenantUserPassword(tenantId, user.id);
    setCredentials(issued);
    void reload();
  };

  if (!canManageUsers) {
    return (
      <EmptyState
        icon={<Lock size={22} aria-hidden />}
        title="Acesso restrito"
        description="Você não tem permissão para gerenciar usuários. Peça a um administrador."
      />
    );
  }

  const unreadable = users.length === 0 && health.failed.includes('users');
  const denied = users.length === 0 && getReadState('users') === 'denied';
  const hasVisible = staffUsers.length + clientUsers.length > 0;
  const hasAnyListed = users.some(user => user.status !== 'pending');

  const goToNewUser = () => navigate('/settings/users/new');
  const goToEdit = (user: User) => navigate(`/settings/users/${encodeURIComponent(user.id)}/edit`);

  const body = (
    <div className="flex flex-col gap-6">
      <ReadStatusAlert sources={USER_READ_SOURCES} onRetry={reload} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <Input
            type="search"
            leadingIcon={<Search size={16} aria-hidden />}
            aria-label="Buscar usuário"
            placeholder="Buscar por nome, e-mail, CPF ou telefone"
            value={searchTerm}
            onChange={event => setSearchTerm(event.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <Button className="flex-1 sm:flex-none" variant="outline" loading={refreshing} onClick={() => void refresh()}>
            <RefreshCw size={16} aria-hidden /> Atualizar
          </Button>
          <Button className="flex-1 sm:flex-none" onClick={goToNewUser}>
            <Plus size={16} aria-hidden /> Novo usuário
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando usuários">
          <Skeleton h={72} rounded="2xl" />
          <Skeleton h={72} rounded="2xl" />
          <Skeleton h={72} rounded="2xl" />
        </div>
      ) : (
        <>
          <PendingUsersPanel
            users={pendingUsers}
            onApprove={approveUser}
            onRefuse={user => removeUser(user, 'Cadastro recusado', `O cadastro de ${user.name} foi excluído.`)}
          />

          {unreadable ? null : denied ? (
            <Alert tone="warning" title="Sem acesso à lista de usuários">
              O seu cargo não permite ler os usuários desta empresa. Peça a um administrador para liberar.
            </Alert>
          ) : !hasAnyListed ? (
            <EmptyState
              icon={<UsersIcon size={22} aria-hidden />}
              title={pendingUsers.length > 0 ? 'Nenhum usuário aprovado ainda' : 'Nenhum usuário cadastrado'}
              description="Crie o primeiro acesso para começar a dar permissões à equipe."
              action={<Button onClick={goToNewUser}><Plus size={16} aria-hidden /> Novo usuário</Button>}
            />
          ) : !hasVisible ? (
            <EmptyState
              icon={<Search size={22} aria-hidden />}
              title="Nenhum resultado para esta busca"
              description="Confira o nome, o e-mail, o CPF ou o telefone digitado."
              action={<Button variant="outline" onClick={() => setSearchTerm('')}>Limpar busca</Button>}
            />
          ) : (
            <>
              {staffUsers.length > 0 && (
                <UserList
                  title="Equipe"
                  users={staffUsers}
                  customRoles={customRoles || []}
                  currentUserId={currentUser?.id}
                  onEdit={goToEdit}
                  onResetPassword={setUserToReset}
                  onDelete={setUserToDelete}
                />
              )}
              {clientUsers.length > 0 && (
                <UserList
                  title="Acesso de clientes"
                  users={clientUsers}
                  customRoles={customRoles || []}
                  currentUserId={currentUser?.id}
                  onEdit={goToEdit}
                  onResetPassword={setUserToReset}
                  onDelete={setUserToDelete}
                />
              )}
            </>
          )}
        </>
      )}

      <ConfirmDialog
        open={userToDelete !== null}
        onClose={() => setUserToDelete(null)}
        tone="danger"
        title="Excluir usuário?"
        description={userToDelete ? `${userToDelete.name} perderá o acesso e o cadastro será removido. Esta ação não pode ser desfeita.` : undefined}
        confirmLabel="Excluir usuário"
        onConfirm={() => (userToDelete ? removeUser(userToDelete, 'Usuário excluído', `${userToDelete.name} foi removido.`) : undefined)}
      />

      <ConfirmDialog
        open={userToReset !== null}
        onClose={() => setUserToReset(null)}
        tone="warning"
        title="Gerar nova senha?"
        description={userToReset
          ? `${userToReset.id === currentUser?.id ? 'Você está gerando a sua própria senha: copie a nova antes de fechar. ' : ''}A senha atual de ${userToReset.name} deixa de funcionar na hora. A nova senha aparece uma única vez.`
          : undefined}
        confirmLabel="Gerar nova senha"
        onConfirm={() => (userToReset ? issuePassword(userToReset) : undefined)}
      />

      <CredentialsDialog credentials={credentials} onClose={() => setCredentials(null)} />
    </div>
  );

  if (!standalone) return body;

  return (
    <PageContainer size="7xl" className="flex flex-col gap-6">
      <RecordHeader
        eyebrow="Configurações"
        title="Usuários"
        subtitle="Aprove cadastros, atribua cargos e gerencie os acessos"
        icon={<UserCheck size={20} aria-hidden />}
        backLabel="Voltar às Configurações"
        onBack={() => navigate('/settings')}
        divider
      />
      {body}
    </PageContainer>
  );
};
