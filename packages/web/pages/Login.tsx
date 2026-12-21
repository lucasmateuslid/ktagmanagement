import * as React from 'react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { useTheme } from '../contexts/ThemeContext';
import { TenantSwitcher } from '../components/TenantSwitcher';
import { Button } from '../components/ui/button';
import { IconButton } from '../components/ui/icon-button';
import { IdentifierFirstLogin, type LoginSubmit } from '../components/auth/IdentifierFirstLogin';
import { xssProtection } from '../services/xssProtection';
import { storage } from '../services/storage';
import { pickBrandLogo } from '../utils/loginIdentifier';
import { accountsForTenant, readKnownAccounts, removeKnownAccount, REMEMBER_LOGIN_KEY, writeKnownAccounts } from '../utils/knownAccounts';

const REMEMBER_KEY = REMEMBER_LOGIN_KEY;
const PLATFORM_NAME = 'Monitora 360';

function readRememberedLogin(): string {
  try {
    const saved = localStorage.getItem(REMEMBER_KEY);
    return saved ? xssProtection.sanitizeText(saved) : '';
  } catch {
    return '';
  }
}

type Branding = { name?: string; light?: string; dark?: string };

export const Login = () => {
  const { login, isAuthenticated, crossTenantOptions, logout } = useAuth();
  const { tenantId, tenant } = useTenant();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [remembered] = useState(readRememberedLogin);
  const [branding, setBranding] = useState<Branding | null>(null);
  const [known, setKnown] = useState(() => readKnownAccounts());

  useEffect(() => {
    // Espelho público (sem auth): getSettings exigiria vínculo com a empresa e falharia no login.
    storage.getPublicSettings().then(settings => {
      setBranding({
        name: settings.customAppName,
        light: settings.customLogoBase64Light || settings.customLogoUrlLight,
        dark: settings.customLogoBase64Dark || settings.customLogoUrlDark,
      });
    }).catch(() => { /* sem personalização: usa o padrão da plataforma */ });
  }, []);

  useEffect(() => {
    if (isAuthenticated) navigate('/', { replace: true });
  }, [isAuthenticated, navigate]);

  const handleSubmit = async ({ loginId, identifier, password, remember }: LoginSubmit): Promise<string | undefined> => {
    const error = await login(loginId, password);
    if (error) return xssProtection.sanitizeText(error);
    try {
      if (remember) localStorage.setItem(REMEMBER_KEY, identifier);
      else localStorage.removeItem(REMEMBER_KEY);
    } catch { /* armazenamento indisponível: o login segue sem lembrar */ }
    return undefined;
  };

  const forgetAccount = (loginId: string) => {
    const next = removeKnownAccount(known, tenantId, loginId);
    writeKnownAccounts(next);
    setKnown(next);
    try { localStorage.removeItem(REMEMBER_KEY); } catch { /* sem armazenamento */ }
  };

  // Identidade unificada: autenticou, mas não é membro DESTA empresa. Mostra o seletor de ambiente.
  if (crossTenantOptions) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-app p-6 text-fg-1">
        <div className="w-full max-w-md space-y-4">
          <TenantSwitcher
            memberships={crossTenantOptions.memberships}
            pending={crossTenantOptions.pending}
            isGlobalAdmin={crossTenantOptions.isGlobalAdmin}
            currentTenantId={tenantId}
            subtitle={`Sua conta não tem acesso a "${tenantId}". Escolha um ambiente disponível.`}
          />
          <Button type="button" variant="ghost" className="mx-auto flex" onClick={() => logout()}>
            Sair e usar outra conta
          </Button>
        </div>
      </main>
    );
  }

  const name = branding?.name || tenant?.name || PLATFORM_NAME;
  const logoUrl = pickBrandLogo(branding, theme, theme === 'dark' ? '/brand/logo-mark-dark.svg' : '/brand/logo-mark.svg');
  const customBrand = name !== PLATFORM_NAME;

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-app p-6 text-fg-1">
      <IconButton
        aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
        icon={theme === 'dark' ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}
        onClick={toggleTheme}
        className="absolute right-4 top-4"
      />
      <IdentifierFirstLogin
        brand={{ name, logoUrl }}
        allowCpf
        defaultIdentifier={remembered}
        defaultRemember={remembered !== ''}
        forgotPasswordMessage="Para redefinir sua senha, entre em contato com o administrador da sua empresa."
        knownAccounts={accountsForTenant(known, tenantId)}
        onForgetAccount={forgetAccount}
        cpfHint="CPF reconhecido. No primeiro acesso, a senha são os 6 primeiros dígitos do CPF."
        onSubmit={handleSubmit}
        footer={(
          <div className="space-y-1.5">
            <p>Primeiro acesso? Use CPF + 6 primeiros dígitos.</p>
            <p>Ao continuar, você concorda com os Termos de Serviço e a Política de Privacidade.</p>
            {customBrand && <p>Plataforma {PLATFORM_NAME}</p>}
          </div>
        )}
      />
    </main>
  );
};
