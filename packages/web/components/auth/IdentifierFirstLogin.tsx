import * as React from 'react';
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Field } from '../ui/field';
import { IconButton } from '../ui/icon-button';
import { Input } from '../ui/input';
import { formatIdentifierInput, identifierInitial, resolveIdentifier } from '../../utils/loginIdentifier';
import { firstName, safeAvatarUrl } from '../../utils/knownAccounts';
import { AccountAvatar } from './AccountAvatar';
import { BrandMark } from './BrandMark';

export interface LoginSubmit {
  /** Valor que o Firebase Auth recebe (e-mail em minúsculas ou CPF convertido). */
  loginId: string;
  /** O que o usuário digitou (usado para "lembrar de mim"). */
  identifier: string;
  password: string;
  remember: boolean;
}

export interface KnownLoginAccount { loginId: string; name?: string; avatarUrl?: string }

export interface IdentifierFirstLoginProps {
  brand: { name: string; logoUrl?: string; caption?: string };
  title?: string;
  description?: string;
  /** Aceita CPF além de e-mail (tenant). O painel admin usa só e-mail. */
  allowCpf?: boolean;
  defaultIdentifier?: string;
  defaultRemember?: boolean;
  showRemember?: boolean;
  /** Texto do aviso de "Esqueci a senha"; sem ele o link não aparece (o app não tem fluxo de redefinição). */
  forgotPasswordMessage?: string;
  /** Dica exibida quando o CPF é reconhecido (primeiro acesso). */
  cpfHint?: string;
  /** Contas já lembradas NESTE aparelho; nunca uma lista vinda do servidor (revelaria quem existe). */
  knownAccounts?: KnownLoginAccount[];
  onForgetAccount?: (loginId: string) => void;
  /** Devolve a mensagem de erro, ou nada em caso de sucesso. */
  onSubmit: (input: LoginSubmit) => Promise<string | null | undefined | void>;
  footer?: React.ReactNode;
}

type Step = 'identifier' | 'password';

/**
 * Login em duas etapas (identificação → senha). Mostra o logo e o nome da empresa, valida o
 * identificador antes de pedir a senha e orienta o primeiro acesso por CPF. Não implementa
 * SSO, provedores sociais nem passkey: a autenticação é só e-mail/CPF e senha (Firebase Auth).
 */
export function IdentifierFirstLogin({
  brand, title, description, allowCpf = true, defaultIdentifier = '', defaultRemember = false, showRemember = true,
  forgotPasswordMessage, cpfHint, knownAccounts, onForgetAccount, onSubmit, footer,
}: IdentifierFirstLoginProps) {
  const uid = React.useId();
  const [step, setStep] = React.useState<Step>('identifier');
  const [identifier, setIdentifier] = React.useState(defaultIdentifier);
  const [password, setPassword] = React.useState('');
  const [remember, setRemember] = React.useState(defaultRemember);
  const [showPassword, setShowPassword] = React.useState(false);
  const [showForgot, setShowForgot] = React.useState(false);
  const [fieldError, setFieldError] = React.useState('');
  const [error, setError] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [shake, setShake] = React.useState(false);
  const [direction, setDirection] = React.useState<'forward' | 'back'>('forward');
  const identifierRef = React.useRef<HTMLInputElement>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);
  const firstRender = React.useRef(true);

  const resolved = React.useMemo(() => resolveIdentifier(identifier, { allowCpf }), [identifier, allowCpf]);
  const idLabel = allowCpf ? 'E-mail ou CPF' : 'E-mail';
  const known = resolved.loginId ? knownAccounts?.find(item => item.loginId === resolved.loginId) : undefined;
  const knownAvatar = safeAvatarUrl(known?.avatarUrl);

  // Gerencia o foco ao trocar de etapa (sem autoFocus).
  React.useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    (step === 'password' ? passwordRef : identifierRef).current?.focus();
  }, [step]);

  const goToPassword = () => {
    if (resolved.error) { setFieldError(resolved.error); identifierRef.current?.focus(); return; }
    setFieldError(''); setError(''); setDirection('forward'); setStep('password');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (step === 'identifier') { goToPassword(); return; }
    setError(''); setSubmitting(true);
    try {
      const message = await onSubmit({ loginId: resolved.loginId, identifier: identifier.trim(), password, remember });
      if (message) { setError(message); setShake(true); passwordRef.current?.focus(); setSubmitting(false); return; }
      // Sucesso: mantém o estado "Entrando…" até a tela trocar; se nada acontecer, libera para nova tentativa.
      setDone(true);
      window.setTimeout(() => { setDone(false); setSubmitting(false); }, 6000);
    } catch (e) {
      setError((e as Error)?.message || 'Não foi possível entrar. Tente novamente.');
      setShake(true);
      setSubmitting(false);
    }
  };

  const headline = step === 'identifier' ? (title ?? 'Entrar') : 'Digite sua senha';
  const lead = step === 'identifier' ? (description ?? `Informe seu ${allowCpf ? 'e-mail ou CPF' : 'e-mail'} para continuar.`) : 'Use a senha da sua conta para entrar.';

  return (
    <div className="w-full max-w-sm">
      <div
        className={`rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8 ${shake ? 'login-shake' : ''}`}
        onAnimationEnd={(e) => { if (e.animationName === 'login-shake') setShake(false); }}
      >
        <div className="flex flex-col items-center text-center">
          <BrandMark name={brand.name} logoUrl={brand.logoUrl} />
          <p className="mt-3 text-base font-semibold text-fg-1">{brand.name}</p>
          {brand.caption && <p className="text-caption text-fg-2">{brand.caption}</p>}
        </div>

        <form onSubmit={handleSubmit} noValidate aria-labelledby={`${uid}-title`} aria-busy={submitting} className="mt-6">
          <div key={step} className="login-step" data-dir={direction}>
            <h1 id={`${uid}-title`} className="font-display text-2xl font-semibold tracking-tight text-fg-1">{headline}</h1>
            <p className="mt-1 text-sm text-fg-2">{lead}</p>

            {step === 'identifier' ? (
              <div className="mt-6 space-y-4">
                <Field label={idLabel} htmlFor={`${uid}-id`} error={fieldError || undefined}>
                  <Input
                    id={`${uid}-id`} ref={identifierRef} type="text" inputMode={allowCpf ? 'text' : 'email'} required
                    autoComplete="username" autoCapitalize="none" spellCheck={false}
                    leadingIcon={<Mail size={16} aria-hidden />} placeholder={allowCpf ? 'voce@empresa.com ou CPF' : 'voce@empresa.com'}
                    value={identifier}
                    onChange={(e) => { setIdentifier(formatIdentifierInput(e.target.value, allowCpf)); if (fieldError) setFieldError(''); }}
                  />
                </Field>
                {allowCpf && cpfHint && resolved.kind === 'cpf' && <p className="text-caption text-fg-2" role="status">{cpfHint}</p>}
                {known && (
                  <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-2 pr-3" role="status">
                    <AccountAvatar initial={identifierInitial(known.name || identifier)} avatarUrl={knownAvatar} size="lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-fg-1">{firstName(known.name) ? `Olá, ${firstName(known.name)}` : 'Conta reconhecida'}</span>
                      <span className="block text-caption text-fg-2">Lembrada neste aparelho</span>
                    </span>
                    {onForgetAccount && (
                      <Button type="button" variant="ghost" size="sm" aria-label="Esquecer esta conta neste aparelho" onClick={() => onForgetAccount(known.loginId)}>Esquecer</Button>
                    )}
                  </div>
                )}
                <Button type="submit" size="lg" className="group w-full">Continuar <ArrowRight size={16} aria-hidden className="transition-transform duration-quick group-hover:translate-x-0.5" /></Button>
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-2 pr-3">
                  <AccountAvatar initial={identifierInitial(known?.name || identifier)} avatarUrl={knownAvatar} />
                  <span className="min-w-0 flex-1 truncate text-sm text-fg-1" title={identifier.trim()}>{identifier.trim()}</span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setDirection('back'); setStep('identifier'); setError(''); setPassword(''); }}>Alterar</Button>
                </div>

                {error && <Alert tone="danger">{error}</Alert>}

                <Field label="Senha" htmlFor={`${uid}-pw`}>
                  <div className="relative">
                    <Input
                      id={`${uid}-pw`} ref={passwordRef} type={showPassword ? 'text' : 'password'} required className="pr-12"
                      autoComplete="current-password" leadingIcon={<Lock size={16} aria-hidden />}
                      value={password} onChange={(e) => setPassword(e.target.value)}
                    />
                    <IconButton
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword}
                      icon={showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                      onClick={() => setShowPassword(v => !v)} className="absolute right-0.5 top-0.5 h-10 w-10"
                    />
                  </div>
                </Field>

                {(showRemember || forgotPasswordMessage) && (
                  <div className="flex items-center justify-between gap-3">
                    {showRemember ? <Checkbox checked={remember} onChange={setRemember}><span className="text-sm text-fg-2">Lembrar de mim</span></Checkbox> : <span />}
                    {forgotPasswordMessage && (
                      <Button type="button" variant="ghost" className="underline underline-offset-4" aria-expanded={showForgot} aria-controls={`${uid}-forgot`} onClick={() => setShowForgot(v => !v)}>
                        Esqueci a senha
                      </Button>
                    )}
                  </div>
                )}
                {showForgot && forgotPasswordMessage && <Alert id={`${uid}-forgot`} tone="info">{forgotPasswordMessage}</Alert>}

                <Button type="submit" size="lg" loading={submitting && !done} disabled={submitting} className="w-full">{done ? <><Check size={16} aria-hidden /> Entrando…</> : 'Entrar'}</Button>
              </div>
            )}
          </div>
        </form>
        <p className="sr-only" aria-live="polite">{step === 'password' ? 'Etapa 2 de 2: informe sua senha.' : 'Etapa 1 de 2: informe seu identificador.'}</p>
      </div>
      {footer && <div className="mt-4 text-center text-caption text-fg-2">{footer}</div>}
    </div>
  );
}
