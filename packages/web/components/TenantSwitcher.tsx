import * as React from 'react';
import { Building2, ShieldCheck, ArrowRight, Clock } from 'lucide-react';
import type { TenantMembership } from '../services/identity';
import { buildTenantHref } from '../utils/tenant';

interface TenantSwitcherProps {
  memberships: TenantMembership[];
  pending?: TenantMembership[];
  isGlobalAdmin?: boolean;
  /** Tenant atual (para destacar / desabilitar a própria entrada). */
  currentTenantId?: string;
  title?: string;
  subtitle?: string;
}

const roleLabel = (role: string) => {
  switch (role) {
    case 'admin': return 'Administrador';
    case 'admin_tecnico': return 'Admin Técnico';
    case 'moderator': return 'Moderador';
    case 'technician': return 'Técnico';
    case 'client': return 'Cliente';
    default: return role || 'Usuário';
  }
};

/**
 * Seletor de empresa para identidade unificada. Lista os tenants em que o
 * usuário tem membership APROVADA + (se super admin) o painel da plataforma.
 * Cada item navega para o subdomínio correspondente. Como a sessão do Firebase
 * é por origem, o destino pode pedir novo login (mesmas credenciais). Não há
 * sessão global de PERMISSÕES — cada ambiente resolve o papel do usuário pelo
 * seu próprio vínculo.
 */
/** Linha navegável; sem `href` (empresa atual) vira bloco estático, não um link morto. */
const Row = ({ href, className, children }: { href?: string; className: string; children: React.ReactNode }) =>
  href ? <a href={href} className={className}>{children}</a> : <div aria-current="true" className={className}>{children}</div>;

export const TenantSwitcher: React.FC<TenantSwitcherProps> = ({
  memberships,
  pending = [],
  isGlobalAdmin = false,
  currentTenantId,
  title = 'Escolha a empresa',
  subtitle = 'Sua conta tem acesso aos ambientes abaixo.',
}) => {
  const hasAny = memberships.length > 0 || isGlobalAdmin;

  const rowBase = 'group flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 transition-colors duration-quick';

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="mb-6 text-center">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-fg-1">{title}</h1>
        <p className="mt-1 text-sm text-fg-2">{subtitle}</p>
      </div>

      {!hasAny && (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center">
          <p className="text-sm font-medium text-fg-1">Sua conta não está vinculada a nenhuma empresa.</p>
          <p className="mt-2 text-caption text-fg-2">Contate o administrador da empresa para liberar seu acesso.</p>
        </div>
      )}

      <ul className="space-y-2">
        {isGlobalAdmin && (
          <li>
            <a href={buildTenantHref('admin')} className={`${rowBase} border-line bg-surface hover:bg-surface-2`}>
              <span className="flex h-10 w-10 items-center justify-center rounded-md bg-accent-soft text-fg-1">
                <ShieldCheck size={20} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-fg-1">Painel da plataforma</span>
                <span className="block text-caption text-fg-2">Super admin</span>
              </span>
              <ArrowRight size={16} aria-hidden className="text-fg-3" />
            </a>
          </li>
        )}

        {memberships.map((m) => {
          const isCurrent = m.tenantId === currentTenantId;
          return (
            <li key={m.tenantId}>
              <Row
                href={isCurrent ? undefined : buildTenantHref(m.tenantId)}
                className={`${rowBase} border-line ${isCurrent ? 'cursor-default bg-surface-2' : 'bg-surface hover:bg-surface-2'}`}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-md bg-surface-2 text-fg-2">
                  <Building2 size={20} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-fg-1">{m.tenantId}</span>
                  <span className="block text-caption text-fg-2">{roleLabel(m.role)}</span>
                </span>
                {isCurrent ? (
                  <span className="text-caption font-medium text-success">Atual</span>
                ) : (
                  <ArrowRight size={16} aria-hidden className="text-fg-3" />
                )}
              </Row>
            </li>
          );
        })}

        {pending.map((m) => (
          <li key={`pending-${m.tenantId}`} className={`${rowBase} border-line bg-surface`}>
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-surface-2 text-fg-2">
              <Clock size={18} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-fg-2">{m.tenantId}</span>
              <span className="block text-caption text-fg-2">Aguardando aprovação</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
