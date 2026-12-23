import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ShieldCheck, UserCog, UserPlus } from 'lucide-react';
import { storage } from '../../services/storage';
import { ReadStatusAlert } from '../../components/ReadStatusAlert';
import { getReadState, useReadHealth } from '../../lib/readHealth';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import { useTenant } from '../../contexts/TenantContext';
import {
  Alert,
  Button,
  Checkbox,
  Field,
  FormPage,
  FormSection,
  Input,
  NotFoundState,
  PageContainer,
  Select,
  Skeleton,
  StickyFormFooter,
  type SelectOption,
} from '../../components/ui';
import { CredentialsDialog } from './components/CredentialsDialog';
import { invalidateUsersCache, useUsers } from './hooks/useUsers';
import { createTenantUser, type IssuedCredentials } from './utils/userCallables';
import {
  buildCreatePayload,
  buildUserPatch,
  emptyUserForm,
  formFromUser,
  parseRoleOption,
  roleOptionValue,
  SYSTEM_ROLE_LABEL,
  USER_STATUS_LABEL,
  validateUserForm,
  type UserFormErrors,
  type UserFormValues,
} from './utils/userForm';

const USERS_PATH = '/settings/users';

const SYSTEM_ROLES = ['user', 'moderator', 'admin', 'admin_tecnico', 'technician', 'client'] as const;

const STATUS_OPTIONS: SelectOption[] = (['approved', 'pending', 'rejected'] as const).map(value => ({ value, label: USER_STATUS_LABEL[value] }));

/** Cadastro e edição de usuário em página dedicada (/settings/users/new e /settings/users/:id/edit). */
export const UserFormPage = () => {
  const { id: routeId } = useParams<{ id: string }>();
  const isEditing = Boolean(routeId);
  const navigate = useNavigate();
  const { addNotification } = useNotification();
  const { tenantId } = useTenant();
  const { user: currentUser, customRoles } = useAuth();
  const { users, technicians, loading, reload } = useUsers(true);
  const technicianRead = useReadHealth(['technicians']);

  const [values, setValues] = React.useState<UserFormValues>(emptyUserForm);
  const [errors, setErrors] = React.useState<UserFormErrors>({});
  const [hydrated, setHydrated] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [retrying, setRetrying] = React.useState(false);
  // Senha gerada: só na memória desta página, até o diálogo fechar.
  const [credentials, setCredentials] = React.useState<IssuedCredentials | null>(null);
  const saving = React.useRef(false);

  const existing = React.useMemo(() => users.find(user => user.id === routeId), [users, routeId]);
  const isSelf = Boolean(existing && existing.id === currentUser?.id);

  /* eslint-disable react-hooks/set-state-in-effect -- hidrata o rascunho uma única vez, quando os dados chegam */
  React.useEffect(() => {
    if (loading || hydrated) return;
    if (isEditing) {
      if (!existing) return;
      setValues(formFromUser(existing));
    }
    setHydrated(true);
  }, [loading, hydrated, isEditing, existing]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const roleOptions = React.useMemo<SelectOption[]>(() => [
    ...SYSTEM_ROLES.map(role => ({ value: `base:${role}`, label: SYSTEM_ROLE_LABEL[role], description: 'Cargo do sistema' })),
    ...(customRoles || []).map(role => ({ value: `custom:${role.id}`, label: role.name, description: 'Cargo personalizado' })),
  ], [customRoles]);

  const technicianOptions = React.useMemo<SelectOption[]>(() => {
    const options = technicians.map(technician => ({ value: technician.id, label: technician.name }));
    // Mantém o vínculo atual visível mesmo que a lista de técnicos não tenha carregado.
    if (values.technicianId && !options.some(option => option.value === values.technicianId)) {
      options.unshift({ value: values.technicianId, label: 'Perfil de técnico atual' });
    }
    return options;
  }, [technicians, values.technicianId]);

  const change = (changes: Partial<UserFormValues>) => {
    setValues(current => ({ ...current, ...changes }));
    const touched = Object.keys(changes) as (keyof UserFormErrors)[];
    setErrors(current => {
      const cleared = touched.concat(changes.role !== undefined || changes.customRoleId !== undefined ? ['technicianId'] : []);
      if (!cleared.some(key => current[key])) return current;
      const next = { ...current };
      cleared.forEach(key => delete next[key]);
      return next;
    });
  };

  const retry = async () => {
    setRetrying(true);
    try { await reload(); } finally { setRetrying(false); }
  };

  const goBack = () => navigate(USERS_PATH);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving.current || credentials) return;

    const validation = validateUserForm(values, existing);
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      addNotification('error', 'Revise o formulário', 'Corrija os campos destacados para salvar.');
      return;
    }

    saving.current = true;
    setIsSaving(true);
    try {
      if (isEditing) {
        if (!existing) return;
        const patch = buildUserPatch(existing, values);
        const statusChanged = !isSelf && values.status !== (existing.status || 'pending');
        if (Object.keys(patch).length > 0) await storage.updateUserProfile(existing.id, patch);
        if (statusChanged) {
          try {
            await storage.updateUserStatus(existing.id, values.status);
          } catch (err) {
            invalidateUsersCache(tenantId);
            const detail = err instanceof Error && err.message ? ` ${err.message}` : '';
            addNotification('error', 'Situação não alterada', `Os demais dados foram salvos, mas a situação não mudou.${detail}`);
            return;
          }
        }
        invalidateUsersCache(tenantId);
        addNotification('success', 'Usuário salvo', 'As alterações foram gravadas.');
        goBack();
        return;
      }

      const issued = await createTenantUser(buildCreatePayload(tenantId, values));
      invalidateUsersCache(tenantId);
      if (values.exemptFromKtagAlert) {
        // A função de criação não recebe este campo: grava em seguida.
        try {
          await storage.updateUserProfile(issued.uid, { exemptFromKtagAlert: true });
        } catch {
          addNotification('error', 'Isenção não aplicada', 'O usuário foi criado, mas a isenção de alertas K-TAG não foi gravada. Edite o usuário para aplicá-la.');
        }
      }
      addNotification('success', 'Usuário criado', 'Guarde as credenciais: elas aparecem uma única vez.');
      setCredentials({ email: issued.email, password: issued.password });
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : 'Não foi possível salvar o usuário. Tente de novo.';
      addNotification('error', isEditing ? 'Não foi possível salvar' : 'Não foi possível criar o usuário', message);
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  if (loading || (isEditing && existing && !hydrated)) {
    return (
      <PageContainer size="5xl">
        <Skeleton h={48} className="mb-6 w-72" />
        <Skeleton h={280} className="mb-4 w-full" rounded="2xl" />
        <Skeleton h={200} className="w-full" rounded="2xl" />
      </PageContainer>
    );
  }

  if (isEditing && !existing) {
    // "Não encontrado" só quando o servidor confirmou a lista. Com leitura falha ou sem resposta, o usuário pode existir.
    if (getReadState('users') === 'ok') return <NotFoundState what="Usuário" onBack={goBack} />;
    return (
      <PageContainer size="5xl" className="flex flex-col gap-4">
        <Alert
          tone="danger"
          title="Não foi possível carregar este usuário"
          action={<Button size="sm" variant="outline" loading={retrying} onClick={() => void retry()}>Tentar novamente</Button>}
        >
          Não deu para confirmar se o cadastro existe. Verifique a conexão e tente de novo.
        </Alert>
        <div><Button variant="ghost" onClick={goBack}>Voltar aos usuários</Button></div>
      </PageContainer>
    );
  }

  const showTechnician = values.role === 'technician' && !values.customRoleId;
  const roleHint = isSelf ? 'Você não pode mudar o seu próprio cargo ou a sua situação. Peça a outro administrador.' : undefined;

  return (
    <>
      <FormPage
        eyebrow="Usuário"
        title={isEditing ? values.name || 'Editar usuário' : 'Novo usuário'}
        subtitle={isEditing ? 'Edição de acesso' : 'Cadastro de acesso à plataforma'}
        icon={isEditing ? <UserCog size={20} aria-hidden /> : <UserPlus size={20} aria-hidden />}
        backLabel="Voltar aos usuários"
        onBack={goBack}
        onSubmit={handleSave}
        footer={(
          <StickyFormFooter
            onCancel={goBack}
            isSaving={isSaving}
            disabled={credentials !== null}
            submitLabel={isEditing ? 'Salvar alterações' : 'Gerar acesso'}
          />
        )}
      >
        <div className="flex flex-col gap-4 xl:col-span-2 empty:hidden">
          <ReadStatusAlert sources={isEditing ? ['users', 'technicians'] : ['technicians']} onRetry={reload} />
        </div>

        <FormSection title="Identificação" description="Quem é a pessoa e como ela entra.">
          <Field label="Nome completo" required error={errors.name} className="sm:col-span-2">
            <Input value={values.name} onChange={event => change({ name: event.target.value })} autoComplete="name" />
          </Field>
          <Field
            label="E-mail"
            required
            error={errors.email}
            hint={isEditing ? 'Altera só o e-mail do cadastro, não a conta de acesso.' : 'Será o login da pessoa.'}
            className="sm:col-span-2"
          >
            <Input type="email" value={values.email} onChange={event => change({ email: event.target.value })} autoComplete="off" placeholder="pessoa@empresa.com" />
          </Field>
          {!isEditing && (
            <div className="sm:col-span-2">
              <Alert tone="info" title="A senha é gerada pelo sistema">
                Ao salvar, uma senha segura aparece uma única vez para você copiar ou enviar.
              </Alert>
            </div>
          )}
        </FormSection>

        <FormSection title="Acesso" description="Cargo, situação e regras de alerta.">
          <Field label="Cargo" hint={roleHint} className={isEditing ? undefined : 'sm:col-span-2'}>
            <Select
              value={roleOptionValue(values)}
              options={roleOptions}
              disabled={isSelf}
              onChange={option => change(parseRoleOption(option))}
            />
          </Field>
          {isEditing && (
            <Field label="Situação">
              <Select
                value={values.status}
                options={STATUS_OPTIONS}
                disabled={isSelf}
                onChange={status => change({ status: status as UserFormValues['status'] })}
              />
            </Field>
          )}
          {showTechnician && (
            <Field label="Perfil de técnico" required error={errors.technicianId} hint="O cargo Técnico enxerga a agenda deste perfil." className="sm:col-span-2">
              <Select
                value={values.technicianId}
                options={technicianOptions}
                placeholder={technicianRead.failed.length ? 'Lista de técnicos indisponível' : technicianOptions.length ? 'Escolha o técnico' : 'Nenhum técnico cadastrado'}
                onChange={technicianId => change({ technicianId })}
              />
            </Field>
          )}
          <div className="sm:col-span-2">
            <Checkbox checked={values.exemptFromKtagAlert} onChange={exemptFromKtagAlert => change({ exemptFromKtagAlert })}>
              <span className="font-bold">Isentar de revisão e alertas K-TAG</span>
              <span className="block text-caption text-fg-2">A pessoa deixa de ser cobrada pela revisão obrigatória das K-TAGs.</span>
            </Checkbox>
          </div>
          {isSelf && <p className="flex items-start gap-2 text-caption text-fg-2 sm:col-span-2"><ShieldCheck size={14} aria-hidden className="mt-0.5 shrink-0" /> Esta é a sua conta.</p>}
        </FormSection>
      </FormPage>

      <CredentialsDialog credentials={credentials} onClose={() => { setCredentials(null); goBack(); }} />
    </>
  );
};
