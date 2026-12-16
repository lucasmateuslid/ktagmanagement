import * as React from 'react';
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { getDoc, onSnapshot } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import type { Tenant } from '../types';
import { auth, db } from '../services/firebase';
import { activeTenant } from '../services/activeTenant';
import { encryption } from '../services/encryption';
import { activeTenantRootDoc, tenantPublicMetaDoc } from '../lib/firestore';
import { getTenantFromHostname, isReservedSlug, APEX_TENANT } from '../utils/tenant';
import { Ban } from 'lucide-react';
import { Spinner } from '../components/ui/spinner';
import { ApexPlaceholder } from '../components/ApexPlaceholder';
import { cachedFirestoreRead } from '../lib/firestoreReadCache';

interface TenantContextValue {
  tenantId: string;
  tenant: Tenant | null;
  loading: boolean;
  error: string | null;
  isAdminPanel: boolean;
  enabledModules: string[];
  modulesLoading: boolean;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

const ADMIN_TENANT_SLUG = 'admin';
const LOCK_TENANT_SLUG = 'lock';

export const TenantProvider = ({ children }: { children?: ReactNode }) => {
  const [tenantId] = useState<string>(() => getTenantFromHostname());
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [enabledModules, setEnabledModules] = useState<string[]>([]);
  const [modulesLoading, setModulesLoading] = useState(true);

  const isAdminPanel = tenantId === ADMIN_TENANT_SLUG;
  const isApex = tenantId === APEX_TENANT;
  const isLock = tenantId === LOCK_TENANT_SLUG;

  useEffect(() => {
    // Apex e lock não precisam de boot: nenhum acesso a Firestore, encryption
    // ou activeTenant. Saem imediatamente do loading.
    if (isApex || isLock) {
      setLoading(false);
      return;
    }

    const boot = async () => {
      try {
        // Slugs reservados não podem existir como tenant real. admin é tratado
        // à parte (painel super admin); demais reservados resultam em 404.
        if (isReservedSlug(tenantId) && !isAdminPanel) {
          setError(`Subdomínio reservado: "${tenantId}"`);
          setLoading(false);
          return;
        }

        // Inicializa o singleton ANTES de qualquer outra leitura — qualquer
        // chamada a storage.* depende disso.
        activeTenant.set(tenantId, null);

        // Inicializa a criptografia derivada do tenantId. Sem isso, leituras de
        // campos sensíveis (User.name, Vehicle.plate, etc.) ficariam pendurando.
        await encryption.initialize(tenantId);

        if (!db) {
          // Modo offline / falha de boot Firebase. Deixa carregar com tenant nulo
          // para que a app consiga ao menos exibir tela de erro decente.
          setLoading(false);
          return;
        }

        // Painel admin não tem documento em /tenants — é resolvido por outro guard.
        if (isAdminPanel) {
          setLoading(false);
          return;
        }

        // Lê apenas o espelho público (name/active/plan). O root doc carrega
        // dados sensíveis (billing.asaas*) e é protegido por regra que exige
        // auth — não pode ser lido aqui no boot pre-login.
        const ref = tenantPublicMetaDoc(tenantId);
        const snap = await cachedFirestoreRead(`doc:${ref.path}`, () => getDoc(ref));
        if (!snap.exists()) {
          setError(`Empresa "${tenantId}" não encontrada.`);
          setLoading(false);
          return;
        }

        const meta = snap.data() as { name?: string; active?: boolean; plan?: string };
        if (meta.active === false) {
          setError(`Empresa "${meta.name || tenantId}" está inativa.`);
          setLoading(false);
          return;
        }

        const data = { id: tenantId, slug: tenantId, name: meta.name || tenantId, plan: meta.plan || 'basic', active: true } as Tenant;
        activeTenant.set(tenantId, data);
        setTenant(data);
      } catch (e: any) {
        console.error('TenantProvider boot error:', e);
        setError(`Falha ao carregar empresa: ${e?.message || 'erro desconhecido'}`);
      } finally {
        setLoading(false);
      }
    };
    boot();
  }, [tenantId, isAdminPanel, isApex, isLock]);

  useEffect(() => {
    if (!auth || !db || isAdminPanel || isApex || isLock) {
      setModulesLoading(false);
      return;
    }
    let unsubscribeRoot: (() => void) | undefined;
    const unsubscribeAuth = onAuthStateChanged(auth, user => {
      unsubscribeRoot?.();
      if (!user) {
        setEnabledModules([]);
        setModulesLoading(false);
        return;
      }
      setModulesLoading(true);
      unsubscribeRoot = onSnapshot(activeTenantRootDoc(), root => {
        const features = root.get('settings.features');
        setEnabledModules(Array.isArray(features) ? features.map(String) : []);
        setModulesLoading(false);
      }, () => { setEnabledModules([]); setModulesLoading(false); });
    });
    return () => { unsubscribeAuth(); unsubscribeRoot?.(); };
  }, [tenantId, isAdminPanel, isApex, isLock]);

  if (isApex) {
    return <ApexPlaceholder />;
  }

  if (isLock) {
    return (
      <TenantNotFound
        message="Esta área é gerenciada por uma instância externa."
        tenantId={tenantId}
      />
    );
  }

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-app text-fg-2">
        <Spinner size={32} label="Carregando empresa" />
      </div>
    );
  }

  if (error) {
    return <TenantNotFound message={error} tenantId={tenantId} />;
  }

  return (
    <TenantContext.Provider value={{ tenantId, tenant, loading, error, isAdminPanel, enabledModules, modulesLoading }}>
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = () => {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used within a TenantProvider');
  return ctx;
};

const TenantNotFound = ({ message, tenantId }: { message: string; tenantId: string }) => (
  <div className="flex h-screen w-screen items-center justify-center bg-app p-6 text-fg-1">
    <div className="max-w-md space-y-4 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-danger-soft text-danger">
        <Ban size={24} aria-hidden />
      </div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Empresa indisponível</h1>
      <p className="text-sm text-fg-2">{message}</p>
      <p className="text-caption text-fg-2">
        Subdomínio acessado: <code className="font-mono text-fg-1">{tenantId}</code>
      </p>
      <p className="text-caption text-fg-2">
        Se você acredita que isto é um erro, contate o administrador da plataforma.
      </p>
    </div>
  </div>
);
