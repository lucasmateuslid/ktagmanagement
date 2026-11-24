import * as React from 'react';
import { useState } from 'react';
import { useSystemAdmin } from '../../contexts/SystemAdminContext';
import { Moon, Sun } from 'lucide-react';
import { useAdminTheme } from '../../hooks/useAdminTheme';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Field } from '../../components/ui/field';
import { Alert } from '../../components/ui/alert';
import { IconButton } from '../../components/ui/icon-button';

export const AdminLogin = () => {
  const { login } = useSystemAdmin();
  const { theme, toggle: toggleTheme } = useAdminTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const err = await login(email, password);
    setLoading(false);
    if (err) setError(err);
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-app p-6 text-fg-1">
      <IconButton
        aria-label={theme === 'light' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
        icon={theme === 'light' ? <Moon size={20} aria-hidden /> : <Sun size={20} aria-hidden />}
        onClick={toggleTheme}
        className="absolute right-4 top-4"
      />

      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <img src="/brand/logo-mark.svg" alt="" className="h-10 w-10 object-contain" />
          <div>
            <p className="text-lg font-semibold leading-tight text-fg-1">Monitora 360</p>
            <p className="text-caption text-fg-2">Super admin</p>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Entrar no painel</h1>
          <p className="mt-1 text-sm text-fg-2">Acesso restrito e auditado.</p>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            {error && <Alert tone="danger">{error}</Alert>}
            <Field label="E-mail" htmlFor="admin-email">
              <Input
                id="admin-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@empresa.com"
                autoComplete="username"
              />
            </Field>
            <Field label="Senha" htmlFor="admin-password">
              <Input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </Field>
            <Button type="submit" loading={loading} size="lg" className="w-full">
              Entrar no painel
            </Button>
          </form>
        </div>

        <p className="mt-4 text-center text-caption text-fg-2">
          Acesso liberado apenas a usuários em <code className="font-mono text-fg-1">/system_admins</code>.
        </p>
      </div>
    </main>
  );
};
