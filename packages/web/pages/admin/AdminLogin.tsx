import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useSystemAdmin } from '../../contexts/SystemAdminContext';
import { useAdminTheme } from '../../hooks/useAdminTheme';
import { IconButton } from '../../components/ui/icon-button';
import { IdentifierFirstLogin, type LoginSubmit } from '../../components/auth/IdentifierFirstLogin';

export const AdminLogin = () => {
  const { login } = useSystemAdmin();
  const { theme, toggle: toggleTheme } = useAdminTheme();

  const handleSubmit = async ({ loginId, password }: LoginSubmit): Promise<string | undefined> => {
    const error = await login(loginId, password);
    return error || undefined;
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-app p-6 text-fg-1">
      <IconButton
        aria-label={theme === 'light' ? 'Mudar para tema escuro' : 'Mudar para tema claro'}
        icon={theme === 'light' ? <Moon size={20} aria-hidden /> : <Sun size={20} aria-hidden />}
        onClick={toggleTheme}
        className="absolute right-4 top-4"
      />
      <IdentifierFirstLogin
        brand={{ name: 'Monitora 360', logoUrl: theme === 'dark' ? '/brand/simbolo-escuro.svg' : '/brand/simbolo.svg', caption: 'Painel da plataforma' }}
        title="Entrar no painel"
        description="Acesso restrito e auditado."
        allowCpf={false}
        showRemember={false}
        onSubmit={handleSubmit}
        footer="Acesso liberado apenas a administradores da plataforma."
      />
    </main>
  );
};
