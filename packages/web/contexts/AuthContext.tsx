import * as React from 'react';
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Spinner } from '../components/ui/spinner';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  onAuthStateChanged,
  updatePassword as fbUpdatePassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  User as FirebaseUser,
} from 'firebase/auth';
import { getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { User, CustomRole } from '../types';
import { storage } from '../services/storage';
import { rateLimitService } from '../services/rateLimit';
import { auth } from '../services/firebase';
import { tenantDoc } from '../lib/firestore';
import { encryption } from '../services/encryption';
import {
  formatCPF,
  formatPhone,
  isValidCPF,
  isValidPhone,
  normalizeCPF,
  normalizePhone,
  validateCPF,
} from '@ktag/shared';
import { loadMyIdentity, type MyIdentity } from '../services/identity';
import { useTenant } from './TenantContext';

interface AuthContextType {
  user: User | null;
  customRoles: CustomRole[];
  login: (email: string, password?: string) => Promise<string | void>;
  register: (name: string, email: string, password: string, ip: string) => Promise<void>;
  updateProfile: (data: Partial<User>) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
  isAdmin: boolean;
  /** Poder de PAINEL (super admin). NÃO concede permissões dentro do tenant. */
  isGlobalAdmin: boolean;
  /** Memberships aprovadas da identidade (para o seletor de empresa). */
  memberships: MyIdentity['memberships'];
  /**
   * Definido quando o usuário se autenticou com sucesso mas NÃO é membro deste
   * tenant — porém tem acesso a outros (ou é super admin). A tela de login
   * mostra o seletor de empresa em vez de um erro. A sessão Firebase é mantida.
   */
  crossTenantOptions: MyIdentity | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const GENERIC_LOGIN_ERROR = 'Email ou senha inválidos.';
const USERS_COLLECTION = 'users';

// Códigos de erro do Firebase Auth tratados como "credencial inválida".
// Reunidos para retornar a mesma mensagem genérica e evitar user enumeration.
const INVALID_CREDENTIAL_CODES = new Set([
  'auth/invalid-credential',
  'auth/invalid-email',
  'auth/wrong-password',
  'auth/user-not-found',
  'auth/user-disabled',
  'auth/missing-password',
]);

function translateAuthError(err: any): string {
  const code: string = err?.code || '';
  if (INVALID_CREDENTIAL_CODES.has(code)) return GENERIC_LOGIN_ERROR;
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas. Tente novamente em alguns minutos.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Falha de rede. Verifique sua conexão.';
  }
  if (code === 'auth/email-already-in-use' || code === 'auth/weak-password') {
    return 'Dados inválidos. Verifique e tente novamente.';
  }
  // Fallback: nunca devolver mensagens cruas do Firebase para o usuário.
  return GENERIC_LOGIN_ERROR;
}

export const AuthProvider = ({ children }: { children?: ReactNode }) => {
  const { tenantId } = useTenant();
  const [user, setUser] = useState<User | null>(null);
  const [customRoles, setCustomRoles] = useState<CustomRole[]>([]);
  const [identity, setIdentity] = useState<MyIdentity | null>(null);
  const [crossTenantOptions, setCrossTenantOptions] = useState<MyIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootstrapped, setBootstrapped] = useState(false);

  // Carrega o User decriptado a partir de /tenants/{tenantId}/users/{uid}.
  // Retorna null se o doc não existe (usuário não é membro deste tenant) ou
  // se o status não está aprovado.
  //
  // Importante: as rules de /tenants/{tid}/users/{uid} exigem que o próprio
  // doc exista para liberar leitura. Quando o doc não existe, o Firestore
  // devolve PERMISSION_DENIED em vez de snap.exists()===false — então
  // tratamos esse erro como "não-membro" e devolvemos null. Outros erros
  // (rede, etc.) sobem para o caller.
  const loadUserDoc = async (fbUser: FirebaseUser): Promise<User | null> => {
    if (!auth) return null;
    let snap;
    try {
      snap = await getDoc(tenantDoc(USERS_COLLECTION, fbUser.uid));
    } catch (e: any) {
      if (e?.code === 'permission-denied') return null;
      throw e;
    }
    if (!snap.exists()) return null;
    const raw = { ...snap.data(), id: snap.id } as User;

    // O doc não é fonte de autenticação — Firebase Auth já validou. Aqui
    // apenas decriptamos campos sensíveis (name, cpf) para uso na UI.
    await encryption.waitReady();
    const decrypted: User = {
      ...raw,
      name: raw.name ? await encryption.decrypt(raw.name) : raw.name,
      cpf: raw.cpf ? formatCPF(await encryption.decrypt(raw.cpf)) : undefined,
      phone: raw.phone ? formatPhone(raw.phone) : undefined,
    };
    return decrypted;
  };

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    // Local não-nulo para satisfazer narrowing dentro de closures async.
    const authInstance = auth;

    // Carrega custom roles (não depende de auth — coleção é por tenant mas
    // as rules permitem para qualquer membro autenticado).
    storage.getCustomRoles().then((roles) => setCustomRoles(roles as CustomRole[])).catch(() => {});

    const unsubscribe = onAuthStateChanged(authInstance, async (fbUser) => {
      try {
        if (!fbUser) {
          setUser(null);
          return;
        }

        // Garante que o usuário pertence ao tenant atual. O doc lookup é a fonte
        // da verdade para a UI; as claims (token.tn[tid]) aceleram as rules.
        const doc = await loadUserDoc(fbUser);
        if (!doc) {
          // Não é membro DESTE tenant. Em vez de deslogar (o que mataria a
          // sessão global do Firebase), carrega a identidade unificada: se o
          // usuário tem acesso a OUTROS tenants ou é super admin, mostramos o
          // seletor de empresa. Sem nenhum acesso → desloga limpo.
          const id = await loadMyIdentity(fbUser);
          if (id.memberships.length > 0 || id.pending.length > 0 || id.isGlobalAdmin) {
            setCrossTenantOptions(id);
            setUser(null);
            return;
          }
          console.warn(`Usuário ${fbUser.uid} sem vínculo a nenhum tenant — deslogando.`);
          await fbSignOut(authInstance);
          setUser(null);
          return;
        }

        if (doc.tenantId && doc.tenantId !== tenantId) {
          console.warn('Usuário pertence a outro tenant — deslogando.');
          await fbSignOut(authInstance);
          setUser(null);
          return;
        }

        if (doc.status !== 'approved') {
          // Mantém logado para que o usuário veja o motivo? Não — força logout
          // e a tela de login mostra a mensagem na próxima tentativa.
          await fbSignOut(authInstance);
          setUser(null);
          return;
        }

        setUser(doc);
        setCrossTenantOptions(null);
        // Carrega identidade unificada (memberships + isGlobalAdmin) em paralelo.
        loadMyIdentity(fbUser).then(setIdentity).catch(() => {});
      } catch (e) {
        // Erro inesperado (rede, etc.) — força signOut para não deixar o
        // Firebase Auth e o estado da UI dessincronizados.
        console.error('Auth boot error:', e);
        try { await fbSignOut(authInstance); } catch { /* noop */ }
        setUser(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [tenantId]);

  const login = async (email: string, password?: string): Promise<string | void> => {
    if (!auth) return 'Serviço de autenticação indisponível.';
    if (!password) return GENERIC_LOGIN_ERROR;

    // Backoff progressivo: 4 tentativas por stage, escalando o bloqueio
    // 30 → 60 → 120 → 240 → 480 → 960s. Sucesso reseta tudo via clear().
    const limitCheck = rateLimitService.checkProgressive('login_attempt');
    if (!limitCheck.allowed) {
      return `Muitas tentativas. Tente novamente em ${limitCheck.waitTime} segundos.`;
    }

    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);

      // Força refresh do ID token para puxar claims recém-mintadas (nova shape
      // {superadmin, tn}) — evita que as rules vejam claims defasadas no 1º acesso.
      try { await cred.user.getIdToken(true); } catch { /* segue com token atual */ }

      const doc = await loadUserDoc(cred.user);
      if (!doc) {
        // Credencial VÁLIDA, mas não é membro deste tenant. Não conta como
        // falha de login. Se tem acesso a outros tenants / é super admin,
        // oferece o seletor de empresa; senão, mensagem clara.
        rateLimitService.clear('login_attempt');
        const id = await loadMyIdentity(cred.user);
        if (id.memberships.length > 0 || id.pending.length > 0 || id.isGlobalAdmin) {
          setCrossTenantOptions(id);
          return;
        }
        await fbSignOut(auth);
        return 'Sua conta não está vinculada a esta empresa.';
      }

      if (doc.tenantId && doc.tenantId !== tenantId) {
        await fbSignOut(auth);
        return GENERIC_LOGIN_ERROR;
      }

      if (doc.status !== 'approved') {
        await fbSignOut(auth);
        return 'Seu acesso está pendente de aprovação.';
      }

      rateLimitService.clear('login_attempt');
      setUser(doc);
      setCrossTenantOptions(null);
      loadMyIdentity(cred.user).then(setIdentity).catch(() => {});
      return;
    } catch (e: any) {
      rateLimitService.recordFailProgressive('login_attempt');
      console.warn('Login error:', e?.code || e?.message);
      return translateAuthError(e);
    } finally {
      setLoading(false);
    }
  };

  const register = async (name: string, email: string, password: string, ip: string) => {
    if (!auth) throw new Error('Serviço de autenticação indisponível.');

    const cleanEmail = email.trim().toLowerCase();
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);

    const newUser: User = {
      id: cred.user.uid,
      name,
      email: cleanEmail,
      role: 'user',
      status: 'pending',
      tenantId,
      ip,
      createdAt: Date.now(),
    };

    // O Cloud Function `onTenantUserCreate` vai espelhar a membership e setar
    // os custom claims após este write. setDoc no UID do Auth = idempotente:
    // re-tentar o cadastro sobrescreve o mesmo doc, nunca cria um duplicado.
    await setDoc(tenantDoc(USERS_COLLECTION, cred.user.uid), {
      ...newUser,
      name: await encryption.encrypt(name),
    });

    // Auto sign-out — usuário precisa esperar aprovação do admin.
    await fbSignOut(auth);
  };

  const updateProfile = async (data: Partial<User>) => {
    if (!user || !auth) return;

    if (data.cpf && !isValidCPF(data.cpf)) {
      throw new Error(validateCPF(data.cpf).reason === 'repeated'
        ? 'CPF não pode ter todos os dígitos iguais.'
        : 'CPF inválido. Verifique os dígitos informados.');
    }
    if (data.phone && !isValidPhone(data.phone)) {
      throw new Error('Telefone deve conter DDD e 10 ou 11 dígitos.');
    }

    const dataToUpdate: Partial<User> = {
      ...data,
      cpf: data.cpf ? normalizeCPF(data.cpf) : data.cpf,
      phone: data.phone ? normalizePhone(data.phone) : data.phone,
    };
    // Senha agora é gerenciada pelo Firebase Auth — não persiste no doc.
    delete (dataToUpdate as any).password;

    // Criptografa campos sensíveis antes de persistir.
    const encrypted: Record<string, any> = { ...dataToUpdate };
    if (data.name) encrypted.name = await encryption.encrypt(data.name);
    if (dataToUpdate.cpf) encrypted.cpf = await encryption.encrypt(dataToUpdate.cpf);

    await updateDoc(tenantDoc(USERS_COLLECTION, user.id), encrypted);

    // Se o caller passou senha, atualiza no Firebase Auth também.
    if (data.password && auth.currentUser) {
      try {
        await fbUpdatePassword(auth.currentUser, data.password);
      } catch (e: any) {
        // requires-recent-login — caller deve usar reauthenticateWithCredential antes.
        console.warn('updatePassword falhou:', e?.code);
        throw e;
      }
    }

    setUser({
      ...user,
      ...dataToUpdate,
      cpf: dataToUpdate.cpf ? formatCPF(dataToUpdate.cpf) : dataToUpdate.cpf,
      phone: dataToUpdate.phone ? formatPhone(dataToUpdate.phone) : dataToUpdate.phone,
    });
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    if (!auth?.currentUser?.email) {
      throw new Error('Sessão expirada. Faça login novamente.');
    }
    const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
    try {
      await reauthenticateWithCredential(auth.currentUser, credential);
    } catch (e: any) {
      if (INVALID_CREDENTIAL_CODES.has(e?.code)) {
        const err = new Error('Senha atual incorreta.');
        (err as any).code = 'auth/wrong-password';
        throw err;
      }
      throw e;
    }
    await fbUpdatePassword(auth.currentUser, newPassword);
  };

  const logout = async () => {
    if (auth) await fbSignOut(auth);
    setUser(null);
    setIdentity(null);
    setCrossTenantOptions(null);
  };

  // Tela de carga só na verificação inicial. Durante um login em andamento (loading=true de novo)
  // a árvore NÃO pode ser desmontada: senão a tela de login perde o estado e o erro inline nunca aparece.
  if (!loading && !bootstrapped) setBootstrapped(true);
  if (loading && !bootstrapped) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-app text-fg-2">
        <Spinner size={32} label="Verificando credenciais" />
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{
      user, customRoles, login, register, updateProfile, changePassword, logout,
      isAuthenticated: !!user,
      isAdmin: user?.role === 'admin' || user?.role === 'sysadmin' || user?.role === 'superadmin' || false,
      isGlobalAdmin: identity?.isGlobalAdmin ?? false,
      memberships: identity?.memberships ?? [],
      crossTenantOptions,
      loading,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
