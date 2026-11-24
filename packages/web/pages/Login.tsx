import * as React from 'react';
import { formatCPF, normalizeCPF, validateCPF } from '@ktag/shared';
import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { TenantSwitcher } from '../components/TenantSwitcher';
import { useNavigate } from 'react-router-dom';
import { AtSign, Eye, EyeOff, Fingerprint } from 'lucide-react';
import { xssProtection } from '../services/xssProtection';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Field } from '../components/ui/field';
import { Alert } from '../components/ui/alert';
import { IconButton } from '../components/ui/icon-button';
import { Checkbox } from '../components/ui/checkbox';
import { storage } from '../services/storage';

const REMEMBER_KEY = 'ktag_remember_login';

export const Login = () => {
  const { login, isAuthenticated, crossTenantOptions, logout } = useAuth();
  const { tenantId } = useTenant();
  const navigate = useNavigate();

  const [emailOrCpf, setEmailOrCpf] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [appSettings, setAppSettings] = useState<{appName?: string, appLogo?: string} | null>(null);
  const isCpfCandidate = !emailOrCpf.includes('@') && /^[\d.\s-]*$/.test(emailOrCpf) && normalizeCPF(emailOrCpf).length > 0;
  const loginCpfValidation = isCpfCandidate ? validateCPF(emailOrCpf) : null;
  const loginCpfError = loginCpfValidation?.complete && !loginCpfValidation.valid
    ? loginCpfValidation.reason === 'repeated'
      ? 'CPF não pode ter todos os dígitos iguais.'
      : 'CPF inválido. Verifique os dígitos informados.'
    : '';

  useEffect(() => {
    try {
        const savedLogin = localStorage.getItem(REMEMBER_KEY);
        if (savedLogin) {
          const cleanLogin = xssProtection.sanitizeText(savedLogin);
          setEmailOrCpf(cleanLogin);
          setRememberMe(true);
        }
    } catch (e) {
        console.warn("Erro ao acessar LocalStorage", e);
    }
  }, []);

  useEffect(() => {
     // Lê o espelho público (sem auth) — antes usávamos getSettings, que exigia
     // membership e gerava PERMISSION_DENIED em loop na tela de login.
     storage.getPublicSettings().then(settings => {
       setAppSettings({
         appName: settings.customAppName,
         appLogo: settings.customLogoBase64Dark
                  || settings.customLogoBase64Light
                  || settings.customLogoUrlDark
                  || settings.customLogoUrlLight
       });
     }).catch(() => {});
  }, []);

  useEffect(() => {
    if (isAuthenticated) navigate('/', { replace: true });
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let loginIdentifier = xssProtection.sanitizeText(emailOrCpf.trim());
      const rawIdentifier = loginIdentifier;

      // Aceita CPF com ou sem máscara. E-mails permanecem inalterados.
      if (!loginIdentifier.includes('@') && /^[\d.\s-]+$/.test(loginIdentifier)) {
        const validation = validateCPF(loginIdentifier);
        if (!validation.complete) throw new Error('CPF deve conter exatamente 11 dígitos.');
        if (!validation.valid) {
          throw new Error(validation.reason === 'repeated'
            ? 'CPF não pode ter todos os dígitos iguais.'
            : 'CPF inválido. Verifique os dígitos informados.');
        }
        loginIdentifier = `${validation.digits}@client.ktag`;
      }

      const err = await login(loginIdentifier, password);
      
      if (err) {
        const safeError = xssProtection.sanitizeText(err);
        setError(safeError);
      } else {
        try {
            if (rememberMe) {
              localStorage.setItem(REMEMBER_KEY, rawIdentifier);
            } else {
              localStorage.removeItem(REMEMBER_KEY);
            }
        } catch (storageErr) {
            console.warn("Falha ao salvar", storageErr);
        }
      }
    } catch (e: any) {
      const safeError = xssProtection.sanitizeText(e?.message || xssProtection.getSafeErrorMessage('SERVER_ERROR'));
      setError(safeError);
    } finally {
      setLoading(false);
    }
  };

  // Identidade unificada: o usuário autenticou mas não é membro DESTA empresa,
  // tendo acesso a outras (ou sendo super admin). Mostra o seletor de empresa.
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

  const appName = appSettings?.appName || 'Monitora 360';

  return (
    <main className="flex min-h-screen items-center justify-center bg-app p-6 text-fg-1">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <img src={appSettings?.appLogo || '/brand/logo-mark.svg'} alt="" className="h-10 w-10 object-contain" />
          <p className="text-lg font-semibold text-fg-1">{appName}</p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Entrar</h1>
          <p className="mt-1 text-sm text-fg-2">Acesse sua conta para continuar.</p>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            {error && <Alert tone="danger">{error}</Alert>}

            <Field label="E-mail ou CPF" htmlFor="login-identifier" error={loginCpfError || undefined}>
              <Input
                id="login-identifier"
                type="text"
                required
                leadingIcon={<AtSign size={16} />}
                value={emailOrCpf}
                onChange={(e) => {
                  const next = e.target.value;
                  setEmailOrCpf(!next.includes('@') && /^[\d.\s-]*$/.test(next) ? formatCPF(next) : next);
                }}
                placeholder="voce@empresa.com ou 000.000.000-00"
                autoComplete="username"
              />
            </Field>

            <Field label="Senha" htmlFor="login-password">
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  leadingIcon={<Fingerprint size={16} />}
                  className="pr-12"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <IconButton
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={showPassword}
                  icon={showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-0.5 top-0.5 h-10 w-10"
                />
              </div>
            </Field>

            <div className="flex items-center justify-between gap-3">
              <Checkbox checked={rememberMe} onChange={setRememberMe}>
                <span className="text-sm text-fg-2">Lembrar de mim</span>
              </Checkbox>
              <Button
                type="button"
                variant="link"
                aria-expanded={showForgot}
                aria-controls="login-forgot"
                onClick={() => setShowForgot((v) => !v)}
              >
                Esqueci a senha
              </Button>
            </div>

            {showForgot && (
              <Alert id="login-forgot" tone="info">
                Para redefinir sua senha, entre em contato com o administrador da sua empresa.
              </Alert>
            )}

            <Button type="submit" loading={loading} size="lg" className="w-full">
              Entrar
            </Button>
          </form>
        </div>

        <p className="mt-4 text-center text-caption text-fg-2">
          Primeiro acesso? Use CPF + 6 primeiros dígitos.
        </p>
      </div>
    </main>
  );
};
